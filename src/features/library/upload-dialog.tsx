import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Upload, X, FileText, Loader2, CheckCircle2, AlertCircle } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { uploadDocument } from "./api";
import { useServerFn } from "@tanstack/react-start";
import { ingestDocument } from "@/lib/rag.functions";
import { cn } from "@/lib/utils";

type Item = { file: File; status: "pending" | "uploading" | "done" | "error"; error?: string };

const MAX_MB = 50;

export function UploadDialog({
  open,
  onOpenChange,
  folderId,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  folderId: string | null;
}) {
  const [items, setItems] = useState<Item[]>([]);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const qc = useQueryClient();
  const ingest = useServerFn(ingestDocument);

  const addFiles = (files: FileList | File[]) => {
    const arr = Array.from(files);
    const accepted: Item[] = [];
    for (const f of arr) {
      if (f.size > MAX_MB * 1024 * 1024) {
        toast.error(`${f.name} is larger than ${MAX_MB}MB`);
        continue;
      }
      accepted.push({ file: f, status: "pending" });
    }
    setItems((prev) => [...prev, ...accepted]);
  };

  const remove = (idx: number) => setItems((p) => p.filter((_, i) => i !== idx));

  const mutation = useMutation({
    mutationFn: async () => {
      for (let i = 0; i < items.length; i++) {
        if (items[i].status === "done") continue;
        setItems((prev) => prev.map((it, idx) => (idx === i ? { ...it, status: "uploading" } : it)));
        try {
          const doc = await uploadDocument({ file: items[i].file, folderId });
          setItems((prev) => prev.map((it, idx) => (idx === i ? { ...it, status: "done" } : it)));
          // Fire and forget: index for RAG (PDF/text only). Errors surface in Library card status.
          if (doc.doc_type === "pdf" || doc.doc_type === "note") {
            ingest({ data: { documentId: doc.id } }).catch((err) => {
              console.error("ingest failed", err);
            });
          }
        } catch (e) {
          const msg = e instanceof Error ? e.message : "Upload failed";
          setItems((prev) =>
            prev.map((it, idx) => (idx === i ? { ...it, status: "error", error: msg } : it)),
          );
        }
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["documents"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
      qc.invalidateQueries({ queryKey: ["recent-documents"] });
      qc.invalidateQueries({ queryKey: ["tags"] });
    },
  });

  const anyDone = items.some((i) => i.status === "done");
  const allDone = items.length > 0 && items.every((i) => i.status === "done");

  const close = () => {
    if (mutation.isPending) return;
    onOpenChange(false);
    setTimeout(() => setItems([]), 200);
  };

  return (
    <Dialog open={open} onOpenChange={(v) => (v ? onOpenChange(true) : close())}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Upload to library</DialogTitle>
          <DialogDescription>
            PDFs, slides, Word docs, notes, and images. Up to {MAX_MB}MB per file.
          </DialogDescription>
        </DialogHeader>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
          }}
          className={cn(
            "flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-8 text-center transition",
            dragging ? "border-brand bg-brand/5" : "border-border/70 bg-surface/40",
          )}
        >
          <Upload className="h-6 w-6 text-muted-foreground" />
          <p className="mt-3 text-sm font-medium">Drop files here</p>
          <p className="text-xs text-muted-foreground">or</p>
          <Button
            variant="outline"
            size="sm"
            className="mt-2"
            onClick={() => inputRef.current?.click()}
            disabled={mutation.isPending}
          >
            Browse files
          </Button>
          <input
            ref={inputRef}
            type="file"
            multiple
            hidden
            accept=".pdf,.pptx,.ppt,.docx,.doc,.txt,.md,image/*"
            onChange={(e) => e.target.files && addFiles(e.target.files)}
          />
        </div>

        {items.length > 0 && (
          <ul className="max-h-56 space-y-1.5 overflow-y-auto">
            {items.map((it, idx) => (
              <li
                key={idx}
                className="flex items-center gap-3 rounded-lg border border-border/60 bg-surface/40 px-3 py-2 text-sm"
              >
                <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <div className="truncate">{it.file.name}</div>
                  <div className="text-[11px] text-muted-foreground">
                    {(it.file.size / 1024).toFixed(0)} KB
                    {it.status === "error" && <span className="text-destructive"> · {it.error}</span>}
                  </div>
                </div>
                {it.status === "uploading" && <Loader2 className="h-4 w-4 animate-spin text-brand" />}
                {it.status === "done" && <CheckCircle2 className="h-4 w-4 text-emerald-500" />}
                {it.status === "error" && <AlertCircle className="h-4 w-4 text-destructive" />}
                {it.status === "pending" && (
                  <button onClick={() => remove(idx)} className="text-muted-foreground hover:text-foreground">
                    <X className="h-4 w-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={close} disabled={mutation.isPending}>
            {allDone ? "Done" : "Cancel"}
          </Button>
          <Button
            variant="brand"
            onClick={() => mutation.mutate()}
            disabled={mutation.isPending || items.length === 0 || allDone}
          >
            {mutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Uploading…
              </>
            ) : anyDone ? (
              "Upload remaining"
            ) : (
              `Upload ${items.length || ""}`.trim()
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
