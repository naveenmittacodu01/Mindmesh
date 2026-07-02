import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// Extract JSON from a possibly-markdown-wrapped or noisy LLM response.
function extractJson(raw: string): unknown {
  let s = raw.replace(/```json\s*/gi, "").replace(/```\s*/g, "").trim();
  const start = s.search(/[\[{]/);
  if (start === -1) throw new Error("No JSON found in AI response");
  const openChar = s[start];
  const closeChar = openChar === "[" ? "]" : "}";
  const end = s.lastIndexOf(closeChar);
  if (end === -1) throw new Error("Truncated JSON in AI response");
  s = s.substring(start, end + 1);
  try {
    return JSON.parse(s);
  } catch {
    const cleaned = s
      .replace(/,\s*}/g, "}")
      .replace(/,\s*]/g, "]")
      // eslint-disable-next-line no-control-regex
      .replace(/[\x00-\x1F\x7F]/g, " ");
    return JSON.parse(cleaned);
  }
}

// ---------- Shared: scope helpers ----------

export const listFoldersFlat = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase } = context;
    const { data, error } = await supabase
      .from("folders")
      .select("id, name, parent_id")
      .order("name", { ascending: true });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

const ScopeInput = z.object({
  folderId: z.string().uuid().nullable().optional(),
});

export const listScopedDocuments = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => ScopeInput.parse(v))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    let q = supabase
      .from("documents")
      .select("id, title, status, doc_type, folder_id, page_count")
      .eq("is_trashed", false)
      .order("updated_at", { ascending: false });
    if (data.folderId) q = q.eq("folder_id", data.folderId);
    const { data: docs, error } = await q;
    if (error) throw new Error(error.message);
    return docs ?? [];
  });

// ---------- Context assembly ----------

async function assembleContext(
  supabase: import("@supabase/supabase-js").SupabaseClient,
  userId: string,
  documentIds: string[] | undefined,
  folderId: string | null | undefined,
  maxChars = 18000,
): Promise<{ text: string; docTitles: string[] }> {
  let scoped = documentIds ?? [];
  if ((!scoped || scoped.length === 0) && folderId) {
    const { data: folderDocs } = await supabase
      .from("documents")
      .select("id")
      .eq("folder_id", folderId)
      .eq("is_trashed", false)
      .eq("user_id", userId);
    scoped = (folderDocs ?? []).map((d) => d.id);
  }
  if (!scoped || scoped.length === 0) throw new Error("Select at least one document or a folder.");

  const { data: titlesRows } = await supabase
    .from("documents")
    .select("id, title")
    .in("id", scoped);
  const titles = (titlesRows ?? []).map((t) => t.title);

  const { data: chunks, error } = await supabase
    .from("document_chunks")
    .select("content, page_number, document_id, chunk_index")
    .in("document_id", scoped)
    .order("document_id", { ascending: true })
    .order("chunk_index", { ascending: true })
    .limit(80);
  if (error) throw new Error(error.message);
  if (!chunks || chunks.length === 0) {
    throw new Error(
      "Selected documents aren't indexed yet. Open the Library, click the ⋯ menu on each document and choose \"Reindex for AI\", wait for the badge to turn green, then try again.",
    );
  }

  let text = "";
  for (const c of chunks) {
    const piece = `\n\n[doc ${c.document_id.slice(0, 6)} p.${c.page_number ?? "?"}]\n${c.content}`;
    if (text.length + piece.length > maxChars) break;
    text += piece;
  }
  return { text, docTitles: titles };
}

// ---------- Flashcards ----------

const GenDeckInput = z.object({
  name: z.string().min(1).max(120).optional(),
  folderId: z.string().uuid().nullable().optional(),
  documentIds: z.array(z.string().uuid()).optional(),
  count: z.number().int().min(3).max(30).default(10),
});

export type GeneratedCard = { front: string; back: string };

export const generateFlashcardDeck = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => GenDeckInput.parse(v))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { createLovableAiGatewayProvider } = await import("./ai-gateway.server");
    const { generateText } = await import("ai");

    const { text, docTitles } = await assembleContext(
      supabase,
      userId,
      data.documentIds,
      data.folderId,
    );

    const key = process.env.LOVABLE_API_KEY;
    if (!key) throw new Error("Missing LOVABLE_API_KEY");
    const gateway = createLovableAiGatewayProvider(key);

    const { text: raw } = await generateText({
      model: gateway("google/gemini-3-flash-preview"),
      system:
        'You generate high-quality study flashcards from source material. Respond ONLY with a JSON object matching {"cards":[{"front":string,"back":string}]}. No prose, no markdown fences.',
      prompt: `Create exactly ${data.count} flashcards from the material below. Focus on definitions, key ideas, formulas, cause/effect, and comparisons. Return JSON only.\n\nMATERIAL:\n${text}`,
    });

    let parsed: { cards?: Array<{ front?: unknown; back?: unknown }> } = {};
    try {
      parsed = extractJson(raw) as typeof parsed;
    } catch (e) {
      throw new Error(`AI returned invalid JSON: ${(e as Error).message}`);
    }
    const validCards = (parsed.cards ?? []).filter(
      (c) => c && typeof c.front === "string" && typeof c.back === "string" && c.front.trim() && c.back.trim(),
    ) as Array<{ front: string; back: string }>;
    if (validCards.length === 0) throw new Error("The AI didn't return any usable flashcards. Try again.");

    const name = data.name || `${docTitles[0] ?? "Deck"}${docTitles.length > 1 ? ` +${docTitles.length - 1}` : ""}`;
    const { data: deck, error: deckErr } = await supabase
      .from("flashcard_decks")
      .insert({
        user_id: userId,
        name,
        description: `${validCards.length} cards generated from ${docTitles.length} document(s).`,
        document_id: data.documentIds?.[0] ?? null,
      })
      .select()
      .single();
    if (deckErr || !deck) throw new Error(deckErr?.message || "Failed to create deck");

    const rows = validCards.slice(0, data.count).map((c) => ({
      deck_id: deck.id,
      user_id: userId,
      front: c.front.trim().slice(0, 500),
      back: c.back.trim().slice(0, 1000),
    }));
    const { error: insErr } = await supabase.from("flashcards").insert(rows);
    if (insErr) throw new Error(insErr.message);

    return { deckId: deck.id, count: rows.length };
  });

export const listDecks = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase } = context;
    const { data: decks, error } = await supabase
      .from("flashcard_decks")
      .select("id, name, description, updated_at")
      .order("updated_at", { ascending: false });
    if (error) throw new Error(error.message);
    if (!decks || decks.length === 0) return [];
    const ids = decks.map((d) => d.id);
    const { data: counts } = await supabase
      .from("flashcards")
      .select("deck_id")
      .in("deck_id", ids);
    const countMap = new Map<string, number>();
    for (const c of counts ?? []) countMap.set(c.deck_id, (countMap.get(c.deck_id) ?? 0) + 1);
    return decks.map((d) => ({ ...d, card_count: countMap.get(d.id) ?? 0 }));
  });

const DeckIdInput = z.object({ deckId: z.string().uuid() });

export const getDeck = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => DeckIdInput.parse(v))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { data: deck, error: dErr } = await supabase
      .from("flashcard_decks")
      .select("id, name, description")
      .eq("id", data.deckId)
      .single();
    if (dErr || !deck) throw new Error(dErr?.message || "Deck not found");
    const { data: cards, error: cErr } = await supabase
      .from("flashcards")
      .select("id, front, back, difficulty, review_count")
      .eq("deck_id", data.deckId)
      .order("created_at", { ascending: true });
    if (cErr) throw new Error(cErr.message);
    return { deck, cards: cards ?? [] };
  });

export const deleteDeck = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => DeckIdInput.parse(v))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    await supabase.from("flashcards").delete().eq("deck_id", data.deckId);
    const { error } = await supabase.from("flashcard_decks").delete().eq("id", data.deckId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

const ReviewInput = z.object({
  cardId: z.string().uuid(),
  rating: z.enum(["again", "hard", "good", "easy"]),
});

export const rateFlashcard = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => ReviewInput.parse(v))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const delta = { again: -1, hard: 0, good: 1, easy: 2 }[data.rating];
    const days = { again: 0, hard: 1, good: 3, easy: 7 }[data.rating];
    const next = new Date(Date.now() + days * 24 * 3600 * 1000).toISOString();
    // fetch current
    const { data: card } = await supabase
      .from("flashcards")
      .select("difficulty, review_count")
      .eq("id", data.cardId)
      .single();
    const newDiff = Math.max(0, Math.min(10, (card?.difficulty ?? 0) + delta));
    const { error } = await supabase
      .from("flashcards")
      .update({
        difficulty: newDiff,
        review_count: (card?.review_count ?? 0) + 1,
        next_review_at: next,
      })
      .eq("id", data.cardId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ---------- Quizzes ----------

const GenQuizInput = z.object({
  title: z.string().min(1).max(120).optional(),
  folderId: z.string().uuid().nullable().optional(),
  documentIds: z.array(z.string().uuid()).optional(),
  count: z.number().int().min(3).max(25).default(8),
  difficulty: z.enum(["easy", "medium", "hard"]).default("medium"),
});

export type QuizQuestion = {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
};

export const generateQuiz = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => GenQuizInput.parse(v))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { createLovableAiGatewayProvider } = await import("./ai-gateway.server");
    const { generateText } = await import("ai");
    const { text, docTitles } = await assembleContext(
      supabase,
      userId,
      data.documentIds,
      data.folderId,
    );

    const key = process.env.LOVABLE_API_KEY;
    if (!key) throw new Error("Missing LOVABLE_API_KEY");
    const gateway = createLovableAiGatewayProvider(key);

    const { text: raw } = await generateText({
      model: gateway("google/gemini-3-flash-preview"),
      system:
        'You generate multiple-choice quiz questions. Respond ONLY with JSON matching {"questions":[{"question":string,"options":[string,string,string,string],"correctIndex":0|1|2|3,"explanation":string}]}. Exactly 4 options per question. No prose, no markdown fences.',
      prompt: `Difficulty: ${data.difficulty}. Create exactly ${data.count} multiple-choice questions strictly grounded in the material below. Return JSON only.\n\nMATERIAL:\n${text}`,
    });

    let parsedQ: { questions?: Array<Record<string, unknown>> } = {};
    try {
      parsedQ = extractJson(raw) as typeof parsedQ;
    } catch (e) {
      throw new Error(`AI returned invalid JSON: ${(e as Error).message}`);
    }
    const validQs = (parsedQ.questions ?? []).filter(
      (q) =>
        q &&
        typeof q.question === "string" &&
        (q.question as string).trim().length > 0 &&
        Array.isArray(q.options) &&
        (q.options as unknown[]).length === 4 &&
        (q.options as unknown[]).every((o) => typeof o === "string" && (o as string).trim().length > 0) &&
        Number.isInteger(q.correctIndex) &&
        (q.correctIndex as number) >= 0 &&
        (q.correctIndex as number) <= 3 &&
        typeof q.explanation === "string",
    ) as unknown as Array<{ question: string; options: string[]; correctIndex: number; explanation: string }>;
    if (validQs.length === 0) throw new Error("The AI didn't return any usable quiz questions. Try again.");

    const title = data.title || `${docTitles[0] ?? "Quiz"} · ${data.difficulty}`;
    const { data: quiz, error: qErr } = await supabase
      .from("quizzes")
      .insert({
        user_id: userId,
        title,
        document_id: data.documentIds?.[0] ?? null,
        questions: validQs.slice(0, data.count) as unknown as import("@/integrations/supabase/types").Json,
      })
      .select("id")
      .single();
    if (qErr || !quiz) throw new Error(qErr?.message || "Failed to create quiz");
    return { quizId: quiz.id, count: validQs.length };
  });

export const listQuizzes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase } = context;
    const { data: quizzes, error } = await supabase
      .from("quizzes")
      .select("id, title, questions, created_at")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    if (!quizzes || quizzes.length === 0) return [];
    const ids = quizzes.map((q) => q.id);
    const { data: attempts } = await supabase
      .from("quiz_attempts")
      .select("quiz_id, score, total")
      .in("quiz_id", ids)
      .order("completed_at", { ascending: false });
    const best = new Map<string, { score: number; total: number }>();
    for (const a of attempts ?? []) {
      const cur = best.get(a.quiz_id);
      if (!cur || (a.score ?? 0) > cur.score)
        best.set(a.quiz_id, { score: Number(a.score ?? 0), total: a.total ?? 0 });
    }
    return quizzes.map((q) => ({
      id: q.id,
      title: q.title,
      question_count: Array.isArray(q.questions) ? (q.questions as unknown[]).length : 0,
      best: best.get(q.id) ?? null,
    }));
  });

const QuizIdInput = z.object({ quizId: z.string().uuid() });

export const getQuiz = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => QuizIdInput.parse(v))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { data: quiz, error } = await supabase
      .from("quizzes")
      .select("id, title, questions")
      .eq("id", data.quizId)
      .single();
    if (error || !quiz) throw new Error(error?.message || "Quiz not found");
    return {
      id: quiz.id,
      title: quiz.title,
      questions: (quiz.questions ?? []) as unknown as QuizQuestion[],
    };
  });

export const deleteQuiz = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => QuizIdInput.parse(v))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    await supabase.from("quiz_attempts").delete().eq("quiz_id", data.quizId);
    const { error } = await supabase.from("quizzes").delete().eq("id", data.quizId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

const SubmitInput = z.object({
  quizId: z.string().uuid(),
  answers: z.array(z.number().int().min(-1).max(3)),
});

export const submitQuizAttempt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => SubmitInput.parse(v))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: quiz, error } = await supabase
      .from("quizzes")
      .select("questions")
      .eq("id", data.quizId)
      .single();
    if (error || !quiz) throw new Error(error?.message || "Quiz not found");
    const questions = (quiz.questions ?? []) as unknown as QuizQuestion[];
    let correct = 0;
    questions.forEach((q, i) => {
      if (data.answers[i] === q.correctIndex) correct += 1;
    });
    const total = questions.length;
    const score = total > 0 ? (correct / total) * 100 : 0;
    await supabase.from("quiz_attempts").insert({
      quiz_id: data.quizId,
      user_id: userId,
      score,
      total,
      answers: data.answers as unknown as import("@/integrations/supabase/types").Json,
      completed_at: new Date().toISOString(),
    });
    return { correct, total, score };
  });