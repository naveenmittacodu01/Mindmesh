import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import {
  FlaskConical,
  Plus,
  Trash2,
  Sparkles,
  ChevronLeft,
  FileDown,
  Copy,
  BookOpen,
  Link as LinkIcon,
} from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StudySelector, type StudyScope } from "@/components/study-selector";
import { toast } from "sonner";
import {
  addManualSource,
  addSourcesFromDocuments,
  createProject,
  deleteProject,
  exportBibtex,
  getProject,
  listProjects,
  removeSource,
  synthesize,
} from "@/lib/research.functions";

export const Route = createFileRoute("/_authenticated/research")({
  head: () => ({ meta: [{ title: "Research — MindMesh" }] }),
  component: ResearchPage,
});

function ResearchPage() {
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <AppShell>
      <div className="mx-auto max-w-6xl px-4 py-6 md:px-8">
        {openId ? (
          <ProjectDetail id={openId} onBack={() => setOpenId(null)} />
        ) : (
          <ProjectList onOpen={setOpenId} />
        )}
      </div>
    </AppShell>
  );
}

function ProjectList({ onOpen }: { onOpen: (id: string) => void }) {
  const qc = useQueryClient();
  const list = useServerFn(listProjects);
  const create = useServerFn(createProject);
  const remove = useServerFn(deleteProject);
  const q = useQuery({ queryKey: ["research-projects"], queryFn: () => list() });

  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [question, setQuestion] = useState("");

  const createM = useMutation({
    mutationFn: () => create({ data: { title: title.trim(), question: question.trim() || undefined } }),
    onSuccess: ({ id }) => {
      setOpen(false);
      setTitle("");
      setQuestion("");
      qc.invalidateQueries({ queryKey: ["research-projects"] });
      onOpen(id);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const removeM = useMutation({
    mutationFn: (id: string) => remove({ data: { id } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["research-projects"] }),
  });

  const projects = q.data ?? [];

  return (
    <>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Papers</div>
          <h1 className="font-display text-3xl">Research Assistant</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Group papers into projects, synthesize across them, and export citations.
          </p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button variant="brand">
              <Plus className="mr-1.5 h-4 w-4" /> New project
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>New research project</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label>Title</Label>
                <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Transformer scaling laws" autoFocus />
              </div>
              <div className="space-y-1.5">
                <Label>Research question (optional)</Label>
                <Textarea
                  rows={3}
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="How does model size affect emergent capabilities?"
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
              <Button variant="brand" onClick={() => createM.mutate()} disabled={!title.trim() || createM.isPending}>
                Create
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </header>

      {projects.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border/60 p-10 text-center">
          <FlaskConical className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
          <h2 className="font-display text-lg">No projects yet</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Create a project, then add papers from your Library or paste metadata manually.
          </p>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {projects.map((p) => (
            <div key={p.id} className="group relative rounded-2xl border border-border/60 bg-surface/30 p-5">
              <button className="block w-full text-left" onClick={() => onOpen(p.id)}>
                <h3 className="font-display text-lg leading-tight">{p.title}</h3>
                {p.question && (
                  <p className="mt-2 line-clamp-3 text-sm text-muted-foreground">{p.question}</p>
                )}
                <p className="mt-4 text-[11px] uppercase tracking-wider text-muted-foreground">
                  Updated {new Date(p.updated_at).toLocaleDateString()}
                </p>
              </button>
              <button
                onClick={() => removeM.mutate(p.id)}
                className="absolute right-3 top-3 rounded p-1 text-muted-foreground opacity-0 transition hover:text-destructive group-hover:opacity-100"
                title="Delete project"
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

function ProjectDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const qc = useQueryClient();
  const get = useServerFn(getProject);
  const addFromDocs = useServerFn(addSourcesFromDocuments);
  const addManual = useServerFn(addManualSource);
  const removeSrc = useServerFn(removeSource);
  const synth = useServerFn(synthesize);
  const bib = useServerFn(exportBibtex);

  const q = useQuery({ queryKey: ["research-project", id], queryFn: () => get({ data: { id } }) });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["research-project", id] });
    qc.invalidateQueries({ queryKey: ["research-projects"] });
  };

  const [scope, setScope] = useState<StudyScope>({ folderId: null, documentIds: [] });
  const addFromDocsM = useMutation({
    mutationFn: () => addFromDocs({ data: { projectId: id, documentIds: scope.documentIds } }),
    onSuccess: (r) => {
      toast.success(`Added ${r.added} source${r.added === 1 ? "" : "s"}`);
      setScope({ folderId: scope.folderId, documentIds: [] });
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const [manual, setManual] = useState({ title: "", authors: "", year: "", url: "", doi: "", notes: "" });
  const addManualM = useMutation({
    mutationFn: () =>
      addManual({
        data: {
          projectId: id,
          title: manual.title.trim(),
          authors: manual.authors.trim() || undefined,
          year: manual.year ? parseInt(manual.year, 10) : undefined,
          url: manual.url.trim() || undefined,
          doi: manual.doi.trim() || undefined,
          notes: manual.notes.trim() || undefined,
        },
      }),
    onSuccess: () => {
      toast.success("Source added");
      setManual({ title: "", authors: "", year: "", url: "", doi: "", notes: "" });
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const removeM = useMutation({
    mutationFn: (sid: string) => removeSrc({ data: { id: sid } }),
    onSuccess: invalidate,
  });

  const [mode, setMode] = useState<"summary" | "compare" | "gaps">("summary");
  const synthM = useMutation({
    mutationFn: () => synth({ data: { projectId: id, mode } }),
    onSuccess: () => invalidate(),
    onError: (e: Error) => toast.error(e.message),
  });

  const bibM = useMutation({
    mutationFn: () => bib({ data: { id } }),
    onSuccess: (r) => {
      if (!r.bib) return toast.error("No sources to export");
      const blob = new Blob([r.bib], { type: "application/x-bibtex" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${q.data?.project.title ?? "research"}.bib`;
      a.click();
      URL.revokeObjectURL(url);
    },
  });

  if (q.isLoading) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (!q.data) return null;
  const { project, sources } = q.data;

  return (
    <>
      <button onClick={onBack} className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="h-4 w-4" /> All projects
      </button>
      <header className="mb-6">
        <h1 className="font-display text-3xl">{project.title}</h1>
        {project.question && <p className="mt-2 text-sm text-muted-foreground">{project.question}</p>}
      </header>

      <Tabs defaultValue="sources">
        <TabsList>
          <TabsTrigger value="sources">Sources ({sources.length})</TabsTrigger>
          <TabsTrigger value="synthesis">Synthesis</TabsTrigger>
          <TabsTrigger value="export">Export</TabsTrigger>
        </TabsList>

        <TabsContent value="sources" className="mt-4">
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,360px)]">
            <section className="rounded-2xl border border-border/60 bg-surface/30 p-4">
              <h2 className="mb-3 font-display text-lg">Sources</h2>
              {sources.length === 0 ? (
                <p className="text-sm text-muted-foreground">No sources yet.</p>
              ) : (
                <ol className="space-y-2">
                  {sources.map((s, i) => (
                    <li key={s.id} className="group flex items-start gap-3 rounded-lg border border-border/60 p-3">
                      <span className="mt-0.5 text-xs font-mono text-muted-foreground">[S{i + 1}]</span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium">{s.title}</div>
                        <div className="text-xs text-muted-foreground">
                          {s.authors ?? "—"} {s.year ? `· ${s.year}` : ""} {s.document_id ? "· from Library" : ""}
                        </div>
                        {s.url && (
                          <a href={s.url} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs text-brand hover:underline">
                            <LinkIcon className="h-3 w-3" /> Link
                          </a>
                        )}
                      </div>
                      <button
                        onClick={() => removeM.mutate(s.id)}
                        className="rounded p-1 text-muted-foreground opacity-0 transition hover:text-destructive group-hover:opacity-100"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </li>
                  ))}
                </ol>
              )}
            </section>

            <aside className="space-y-4">
              <div className="rounded-2xl border border-border/60 bg-surface/30 p-4">
                <div className="mb-2 flex items-center gap-2 text-sm font-medium">
                  <BookOpen className="h-4 w-4 text-brand" /> Add from Library
                </div>
                <StudySelector value={scope} onChange={setScope} compact />
                <Button
                  variant="brand"
                  className="mt-3 w-full"
                  disabled={scope.documentIds.length === 0 || addFromDocsM.isPending}
                  onClick={() => addFromDocsM.mutate()}
                >
                  Add {scope.documentIds.length || ""} source{scope.documentIds.length === 1 ? "" : "s"}
                </Button>
              </div>

              <div className="rounded-2xl border border-border/60 bg-surface/30 p-4">
                <div className="mb-2 text-sm font-medium">Add manually</div>
                <div className="space-y-2">
                  <Input placeholder="Title" value={manual.title} onChange={(e) => setManual({ ...manual, title: e.target.value })} />
                  <Input placeholder="Authors" value={manual.authors} onChange={(e) => setManual({ ...manual, authors: e.target.value })} />
                  <div className="grid grid-cols-2 gap-2">
                    <Input placeholder="Year" type="number" value={manual.year} onChange={(e) => setManual({ ...manual, year: e.target.value })} />
                    <Input placeholder="DOI" value={manual.doi} onChange={(e) => setManual({ ...manual, doi: e.target.value })} />
                  </div>
                  <Input placeholder="URL" value={manual.url} onChange={(e) => setManual({ ...manual, url: e.target.value })} />
                </div>
                <Button
                  variant="outline"
                  className="mt-3 w-full"
                  disabled={!manual.title.trim() || addManualM.isPending}
                  onClick={() => addManualM.mutate()}
                >
                  Add source
                </Button>
              </div>
            </aside>
          </div>
        </TabsContent>

        <TabsContent value="synthesis" className="mt-4">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            {(["summary", "compare", "gaps"] as const).map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className={`rounded-full border px-3 py-1 text-xs capitalize transition ${
                  mode === m ? "border-brand bg-brand/10 text-brand" : "border-border text-muted-foreground hover:text-foreground"
                }`}
              >
                {m === "gaps" ? "Research gaps" : m}
              </button>
            ))}
            <Button
              variant="brand"
              size="sm"
              onClick={() => synthM.mutate()}
              disabled={sources.length === 0 || synthM.isPending}
              className="ml-auto"
            >
              <Sparkles className="mr-1.5 h-4 w-4" />
              {synthM.isPending ? "Synthesizing…" : "Generate"}
            </Button>
          </div>
          <article className="prose prose-invert max-w-none rounded-2xl border border-border/60 bg-surface/30 p-6">
            {project.synthesis ? (
              <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-foreground">
                {project.synthesis}
              </pre>
            ) : (
              <p className="text-sm text-muted-foreground">
                No synthesis yet. Pick a mode and click Generate. AI uses your indexed sources and cites them inline as [S1], [S2], …
              </p>
            )}
          </article>
        </TabsContent>

        <TabsContent value="export" className="mt-4">
          <div className="rounded-2xl border border-border/60 bg-surface/30 p-6">
            <h2 className="mb-2 font-display text-lg">Citations</h2>
            <p className="mb-4 text-sm text-muted-foreground">
              Export all {sources.length} source{sources.length === 1 ? "" : "s"} as a BibTeX file, or copy a plain-text list.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="brand" onClick={() => bibM.mutate()} disabled={sources.length === 0 || bibM.isPending}>
                <FileDown className="mr-1.5 h-4 w-4" /> Download .bib
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  const text = sources
                    .map((s, i) => `[${i + 1}] ${s.authors ?? "Unknown"} (${s.year ?? "n.d."}). ${s.title}.${s.url ? " " + s.url : ""}`)
                    .join("\n");
                  navigator.clipboard.writeText(text);
                  toast.success("Copied plain-text list");
                }}
                disabled={sources.length === 0}
              >
                <Copy className="mr-1.5 h-4 w-4" /> Copy plain list
              </Button>
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </>
  );
}
