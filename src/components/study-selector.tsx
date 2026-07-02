import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { FileText, Folder as FolderIcon, Check } from "lucide-react";
import { useMemo } from "react";
import { cn } from "@/lib/utils";
import { listFoldersFlat, listScopedDocuments } from "@/lib/study.functions";

export type StudyScope = {
  folderId: string | null;
  documentIds: string[];
};

export function StudySelector({
  value,
  onChange,
  compact = false,
}: {
  value: StudyScope;
  onChange: (next: StudyScope) => void;
  compact?: boolean;
}) {
  const listFolders = useServerFn(listFoldersFlat);
  const listDocs = useServerFn(listScopedDocuments);
  const foldersQ = useQuery({ queryKey: ["study-folders"], queryFn: () => listFolders() });
  const docsQ = useQuery({
    queryKey: ["study-docs", value.folderId],
    queryFn: () => listDocs({ data: { folderId: value.folderId } }),
  });

  const folders = foldersQ.data ?? [];
  const docs = docsQ.data ?? [];
  const readyDocs = useMemo(() => docs.filter((d) => d.status === "ready"), [docs]);
  const otherDocs = useMemo(() => docs.filter((d) => d.status !== "ready"), [docs]);

  return (
    <div className={cn("space-y-4", compact ? "" : "rounded-xl border border-border/60 bg-surface/30 p-4")}>
      <div>
        <label className="mb-2 flex items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          <FolderIcon className="h-3 w-3" /> Folder
        </label>
        <select
          value={value.folderId ?? ""}
          onChange={(e) =>
            onChange({
              folderId: e.target.value ? e.target.value : null,
              documentIds: [],
            })
          }
          className="w-full rounded-lg border border-border/70 bg-background px-3 py-2 text-sm outline-none focus:border-brand"
        >
          <option value="">All folders</option>
          {folders.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <label className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            <FileText className="h-3 w-3" /> Documents
          </label>
          {readyDocs.length > 0 && (
            <div className="flex gap-2 text-[11px]">
              <button
                onClick={() => onChange({ ...value, documentIds: readyDocs.map((d) => d.id) })}
                className="text-brand hover:underline"
              >
                Select all
              </button>
              {value.documentIds.length > 0 && (
                <button
                  onClick={() => onChange({ ...value, documentIds: [] })}
                  className="text-muted-foreground hover:text-foreground"
                >
                  Clear
                </button>
              )}
            </div>
          )}
        </div>

        {docs.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border/60 p-3 text-xs text-muted-foreground">
            {value.folderId ? "No documents in this folder." : "No documents yet. Upload PDFs in Library."}
          </p>
        ) : (
          <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-border/60 p-1.5">
            {readyDocs.map((d) => {
              const active = value.documentIds.includes(d.id);
              return (
                <button
                  key={d.id}
                  onClick={() =>
                    onChange({
                      ...value,
                      documentIds: active
                        ? value.documentIds.filter((x) => x !== d.id)
                        : [...value.documentIds, d.id],
                    })
                  }
                  className={cn(
                    "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs",
                    active ? "bg-brand/10 text-brand" : "hover:bg-surface/60",
                  )}
                >
                  <span
                    className={cn(
                      "flex h-4 w-4 shrink-0 items-center justify-center rounded border",
                      active ? "border-brand bg-brand text-brand-foreground" : "border-border",
                    )}
                  >
                    {active && <Check className="h-3 w-3" />}
                  </span>
                  <FileText className="h-3.5 w-3.5 shrink-0 opacity-70" />
                  <span className="truncate">{d.title}</span>
                </button>
              );
            })}
            {otherDocs.map((d) => (
              <div
                key={d.id}
                className="flex items-center gap-2 rounded px-2 py-1.5 text-xs text-muted-foreground opacity-60"
                title="Not indexed yet"
              >
                <FileText className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{d.title}</span>
                <span className="ml-auto text-[10px] uppercase">{d.status}</span>
              </div>
            ))}
          </div>
        )}
        {value.documentIds.length > 0 && (
          <p className="mt-2 text-[11px] text-muted-foreground">
            {value.documentIds.length} selected
          </p>
        )}
      </div>
    </div>
  );
}