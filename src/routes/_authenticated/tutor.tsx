import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { MessageSquare, Plus, Loader2, Send, Trash2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  askTutor,
  deleteConversation,
  getConversationMessages,
  listConversations,
  type Citation,
} from "@/lib/rag.functions";
import { StudySelector, type StudyScope } from "@/components/study-selector";

export const Route = createFileRoute("/_authenticated/tutor")({
  head: () => ({ meta: [{ title: "AI Tutor — MindMesh" }] }),
  component: TutorPage,
});

type UiMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: Citation[];
  pending?: boolean;
};

function TutorPage() {
  const qc = useQueryClient();
  const listConvs = useServerFn(listConversations);
  const getMsgs = useServerFn(getConversationMessages);
  const ask = useServerFn(askTutor);
  const delConv = useServerFn(deleteConversation);

  const [activeId, setActiveId] = useState<string | null>(null);
  const [scope, setScope] = useState<StudyScope>({ folderId: null, documentIds: [] });
  const [input, setInput] = useState("");
  const [pending, setPending] = useState<UiMessage[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);

  const convsQ = useQuery({ queryKey: ["tutor-convs"], queryFn: () => listConvs() });
  const msgsQ = useQuery({
    queryKey: ["tutor-msgs", activeId],
    queryFn: () => (activeId ? getMsgs({ data: { conversationId: activeId } }) : Promise.resolve([])),
    enabled: !!activeId,
  });

  const messages: UiMessage[] = useMemo(() => {
    const base = (msgsQ.data ?? []).map((m) => ({
      id: m.id,
      role: m.role as "user" | "assistant",
      content: m.content,
      citations: (m.citations as unknown as Citation[] | null) ?? undefined,
    }));
    return [...base, ...pending];
  }, [msgsQ.data, pending]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages.length, pending]);

  const askMut = useMutation({
    mutationFn: async (question: string) =>
      ask({
        data: {
          question,
          documentIds: scope.documentIds.length > 0 ? scope.documentIds : undefined,
          folderId: scope.folderId,
          conversationId: activeId,
        },
      }),
    onSuccess: (res) => {
      setPending([]);
      if (!activeId) setActiveId(res.conversationId);
      qc.invalidateQueries({ queryKey: ["tutor-convs"] });
      qc.invalidateQueries({ queryKey: ["tutor-msgs", res.conversationId] });
    },
    onError: (err) => {
      setPending([]);
      toast.error(err instanceof Error ? err.message : "Something went wrong");
    },
  });

  const send = () => {
    const q = input.trim();
    if (!q || askMut.isPending) return;
    setInput("");
    setPending([
      { id: "u-" + Date.now(), role: "user", content: q },
      { id: "a-" + Date.now(), role: "assistant", content: "", pending: true },
    ]);
    askMut.mutate(q);
  };

  const scoped = scope.documentIds.length > 0 || !!scope.folderId;

  return (
    <div className="flex h-[calc(100vh-3.5rem)] gap-4 p-4">
      <aside className="hidden w-72 shrink-0 flex-col gap-3 md:flex">
        <Button
          variant="brand"
          className="w-full justify-start"
          onClick={() => {
            setActiveId(null);
            setPending([]);
          }}
        >
          <Plus className="h-4 w-4" /> New chat
        </Button>
        <div className="max-h-56 overflow-y-auto rounded-lg border border-border/50">
          <div className="p-2 text-[11px] uppercase tracking-wider text-muted-foreground">Recent</div>
          {(convsQ.data ?? []).length === 0 && (
            <p className="p-3 text-xs text-muted-foreground">No conversations yet.</p>
          )}
          <ul>
            {(convsQ.data ?? []).map((c) => (
              <li
                key={c.id}
                className={cn(
                  "group flex items-center gap-2 border-l-2 px-3 py-2 text-sm",
                  c.id === activeId ? "border-brand bg-brand/5" : "border-transparent hover:bg-surface/60",
                )}
              >
                <button onClick={() => setActiveId(c.id)} className="flex-1 truncate text-left" title={c.title}>
                  {c.title}
                </button>
                <button
                  onClick={async () => {
                    if (!confirm("Delete this conversation?")) return;
                    await delConv({ data: { conversationId: c.id } });
                    if (activeId === c.id) setActiveId(null);
                    qc.invalidateQueries({ queryKey: ["tutor-convs"] });
                  }}
                  className="opacity-0 group-hover:opacity-100"
                  title="Delete"
                >
                  <Trash2 className="h-3.5 w-3.5 text-muted-foreground hover:text-destructive" />
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div className="flex-1 overflow-y-auto">
          <StudySelector value={scope} onChange={setScope} />
        </div>
      </aside>

      <section className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-border/60 bg-surface/30">
        <header className="flex items-center gap-2 border-b border-border/60 px-4 py-3">
          <MessageSquare className="h-4 w-4 text-brand" />
          <div className="text-sm font-medium">AI Tutor</div>
          <div className="ml-2 text-xs text-muted-foreground">
            {scope.documentIds.length > 0
              ? `Scoped to ${scope.documentIds.length} document${scope.documentIds.length > 1 ? "s" : ""}`
              : scope.folderId
                ? "Scoped to selected folder"
                : "Free chat"}
          </div>
        </header>

        <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto px-4 py-6">
          {messages.length === 0 && (
            <div className="mx-auto max-w-md rounded-xl border border-border/60 bg-surface/40 p-6 text-center">
              <Sparkles className="mx-auto h-6 w-6 text-brand" />
              <h3 className="mt-3 font-serif text-xl">Ask anything.</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                {scoped
                  ? "Answers cite the exact document and page they came from."
                  : "Chat freely, or pick a folder / documents on the left to ground answers in your library."}
              </p>
            </div>
          )}
          {messages.map((m) => (
            <MessageBubble key={m.id} message={m} />
          ))}
        </div>

        <div className="border-t border-border/60 p-3">
          <div className="flex items-end gap-2">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send();
                }
              }}
              rows={2}
              placeholder="Ask anything…"
              disabled={askMut.isPending}
              className="flex-1 resize-none rounded-lg border border-border/70 bg-background px-3 py-2 text-sm outline-none focus:border-brand disabled:opacity-50"
            />
            <Button variant="brand" onClick={send} disabled={!input.trim() || askMut.isPending}>
              {askMut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}

function MessageBubble({ message }: { message: UiMessage }) {
  const isUser = message.role === "user";
  return (
    <div className={cn("flex", isUser ? "justify-end" : "justify-start")}>
      <div
        className={cn(
          "max-w-[80%] rounded-2xl px-4 py-3 text-sm",
          isUser ? "bg-brand text-brand-foreground" : "border border-border/60 bg-surface/60",
        )}
      >
        {message.pending ? (
          <div className="flex items-center gap-2 text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Thinking…
          </div>
        ) : (
          <div className="whitespace-pre-wrap leading-relaxed">{message.content}</div>
        )}
        {!isUser && message.citations && message.citations.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5 border-t border-border/40 pt-3">
            {message.citations.map((c, i) => (
              <Badge key={i} variant="secondary" className="text-[10px] font-normal" title={c.snippet}>
                [{i + 1}] {c.documentTitle}
                {c.pageNumber ? ` · p.${c.pageNumber}` : ""}
              </Badge>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}