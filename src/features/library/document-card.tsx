import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  FileText,
  FileImage,
  FileType,
  Presentation,
  StickyNote,
  Star,
  MoreVertical,
  Pencil,
  FolderInput,
  Tag,
  Trash2,
  RotateCcw,
  X,
  Download,
  Loader2,
  Sparkles,
  AlertCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useServerFn } from "@tanstack/react-start";
import { ingestDocument } from "@/lib/rag.functions";
import {
  deleteDocumentForever,
  getSignedUrl,
  moveDocument,
  renameDocument,
  restoreDocument,
  setDocumentTags,
  toggleFavorite,
  trashDocument,
  type Document,
  type Folder,
} from "./api";

const typeIcon = {
  pdf: FileText,
  ppt: Presentation,
  docx: FileType,
  note: StickyNote,
  image: FileImage,
  other: FileText,
} as const;

const typeLabel = {
  pdf: "PDF",
  ppt: "Slides",
  docx: "Doc",
  note: "Note",
  image: "Image",
  other: "File",
} as const;

export function DocumentCard({ doc, folders }: { doc: Document; folders: Folder[] }) {
  const qc = useQueryClient();
  const [dialog, setDialog] = useState<"rename" | "move" | "tags" | null>(null);
  const Icon = typeIcon[doc.doc_type];
  const ingest = useServerFn(ingestDocument);
  const canIndex = doc.doc_type === "pdf" || doc.doc_type === "note";

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["documents"] });
    qc.invalidateQueries({ queryKey: ["tags"] });
    qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
  };

  const ingestMut = useMutation({
    mutationFn: () => ingest({ data: { documentId: doc.id } }),
    onSuccess: () => {
      invalidate();
      toast.success("Indexed for AI Tutor");
    },
    onError: (e: unknown) => {
      const msg = e instanceof Error ? e.message : "Indexing failed";
      toast.error(msg);
      invalidate();
    },
  });

  const favMut = useMutation({
    mutationFn: () => toggleFavorite(doc.id, !doc.is_favorite),
    onSuccess: invalidate,
  });
  const trashMut = useMutation({
    mutationFn: () => trashDocument(doc.id),
    onSuccess: () => {
      invalidate();
      toast.success("Moved to trash");
    },
  });
  const restoreMut = useMutation({
    mutationFn: () => restoreDocument(doc.id),
    onSuccess: () => {
      invalidate();
      toast.success("Restored");
    },
  });
  const deleteMut = useMutation({
    mutationFn: () => deleteDocumentForever(doc.id),
    onSuccess: () => {
      invalidate();
      toast.success("Deleted");
    },
  });

  const openFile = async () => {
    if (!doc.file_path) return;
    const url = await getSignedUrl(doc.file_path);
    if (url) window.open(url, "_blank");
    else toast.error("Couldn't open file");
  };

  return (
    <>
      <div className="group relative flex flex-col rounded-xl border border-border/60 bg-surface/40 p-4 transition hover:border-border hover:bg-surface/60">
        <div className="flex items-start justify-between gap-2">
          <button
            onClick={openFile}
            className="flex min-w-0 flex-1 items-start gap-3 text-left"
          >
            <span
              className={cn(
                "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg",
                doc.is_trashed ? "bg-muted text-muted-foreground" : "bg-brand/10 text-brand",
              )}
            >
              <Icon className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">{doc.title}</div>
              <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <span>{typeLabel[doc.doc_type]}</span>
                {doc.file_size && <span>· {(doc.file_size / 1024 / 1024).toFixed(1)} MB</span>}
                {doc.status === "processing" && (
                  <span className="flex items-center gap-1 text-brand">· <Loader2 className="h-3 w-3 animate-spin" /> Indexing</span>
                )}
                {doc.status === "uploading" && canIndex && (
                  <span className="flex items-center gap-1 text-muted-foreground">· <Loader2 className="h-3 w-3 animate-spin" /> Queued</span>
                )}
                {doc.status === "failed" && (
                  <span className="flex items-center gap-1 text-destructive">· <AlertCircle className="h-3 w-3" /> Failed</span>
                )}
              </div>
            </div>
          </button>
          <div className="flex items-center gap-0.5">
            {!doc.is_trashed && (
              <button
                onClick={() => favMut.mutate()}
                className={cn(
                  "rounded p-1.5 transition",
                  doc.is_favorite ? "text-amber-400" : "text-muted-foreground opacity-0 hover:text-foreground group-hover:opacity-100",
                )}
                title={doc.is_favorite ? "Unfavorite" : "Favorite"}
              >
                <Star className={cn("h-4 w-4", doc.is_favorite && "fill-current")} />
              </button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="rounded p-1.5 text-muted-foreground opacity-0 hover:bg-muted hover:text-foreground group-hover:opacity-100">
                  <MoreVertical className="h-4 w-4" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {!doc.is_trashed ? (
                  <>
                    <DropdownMenuItem onClick={openFile}>
                      <Download className="h-4 w-4" /> Open
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setDialog("rename")}>
                      <Pencil className="h-4 w-4" /> Rename
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setDialog("move")}>
                      <FolderInput className="h-4 w-4" /> Move to folder
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setDialog("tags")}>
                      <Tag className="h-4 w-4" /> Edit tags
                    </DropdownMenuItem>
                    {canIndex && (
                      <DropdownMenuItem onClick={() => ingestMut.mutate()} disabled={ingestMut.isPending || doc.status === "processing"}>
                        <Sparkles className="h-4 w-4" /> {doc.status === "ready" ? "Reindex for AI" : "Index for AI"}
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={() => trashMut.mutate()} className="text-destructive">
                      <Trash2 className="h-4 w-4" /> Move to trash
                    </DropdownMenuItem>
                  </>
                ) : (
                  <>
                    <DropdownMenuItem onClick={() => restoreMut.mutate()}>
                      <RotateCcw className="h-4 w-4" /> Restore
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => {
                        if (confirm("Permanently delete this file? This cannot be undone.")) deleteMut.mutate();
                      }}
                      className="text-destructive"
                    >
                      <Trash2 className="h-4 w-4" /> Delete forever
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {doc.tags && doc.tags.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1">
            {doc.tags.slice(0, 4).map((t) => (
              <Badge key={t} variant="secondary" className="text-[10px] font-normal">
                {t}
              </Badge>
            ))}
            {doc.tags.length > 4 && (
              <span className="text-[10px] text-muted-foreground">+{doc.tags.length - 4}</span>
            )}
          </div>
        )}
      </div>

      {dialog === "rename" && (
        <RenameDialog doc={doc} onClose={() => setDialog(null)} onDone={invalidate} />
      )}
      {dialog === "move" && (
        <MoveDialog doc={doc} folders={folders} onClose={() => setDialog(null)} onDone={invalidate} />
      )}
      {dialog === "tags" && (
        <TagsDialog doc={doc} onClose={() => setDialog(null)} onDone={invalidate} />
      )}
    </>
  );
}

function RenameDialog({ doc, onClose, onDone }: { doc: Document; onClose: () => void; onDone: () => void }) {
  const [title, setTitle] = useState(doc.title);
  const mut = useMutation({
    mutationFn: () => renameDocument(doc.id, title.trim()),
    onSuccess: () => {
      onDone();
      toast.success("Renamed");
      onClose();
    },
  });
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Rename document</DialogTitle>
        </DialogHeader>
        <Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} />
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="brand" onClick={() => mut.mutate()} disabled={!title.trim() || mut.isPending}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function MoveDialog({ doc, folders, onClose, onDone }: { doc: Document; folders: Folder[]; onClose: () => void; onDone: () => void }) {
  const [folderId, setFolderId] = useState<string>(doc.folder_id ?? "__root");
  const mut = useMutation({
    mutationFn: () => moveDocument(doc.id, folderId === "__root" ? null : folderId),
    onSuccess: () => {
      onDone();
      toast.success("Moved");
      onClose();
    },
  });
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Move to folder</DialogTitle>
          <DialogDescription>Choose a destination folder.</DialogDescription>
        </DialogHeader>
        <Select value={folderId} onValueChange={setFolderId}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__root">Unsorted (no folder)</SelectItem>
            {folders.map((f) => (
              <SelectItem key={f.id} value={f.id}>{f.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="brand" onClick={() => mut.mutate()} disabled={mut.isPending}>Move</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function TagsDialog({ doc, onClose, onDone }: { doc: Document; onClose: () => void; onDone: () => void }) {
  const [tags, setTags] = useState<string[]>(doc.tags ?? []);
  const [input, setInput] = useState("");
  const mut = useMutation({
    mutationFn: () => setDocumentTags(doc.id, tags),
    onSuccess: () => {
      onDone();
      toast.success("Tags saved");
      onClose();
    },
  });
  const add = () => {
    const v = input.trim();
    if (!v || tags.includes(v)) return;
    setTags([...tags, v]);
    setInput("");
  };
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Edit tags</DialogTitle>
          <DialogDescription>Press Enter to add each tag.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-1.5">
          {tags.map((t) => (
            <Badge key={t} variant="secondary" className="gap-1">
              {t}
              <button onClick={() => setTags(tags.filter((x) => x !== t))}>
                <X className="h-3 w-3" />
              </button>
            </Badge>
          ))}
          {tags.length === 0 && <span className="text-xs text-muted-foreground">No tags yet.</span>}
        </div>
        <Input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Add a tag…"
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
        />
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="brand" onClick={() => mut.mutate()} disabled={mut.isPending}>
            {mut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
