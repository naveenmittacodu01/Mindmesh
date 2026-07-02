import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Layers,
  Brain,
  BookOpen,
  Plus,
  Sparkles,
  Check,
  Trash2,
  Undo2,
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
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  autoScheduleReviews,
  createTask,
  deleteTask,
  dueReviewSummary,
  listTasks,
  updateTask,
} from "@/lib/planner.functions";

type CreateTaskInput = {
  title: string;
  notes?: string;
  kind: "custom" | "review" | "quiz" | "read";
  due_at: string;
  duration_min: number;
  deck_id?: string | null;
  quiz_id?: string | null;
  document_id?: string | null;
  folder_id?: string | null;
};
type UpdateTaskInput = {
  id: string;
  status?: "pending" | "done" | "skipped";
  due_at?: string;
  title?: string;
  duration_min?: number;
};

export const Route = createFileRoute("/_authenticated/planner")({
  head: () => ({ meta: [{ title: "Planner — MindMesh" }] }),
  component: PlannerPage,
});

function startOfMonth(d: Date) {
  const x = new Date(d);
  x.setDate(1);
  x.setHours(0, 0, 0, 0);
  return x;
}
function addMonths(d: Date, n: number) {
  const x = new Date(d);
  x.setMonth(x.getMonth() + n);
  return x;
}
function isSameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}
function toLocalIsoDate(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function PlannerPage() {
  const qc = useQueryClient();
  const [cursor, setCursor] = useState(() => startOfMonth(new Date()));
  const [selected, setSelected] = useState(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  });

  const rangeStart = useMemo(() => {
    const d = startOfMonth(cursor);
    d.setDate(d.getDate() - 7);
    return d.toISOString();
  }, [cursor]);
  const rangeEnd = useMemo(() => {
    const d = addMonths(startOfMonth(cursor), 1);
    d.setDate(d.getDate() + 7);
    return d.toISOString();
  }, [cursor]);

  const list = useServerFn(listTasks);
  const due = useServerFn(dueReviewSummary);
  const create = useServerFn(createTask);
  const update = useServerFn(updateTask);
  const remove = useServerFn(deleteTask);
  const auto = useServerFn(autoScheduleReviews);

  const tasksQ = useQuery({
    queryKey: ["planner", rangeStart, rangeEnd],
    queryFn: () => list({ data: { from: rangeStart, to: rangeEnd } }),
  });
  const dueQ = useQuery({ queryKey: ["planner-due"], queryFn: () => due() });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["planner", rangeStart, rangeEnd] });
    qc.invalidateQueries({ queryKey: ["planner-due"] });
  };

  const createM = useMutation({
    mutationFn: (input: CreateTaskInput) => create({ data: input }),
    onSuccess: () => {
      toast.success("Task added");
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const updateM = useMutation({
    mutationFn: (input: UpdateTaskInput) => update({ data: input }),
    onSuccess: invalidate,
  });
  const removeM = useMutation({
    mutationFn: (id: string) => remove({ data: { id } }),
    onSuccess: invalidate,
  });
  const autoM = useMutation({
    mutationFn: () => auto({ data: { daysAhead: 7, dailyCap: 3, startHour: 9 } }),
    onSuccess: (r) => {
      toast.success(r.created > 0 ? `Scheduled ${r.created} review sessions` : "Nothing due right now");
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const tasks = tasksQ.data ?? [];
  const countsByDay = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of tasks) {
      const key = toLocalIsoDate(new Date(t.due_at));
      m.set(key, (m.get(key) ?? 0) + 1);
    }
    return m;
  }, [tasks]);

  const dayTasks = useMemo(
    () => tasks.filter((t) => isSameDay(new Date(t.due_at), selected)).sort((a, b) => a.due_at.localeCompare(b.due_at)),
    [tasks, selected],
  );

  return (
    <AppShell>
      <div className="mx-auto max-w-7xl px-4 py-6 md:px-8">
        <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="mb-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Schedule</div>
            <h1 className="font-display text-3xl">Planner</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Space out reviews, quizzes, and reading. Auto-schedule from your SRS queue.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={() => autoM.mutate()} disabled={autoM.isPending}>
              <Sparkles className="mr-1.5 h-4 w-4" /> Auto-schedule week
            </Button>
            <QuickAdd defaultDate={selected} onCreate={(v) => createM.mutate(v)} />
          </div>
        </header>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)_minmax(0,280px)]">
          <MonthCalendar
            cursor={cursor}
            selected={selected}
            counts={countsByDay}
            onCursor={setCursor}
            onSelect={setSelected}
          />

          <section className="rounded-2xl border border-border/60 bg-surface/30 p-4">
            <div className="mb-4 flex items-baseline justify-between">
              <h2 className="font-display text-xl">
                {selected.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}
              </h2>
              <span className="text-xs text-muted-foreground">{dayTasks.length} task{dayTasks.length === 1 ? "" : "s"}</span>
            </div>
            {dayTasks.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border/60 p-8 text-center">
                <CalendarIcon className="mx-auto mb-2 h-6 w-6 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">Nothing scheduled. Add a task or auto-schedule this week.</p>
              </div>
            ) : (
              <ul className="space-y-2">
                {dayTasks.map((t) => (
                  <TaskRow
                    key={t.id}
                    task={t}
                    onToggle={() =>
                      updateM.mutate({ id: t.id, status: t.status === "done" ? "pending" : "done" })
                    }
                    onDelete={() => removeM.mutate(t.id)}
                  />
                ))}
              </ul>
            )}
          </section>

          <aside className="space-y-4">
            <div className="rounded-2xl border border-border/60 bg-surface/30 p-4">
              <div className="mb-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Due for review</div>
              <div className="mb-3 font-display text-3xl">{dueQ.data?.total ?? 0}</div>
              <div className="space-y-1.5">
                {(dueQ.data?.decks ?? []).slice(0, 5).map((d) => (
                  <Link
                    key={d.id}
                    to="/flashcards"
                    className="flex items-center justify-between rounded-lg px-2 py-1.5 text-sm hover:bg-surface/60"
                  >
                    <span className="flex items-center gap-2 truncate">
                      <Layers className="h-3.5 w-3.5 text-brand" />
                      <span className="truncate">{d.name}</span>
                    </span>
                    <span className="text-xs text-muted-foreground">{d.due}</span>
                  </Link>
                ))}
                {(dueQ.data?.decks ?? []).length === 0 && (
                  <p className="text-xs text-muted-foreground">No cards due. You're caught up.</p>
                )}
              </div>
            </div>
            <div className="rounded-2xl border border-border/60 bg-surface/30 p-4 text-sm text-muted-foreground">
              <p className="mb-2 text-foreground">Tip</p>
              Use <span className="text-foreground">Auto-schedule</span> to spread due flashcards across the next 7 days with a daily cap.
            </div>
          </aside>
        </div>
      </div>
    </AppShell>
  );
}

function MonthCalendar({
  cursor,
  selected,
  counts,
  onCursor,
  onSelect,
}: {
  cursor: Date;
  selected: Date;
  counts: Map<string, number>;
  onCursor: (d: Date) => void;
  onSelect: (d: Date) => void;
}) {
  const first = startOfMonth(cursor);
  const startWeekday = first.getDay();
  const daysInMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const cells: (Date | null)[] = [];
  for (let i = 0; i < startWeekday; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(first.getFullYear(), first.getMonth(), d));
  while (cells.length % 7 !== 0) cells.push(null);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return (
    <section className="rounded-2xl border border-border/60 bg-surface/30 p-4">
      <div className="mb-3 flex items-center justify-between">
        <button
          onClick={() => onCursor(addMonths(cursor, -1))}
          className="rounded-md p-1 hover:bg-surface/60"
          aria-label="Previous month"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <div className="font-display text-lg">
          {cursor.toLocaleDateString(undefined, { month: "long", year: "numeric" })}
        </div>
        <button
          onClick={() => onCursor(addMonths(cursor, 1))}
          className="rounded-md p-1 hover:bg-surface/60"
          aria-label="Next month"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
      <div className="mb-1.5 grid grid-cols-7 gap-1 text-center text-[10px] uppercase tracking-wider text-muted-foreground">
        {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
          <div key={i}>{d}</div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {cells.map((cell, i) => {
          if (!cell) return <div key={i} />;
          const key = toLocalIsoDate(cell);
          const count = counts.get(key) ?? 0;
          const isSel = isSameDay(cell, selected);
          const isToday = isSameDay(cell, today);
          return (
            <button
              key={i}
              onClick={() => onSelect(cell)}
              className={cn(
                "relative flex h-10 flex-col items-center justify-center rounded-md text-xs transition",
                isSel
                  ? "bg-brand text-brand-foreground"
                  : isToday
                    ? "border border-brand/60 text-foreground"
                    : "hover:bg-surface/60",
              )}
            >
              <span>{cell.getDate()}</span>
              {count > 0 && (
                <span
                  className={cn(
                    "absolute bottom-1 h-1 w-1 rounded-full",
                    isSel ? "bg-brand-foreground" : "bg-brand",
                  )}
                />
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function TaskRow({
  task,
  onToggle,
  onDelete,
}: {
  task: {
    id: string;
    title: string;
    kind: "review" | "quiz" | "read" | "custom";
    status: "pending" | "done" | "skipped";
    due_at: string;
    duration_min: number;
    deck_id: string | null;
    quiz_id: string | null;
  };
  onToggle: () => void;
  onDelete: () => void;
}) {
  const Icon = task.kind === "review" ? Layers : task.kind === "quiz" ? Brain : task.kind === "read" ? BookOpen : CalendarIcon;
  const time = new Date(task.due_at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const done = task.status === "done";
  const link = task.deck_id ? "/flashcards" : task.quiz_id ? "/quiz" : null;
  return (
    <li className="group flex items-center gap-3 rounded-xl border border-border/60 bg-background/40 p-3">
      <button
        onClick={onToggle}
        className={cn(
          "flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition",
          done ? "border-brand bg-brand text-brand-foreground" : "border-border hover:border-brand",
        )}
        aria-label={done ? "Mark as pending" : "Mark as done"}
      >
        {done ? <Check className="h-3.5 w-3.5" /> : null}
      </button>
      <Icon className={cn("h-4 w-4 shrink-0", done ? "text-muted-foreground" : "text-brand")} />
      <div className="min-w-0 flex-1">
        <div className={cn("truncate text-sm", done && "text-muted-foreground line-through")}>{task.title}</div>
        <div className="text-[11px] text-muted-foreground">
          {time} · {task.duration_min}m · {task.kind}
        </div>
      </div>
      {link && (
        <Button asChild variant="ghost" size="sm" className="opacity-0 transition group-hover:opacity-100">
          <Link to={link}>Open</Link>
        </Button>
      )}
      <Button
        variant="ghost"
        size="icon"
        onClick={onDelete}
        className="opacity-0 transition group-hover:opacity-100"
        aria-label="Delete task"
      >
        {done ? <Undo2 className="h-4 w-4" /> : <Trash2 className="h-4 w-4" />}
      </Button>
    </li>
  );
}

function QuickAdd({
  defaultDate,
  onCreate,
}: {
  defaultDate: Date;
  onCreate: (v: {
    title: string;
    notes?: string;
    kind: "custom" | "review" | "quiz" | "read";
    due_at: string;
    duration_min: number;
  }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [kind, setKind] = useState<"custom" | "review" | "quiz" | "read">("custom");
  const [date, setDate] = useState(toLocalIsoDate(defaultDate));
  const [time, setTime] = useState("09:00");
  const [duration, setDuration] = useState(25);

  const submit = () => {
    if (!title.trim()) return;
    const due = new Date(`${date}T${time}:00`);
    onCreate({
      title: title.trim(),
      notes: notes.trim() || undefined,
      kind,
      due_at: due.toISOString(),
      duration_min: duration,
    });
    setOpen(false);
    setTitle("");
    setNotes("");
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="brand">
          <Plus className="mr-1.5 h-4 w-4" /> New task
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New task</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Title</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Read chapter 3" autoFocus />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div className="space-y-1.5">
              <Label>Kind</Label>
              <select
                value={kind}
                onChange={(e) => setKind(e.target.value as typeof kind)}
                className="w-full rounded-md border border-border/70 bg-background px-2 py-2 text-sm"
              >
                <option value="custom">Custom</option>
                <option value="read">Read</option>
                <option value="review">Review</option>
                <option value="quiz">Quiz</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Date</Label>
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Time</Label>
              <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Duration (min)</Label>
            <Input
              type="number"
              min={5}
              max={480}
              value={duration}
              onChange={(e) => setDuration(Math.max(5, Math.min(480, parseInt(e.target.value || "25", 10))))}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Notes</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button variant="brand" onClick={submit}>
            Add
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
