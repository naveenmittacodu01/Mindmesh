import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Layers, Plus, Loader2, Trash2, Sparkles, RotateCw } from "lucide-react";
import { toast } from "sonner";
import { ModulePage, EmptyState } from "@/components/module-page";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { StudySelector, type StudyScope } from "@/components/study-selector";
import {
  deleteDeck,
  generateFlashcardDeck,
  getDeck,
  listDecks,
  rateFlashcard,
} from "@/lib/study.functions";

export const Route = createFileRoute("/_authenticated/flashcards")({
  head: () => ({ meta: [{ title: "Flashcards — MindMesh" }] }),
  component: FlashcardsPage,
});

function FlashcardsPage() {
  const qc = useQueryClient();
  const list = useServerFn(listDecks);
  const del = useServerFn(deleteDeck);
  const [creating, setCreating] = useState(false);
  const [activeDeck, setActiveDeck] = useState<string | null>(null);

  const decksQ = useQuery({ queryKey: ["decks"], queryFn: () => list() });

  if (activeDeck) {
    return <DeckStudy deckId={activeDeck} onBack={() => setActiveDeck(null)} />;
  }

  return (
    <ModulePage
      eyebrow="Recall"
      title="Flashcards"
      description="Auto-generated flashcards from your documents. Spaced repetition built in."
      icon={Layers}
      actions={
        <Button variant="brand" onClick={() => setCreating(true)}>
          <Plus className="h-4 w-4" /> New deck
        </Button>
      }
    >
      {creating && <GenerateDeckDialog onClose={() => setCreating(false)} />}

      {decksQ.isLoading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-5 w-5 animate-spin text-brand" />
        </div>
      ) : (decksQ.data ?? []).length === 0 ? (
        <EmptyState
          title="No decks yet."
          body="Pick a folder or documents and MindMesh will generate flashcards from them."
          action={
            <Button variant="brand" onClick={() => setCreating(true)}>
              <Sparkles className="h-4 w-4" /> Generate your first deck
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {(decksQ.data ?? []).map((d) => (
            <div
              key={d.id}
              className="group flex flex-col rounded-xl border border-border/60 bg-surface/40 p-4 transition hover:border-brand/50"
            >
              <div className="mb-3 flex items-start justify-between gap-2">
                <h3 className="font-display text-lg leading-tight">{d.name}</h3>
                <button
                  onClick={async () => {
                    if (!confirm(`Delete "${d.name}"?`)) return;
                    await del({ data: { deckId: d.id } });
                    qc.invalidateQueries({ queryKey: ["decks"] });
                    toast.success("Deck deleted");
                  }}
                  className="opacity-0 transition group-hover:opacity-100"
                >
                  <Trash2 className="h-4 w-4 text-muted-foreground hover:text-destructive" />
                </button>
              </div>
              <p className="mb-4 flex-1 text-xs text-muted-foreground">{d.description}</p>
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>{d.card_count} cards</span>
                <Button size="sm" variant="brand" onClick={() => setActiveDeck(d.id)}>
                  Study
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </ModulePage>
  );
}

function GenerateDeckDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const gen = useServerFn(generateFlashcardDeck);
  const [scope, setScope] = useState<StudyScope>({ folderId: null, documentIds: [] });
  const [name, setName] = useState("");
  const [count, setCount] = useState(10);
  const mut = useMutation({
    mutationFn: () =>
      gen({
        data: {
          name: name || undefined,
          folderId: scope.folderId,
          documentIds: scope.documentIds.length > 0 ? scope.documentIds : undefined,
          count,
        },
      }),
    onSuccess: (r) => {
      toast.success(`Generated ${r.count} cards`);
      qc.invalidateQueries({ queryKey: ["decks"] });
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
        <h2 className="mb-1 font-display text-2xl">New flashcard deck</h2>
        <p className="mb-5 text-sm text-muted-foreground">Choose a folder or specific documents to generate cards from.</p>
        <div className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Deck name (optional)
            </label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Chapter 4 – Thermodynamics"
              className="w-full rounded-lg border border-border/70 bg-background px-3 py-2 text-sm outline-none focus:border-brand"
            />
          </div>
          <StudySelector value={scope} onChange={setScope} compact />
          <div>
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Cards: {count}
            </label>
            <input
              type="range"
              min={3}
              max={30}
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
              className="w-full accent-brand"
            />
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

function DeckStudy({ deckId, onBack }: { deckId: string; onBack: () => void }) {
  const get = useServerFn(getDeck);
  const rate = useServerFn(rateFlashcard);
  const qc = useQueryClient();
  const deckQ = useQuery({ queryKey: ["deck", deckId], queryFn: () => get({ data: { deckId } }) });
  const [idx, setIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);

  if (deckQ.isLoading || !deckQ.data) {
    return (
      <div className="flex justify-center py-24">
        <Loader2 className="h-6 w-6 animate-spin text-brand" />
      </div>
    );
  }
  const { deck, cards } = deckQ.data;
  const card = cards[idx];
  const done = idx >= cards.length;

  return (
    <ModulePage
      eyebrow="Study"
      title={deck.name}
      description={deck.description ?? ""}
      icon={Layers}
      actions={
        <Button variant="ghost" onClick={onBack}>
          ← Back to decks
        </Button>
      }
    >
      {done || cards.length === 0 ? (
        <EmptyState
          title="Session complete."
          body={`You reviewed ${cards.length} card${cards.length === 1 ? "" : "s"}.`}
          action={
            <div className="flex gap-2">
              <Button variant="brand" onClick={() => { setIdx(0); setFlipped(false); }}>
                <RotateCw className="h-4 w-4" /> Restart
              </Button>
              <Button variant="ghost" onClick={onBack}>Back</Button>
            </div>
          }
        />
      ) : (
        <div className="mx-auto max-w-2xl">
          <div className="mb-3 flex items-center justify-between text-xs text-muted-foreground">
            <span>{idx + 1} / {cards.length}</span>
            <span>Difficulty: {card.difficulty} · Reviews: {card.review_count}</span>
          </div>
          <button
            onClick={() => setFlipped((v) => !v)}
            className="flex min-h-[280px] w-full flex-col items-center justify-center rounded-2xl border border-border/60 bg-surface/40 p-8 text-center transition hover:border-brand/50"
          >
            <div className="mb-3 text-[11px] uppercase tracking-wider text-brand">
              {flipped ? "Answer" : "Question"}
            </div>
            <div className="font-display text-2xl leading-snug">
              {flipped ? card.back : card.front}
            </div>
            <div className="mt-6 text-xs text-muted-foreground">Click to flip</div>
          </button>
          <div className="mt-4 grid grid-cols-4 gap-2">
            {(["again", "hard", "good", "easy"] as const).map((r) => (
              <Button
                key={r}
                variant={r === "again" ? "destructive" : r === "easy" ? "brand" : "outline"}
                onClick={async () => {
                  await rate({ data: { cardId: card.id, rating: r } });
                  qc.invalidateQueries({ queryKey: ["deck", deckId] });
                  setFlipped(false);
                  setIdx((i) => i + 1);
                }}
                className={cn("capitalize", !flipped && "opacity-60")}
                disabled={!flipped}
              >
                {r}
              </Button>
            ))}
          </div>
        </div>
      )}
    </ModulePage>
  );
}