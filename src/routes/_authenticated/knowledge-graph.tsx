import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, Network, Plus, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { StudySelector, type StudyScope } from "@/components/study-selector";
import { createGraph, deleteGraph, getGraph, listGraphs, type GraphEdge, type GraphNode } from "@/lib/graph.functions";

export const Route = createFileRoute("/_authenticated/knowledge-graph")({
  head: () => ({ meta: [{ title: "Knowledge Graph — MindMesh" }] }),
  component: KnowledgeGraphPage,
});

function KnowledgeGraphPage() {
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <AppShell>
      <div className="mx-auto max-w-6xl px-4 py-6 md:px-8">
        {openId ? (
          <GraphDetail id={openId} onBack={() => setOpenId(null)} />
        ) : (
          <GraphList onOpen={setOpenId} />
        )}
      </div>
    </AppShell>
  );
}

function GraphList({ onOpen }: { onOpen: (id: string) => void }) {
  const qc = useQueryClient();
  const list = useServerFn(listGraphs);
  const create = useServerFn(createGraph);
  const remove = useServerFn(deleteGraph);
  const q = useQuery({ queryKey: ["knowledge-graphs"], queryFn: () => list() });

  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [scope, setScope] = useState<StudyScope>({ folderId: null, documentIds: [] });
  const [maxNodes, setMaxNodes] = useState(30);

  const createM = useMutation({
    mutationFn: () =>
      create({
        data: {
          name: name.trim() || undefined,
          folderId: scope.folderId,
          documentIds: scope.documentIds,
          maxNodes,
        },
      }),
    onSuccess: ({ id, nodes, edges }) => {
      toast.success(`Graph built · ${nodes} nodes, ${edges} links`);
      setOpen(false);
      setName("");
      setScope({ folderId: null, documentIds: [] });
      qc.invalidateQueries({ queryKey: ["knowledge-graphs"] });
      onOpen(id);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const removeM = useMutation({
    mutationFn: (id: string) => remove({ data: { id } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["knowledge-graphs"] }),
  });

  const items = q.data ?? [];
  const canSubmit = scope.documentIds.length > 0 || !!scope.folderId;

  return (
    <>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-1 text-[11px] font-medium uppercase tracking-wider text-brand">Connections</div>
          <h1 className="flex items-center gap-3 font-display text-3xl">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-brand/10 text-brand">
              <Network className="h-5 w-5" />
            </span>
            Knowledge Graph
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            AI extracts key concepts and relations across your documents into an explorable map.
          </p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button variant="brand">
              <Plus className="mr-1.5 h-4 w-4" /> New graph
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>Build a knowledge graph</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label>Name (optional)</Label>
                <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Organic Chemistry — Unit 3" />
              </div>
              <StudySelector value={scope} onChange={setScope} />
              <div className="space-y-1.5">
                <Label>Max concepts</Label>
                <Input
                  type="number"
                  min={10}
                  max={60}
                  value={maxNodes}
                  onChange={(e) => setMaxNodes(Math.max(10, Math.min(60, Number(e.target.value) || 30)))}
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
              <Button variant="brand" disabled={!canSubmit || createM.isPending} onClick={() => createM.mutate()}>
                <Sparkles className="mr-1.5 h-4 w-4" />
                {createM.isPending ? "Extracting…" : "Build graph"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </header>

      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border/60 p-10 text-center">
          <Network className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
          <h2 className="font-display text-lg">No graphs yet</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Pick a folder or a set of documents and let MindMesh map the concepts inside.
          </p>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {items.map((g) => (
            <div key={g.id} className="group relative rounded-2xl border border-border/60 bg-surface/30 p-5">
              <button className="block w-full text-left" onClick={() => onOpen(g.id)}>
                <h3 className="font-display text-lg leading-tight">{g.name}</h3>
                <p className="mt-2 text-xs text-muted-foreground">
                  {g.node_count} nodes · {g.edge_count} links · {new Date(g.updated_at).toLocaleDateString()}
                </p>
              </button>
              <button
                onClick={() => removeM.mutate(g.id)}
                className="absolute right-3 top-3 rounded p-1 text-muted-foreground opacity-0 transition hover:text-destructive group-hover:opacity-100"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function GraphDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const get = useServerFn(getGraph);
  const q = useQuery({ queryKey: ["knowledge-graph", id], queryFn: () => get({ data: { id } }) });
  if (q.isLoading) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (!q.data) return null;

  return (
    <>
      <button onClick={onBack} className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="h-4 w-4" /> All graphs
      </button>
      <header className="mb-6">
        <h1 className="font-display text-3xl">{q.data.name}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {q.data.nodes.length} concepts · {q.data.edges.length} relations
        </p>
      </header>
      <GraphCanvas nodes={q.data.nodes} edges={q.data.edges} />
    </>
  );
}

// ---------- Force-directed layout (SVG) ----------

type Pos = { x: number; y: number; vx: number; vy: number };

function GraphCanvas({ nodes, edges }: { nodes: GraphNode[]; edges: GraphEdge[] }) {
  const W = 900;
  const H = 560;
  const [positions, setPositions] = useState<Record<string, Pos>>({});
  const [hover, setHover] = useState<string | null>(null);
  const rafRef = useRef<number | null>(null);

  // color per group
  const groupColors = useMemo(() => {
    const palette = ["#f6a26b", "#e5806d", "#c58bf2", "#5fb8f5", "#7bd88f", "#f2c85b", "#f28fb4"];
    const groups = Array.from(new Set(nodes.map((n) => n.group ?? "default")));
    const map: Record<string, string> = {};
    groups.forEach((g, i) => (map[g] = palette[i % palette.length]));
    return map;
  }, [nodes]);

  useEffect(() => {
    // seed positions on a circle
    const init: Record<string, Pos> = {};
    const R = Math.min(W, H) * 0.35;
    nodes.forEach((n, i) => {
      const a = (i / Math.max(1, nodes.length)) * Math.PI * 2;
      init[n.id] = { x: W / 2 + Math.cos(a) * R, y: H / 2 + Math.sin(a) * R, vx: 0, vy: 0 };
    });
    setPositions(init);

    let ticks = 0;
    const maxTicks = 260;
    const step = () => {
      ticks++;
      setPositions((prev) => {
        const next: Record<string, Pos> = {};
        for (const n of nodes) next[n.id] = { ...(prev[n.id] ?? init[n.id]) };
        // repulsion
        const k = 4500;
        for (let i = 0; i < nodes.length; i++) {
          for (let j = i + 1; j < nodes.length; j++) {
            const a = next[nodes[i].id];
            const b = next[nodes[j].id];
            const dx = a.x - b.x;
            const dy = a.y - b.y;
            const d2 = Math.max(50, dx * dx + dy * dy);
            const f = k / d2;
            const dist = Math.sqrt(d2);
            const fx = (dx / dist) * f;
            const fy = (dy / dist) * f;
            a.vx += fx;
            a.vy += fy;
            b.vx -= fx;
            b.vy -= fy;
          }
        }
        // springs
        const spring = 0.02;
        const restLen = 90;
        for (const e of edges) {
          const a = next[e.source];
          const b = next[e.target];
          if (!a || !b) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.max(1, Math.sqrt(dx * dx + dy * dy));
          const f = (dist - restLen) * spring;
          const fx = (dx / dist) * f;
          const fy = (dy / dist) * f;
          a.vx += fx;
          a.vy += fy;
          b.vx -= fx;
          b.vy -= fy;
        }
        // center gravity + integrate
        const damping = 0.82;
        for (const n of nodes) {
          const p = next[n.id];
          p.vx += (W / 2 - p.x) * 0.002;
          p.vy += (H / 2 - p.y) * 0.002;
          p.vx *= damping;
          p.vy *= damping;
          p.x = Math.max(30, Math.min(W - 30, p.x + p.vx));
          p.y = Math.max(30, Math.min(H - 30, p.y + p.vy));
        }
        return next;
      });
      if (ticks < maxTicks) rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [nodes, edges]);

  const maxWeight = Math.max(...nodes.map((n) => n.weight ?? 0), 1);
  const nodeR = (n: GraphNode) => 8 + ((n.weight ?? 0) / maxWeight) * 14;

  return (
    <div className="rounded-2xl border border-border/60 bg-surface/30 p-2">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-[560px] w-full"
        onMouseLeave={() => setHover(null)}
      >
        <defs>
          <radialGradient id="bg-glow" cx="50%" cy="50%" r="60%">
            <stop offset="0%" stopColor="hsl(20 80% 60% / 0.06)" />
            <stop offset="100%" stopColor="transparent" />
          </radialGradient>
        </defs>
        <rect width={W} height={H} fill="url(#bg-glow)" />
        {edges.map((e, i) => {
          const a = positions[e.source];
          const b = positions[e.target];
          if (!a || !b) return null;
          const dim = hover && hover !== e.source && hover !== e.target;
          return (
            <line
              key={i}
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke="currentColor"
              className={dim ? "text-border/30" : "text-border/70"}
              strokeWidth={1}
            />
          );
        })}
        {nodes.map((n) => {
          const p = positions[n.id];
          if (!p) return null;
          const color = groupColors[n.group ?? "default"];
          const isHover = hover === n.id;
          const r = nodeR(n);
          return (
            <g
              key={n.id}
              transform={`translate(${p.x}, ${p.y})`}
              onMouseEnter={() => setHover(n.id)}
              className="cursor-pointer"
            >
              <circle r={r + 4} fill={color} opacity={isHover ? 0.25 : 0} />
              <circle r={r} fill={color} stroke="hsl(0 0% 0% / 0.5)" strokeWidth={1} />
              <text
                y={r + 12}
                textAnchor="middle"
                className={`fill-foreground text-[10px] ${isHover ? "font-semibold" : ""}`}
                style={{ pointerEvents: "none" }}
              >
                {n.label.length > 22 ? n.label.slice(0, 20) + "…" : n.label}
              </text>
            </g>
          );
        })}
      </svg>
      <div className="flex flex-wrap gap-3 border-t border-border/60 p-3 text-xs">
        {Object.entries(groupColors).map(([g, c]) => (
          <span key={g} className="inline-flex items-center gap-1.5 text-muted-foreground">
            <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: c }} /> {g}
          </span>
        ))}
      </div>
    </div>
  );
}
