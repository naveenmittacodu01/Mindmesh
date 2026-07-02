import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

export type Document = Tables<"documents">;
export type Folder = Tables<"folders">;

export type LibraryFilter =
  | { kind: "all" }
  | { kind: "favorites" }
  | { kind: "trash" }
  | { kind: "folder"; folderId: string | null } // null = root (no folder)
  | { kind: "tag"; tag: string };

export async function fetchFolders(): Promise<Folder[]> {
  const { data, error } = await supabase
    .from("folders")
    .select("*")
    .order("name", { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export async function fetchDocuments(filter: LibraryFilter, search: string): Promise<Document[]> {
  let q = supabase.from("documents").select("*").order("updated_at", { ascending: false });

  if (filter.kind === "trash") {
    q = q.eq("is_trashed", true);
  } else {
    q = q.eq("is_trashed", false);
    if (filter.kind === "favorites") q = q.eq("is_favorite", true);
    if (filter.kind === "folder") {
      q = filter.folderId === null ? q.is("folder_id", null) : q.eq("folder_id", filter.folderId);
    }
    if (filter.kind === "tag") q = q.contains("tags", [filter.tag]);
  }
  if (search.trim()) q = q.ilike("title", `%${search.trim()}%`);

  const { data, error } = await q;
  if (error) throw error;
  return data ?? [];
}

export async function fetchAllTags(): Promise<{ tag: string; count: number }[]> {
  const { data, error } = await supabase
    .from("documents")
    .select("tags")
    .eq("is_trashed", false);
  if (error) throw error;
  const counts = new Map<string, number>();
  for (const row of data ?? []) {
    for (const t of row.tags ?? []) counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count);
}

function inferDocType(mime: string, name: string): Document["doc_type"] {
  const lower = name.toLowerCase();
  if (mime === "application/pdf" || lower.endsWith(".pdf")) return "pdf";
  if (lower.endsWith(".pptx") || lower.endsWith(".ppt") || mime.includes("presentation")) return "ppt";
  if (lower.endsWith(".docx") || lower.endsWith(".doc") || mime.includes("word")) return "docx";
  if (lower.endsWith(".md") || lower.endsWith(".txt") || mime.startsWith("text/")) return "note";
  if (mime.startsWith("image/")) return "image";
  return "other";
}

export async function uploadDocument(params: {
  file: File;
  folderId: string | null;
  onProgress?: (pct: number) => void;
}): Promise<Document> {
  const { file, folderId } = params;
  const { data: userData, error: userErr } = await supabase.auth.getUser();
  if (userErr || !userData.user) throw new Error("Not signed in");
  const userId = userData.user.id;

  const docId = crypto.randomUUID();
  const safeName = file.name.replace(/[^\w.\-]+/g, "_");
  const filePath = `${userId}/${docId}/${safeName}`;

  const { error: upErr } = await supabase.storage
    .from("documents")
    .upload(filePath, file, { cacheControl: "3600", upsert: false, contentType: file.type });
  if (upErr) throw upErr;
  params.onProgress?.(100);

  const doc_type = inferDocType(file.type, file.name);
  const title = file.name.replace(/\.[^.]+$/, "");

  const { data, error } = await supabase
    .from("documents")
    .insert({
      id: docId,
      user_id: userId,
      folder_id: folderId,
      title,
      file_path: filePath,
      file_size: file.size,
      mime_type: file.type || null,
      doc_type,
      status: doc_type === "pdf" || doc_type === "note" ? "uploading" : "ready",
      tags: [],
    })
    .select()
    .single();
  if (error) {
    await supabase.storage.from("documents").remove([filePath]);
    throw error;
  }
  return data;
}

export async function toggleFavorite(id: string, next: boolean) {
  const { error } = await supabase.from("documents").update({ is_favorite: next }).eq("id", id);
  if (error) throw error;
}

export async function renameDocument(id: string, title: string) {
  const { error } = await supabase.from("documents").update({ title }).eq("id", id);
  if (error) throw error;
}

export async function moveDocument(id: string, folderId: string | null) {
  const { error } = await supabase.from("documents").update({ folder_id: folderId }).eq("id", id);
  if (error) throw error;
}

export async function setDocumentTags(id: string, tags: string[]) {
  const clean = Array.from(new Set(tags.map((t) => t.trim()).filter(Boolean)));
  const { error } = await supabase.from("documents").update({ tags: clean }).eq("id", id);
  if (error) throw error;
}

export async function trashDocument(id: string) {
  const { error } = await supabase
    .from("documents")
    .update({ is_trashed: true, trashed_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw error;
}

export async function restoreDocument(id: string) {
  const { error } = await supabase
    .from("documents")
    .update({ is_trashed: false, trashed_at: null })
    .eq("id", id);
  if (error) throw error;
}

export async function deleteDocumentForever(id: string) {
  const { data: doc, error: fetchErr } = await supabase
    .from("documents")
    .select("file_path")
    .eq("id", id)
    .single();
  if (fetchErr) throw fetchErr;
  if (doc?.file_path) {
    await supabase.storage.from("documents").remove([doc.file_path]);
  }
  const { error } = await supabase.from("documents").delete().eq("id", id);
  if (error) throw error;
}

export async function createFolder(name: string, parentId: string | null): Promise<Folder> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Not signed in");
  const { data, error } = await supabase
    .from("folders")
    .insert({ name, parent_id: parentId, user_id: userData.user.id })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function renameFolder(id: string, name: string) {
  const { error } = await supabase.from("folders").update({ name }).eq("id", id);
  if (error) throw error;
}

export async function deleteFolder(id: string) {
  // Detach documents to root; child folders cascade-detach to parent.
  await supabase.from("documents").update({ folder_id: null }).eq("folder_id", id);
  await supabase.from("folders").update({ parent_id: null }).eq("parent_id", id);
  const { error } = await supabase.from("folders").delete().eq("id", id);
  if (error) throw error;
}

export async function getSignedUrl(filePath: string): Promise<string | null> {
  const { data, error } = await supabase.storage.from("documents").createSignedUrl(filePath, 3600);
  if (error) return null;
  return data.signedUrl;
}
