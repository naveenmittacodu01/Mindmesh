import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { TablesInsert } from "@/integrations/supabase/types";

const RangeInput = z.object({
  from: z.string(),
  to: z.string(),
});

export const listTasks = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => RangeInput.parse(v))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { data: tasks, error } = await supabase
      .from("planner_tasks")
      .select("id, title, notes, kind, due_at, duration_min, status, deck_id, quiz_id, document_id, folder_id, subject_id")
      .gte("due_at", data.from)
      .lte("due_at", data.to)
      .order("due_at", { ascending: true });
    if (error) throw new Error(error.message);
    return tasks ?? [];
  });

export const dueReviewSummary = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const nowIso = new Date().toISOString();
    const { data: dueCards } = await supabase
      .from("flashcards")
      .select("deck_id")
      .eq("user_id", userId)
      .lte("next_review_at", nowIso);
    const perDeck = new Map<string, number>();
    for (const c of dueCards ?? []) perDeck.set(c.deck_id, (perDeck.get(c.deck_id) ?? 0) + 1);
    if (perDeck.size === 0) return { total: 0, decks: [] as Array<{ id: string; name: string; due: number }> };
    const { data: decks } = await supabase
      .from("flashcard_decks")
      .select("id, name")
      .in("id", Array.from(perDeck.keys()));
    const total = Array.from(perDeck.values()).reduce((a, b) => a + b, 0);
    return {
      total,
      decks: (decks ?? []).map((d) => ({ id: d.id, name: d.name, due: perDeck.get(d.id) ?? 0 })),
    };
  });

const CreateTaskInput = z.object({
  title: z.string().min(1).max(200),
  notes: z.string().max(2000).optional(),
  kind: z.enum(["review", "quiz", "read", "custom"]).default("custom"),
  due_at: z.string(),
  duration_min: z.number().int().min(5).max(480).default(25),
  deck_id: z.string().uuid().optional().nullable(),
  quiz_id: z.string().uuid().optional().nullable(),
  document_id: z.string().uuid().optional().nullable(),
  folder_id: z.string().uuid().optional().nullable(),
});

export const createTask = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => CreateTaskInput.parse(v))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: row, error } = await supabase
      .from("planner_tasks")
      .insert({ ...data, user_id: userId })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: row.id };
  });

const UpdateTaskInput = z.object({
  id: z.string().uuid(),
  status: z.enum(["pending", "done", "skipped"]).optional(),
  due_at: z.string().optional(),
  title: z.string().min(1).max(200).optional(),
  duration_min: z.number().int().min(5).max(480).optional(),
});

export const updateTask = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => UpdateTaskInput.parse(v))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { id, ...patch } = data;
    const { error } = await supabase.from("planner_tasks").update(patch).eq("id", id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

const IdInput = z.object({ id: z.string().uuid() });

export const deleteTask = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => IdInput.parse(v))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { error } = await supabase.from("planner_tasks").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

const AutoInput = z.object({
  daysAhead: z.number().int().min(1).max(30).default(7),
  dailyCap: z.number().int().min(1).max(10).default(3),
  startHour: z.number().int().min(0).max(23).default(9),
});

export const autoScheduleReviews = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => AutoInput.parse(v))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const horizon = new Date(Date.now() + data.daysAhead * 24 * 3600 * 1000).toISOString();
    const { data: cards } = await supabase
      .from("flashcards")
      .select("deck_id, next_review_at")
      .eq("user_id", userId)
      .lte("next_review_at", horizon);
    if (!cards || cards.length === 0) return { created: 0 };

    const perDeck = new Map<string, number>();
    for (const c of cards) perDeck.set(c.deck_id, (perDeck.get(c.deck_id) ?? 0) + 1);

    const { data: decks } = await supabase
      .from("flashcard_decks")
      .select("id, name")
      .in("id", Array.from(perDeck.keys()));
    const deckName = new Map((decks ?? []).map((d) => [d.id, d.name]));

    // Round-robin decks across days.
    const deckIds = Array.from(perDeck.keys());
    const rows: TablesInsert<"planner_tasks">[] = [];
    let dayOffset = 0;
    let perDayCount = 0;
    for (let i = 0; i < deckIds.length; i++) {
      const id = deckIds[i];
      const due = new Date();
      due.setDate(due.getDate() + dayOffset);
      due.setHours(data.startHour, 0, 0, 0);
      rows.push({
        user_id: userId,
        title: `Review: ${deckName.get(id) ?? "Deck"} (${perDeck.get(id)} due)`,
        kind: "review",
        deck_id: id,
        due_at: due.toISOString(),
        duration_min: Math.min(60, 5 + (perDeck.get(id) ?? 0) * 2),
      });
      perDayCount += 1;
      if (perDayCount >= data.dailyCap) {
        perDayCount = 0;
        dayOffset += 1;
      }
    }
    const { error } = await supabase.from("planner_tasks").insert(rows);
    if (error) throw new Error(error.message);
    return { created: rows.length };
  });