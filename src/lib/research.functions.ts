import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// ---------- Projects ----------

export const listProjects = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("research_projects")
      .select("id, title, question, updated_at")
      .order("updated_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

const CreateProjectInput = z.object({
  title: z.string().min(1).max(200),
  question: z.string().max(1000).optional(),
});
export const createProject = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => CreateProjectInput.parse(v))
  .handler(async ({ data, context }) => {
    const { data: row, error } = await context.supabase
      .from("research_projects")
      .insert({ user_id: context.userId, title: data.title, question: data.question ?? null })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: row.id };
  });

const IdInput = z.object({ id: z.string().uuid() });

export const deleteProject = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => IdInput.parse(v))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("research_projects").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const getProject = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => IdInput.parse(v))
  .handler(async ({ data, context }) => {
    const { data: project, error } = await context.supabase
      .from("research_projects")
      .select("id, title, question, synthesis, updated_at")
      .eq("id", data.id)
      .single();
    if (error || !project) throw new Error(error?.message || "Project not found");
    const { data: sources } = await context.supabase
      .from("research_sources")
      .select("id, document_id, title, authors, year, url, doi, notes, added_at")
      .eq("project_id", data.id)
      .order("added_at", { ascending: true });
    return { project, sources: sources ?? [] };
  });

// ---------- Sources ----------

const AddFromDocInput = z.object({
  projectId: z.string().uuid(),
  documentIds: z.array(z.string().uuid()).min(1),
});
export const addSourcesFromDocuments = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => AddFromDocInput.parse(v))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: docs, error } = await supabase
      .from("documents")
      .select("id, title")
      .in("id", data.documentIds);
    if (error) throw new Error(error.message);
    if (!docs || docs.length === 0) return { added: 0 };
    const rows = docs.map((d) => ({
      project_id: data.projectId,
      user_id: userId,
      document_id: d.id,
      title: d.title,
    }));
    const { error: insErr } = await supabase.from("research_sources").insert(rows);
    if (insErr) throw new Error(insErr.message);
    return { added: rows.length };
  });

const AddManualInput = z.object({
  projectId: z.string().uuid(),
  title: z.string().min(1).max(300),
  authors: z.string().max(300).optional(),
  year: z.number().int().min(1500).max(2200).optional(),
  url: z.string().url().optional().or(z.literal("")),
  doi: z.string().max(120).optional(),
  notes: z.string().max(2000).optional(),
});
export const addManualSource = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => AddManualInput.parse(v))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("research_sources").insert({
      project_id: data.projectId,
      user_id: context.userId,
      title: data.title,
      authors: data.authors ?? null,
      year: data.year ?? null,
      url: data.url || null,
      doi: data.doi ?? null,
      notes: data.notes ?? null,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const removeSource = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => IdInput.parse(v))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("research_sources").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ---------- Synthesis (AI) ----------

const SynthInput = z.object({
  projectId: z.string().uuid(),
  mode: z.enum(["summary", "compare", "gaps"]).default("summary"),
});

export const synthesize = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => SynthInput.parse(v))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { createLovableAiGatewayProvider } = await import("./ai-gateway.server");
    const { generateText } = await import("ai");

    const { data: project, error: pErr } = await supabase
      .from("research_projects")
      .select("id, title, question")
      .eq("id", data.projectId)
      .single();
    if (pErr || !project) throw new Error(pErr?.message || "Project not found");

    const { data: sources } = await supabase
      .from("research_sources")
      .select("id, document_id, title, authors, year")
      .eq("project_id", data.projectId)
      .order("added_at", { ascending: true });
    if (!sources || sources.length === 0) throw new Error("Add sources to this project first.");

    const linkedDocIds = sources.map((s) => s.document_id).filter((x): x is string => !!x);
    let corpus = "";
    if (linkedDocIds.length > 0) {
      const { data: chunks } = await supabase
        .from("document_chunks")
        .select("content, document_id, page_number, chunk_index")
        .in("document_id", linkedDocIds)
        .order("document_id", { ascending: true })
        .order("chunk_index", { ascending: true })
        .limit(120);
      const docIndex = new Map(sources.map((s, i) => [s.document_id ?? "", i + 1]));
      let text = "";
      const cap = 20000;
      for (const c of chunks ?? []) {
        const n = docIndex.get(c.document_id) ?? "?";
        const piece = `\n\n[S${n} p.${c.page_number ?? "?"}]\n${c.content}`;
        if (text.length + piece.length > cap) break;
        text += piece;
      }
      corpus = text;
    }

    const sourceList = sources
      .map((s, i) => `[S${i + 1}] ${s.title}${s.authors ? " — " + s.authors : ""}${s.year ? " (" + s.year + ")" : ""}`)
      .join("\n");

    const modePrompt =
      data.mode === "compare"
        ? "Write a comparative analysis of the sources. Contrast methods, findings, and assumptions across sources. Use inline citations like [S1], [S2]. Use a table where helpful."
        : data.mode === "gaps"
          ? "Identify open questions, contradictions, and research gaps across the sources. Use inline citations like [S1]. Suggest concrete next research directions."
          : "Write a structured literature summary: (1) shared background, (2) key findings per source with inline citations like [S1], (3) synthesis. Keep it grounded and specific.";

    const key = process.env.LOVABLE_API_KEY;
    if (!key) throw new Error("Missing LOVABLE_API_KEY");
    const gateway = createLovableAiGatewayProvider(key);

    const { text: md } = await generateText({
      model: gateway("google/gemini-3-flash-preview"),
      system:
        "You are a research assistant. Produce concise, well-structured markdown. Always cite sources inline with [S#]. If context is thin, say so instead of inventing facts.",
      prompt: `Project: ${project.title}\n${project.question ? `Research question: ${project.question}\n` : ""}\nSOURCES:\n${sourceList}\n\nTASK:\n${modePrompt}\n\n${corpus ? `EXCERPTS FROM SOURCES (cite as [S# p.X]):${corpus}` : "No indexed excerpts available; work from titles/metadata and flag the gap."}`,
    });

    await supabase.from("research_projects").update({ synthesis: md }).eq("id", data.projectId);
    return { markdown: md };
  });

// ---------- Export ----------

function bibKey(s: { authors: string | null; year: number | null; title: string }, i: number) {
  const author = (s.authors ?? "").split(/[,;]/)[0]?.trim().split(/\s+/).pop() ?? "src";
  const year = s.year ?? "n_d";
  const stub = (s.title ?? "ref")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .split("_")
    .filter(Boolean)
    .slice(0, 2)
    .join("_");
  return `${author}${year}_${stub || "ref"}_${i + 1}`.replace(/[^a-zA-Z0-9_]/g, "");
}

function escBib(v: string) {
  return v.replace(/[{}\\]/g, "");
}

export const exportBibtex = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => IdInput.parse(v))
  .handler(async ({ data, context }) => {
    const { data: sources } = await context.supabase
      .from("research_sources")
      .select("title, authors, year, url, doi")
      .eq("project_id", data.id)
      .order("added_at", { ascending: true });
    if (!sources || sources.length === 0) return { bib: "" };
    const entries = sources.map((s, i) => {
      const key = bibKey(s, i);
      const fields: string[] = [`  title = {${escBib(s.title)}}`];
      if (s.authors) fields.push(`  author = {${escBib(s.authors)}}`);
      if (s.year) fields.push(`  year = {${s.year}}`);
      if (s.doi) fields.push(`  doi = {${escBib(s.doi)}}`);
      if (s.url) fields.push(`  url = {${escBib(s.url)}}`);
      return `@misc{${key},\n${fields.join(",\n")}\n}`;
    });
    return { bib: entries.join("\n\n") };
  });