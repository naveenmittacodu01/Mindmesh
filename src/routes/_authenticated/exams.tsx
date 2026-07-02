import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { ChevronLeft, Download, FileText, Plus, Sparkles, Target, Timer, Trash2 } from "lucide-react";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { StudySelector, type StudyScope } from "@/components/study-selector";
import {
  createExamAnalysis,
  createMockExamFromAnalysis,
  deleteExamAnalysis,
  getExamAnalysis,
  listExamAnalyses,
  type ExamAnalysisJson,
  type PredictedQuestion,
} from "@/lib/exams.functions";

export const Route = createFileRoute("/_authenticated/exams")({
  head: () => ({ meta: [{ title: "Exam Intelligence — MindMesh" }] }),
  component: ExamsPage,
});

function ExamsPage() {
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <AppShell>
      <div className="mx-auto max-w-6xl px-4 py-6 md:px-8">
        {openId ? (
          <AnalysisDetail id={openId} onBack={() => setOpenId(null)} />
        ) : (
          <AnalysisList onOpen={setOpenId} />
        )}
      </div>
    </AppShell>
  );
}

function AnalysisList({ onOpen }: { onOpen: (id: string) => void }) {
  const qc = useQueryClient();
  const list = useServerFn(listExamAnalyses);
  const create = useServerFn(createExamAnalysis);
  const remove = useServerFn(deleteExamAnalysis);
  const q = useQuery({ queryKey: ["exam-analyses"], queryFn: () => list() });

  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [scope, setScope] = useState<StudyScope>({ folderId: null, documentIds: [] });
  const [count, setCount] = useState(8);

  const createM = useMutation({
    mutationFn: () =>
      create({
        data: {
          title: title.trim() || undefined,
          folderId: scope.folderId,
          documentIds: scope.documentIds,
          predictCount: count,
        },
      }),
    onSuccess: ({ id }) => {
      toast.success("Analysis ready");
      setOpen(false);
      setTitle("");
      setScope({ folderId: null, documentIds: [] });
      qc.invalidateQueries({ queryKey: ["exam-analyses"] });
      onOpen(id);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const removeM = useMutation({
    mutationFn: (id: string) => remove({ data: { id } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["exam-analyses"] }),
  });

  const items = q.data ?? [];
  const canSubmit = scope.documentIds.length > 0 || !!scope.folderId;

  return (
    <>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-1 text-[11px] font-medium uppercase tracking-wider text-brand">Prepare</div>
          <h1 className="flex items-center gap-3 font-display text-3xl">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-brand/10 text-brand">
              <Target className="h-5 w-5" />
            </span>
            Exam Intelligence
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Analyze past papers → topic weightage, difficulty heatmap, and predicted questions.
          </p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button variant="brand">
              <Plus className="mr-1.5 h-4 w-4" /> New analysis
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>Analyze past papers</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label>Title (optional)</Label>
                <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="AP Bio 2019–2024" />
              </div>
              <StudySelector value={scope} onChange={setScope} />
              <div className="space-y-1.5">
                <Label>Predicted questions</Label>
                <Input
                  type="number"
                  min={3}
                  max={20}
                  value={count}
                  onChange={(e) => setCount(Math.max(3, Math.min(20, Number(e.target.value) || 8)))}
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
              <Button variant="brand" disabled={!canSubmit || createM.isPending} onClick={() => createM.mutate()}>
                <Sparkles className="mr-1.5 h-4 w-4" />
                {createM.isPending ? "Analyzing…" : "Analyze"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </header>

      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border/60 p-10 text-center">
          <Target className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
          <h2 className="font-display text-lg">No analyses yet</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Upload past papers to your Library, then run an analysis to see topic weightage and predicted questions.
          </p>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {items.map((a) => (
            <div key={a.id} className="group relative rounded-2xl border border-border/60 bg-surface/30 p-5">
              <button className="block w-full text-left" onClick={() => onOpen(a.id)}>
                <h3 className="font-display text-lg leading-tight">{a.title}</h3>
                <p className="mt-2 text-xs text-muted-foreground">
                  {a.document_ids.length} paper{a.document_ids.length === 1 ? "" : "s"} · {new Date(a.updated_at).toLocaleDateString()}
                </p>
              </button>
              <button
                onClick={() => removeM.mutate(a.id)}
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

const diffColor = {
  easy: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
  medium: "bg-amber-500/15 text-amber-400 border-amber-500/30",
  hard: "bg-rose-500/15 text-rose-400 border-rose-500/30",
} as const;

function AnalysisDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const get = useServerFn(getExamAnalysis);
  const mock = useServerFn(createMockExamFromAnalysis);
  const navigate = useNavigate();
  const q = useQuery({ queryKey: ["exam-analysis", id], queryFn: () => get({ data: { id } }) });
  const [mockOpen, setMockOpen] = useState(false);
  const [mockMinutes, setMockMinutes] = useState(30);
  const [mockCount, setMockCount] = useState(10);
  const mockM = useMutation({
    mutationFn: () => mock({ data: { analysisId: id, count: mockCount } }),
    onSuccess: ({ quizId }) => {
      toast.success("Mock exam ready");
      setMockOpen(false);
      navigate({ to: "/quiz", search: { open: quizId, timeLimit: mockMinutes } });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  if (q.isLoading) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (!q.data) return null;
  const analysis = (q.data.analysis ?? {}) as ExamAnalysisJson;
  const predicted = (q.data.predicted_questions ?? []) as PredictedQuestion[];
  const topics = [...(analysis.topics ?? [])].sort((a, b) => b.weight - a.weight);
  const maxWeight = Math.max(...topics.map((t) => t.weight), 1);

  const exportTxt = () => downloadText(`${q.data.title}.txt`, buildTextReport(q.data.title, analysis, predicted));
  const exportPdf = async () => {
    const { jsPDF } = await import("jspdf");
    const doc = new jsPDF({ unit: "pt", format: "letter" });
    renderPdfReport(doc, q.data.title, analysis, predicted);
    doc.save(`${q.data.title}.pdf`);
  };

  return (
    <>
      <button onClick={onBack} className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="h-4 w-4" /> All analyses
      </button>
      <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl">{q.data.title}</h1>
        {analysis.summary && <p className="mt-2 max-w-3xl text-sm text-muted-foreground">{analysis.summary}</p>}
        {analysis.examStyle && (
          <p className="mt-2 text-xs text-muted-foreground">
            <span className="font-medium uppercase tracking-wider text-brand">Style · </span>
            {analysis.examStyle}
          </p>
        )}
        </div>
        <div className="flex items-center gap-2">
          <Dialog open={mockOpen} onOpenChange={setMockOpen}>
            <DialogTrigger asChild>
              <Button variant="brand" disabled={predicted.length === 0}>
                <Timer className="mr-1.5 h-4 w-4" /> Start mock exam
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-md">
              <DialogHeader>
                <DialogTitle>Timed mock exam</DialogTitle>
              </DialogHeader>
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label>Questions</Label>
                  <Input
                    type="number"
                    min={3}
                    max={Math.min(25, predicted.length)}
                    value={mockCount}
                    onChange={(e) =>
                      setMockCount(Math.max(3, Math.min(Math.min(25, predicted.length), Number(e.target.value) || 10)))
                    }
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Up to {Math.min(25, predicted.length)} from your predicted questions.
                  </p>
                </div>
                <div className="space-y-1.5">
                  <Label>Time limit (minutes)</Label>
                  <Input
                    type="number"
                    min={1}
                    max={240}
                    value={mockMinutes}
                    onChange={(e) => setMockMinutes(Math.max(1, Math.min(240, Number(e.target.value) || 30)))}
                  />
                </div>
              </div>
              <DialogFooter>
                <Button variant="ghost" onClick={() => setMockOpen(false)}>Cancel</Button>
                <Button variant="brand" disabled={mockM.isPending} onClick={() => mockM.mutate()}>
                  <Timer className="mr-1.5 h-4 w-4" />
                  {mockM.isPending ? "Building…" : "Start"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline">
                <Download className="mr-1.5 h-4 w-4" /> Export
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={exportPdf}>
                <FileText className="mr-2 h-4 w-4" /> PDF report
              </DropdownMenuItem>
              <DropdownMenuItem onClick={exportTxt}>
                <FileText className="mr-2 h-4 w-4" /> Text report
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,340px)]">
        <section className="rounded-2xl border border-border/60 bg-surface/30 p-5">
          <h2 className="mb-4 font-display text-lg">Topic weightage</h2>
          {topics.length === 0 ? (
            <p className="text-sm text-muted-foreground">No topics extracted.</p>
          ) : (
            <ol className="space-y-2.5">
              {topics.map((t, i) => (
                <li key={i}>
                  <div className="mb-1 flex items-center justify-between gap-3 text-sm">
                    <span className="truncate font-medium">{t.name}</span>
                    <span className="flex items-center gap-2">
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] uppercase tracking-wider ${diffColor[t.difficulty]}`}>
                        {t.difficulty}
                      </span>
                      <span className="tabular-nums text-muted-foreground">{Math.round(t.weight)}%</span>
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-background">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-brand to-brand/50"
                      style={{ width: `${(t.weight / maxWeight) * 100}%` }}
                    />
                  </div>
                </li>
              ))}
            </ol>
          )}

          <h2 className="mb-3 mt-8 font-display text-lg">Predicted questions</h2>
          {predicted.length === 0 ? (
            <p className="text-sm text-muted-foreground">No predictions available.</p>
          ) : (
            <ol className="space-y-3">
              {predicted.map((p, i) => (
                <li key={i} className="rounded-xl border border-border/60 p-4">
                  <div className="mb-1.5 flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-wider text-muted-foreground">
                    <span>Q{i + 1}</span>
                    <span className="text-foreground">· {p.topic}</span>
                    <span className={`rounded-full border px-2 py-0.5 ${diffColor[p.difficulty]}`}>{p.difficulty}</span>
                    {p.marks ? <span>· {p.marks} marks</span> : null}
                  </div>
                  <p className="text-sm leading-relaxed">{p.question}</p>
                  {p.rationale && <p className="mt-2 text-xs text-muted-foreground">Why: {p.rationale}</p>}
                </li>
              ))}
            </ol>
          )}
        </section>

        <aside className="space-y-4">
          {analysis.hardestTopics?.length > 0 && (
            <div className="rounded-2xl border border-border/60 bg-surface/30 p-4">
              <h3 className="mb-2 text-sm font-medium">Focus areas</h3>
              <ul className="space-y-1.5 text-sm text-muted-foreground">
                {analysis.hardestTopics.map((h, i) => (
                  <li key={i}>• {h}</li>
                ))}
              </ul>
            </div>
          )}
          {analysis.studyPlan?.length > 0 && (
            <div className="rounded-2xl border border-border/60 bg-surface/30 p-4">
              <h3 className="mb-2 text-sm font-medium">Study plan</h3>
              <ol className="space-y-1.5 text-sm text-muted-foreground">
                {analysis.studyPlan.map((s, i) => (
                  <li key={i}>
                    <span className="text-brand">{i + 1}.</span> {s}
                  </li>
                ))}
              </ol>
            </div>
          )}
        </aside>
      </div>
    </>
  );
}

// ---------- Export helpers ----------

function downloadText(filename: string, text: string) {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function buildTextReport(title: string, a: ExamAnalysisJson, predicted: PredictedQuestion[]) {
  const lines: string[] = [];
  lines.push(title, "=".repeat(title.length), "");
  if (a.summary) lines.push("SUMMARY", a.summary, "");
  if (a.examStyle) lines.push("EXAM STYLE", a.examStyle, "");
  const topics = [...(a.topics ?? [])].sort((x, y) => y.weight - x.weight);
  if (topics.length) {
    lines.push("TOPIC WEIGHTAGE & DIFFICULTY HEATMAP");
    for (const t of topics) {
      const bar = "█".repeat(Math.max(1, Math.round(t.weight / 3)));
      lines.push(`  ${String(Math.round(t.weight)).padStart(3)}%  [${t.difficulty.toUpperCase().padEnd(6)}]  ${bar}  ${t.name}`);
    }
    lines.push("");
  }
  if (a.hardestTopics?.length) {
    lines.push("FOCUS AREAS");
    a.hardestTopics.forEach((h) => lines.push(`  • ${h}`));
    lines.push("");
  }
  if (a.studyPlan?.length) {
    lines.push("STUDY PLAN");
    a.studyPlan.forEach((s, i) => lines.push(`  ${i + 1}. ${s}`));
    lines.push("");
  }
  if (predicted.length) {
    lines.push("PREDICTED QUESTIONS");
    predicted.forEach((p, i) => {
      lines.push(`  Q${i + 1}. [${p.topic} · ${p.difficulty}${p.marks ? ` · ${p.marks} marks` : ""}]`);
      lines.push(`      ${p.question}`);
      if (p.rationale) lines.push(`      Why: ${p.rationale}`);
    });
  }
  return lines.join("\n");
}

function renderPdfReport(
  doc: import("jspdf").jsPDF,
  title: string,
  a: ExamAnalysisJson,
  predicted: PredictedQuestion[],
) {
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 48;
  const maxW = pageW - margin * 2;
  let y = margin;
  const ensure = (h: number) => {
    if (y + h > pageH - margin) {
      doc.addPage();
      y = margin;
    }
  };
  const heading = (t: string, size = 14) => {
    ensure(size + 12);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(size);
    doc.setTextColor(20);
    doc.text(t, margin, y);
    y += size + 6;
  };
  const body = (t: string, size = 10) => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(size);
    doc.setTextColor(40);
    const lines = doc.splitTextToSize(t, maxW) as string[];
    for (const line of lines) {
      ensure(size + 4);
      doc.text(line, margin, y);
      y += size + 3;
    }
  };

  heading(title, 18);
  body(new Date().toLocaleString(), 9);
  y += 6;

  if (a.summary) {
    heading("Summary", 13);
    body(a.summary);
    y += 4;
  }
  if (a.examStyle) {
    heading("Exam style", 13);
    body(a.examStyle);
    y += 4;
  }

  const topics = [...(a.topics ?? [])].sort((x, y2) => y2.weight - x.weight);
  if (topics.length) {
    heading("Topic weightage", 13);
    const maxW2 = Math.max(...topics.map((t) => t.weight), 1);
    const rowH = 16;
    const labelW = 190;
    const barMaxW = maxW - labelW - 90;
    const diffColorMap: Record<string, [number, number, number]> = {
      easy: [16, 185, 129],
      medium: [245, 158, 11],
      hard: [244, 63, 94],
    };
    doc.setFontSize(9);
    for (const t of topics) {
      ensure(rowH + 2);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(30);
      const name = doc.splitTextToSize(t.name, labelW - 8)[0] as string;
      doc.text(name, margin, y + 10);
      doc.setFillColor(235, 235, 240);
      doc.rect(margin + labelW, y + 3, barMaxW, 9, "F");
      const [r, g, b] = diffColorMap[t.difficulty] ?? [100, 100, 100];
      doc.setFillColor(r, g, b);
      doc.rect(margin + labelW, y + 3, (t.weight / maxW2) * barMaxW, 9, "F");
      doc.setTextColor(80);
      doc.text(`${Math.round(t.weight)}%  ${t.difficulty}`, margin + labelW + barMaxW + 6, y + 10);
      y += rowH;
    }
    y += 6;
  }

  if (a.hardestTopics?.length) {
    heading("Focus areas", 13);
    for (const h of a.hardestTopics) body(`• ${h}`);
    y += 4;
  }
  if (a.studyPlan?.length) {
    heading("Study plan", 13);
    a.studyPlan.forEach((s, i) => body(`${i + 1}. ${s}`));
    y += 4;
  }
  if (predicted.length) {
    heading("Predicted questions", 13);
    predicted.forEach((p, i) => {
      ensure(40);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.setTextColor(20);
      doc.text(
        `Q${i + 1}. ${p.topic} · ${p.difficulty}${p.marks ? ` · ${p.marks} marks` : ""}`,
        margin,
        y,
      );
      y += 13;
      body(p.question);
      if (p.rationale) {
        doc.setTextColor(110);
        body(`Why: ${p.rationale}`, 9);
        doc.setTextColor(40);
      }
      y += 4;
    });
  }
}
