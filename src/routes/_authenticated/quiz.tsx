import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { Brain, Plus, Loader2, Trash2, Sparkles, Check, X, Timer } from "lucide-react";
import { toast } from "sonner";
import { ModulePage, EmptyState } from "@/components/module-page";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { StudySelector, type StudyScope } from "@/components/study-selector";
import {
  deleteQuiz,
  generateQuiz,
  getQuiz,
  listQuizzes,
  submitQuizAttempt,
} from "@/lib/study.functions";

export const Route = createFileRoute("/_authenticated/quiz")({
  head: () => ({ meta: [{ title: "Quiz — MindMesh" }] }),
  validateSearch: (s: Record<string, unknown>) => ({
    open: typeof s.open === "string" ? s.open : undefined,
    timeLimit: typeof s.timeLimit === "number" ? s.timeLimit : undefined,
  }),
  component: QuizPage,
});

function QuizPage() {
  const qc = useQueryClient();
  const list = useServerFn(listQuizzes);
  const del = useServerFn(deleteQuiz);
  const [creating, setCreating] = useState(false);
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const [activeQuiz, setActiveQuiz] = useState<string | null>(search.open ?? null);
  const [timeLimit, setTimeLimit] = useState<number | undefined>(search.timeLimit);

  useEffect(() => {
    if (search.open && search.open !== activeQuiz) {
      setActiveQuiz(search.open);
      setTimeLimit(search.timeLimit);
    }
  }, [search.open, search.timeLimit, activeQuiz]);

  const quizzesQ = useQuery({ queryKey: ["quizzes"], queryFn: () => list() });

  if (activeQuiz)
    return (
      <QuizTake
        quizId={activeQuiz}
        timeLimit={timeLimit}
        onBack={() => {
          setActiveQuiz(null);
          setTimeLimit(undefined);
          navigate({ search: {}, replace: true });
        }}
      />
    );

  return (
    <ModulePage
      eyebrow="Practice"
      title="Quiz"
      description="AI-generated multiple-choice questions from your own material."
      icon={Brain}
      actions={
        <Button variant="brand" onClick={() => setCreating(true)}>
          <Plus className="h-4 w-4" /> New quiz
        </Button>
      }
    >
      {creating && <GenerateQuizDialog onClose={() => setCreating(false)} />}

      {quizzesQ.isLoading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-5 w-5 animate-spin text-brand" />
        </div>
      ) : (quizzesQ.data ?? []).length === 0 ? (
        <EmptyState
          title="No quizzes yet."
          body="Pick a folder or documents and MindMesh will generate a practice quiz."
          action={
            <Button variant="brand" onClick={() => setCreating(true)}>
              <Sparkles className="h-4 w-4" /> Generate your first quiz
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {(quizzesQ.data ?? []).map((q) => (
            <div
              key={q.id}
              className="group flex flex-col rounded-xl border border-border/60 bg-surface/40 p-4 transition hover:border-brand/50"
            >
              <div className="mb-3 flex items-start justify-between gap-2">
                <h3 className="font-display text-lg leading-tight">{q.title}</h3>
                <button
                  onClick={async () => {
                    if (!confirm(`Delete "${q.title}"?`)) return;
                    await del({ data: { quizId: q.id } });
                    qc.invalidateQueries({ queryKey: ["quizzes"] });
                  }}
                  className="opacity-0 transition group-hover:opacity-100"
                >
                  <Trash2 className="h-4 w-4 text-muted-foreground hover:text-destructive" />
                </button>
              </div>
              <p className="mb-4 flex-1 text-xs text-muted-foreground">
                {q.question_count} questions{q.best ? ` · Best: ${Math.round(q.best.score)}%` : ""}
              </p>
              <Button size="sm" variant="brand" onClick={() => setActiveQuiz(q.id)}>Take quiz</Button>
            </div>
          ))}
        </div>
      )}
    </ModulePage>
  );
}

function GenerateQuizDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const gen = useServerFn(generateQuiz);
  const [scope, setScope] = useState<StudyScope>({ folderId: null, documentIds: [] });
  const [title, setTitle] = useState("");
  const [count, setCount] = useState(8);
  const [difficulty, setDifficulty] = useState<"easy" | "medium" | "hard">("medium");
  const mut = useMutation({
    mutationFn: () =>
      gen({
        data: {
          title: title || undefined,
          folderId: scope.folderId,
          documentIds: scope.documentIds.length > 0 ? scope.documentIds : undefined,
          count,
          difficulty,
        },
      }),
    onSuccess: (r) => {
      toast.success(`Generated ${r.count} questions`);
      qc.invalidateQueries({ queryKey: ["quizzes"] });
      onClose();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });
  const canGen = scope.documentIds.length > 0 || !!scope.folderId;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div
        className="w-full max-w-lg rounded-2xl border border-border/70 bg-background p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="mb-1 font-display text-2xl">New quiz</h2>
        <p className="mb-5 text-sm text-muted-foreground">Pick a folder or documents and choose difficulty.</p>
        <div className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Title (optional)
            </label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Midterm review"
              className="w-full rounded-lg border border-border/70 bg-background px-3 py-2 text-sm outline-none focus:border-brand"
            />
          </div>
          <StudySelector value={scope} onChange={setScope} compact />
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Questions: {count}
              </label>
              <input
                type="range"
                min={3}
                max={25}
                value={count}
                onChange={(e) => setCount(Number(e.target.value))}
                className="w-full accent-brand"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Difficulty
              </label>
              <div className="flex gap-1">
                {(["easy", "medium", "hard"] as const).map((d) => (
                  <button
                    key={d}
                    onClick={() => setDifficulty(d)}
                    className={cn(
                      "flex-1 rounded-lg border px-2 py-1.5 text-xs capitalize",
                      d === difficulty ? "border-brand bg-brand/10 text-brand" : "border-border/60 text-muted-foreground hover:border-border",
                    )}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={mut.isPending}>Cancel</Button>
          <Button variant="brand" onClick={() => mut.mutate()} disabled={!canGen || mut.isPending}>
            {mut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            Generate
          </Button>
        </div>
      </div>
    </div>
  );
}

function QuizTake({
  quizId,
  timeLimit,
  onBack,
}: {
  quizId: string;
  timeLimit?: number;
  onBack: () => void;
}) {
  const get = useServerFn(getQuiz);
  const submit = useServerFn(submitQuizAttempt);
  const qc = useQueryClient();
  const quizQ = useQuery({ queryKey: ["quiz", quizId], queryFn: () => get({ data: { quizId } }) });
  const [answers, setAnswers] = useState<number[]>([]);
  const [result, setResult] = useState<{ correct: number; total: number; score: number } | null>(null);
  const [remaining, setRemaining] = useState<number | null>(
    timeLimit && timeLimit > 0 ? timeLimit * 60 : null,
  );
  const submittedRef = useRef(false);

  const doSubmit = async () => {
    if (submittedRef.current || !quizQ.data) return;
    submittedRef.current = true;
    const filled = quizQ.data.questions.map((_, i) => answers[i] ?? -1);
    const r = await submit({ data: { quizId, answers: filled } });
    setResult(r);
    qc.invalidateQueries({ queryKey: ["quizzes"] });
  };

  useEffect(() => {
    if (remaining === null || result) return;
    if (remaining <= 0) {
      void doSubmit();
      return;
    }
    const t = setTimeout(() => setRemaining((r) => (r === null ? null : r - 1)), 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remaining, result]);

  if (quizQ.isLoading || !quizQ.data) {
    return (
      <div className="flex justify-center py-24">
        <Loader2 className="h-6 w-6 animate-spin text-brand" />
      </div>
    );
  }
  const { title, questions } = quizQ.data;
  const mm = remaining !== null ? String(Math.floor(remaining / 60)).padStart(2, "0") : "";
  const ss = remaining !== null ? String(remaining % 60).padStart(2, "0") : "";

  return (
    <ModulePage
      eyebrow="Practice"
      title={title}
      description={`${questions.length} questions`}
      icon={Brain}
      actions={
        <div className="flex items-center gap-3">
          {remaining !== null && !result && (
            <div
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm tabular-nums",
                remaining < 60
                  ? "border-destructive/60 bg-destructive/10 text-destructive"
                  : "border-border/60 bg-surface/40",
              )}
            >
              <Timer className="h-4 w-4" />
              {mm}:{ss}
            </div>
          )}
          <Button variant="ghost" onClick={onBack}>← Back</Button>
        </div>
      }
    >
      <div className="mx-auto max-w-3xl space-y-6">
        {questions.map((q, qi) => {
          const chosen = answers[qi];
          const graded = result !== null;
          return (
            <div key={qi} className="rounded-xl border border-border/60 bg-surface/30 p-5">
              <div className="mb-3 text-[11px] uppercase tracking-wider text-brand">Question {qi + 1}</div>
              <div className="mb-4 font-display text-lg leading-snug">{q.question}</div>
              <div className="space-y-2">
                {q.options.map((opt, oi) => {
                  const isChosen = chosen === oi;
                  const isCorrect = oi === q.correctIndex;
                  return (
                    <button
                      key={oi}
                      disabled={graded}
                      onClick={() =>
                        setAnswers((prev) => {
                          const n = [...prev];
                          n[qi] = oi;
                          return n;
                        })
                      }
                      className={cn(
                        "flex w-full items-center gap-3 rounded-lg border px-3 py-2 text-left text-sm transition",
                        !graded && isChosen && "border-brand bg-brand/10",
                        !graded && !isChosen && "border-border/60 hover:border-border",
                        graded && isCorrect && "border-emerald-500/60 bg-emerald-500/10",
                        graded && !isCorrect && isChosen && "border-destructive/60 bg-destructive/10",
                        graded && !isCorrect && !isChosen && "border-border/50 opacity-60",
                      )}
                    >
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-current text-[10px]">
                        {String.fromCharCode(65 + oi)}
                      </span>
                      <span className="flex-1">{opt}</span>
                      {graded && isCorrect && <Check className="h-4 w-4 text-emerald-500" />}
                      {graded && !isCorrect && isChosen && <X className="h-4 w-4 text-destructive" />}
                    </button>
                  );
                })}
              </div>
              {graded && (
                <p className="mt-3 rounded-md bg-surface/60 p-3 text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">Explanation: </span>
                  {q.explanation}
                </p>
              )}
            </div>
          );
        })}

        {result ? (
          <div className="rounded-xl border border-brand/40 bg-brand/5 p-6 text-center">
            <div className="font-display text-3xl">{Math.round(result.score)}%</div>
            <p className="mt-1 text-sm text-muted-foreground">
              {result.correct} of {result.total} correct
            </p>
            <div className="mt-4 flex justify-center gap-2">
              <Button variant="ghost" onClick={onBack}>Back to quizzes</Button>
              <Button
                variant="brand"
                onClick={() => {
                  setAnswers([]);
                  setResult(null);
                }}
              >
                <Sparkles className="h-4 w-4" /> Retake
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex justify-end">
            <Button
              variant="brand"
              disabled={remaining === null && answers.filter((a) => a !== undefined).length !== questions.length}
              onClick={doSubmit}
            >
              Submit
            </Button>
          </div>
        )}
      </div>
    </ModulePage>
  );
}