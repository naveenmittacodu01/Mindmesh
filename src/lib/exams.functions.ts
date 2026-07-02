import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

function extractJson(raw: string): unknown {
  let s = raw.replace(/```json\s*/gi, "").replace(/```\s*/g, "").trim();
  const start = s.search(/[[{]/);
  if (start === -1) throw new Error("No JSON found in AI response");
  const openChar = s[start];
  const closeChar = openChar === "[" ? "]" : "}";
  const end = s.lastIndexOf(closeChar);
  if (end === -1) throw new Error("Truncated JSON");
  s = s.substring(start, end + 1);
  try {
    return JSON.parse(s);
  } catch {
    // eslint-disable-next-line no-control-regex
    return JSON.parse(s.replace(/,\s*}/g, "}").replace(/,\s*]/g, "]").replace(/[\x00-\x1F\x7F]/g, " "));
  }
}

async function assembleCorpus(
  supabase: import("@supabase/supabase-js").SupabaseClient,
  userId: string,
  documentIds: string[] | undefined,
  folderId: string | null | undefined,
  maxChars = 22000,
): Promise<{ text: string; titles: string[]; docIds: string[] }> {
  let ids = documentIds ?? [];
  if ((!ids || ids.length === 0) && folderId) {
    const { data } = await supabase
      .from("documents")
      .select("id")
      .eq("folder_id", folderId)
      .eq("is_trashed", false)
      .eq("user_id", userId);
    ids = (data ?? []).map((d) => d.id);
  }
  if (!ids || ids.length === 0) throw new Error("Select at least one document or a folder.");
  const { data: titleRows } = await supabase.from("documents").select("id, title").in("id", ids);
  const titles = (titleRows ?? []).map((t) => t.title);
  const { data: chunks, error } = await supabase
    .from("document_chunks")
    .select("content, page_number, document_id, chunk_index")
    .in("document_id", ids)
    .order("document_id", { ascending: true })
    .order("chunk_index", { ascending: true })
    .limit(120);
  if (error) throw new Error(error.message);
  if (!chunks || chunks.length === 0)
    throw new Error('Selected documents aren\'t indexed yet. Open Library → ⋯ → "Reindex for AI".');
  let text = "";
  for (const c of chunks) {
    const piece = `\n\n[p.${c.page_number ?? "?"}]\n${c.content}`;
    if (text.length + piece.length > maxChars) break;
    text += piece;
  }
  return { text, titles, docIds: ids };
}

// ---------- CRUD ----------

export const listExamAnalyses = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("exam_analyses")
      .select("id, title, updated_at, document_ids")
      .order("updated_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

const IdInput = z.object({ id: z.string().uuid() });

export const getExamAnalysis = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => IdInput.parse(v))
  .handler(async ({ data, context }) => {
    const { data: row, error } = await context.supabase
      .from("exam_analyses")
      .select("id, title, analysis, predicted_questions, document_ids, updated_at")
      .eq("id", data.id)
      .single();
    if (error || !row) throw new Error(error?.message || "Not found");
    return row;
  });

export const deleteExamAnalysis = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => IdInput.parse(v))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("exam_analyses").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ---------- Generation ----------

const CreateInput = z.object({
  title: z.string().min(1).max(160).optional(),
  folderId: z.string().uuid().nullable().optional(),
  documentIds: z.array(z.string().uuid()).optional(),
  predictCount: z.number().int().min(3).max(20).default(8),
});

export type ExamTopic = { name: string; weight: number; difficulty: "easy" | "medium" | "hard"; mentions: number };
export type ExamAnalysisJson = {
  summary: string;
  examStyle: string;
  topics: ExamTopic[];
  hardestTopics: string[];
  studyPlan: string[];
};
export type PredictedQuestion = {
  question: string;
  topic: string;
  difficulty: "easy" | "medium" | "hard";
  marks?: number;
  rationale?: string;
};

export const createExamAnalysis = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => CreateInput.parse(v))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { createLovableAiGatewayProvider } = await import("./ai-gateway.server");
    const { generateText } = await import("ai");

    const { text, titles, docIds } = await assembleCorpus(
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
        'You analyze past exam papers. Respond ONLY with JSON matching {"summary":string,"examStyle":string,"topics":[{"name":string,"weight":number,"difficulty":"easy"|"medium"|"hard","mentions":number}],"hardestTopics":[string],"studyPlan":[string],"predicted":[{"question":string,"topic":string,"difficulty":"easy"|"medium"|"hard","marks":number,"rationale":string}]}. Weights sum to ~100. No markdown, no prose outside JSON.',
      prompt: `Analyze these past exam papers. Identify recurring topics with weightage (% of paper), typical difficulty, and question style. Then predict ${data.predictCount} likely questions for the next exam, grounded in the observed patterns.\n\nPAPERS:\n${text}`,
    });

    const parsed = extractJson(raw) as {
      summary?: string;
      examStyle?: string;
      topics?: unknown[];
      hardestTopics?: unknown[];
      studyPlan?: unknown[];
      predicted?: unknown[];
    };

    const topics = (parsed.topics ?? []).filter(
      (t): t is ExamTopic =>
        !!t &&
        typeof (t as ExamTopic).name === "string" &&
        typeof (t as ExamTopic).weight === "number" &&
        ["easy", "medium", "hard"].includes((t as ExamTopic).difficulty),
    ).map((t) => ({
      name: t.name.slice(0, 120),
      weight: Math.max(0, Math.min(100, Number(t.weight))),
      difficulty: t.difficulty,
      mentions: Number(t.mentions) || 1,
    }));

    const predicted = (parsed.predicted ?? []).filter(
      (q): q is PredictedQuestion =>
        !!q &&
        typeof (q as PredictedQuestion).question === "string" &&
        typeof (q as PredictedQuestion).topic === "string" &&
        ["easy", "medium", "hard"].includes((q as PredictedQuestion).difficulty),
    );

    if (topics.length === 0 && predicted.length === 0)
      throw new Error("AI didn't return usable exam analysis. Try with more papers.");

    const analysis: ExamAnalysisJson = {
      summary: String(parsed.summary ?? ""),
      examStyle: String(parsed.examStyle ?? ""),
      topics,
      hardestTopics: (parsed.hardestTopics ?? []).filter((x): x is string => typeof x === "string"),
      studyPlan: (parsed.studyPlan ?? []).filter((x): x is string => typeof x === "string"),
    };

    const title = data.title || `${titles[0] ?? "Exam"}${titles.length > 1 ? ` +${titles.length - 1}` : ""} analysis`;
    const { data: row, error } = await supabase
      .from("exam_analyses")
      .insert({
        user_id: userId,
        title,
        document_ids: docIds,
        folder_id: data.folderId ?? null,
        analysis: analysis as unknown as import("@/integrations/supabase/types").Json,
        predicted_questions: predicted as unknown as import("@/integrations/supabase/types").Json,
      })
      .select("id")
      .single();
    if (error || !row) throw new Error(error?.message || "Failed to save analysis");
    return { id: row.id };
  });

// ---------- Mock exam (from predicted questions) ----------

const MockInput = z.object({
  analysisId: z.string().uuid(),
  count: z.number().int().min(3).max(25).optional(),
});

export const createMockExamFromAnalysis = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => MockInput.parse(v))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: row, error } = await supabase
      .from("exam_analyses")
      .select("title, predicted_questions, document_ids, folder_id")
      .eq("id", data.analysisId)
      .single();
    if (error || !row) throw new Error(error?.message || "Analysis not found");
    const predicted = (row.predicted_questions ?? []) as PredictedQuestion[];
    if (predicted.length === 0) throw new Error("This analysis has no predicted questions.");

    const target = Math.min(data.count ?? predicted.length, predicted.length);
    const picks = predicted.slice(0, target);

    const { createLovableAiGatewayProvider } = await import("./ai-gateway.server");
    const { generateText } = await import("ai");

    // Ground with source material where possible
    let material = "";
    try {
      const { text } = await assembleCorpus(
        supabase,
        userId,
        row.document_ids ?? [],
        row.folder_id ?? null,
        12000,
      );
      material = text;
    } catch {
      material = "";
    }

    const key = process.env.LOVABLE_API_KEY;
    if (!key) throw new Error("Missing LOVABLE_API_KEY");
    const gateway = createLovableAiGatewayProvider(key);

    const prompt = `Convert each of these predicted exam questions into a 4-option multiple-choice question with exactly one correct answer and a brief explanation. Keep the original question wording where possible; if the question is open-ended, rephrase minimally so it has a single best answer. Base answers on the material when available.\n\nPREDICTED QUESTIONS (JSON):\n${JSON.stringify(picks)}\n\nMATERIAL:\n${material || "(no material provided — use general knowledge consistent with the topics)"}\n`;

    const { text: raw } = await generateText({
      model: gateway("google/gemini-3-flash-preview"),
      system:
        'You author exam-quality multiple-choice questions. Respond ONLY with JSON matching {"questions":[{"question":string,"options":[string,string,string,string],"correctIndex":0|1|2|3,"explanation":string}]}. Exactly 4 options per question. No prose, no markdown fences.',
      prompt,
    });

    const parsed = extractJson(raw) as { questions?: Array<Record<string, unknown>> };
    const valid = (parsed.questions ?? []).filter(
      (q) =>
        q &&
        typeof q.question === "string" &&
        Array.isArray(q.options) &&
        (q.options as unknown[]).length === 4 &&
        (q.options as unknown[]).every((o) => typeof o === "string" && (o as string).trim().length > 0) &&
        Number.isInteger(q.correctIndex) &&
        (q.correctIndex as number) >= 0 &&
        (q.correctIndex as number) <= 3 &&
        typeof q.explanation === "string",
    ) as unknown as Array<{ question: string; options: string[]; correctIndex: number; explanation: string }>;
    if (valid.length === 0) throw new Error("AI didn't return usable mock questions.");

    const title = `Mock exam · ${row.title}`;
    const { data: quiz, error: qErr } = await supabase
      .from("quizzes")
      .insert({
        user_id: userId,
        title,
        document_id: (row.document_ids ?? [])[0] ?? null,
        questions: valid as unknown as import("@/integrations/supabase/types").Json,
      })
      .select("id")
      .single();
    if (qErr || !quiz) throw new Error(qErr?.message || "Failed to create mock quiz");
    return { quizId: quiz.id, count: valid.length };
  });