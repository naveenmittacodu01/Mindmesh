import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Library as LibraryIcon,
  Upload,
  Search,
  Star,
  Trash2,
  Files,
  Tag as TagIcon,
  Inbox,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  fetchDocuments,
  fetchFolders,
  fetchAllTags,
  type LibraryFilter,
} from "@/features/library/api";
import { FolderTree } from "@/features/library/folder-tree";
import { UploadDialog } from "@/features/library/upload-dialog";
import { DocumentCard } from "@/features/library/document-card";

export const Route = createFileRoute("/_authenticated/library")({
  head: () => ({ meta: [{ title: "Library — MindMesh" }] }),
  component: LibraryPage,
});

function LibraryPage() {
  const [filter, setFilter] = useState<LibraryFilter>({ kind: "all" });
  const [search, setSearch] = useState("");
  const [uploadOpen, setUploadOpen] = useState(false);

  const foldersQ = useQuery({ queryKey: ["folders"], queryFn: fetchFolders });
  const docsQ = useQuery({
    queryKey: ["documents", filter, search],
    queryFn: () => fetchDocuments(filter, search),
  });
  const tagsQ = useQuery({ queryKey: ["tags"], queryFn: fetchAllTags });

  const folders = foldersQ.data ?? [];
  const docs = docsQ.data ?? [];
  const tags = tagsQ.data ?? [];

  const uploadFolderId = filter.kind === "folder" ? filter.folderId : null;

  const filterLabel = useMemo(() => {
    switch (filter.kind) {
      case "all": return "All files";
      case "favorites": return "Favorites";
      case "trash": return "Trash";
      case "tag": return `#${filter.tag}`;
      case "folder":
        if (filter.folderId === null) return "Unsorted";
        return folders.find((f) => f.id === filter.folderId)?.name ?? "Folder";
    }
  }, [filter, folders]);

  return (
    <div className="flex h-[calc(100vh-3.5rem)] min-h-0">
      {/* Left rail */}
      <aside className="hidden w-64 shrink-0 flex-col overflow-y-auto border-r border-border/60 bg-sidebar/40 lg:flex">
        <div className="px-3 pt-4">
          <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Library</div>
          <div className="mt-1 space-y-0.5">
            <RailButton
              label="All files"
              icon={Files}
              active={filter.kind === "all"}
              onClick={() => setFilter({ kind: "all" })}
            />
            <RailButton
              label="Favorites"
              icon={Star}
              active={filter.kind === "favorites"}
              onClick={() => setFilter({ kind: "favorites" })}
            />
            <RailButton
              label="Trash"
              icon={Trash2}
              active={filter.kind === "trash"}
              onClick={() => setFilter({ kind: "trash" })}
            />
          </div>
        </div>

        <FolderTree folders={folders} filter={filter} onSelect={setFilter} />

        {tags.length > 0 && (
          <div className="mt-4 px-3">
            <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Tags</div>
            <div className="mt-2 flex flex-wrap gap-1">
              {tags.map(({ tag, count }) => {
                const active = filter.kind === "tag" && filter.tag === tag;
                return (
                  <button
                    key={tag}
                    onClick={() => setFilter({ kind: "tag", tag })}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] transition",
                      active
                        ? "border-brand/60 bg-brand/15 text-foreground"
                        : "border-border/60 bg-surface/40 text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <TagIcon className="h-2.5 w-2.5" />
                    {tag}
                    <span className="text-muted-foreground">{count}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="mt-auto p-3">
          <Button variant="brand" className="w-full" onClick={() => setUploadOpen(true)}>
            <Upload className="h-4 w-4" /> Upload
          </Button>
        </div>
      </aside>

      {/* Main pane */}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="border-b border-border/60 bg-background/60 px-6 py-5 backdrop-blur">
          <div className="flex items-center gap-3 text-xs uppercase tracking-wider text-brand">
            <LibraryIcon className="h-3.5 w-3.5" />
            Library
          </div>
          <div className="mt-1 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="font-display text-3xl leading-tight">{filterLabel}</h1>
              <p className="mt-0.5 text-sm text-muted-foreground">
                {docsQ.isLoading ? "Loading…" : `${docs.length} ${docs.length === 1 ? "item" : "items"}`}
                {filter.kind === "tag" && (
                  <Badge variant="secondary" className="ml-2">
                    tag: {filter.tag}
                    <button onClick={() => setFilter({ kind: "all" })} className="ml-1">
                      ×
                    </button>
                  </Badge>
                )}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search titles…"
                  className="h-9 w-64 border-border/60 bg-surface/60 pl-8"
                />
              </div>
              <Button variant="brand" onClick={() => setUploadOpen(true)}>
                <Upload className="h-4 w-4" /> Upload
              </Button>
            </div>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-6">
          {docsQ.isLoading ? (
            <SkeletonGrid />
          ) : docs.length === 0 ? (
            <EmptyState
              onUpload={() => setUploadOpen(true)}
              filterKind={filter.kind}
            />
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              {docs.map((doc) => (
                <DocumentCard key={doc.id} doc={doc} folders={folders} />
              ))}
            </div>
          )}
        </div>
      </div>

      <UploadDialog open={uploadOpen} onOpenChange={setUploadOpen} folderId={uploadFolderId} />
    </div>
  );
}

function RailButton({
  label,
  icon: Icon,
  active,
  onClick,
}: {
  label: string;
  icon: typeof Files;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-md px-3 py-1.5 text-sm transition",
        active
          ? "bg-sidebar-accent text-foreground"
          : "text-sidebar-foreground/75 hover:bg-sidebar-accent/60 hover:text-foreground",
      )}
    >
      <Icon className="h-4 w-4" />
      {label}
    </button>
  );
}

function EmptyState({ onUpload, filterKind }: { onUpload: () => void; filterKind: LibraryFilter["kind"] }) {
  const copy =
    filterKind === "trash"
      ? { title: "Trash is empty.", body: "Documents you delete land here for 30 days before being purged." }
      : filterKind === "favorites"
        ? { title: "No favorites yet.", body: "Star documents you come back to often — they'll show up here." }
        : { title: "Nothing here yet.", body: "Upload a PDF, slide deck, or note. MindMesh will parse it and make it searchable." };

  return (
    <div className="mx-auto max-w-md rounded-2xl border border-dashed border-border/70 bg-surface/30 p-10 text-center">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-brand/10 text-brand">
        <Inbox className="h-5 w-5" />
      </div>
      <h3 className="mt-4 font-display text-xl">{copy.title}</h3>
      <p className="mx-auto mt-1 max-w-xs text-sm text-muted-foreground">{copy.body}</p>
      {filterKind !== "trash" && (
        <Button variant="brand" className="mt-5" onClick={onUpload}>
          <Upload className="h-4 w-4" /> Upload a file
        </Button>
      )}
    </div>
  );
}

function SkeletonGrid() {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="h-24 animate-pulse rounded-xl border border-border/60 bg-surface/30" />
      ))}
    </div>
  );
}
