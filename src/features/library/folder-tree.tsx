import { useState, useMemo } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Folder as FolderIcon, FolderOpen, Plus, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  createFolder,
  deleteFolder,
  renameFolder,
  type Folder,
  type LibraryFilter,
} from "./api";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

type Node = Folder & { children: Node[] };

function buildTree(folders: Folder[]): Node[] {
  const map = new Map<string, Node>();
  folders.forEach((f) => map.set(f.id, { ...f, children: [] }));
  const roots: Node[] = [];
  map.forEach((node) => {
    if (node.parent_id && map.has(node.parent_id)) map.get(node.parent_id)!.children.push(node);
    else roots.push(node);
  });
  return roots;
}

export function FolderTree({
  folders,
  filter,
  onSelect,
}: {
  folders: Folder[];
  filter: LibraryFilter;
  onSelect: (f: LibraryFilter) => void;
}) {
  const tree = useMemo(() => buildTree(folders), [folders]);
  const [dialog, setDialog] = useState<
    | { mode: "create"; parentId: string | null }
    | { mode: "rename"; folder: Folder }
    | null
  >(null);
  const [name, setName] = useState("");
  const qc = useQueryClient();

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["folders"] });
    qc.invalidateQueries({ queryKey: ["documents"] });
  };

  const createMut = useMutation({
    mutationFn: (v: { name: string; parentId: string | null }) => createFolder(v.name, v.parentId),
    onSuccess: () => {
      invalidate();
      toast.success("Folder created");
      setDialog(null);
      setName("");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const renameMut = useMutation({
    mutationFn: (v: { id: string; name: string }) => renameFolder(v.id, v.name),
    onSuccess: () => {
      invalidate();
      toast.success("Renamed");
      setDialog(null);
      setName("");
    },
  });
  const deleteMut = useMutation({
    mutationFn: (id: string) => deleteFolder(id),
    onSuccess: () => {
      invalidate();
      toast.success("Folder deleted");
    },
  });

  return (
    <>
      <div className="flex items-center justify-between px-3 pt-4">
        <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Folders</div>
        <button
          className="rounded p-1 text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
          onClick={() => {
            setName("");
            setDialog({ mode: "create", parentId: null });
          }}
          title="New folder"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="mt-1 space-y-0.5 px-1.5">
        <RootRow
          active={filter.kind === "folder" && filter.folderId === null}
          onClick={() => onSelect({ kind: "folder", folderId: null })}
        />
        {tree.map((n) => (
          <TreeNode
            key={n.id}
            node={n}
            depth={0}
            filter={filter}
            onSelect={onSelect}
            onCreateChild={(parentId) => {
              setName("");
              setDialog({ mode: "create", parentId });
            }}
            onRename={(folder) => {
              setName(folder.name);
              setDialog({ mode: "rename", folder });
            }}
            onDelete={(id) => {
              if (confirm("Delete this folder? Documents inside will move to All.")) deleteMut.mutate(id);
            }}
          />
        ))}
      </div>

      <Dialog open={!!dialog} onOpenChange={(v) => !v && setDialog(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{dialog?.mode === "rename" ? "Rename folder" : "New folder"}</DialogTitle>
          </DialogHeader>
          <Input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Folder name"
            onKeyDown={(e) => {
              if (e.key === "Enter" && name.trim()) {
                if (dialog?.mode === "create") createMut.mutate({ name: name.trim(), parentId: dialog.parentId });
                if (dialog?.mode === "rename") renameMut.mutate({ id: dialog.folder.id, name: name.trim() });
              }
            }}
          />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDialog(null)}>Cancel</Button>
            <Button
              variant="brand"
              disabled={!name.trim() || createMut.isPending || renameMut.isPending}
              onClick={() => {
                if (dialog?.mode === "create") createMut.mutate({ name: name.trim(), parentId: dialog.parentId });
                if (dialog?.mode === "rename") renameMut.mutate({ id: dialog.folder.id, name: name.trim() });
              }}
            >
              {dialog?.mode === "rename" ? "Save" : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function RootRow({ active, onClick }: { active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm",
        active ? "bg-sidebar-accent text-foreground" : "text-sidebar-foreground/75 hover:bg-sidebar-accent/60",
      )}
    >
      <FolderIcon className="h-4 w-4 text-muted-foreground" />
      <span>Unsorted</span>
    </button>
  );
}

function TreeNode({
  node,
  depth,
  filter,
  onSelect,
  onCreateChild,
  onRename,
  onDelete,
}: {
  node: Node;
  depth: number;
  filter: LibraryFilter;
  onSelect: (f: LibraryFilter) => void;
  onCreateChild: (parentId: string) => void;
  onRename: (f: Folder) => void;
  onDelete: (id: string) => void;
}) {
  const [open, setOpen] = useState(depth < 1);
  const active = filter.kind === "folder" && filter.folderId === node.id;
  const hasChildren = node.children.length > 0;
  return (
    <div>
      <div
        className={cn(
          "group flex items-center gap-1 rounded-md pr-1 text-sm",
          active ? "bg-sidebar-accent text-foreground" : "text-sidebar-foreground/75 hover:bg-sidebar-accent/60",
        )}
        style={{ paddingLeft: `${depth * 12 + 4}px` }}
      >
        <button
          className="p-1 text-muted-foreground"
          onClick={() => setOpen((o) => !o)}
          aria-label={open ? "Collapse" : "Expand"}
        >
          <ChevronRight
            className={cn(
              "h-3 w-3 transition-transform",
              open && "rotate-90",
              !hasChildren && "opacity-0",
            )}
          />
        </button>
        <button
          onClick={() => onSelect({ kind: "folder", folderId: node.id })}
          className="flex min-w-0 flex-1 items-center gap-2 py-1.5 text-left"
        >
          {active || open ? (
            <FolderOpen className="h-4 w-4 text-brand" />
          ) : (
            <FolderIcon className="h-4 w-4 text-muted-foreground" />
          )}
          <span className="truncate">{node.name}</span>
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              className="rounded p-1 text-muted-foreground opacity-0 hover:bg-sidebar-accent hover:text-foreground group-hover:opacity-100"
              onClick={(e) => e.stopPropagation()}
            >
              <MoreHorizontal className="h-3.5 w-3.5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => onCreateChild(node.id)}>
              <Plus className="h-4 w-4" /> New subfolder
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onRename(node)}>
              <Pencil className="h-4 w-4" /> Rename
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onDelete(node.id)} className="text-destructive">
              <Trash2 className="h-4 w-4" /> Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {open && hasChildren && (
        <div>
          {node.children.map((c) => (
            <TreeNode
              key={c.id}
              node={c}
              depth={depth + 1}
              filter={filter}
              onSelect={onSelect}
              onCreateChild={onCreateChild}
              onRename={onRename}
              onDelete={onDelete}
            />
          ))}
        </div>
      )}
    </div>
  );
}
