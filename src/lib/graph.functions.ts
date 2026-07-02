import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

function extractJson(raw: string): unknown {
  let s = raw.replace(/```json\s*/gi, "").replace(/```\s*/g, "").trim();
  const start = s.search(/[[{]/);
  if (start === -1) throw new Error("No JSON found");
  const openChar = s[start];
  const closeChar = openChar === "[" ? "]" : "}";
  const end = s.lastIndexOf(closeChar);
  s = s.substring(start, end + 1);
  try {
    return JSON.parse(s);
  } catch {
    // eslint-disable-next-line no-control-regex
    return JSON.parse(s.replace(/,\s*}/g, "}").replace(/,\s*]/g, "]").replace(/[\x00-\x1F\x7F]/g, " "));
  }
}

export type GraphNode = { id: string; label: string; group?: string; weight?: number };
export type GraphEdge = { source: string; target: string; label?: string };

export const listGraphs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("knowledge_graphs")
      .select("id, name, updated_at, document_ids, nodes, edges")
      .order("updated_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []).map((g) => ({
      id: g.id,
      name: g.name,
      updated_at: g.updated_at,
      node_count: Array.isArray(g.nodes) ? (g.nodes as unknown[]).length : 0,
      edge_count: Array.isArray(g.edges) ? (g.edges as unknown[]).length : 0,
    }));
  });

const IdInput = z.object({ id: z.string().uuid() });

export const getGraph = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => IdInput.parse(v))
  .handler(async ({ data, context }) => {
    const { data: row, error } = await context.supabase
      .from("knowledge_graphs")
      .select("id, name, nodes, edges, updated_at")
      .eq("id", data.id)
      .single();
    if (error || !row) throw new Error(error?.message || "Not found");
    return {
      id: row.id,
      name: row.name,
      updated_at: row.updated_at,
      nodes: (row.nodes ?? []) as unknown as GraphNode[],
      edges: (row.edges ?? []) as unknown as GraphEdge[],
    };
  });

export const deleteGraph = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => IdInput.parse(v))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("knowledge_graphs").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

const CreateInput = z.object({
  name: z.string().min(1).max(140).optional(),
  folderId: z.string().uuid().nullable().optional(),
  documentIds: z.array(z.string().uuid()).optional(),
  maxNodes: z.number().int().min(10).max(60).default(30),
});

function slug(s: string) {
  return s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 48);
}

export const createGraph = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => CreateInput.parse(v))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    let ids = data.documentIds ?? [];
    if (ids.length === 0 && data.folderId) {
      const { data: rows } = await supabase
        .from("documents")
        .select("id")
        .eq("folder_id", data.folderId)
        .eq("is_trashed", false)
        .eq("user_id", userId);
      ids = (rows ?? []).map((d) => d.id);
    }
    if (ids.length === 0) throw new Error("Select at least one document or a folder.");

    const { data: docs } = await supabase.from("documents").select("id, title").in("id", ids);
    const titles = (docs ?? []).map((d) => d.title);

    const { data: chunks, error } = await supabase
      .from("document_chunks")
      .select("content, document_id, chunk_index")
      .in("document_id", ids)
      .order("document_id", { ascending: true })
      .order("chunk_index", { ascending: true })
      .limit(120);
    if (error) throw new Error(error.message);
    if (!chunks || chunks.length === 0)
      throw new Error('Selected documents aren\'t indexed yet. Open Library → ⋯ → "Reindex for AI".');

    let corpus = "";
    const cap = 22000;
    for (const c of chunks) {
      const piece = `\n\n[${c.document_id.slice(0, 6)}]\n${c.content}`;
      if (corpus.length + piece.length > cap) break;
      corpus += piece;
    }

    const { createLovableAiGatewayProvider } = await import("./ai-gateway.server");
    const { generateText } = await import("ai");
    const key = process.env.LOVABLE_API_KEY;
    if (!key) throw new Error("Missing LOVABLE_API_KEY");
    const gateway = createLovableAiGatewayProvider(key);

    const { text: raw } = await generateText({
      model: gateway("google/gemini-3-flash-preview"),
      system:
        'You extract a concept knowledge graph from study material. Respond ONLY with JSON matching {"nodes":[{"id":string,"label":string,"group":string}],"edges":[{"source":string,"target":string,"label":string}]}. Node ids MUST be kebab-case slugs. Edges MUST reference existing node ids. Prefer central concepts, definitions, theorems, formulas, cause/effect, part-of relations. No markdown.',
      prompt: `Extract up to ${data.maxNodes} of the most important concepts and the relations between them. Group nodes by theme. Keep labels short (1–5 words).\n\nMATERIAL:\n${corpus}`,
    });

    const parsed = extractJson(raw) as { nodes?: unknown[]; edges?: unknown[] };
    const rawNodes = (parsed.nodes ?? []).filter(
      (n): n is GraphNode =>
        !!n && typeof (n as GraphNode).id === "string" && typeof (n as GraphNode).label === "string",
    );
    // dedupe + slugify ids
    const idMap = new Map<string, string>();
    const nodes: GraphNode[] = [];
    for (const n of rawNodes) {
      const id = slug(n.id) || slug(n.label);
      if (!id || idMap.has(id)) continue;
      idMap.set(id, id);
      nodes.push({ id, label: n.label.slice(0, 80), group: n.group ? String(n.group).slice(0, 40) : undefined });
      if (nodes.length >= data.maxNodes) break;
    }
    const nodeIds = new Set(nodes.map((n) => n.id));
    const edges = (parsed.edges ?? [])
      .filter((e): e is GraphEdge => !!e && typeof (e as GraphEdge).source === "string" && typeof (e as GraphEdge).target === "string")
      .map((e) => ({ source: slug(e.source), target: slug(e.target), label: e.label ? String(e.label).slice(0, 60) : undefined }))
      .filter((e) => e.source !== e.target && nodeIds.has(e.source) && nodeIds.has(e.target));

    if (nodes.length === 0) throw new Error("AI didn't return usable concepts. Try again or add more material.");

    // weight by degree
    const deg = new Map<string, number>();
    for (const e of edges) {
      deg.set(e.source, (deg.get(e.source) ?? 0) + 1);
      deg.set(e.target, (deg.get(e.target) ?? 0) + 1);
    }
    for (const n of nodes) n.weight = deg.get(n.id) ?? 0;

    const name = data.name || `${titles[0] ?? "Graph"}${titles.length > 1 ? ` +${titles.length - 1}` : ""}`;
    const { data: row, error: insErr } = await supabase
      .from("knowledge_graphs")
      .insert({
        user_id: userId,
        name,
        folder_id: data.folderId ?? null,
        document_ids: ids,
        nodes: nodes as unknown as import("@/integrations/supabase/types").Json,
        edges: edges as unknown as import("@/integrations/supabase/types").Json,
      })
      .select("id")
      .single();
    if (insErr || !row) throw new Error(insErr?.message || "Failed to save graph");
    return { id: row.id, nodes: nodes.length, edges: edges.length };
  });