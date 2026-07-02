import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const IngestInput = z.object({ documentId: z.string().uuid() });

export const ingestDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => IngestInput.parse(v))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: doc, error: docErr } = await supabase
      .from("documents")
      .select("*")
      .eq("id", data.documentId)
      .eq("user_id", userId)
      .single();
    if (docErr || !doc) throw new Error("Document not found");
    if (!doc.file_path) throw new Error("Document has no file");

    await supabase.from("documents").update({ status: "processing" }).eq("id", doc.id);

    try {
      const { data: file, error: dlErr } = await supabase.storage
        .from("documents")
        .download(doc.file_path as string);
      if (dlErr || !file) throw new Error(dlErr?.message || "Download failed");
      const bytes = new Uint8Array(await file.arrayBuffer());

      const { parsePdfToPageChunks, chunkPlainText } = await import("./rag.server");
      const { embedText } = await import("./ai-gateway.server");

      let pageChunks;
      let pageCount: number | null = null;
      const isPdf = doc.doc_type === "pdf" || doc.mime_type === "application/pdf";
      if (isPdf) {
        const out = await parsePdfToPageChunks(bytes);
        pageChunks = out.chunks;
        pageCount = out.pageCount;
      } else if (doc.doc_type === "note" || (doc.mime_type ?? "").startsWith("text/")) {
        const text = new TextDecoder().decode(bytes);
        pageChunks = chunkPlainText(text);
      } else {
        throw new Error(`Ingestion for ${doc.doc_type} files is coming soon`);
      }

      if (pageChunks.length === 0) throw new Error("No extractable text");

      // Clear existing chunks (reprocess-safe)
      await supabase.from("document_chunks").delete().eq("document_id", doc.id);

      const rows: {
        document_id: string;
        user_id: string;
        chunk_index: number;
        page_number: number | null;
        content: string;
        embedding: string;
      }[] = [];
      for (let i = 0; i < pageChunks.length; i++) {
        const ch = pageChunks[i];
        const emb = await embedText(ch.content);
        rows.push({
          document_id: doc.id,
          user_id: userId,
          chunk_index: i,
          page_number: ch.pageNumber,
          content: ch.content,
          embedding: JSON.stringify(emb),
        });
        // batch insert in flights of 32 to keep payloads small
        if (rows.length >= 32) {
          const { error: insErr } = await supabase.from("document_chunks").insert(rows);
          if (insErr) throw insErr;
          rows.length = 0;
        }
      }
      if (rows.length > 0) {
        const { error: insErr } = await supabase.from("document_chunks").insert(rows);
        if (insErr) throw insErr;
      }

      // Verify chunks actually landed. If RLS or a silent driver issue swallowed
      // inserts, we must NOT mark the document ready — otherwise study features
      // will fail later with an empty-index error the user can't diagnose.
      const { count: chunkCount, error: countErr } = await supabase
        .from("document_chunks")
        .select("id", { count: "exact", head: true })
        .eq("document_id", doc.id);
      if (countErr) throw new Error(countErr.message);
      if (!chunkCount || chunkCount === 0) {
        throw new Error("Indexing produced no chunks (write blocked or empty text)");
      }

      await supabase
        .from("documents")
        .update({ status: "ready", page_count: pageCount })
        .eq("id", doc.id);

      return { ok: true, chunks: pageChunks.length, pageCount };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Ingestion failed";
      await supabase
        .from("documents")
        .update({ status: "failed", metadata: { error: msg } })
        .eq("id", doc.id);
      throw new Error(msg);
    }
  });

const AskInput = z.object({
  question: z.string().min(1),
  documentIds: z.array(z.string().uuid()).optional(),
  folderId: z.string().uuid().nullable().optional(),
  conversationId: z.string().uuid().nullable().optional(),
});

export type Citation = {
  documentId: string;
  documentTitle: string;
  pageNumber: number | null;
  snippet: string;
  similarity: number;
};

export const askTutor = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => AskInput.parse(v))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { embedText, createLovableAiGatewayProvider } = await import("./ai-gateway.server");
    const { generateText } = await import("ai");

    // Resolve folder -> document ids (union with any explicit documentIds)
    let scopedDocIds: string[] | undefined = data.documentIds;
    if (data.folderId) {
      const { data: folderDocs } = await supabase
        .from("documents")
        .select("id")
        .eq("folder_id", data.folderId)
        .eq("is_trashed", false);
      const folderIds = (folderDocs ?? []).map((d) => d.id);
      scopedDocIds = scopedDocIds && scopedDocIds.length > 0
        ? scopedDocIds.filter((id) => folderIds.includes(id))
        : folderIds;
    }

    // Ensure conversation
    let conversationId = data.conversationId ?? null;
    if (!conversationId) {
      const { data: conv, error: convErr } = await supabase
        .from("conversations")
        .insert({
          user_id: userId,
          title: data.question.slice(0, 80),
          mode: "tutor",
          document_id: scopedDocIds?.[0] ?? null,
        })
        .select("id")
        .single();
      if (convErr || !conv) throw new Error(convErr?.message || "Failed to create conversation");
      conversationId = conv.id;
    }

    // Save user message
    await supabase.from("messages").insert({
      conversation_id: conversationId,
      user_id: userId,
      role: "user",
      content: data.question,
    });

    // Check if any indexed chunks are available at all in the requested scope.
    // Skip retrieval entirely when nothing to search against — go straight to free mode.
    let hasIndex = false;
    if (scopedDocIds && scopedDocIds.length > 0) {
      const { count } = await supabase
        .from("document_chunks")
        .select("id", { count: "exact", head: true })
        .in("document_id", scopedDocIds);
      hasIndex = (count ?? 0) > 0;
    } else {
      const { count } = await supabase
        .from("document_chunks")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId);
      hasIndex = (count ?? 0) > 0;
    }

    let matchRows: Array<{
      id: string;
      document_id: string;
      chunk_index: number;
      page_number: number | null;
      content: string;
      similarity: number;
    }> = [];
    if (hasIndex) {
      const qEmb = await embedText(data.question);
      const { data: matches, error: matchErr } = await supabase.rpc("match_document_chunks", {
        query_embedding: JSON.stringify(qEmb) as unknown as string,
        match_user_id: userId,
        match_document_ids:
          scopedDocIds && scopedDocIds.length > 0 ? scopedDocIds : undefined,
        match_count: 8,
      });
      if (matchErr) throw new Error(matchErr.message);
      matchRows = (matches ?? []) as typeof matchRows;
      // Filter weak matches so free-mode kicks in when retrieval is irrelevant.
      matchRows = matchRows.filter((r) => r.similarity >= 0.35);
    }

    // Fetch document titles
    const docIds = Array.from(new Set(matchRows.map((r) => r.document_id)));
    const titles = new Map<string, string>();
    if (docIds.length > 0) {
      const { data: docs } = await supabase.from("documents").select("id, title").in("id", docIds);
      for (const d of docs ?? []) titles.set(d.id, d.title);
    }

    const citations: Citation[] = matchRows.map((r) => ({
      documentId: r.document_id,
      documentTitle: titles.get(r.document_id) ?? "Untitled",
      pageNumber: r.page_number,
      snippet: r.content.slice(0, 240),
      similarity: r.similarity,
    }));

    // Build context and answer
    const key = process.env.LOVABLE_API_KEY;
    if (!key) throw new Error("Missing LOVABLE_API_KEY");

    const gateway = createLovableAiGatewayProvider(key);
    const model = gateway("google/gemini-3-flash-preview");

    // Fetch recent conversation history for continuity
    const { data: history } = await supabase
      .from("messages")
      .select("role, content")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: true })
      .limit(20);
    const historyText = (history ?? [])
      .slice(0, -1) // drop the just-inserted user message; we add it as final prompt
      .map((m) => `${m.role === "user" ? "Student" : "Tutor"}: ${m.content}`)
      .join("\n");

    let answer: string;
    if (matchRows.length > 0) {
      const contextBlock = matchRows
        .map((r, i) => {
          const t = titles.get(r.document_id) ?? "Untitled";
          const page = r.page_number ? ` p.${r.page_number}` : "";
          return `[${i + 1}] (${t}${page})\n${r.content}`;
        })
        .join("\n\n---\n\n");
      const { text } = await generateText({
        model,
        system:
          "You are MindMesh, an academic AI tutor embedded inside the MindMesh study app. The student's materials live in their in-app Library and are already provided to you below as source excerpts — you do NOT accept file uploads in this chat and must never ask the user to paste, upload, or attach files here. If they want to add more material, tell them to upload it in the Library tab and pick it via the Folder/Documents selector next to the chat. Prefer the provided source excerpts and cite them inline as [1], [2] matching the excerpt numbers. If the sources don't fully cover the question, you may supplement with general knowledge, but keep citations only for source-backed claims. Be concise, structured, and helpful.",
        prompt: `${historyText ? `Conversation so far:\n${historyText}\n\n` : ""}Sources:\n\n${contextBlock}\n\nQuestion: ${data.question}\n\nAnswer:`,
      });
      answer = text;
    } else {
      // Free mode — general chat, ChatGPT-style
      const { text } = await generateText({
        model,
        system:
          "You are MindMesh, a friendly and knowledgeable AI tutor embedded inside the MindMesh study app for students, researchers, and lifelong learners. IMPORTANT: this chat does NOT accept file uploads, pastes, or attachments — never ask the user to upload, attach, paste, or share files here, and never say you cannot access their files. If a question would need their own material, tell them to add it in the Library tab and pick a Folder or specific Documents from the selector next to the chat, then re-ask. Otherwise answer the question directly and helpfully from general knowledge, like ChatGPT would. Use markdown when useful (headings, lists, code). No fabricated citations.",
        prompt: `${historyText ? `Conversation so far:\n${historyText}\n\n` : ""}Question: ${data.question}`,
      });
      answer = text;
    }

    const { data: saved, error: saveErr } = await supabase
      .from("messages")
      .insert({
        conversation_id: conversationId,
        user_id: userId,
        role: "assistant",
        content: answer,
        citations: citations as unknown as import("@/integrations/supabase/types").Json,
      })
      .select("id, created_at")
      .single();
    if (saveErr) throw new Error(saveErr.message);

    // Bump conversation updated_at
    await supabase.from("conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversationId);

    return {
      conversationId,
      messageId: saved.id,
      answer,
      citations,
      mode: matchRows.length > 0 ? ("grounded" as const) : ("free" as const),
    };
  });

export const listConversations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase } = context;
    const { data, error } = await supabase
      .from("conversations")
      .select("id, title, updated_at, document_id")
      .eq("mode", "tutor")
      .order("updated_at", { ascending: false })
      .limit(50);
    if (error) throw new Error(error.message);
    return data ?? [];
  });

const ConvInput = z.object({ conversationId: z.string().uuid() });

export const getConversationMessages = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => ConvInput.parse(v))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { data: msgs, error } = await supabase
      .from("messages")
      .select("id, role, content, citations, created_at")
      .eq("conversation_id", data.conversationId)
      .order("created_at", { ascending: true });
    if (error) throw new Error(error.message);
    return msgs ?? [];
  });

export const deleteConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => ConvInput.parse(v))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    await supabase.from("messages").delete().eq("conversation_id", data.conversationId);
    const { error } = await supabase.from("conversations").delete().eq("id", data.conversationId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const listReadyDocuments = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase } = context;
    const { data, error } = await supabase
      .from("documents")
      .select("id, title, status, doc_type, page_count")
      .eq("is_trashed", false)
      .in("status", ["ready", "processing", "failed"])
      .order("updated_at", { ascending: false })
      .limit(100);
    if (error) throw new Error(error.message);
    return data ?? [];
  });