import { extractText, getDocumentProxy } from "unpdf";

export type PageChunk = { pageNumber: number | null; content: string };

const MAX_CHUNK = 1200;
const OVERLAP = 200;

function splitPage(pageText: string, pageNumber: number | null): PageChunk[] {
  const clean = pageText.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  if (clean.length <= MAX_CHUNK) return [{ pageNumber, content: clean }];
  const chunks: PageChunk[] = [];
  let start = 0;
  while (start < clean.length) {
    const end = Math.min(clean.length, start + MAX_CHUNK);
    // Try to break on sentence boundary near end
    let cut = end;
    if (end < clean.length) {
      const window = clean.slice(start, end);
      const lastPunct = Math.max(window.lastIndexOf(". "), window.lastIndexOf("? "), window.lastIndexOf("! "));
      if (lastPunct > MAX_CHUNK * 0.5) cut = start + lastPunct + 1;
    }
    chunks.push({ pageNumber, content: clean.slice(start, cut).trim() });
    if (cut >= clean.length) break;
    start = Math.max(cut - OVERLAP, start + 1);
  }
  return chunks;
}

export async function parsePdfToPageChunks(bytes: Uint8Array): Promise<{ chunks: PageChunk[]; pageCount: number }> {
  const pdf = await getDocumentProxy(bytes);
  const { totalPages, text } = await extractText(pdf, { mergePages: false });
  const pages = Array.isArray(text) ? text : [String(text ?? "")];
  const chunks: PageChunk[] = [];
  pages.forEach((pageText, idx) => {
    chunks.push(...splitPage(pageText ?? "", idx + 1));
  });
  return { chunks, pageCount: totalPages };
}

export function chunkPlainText(text: string): PageChunk[] {
  return splitPage(text, null);
}