import pdfParse from "pdf-parse/lib/pdf-parse.js";

/** A problem with the file itself: retrying cannot help. */
export class PermanentError extends Error {}
export const MAX_CHUNKS = 500;

export async function extractText(data: Buffer, mime: string): Promise<string> {
  let text: string;
  if (mime === "application/pdf") {
    try {
      // pdf.js misreads Node's pooled buffers, so give it a private copy
      text = (await pdfParse(new Uint8Array(data) as Buffer)).text;
    } catch (e: any) {
      throw new PermanentError(/password/i.test(`${e?.name} ${e?.message}`) ? "Password-protected PDFs are not supported." : "This PDF is damaged or cannot be read.");
    }
  } else {
    const utf16 = data[0] === 0xff && data[1] === 0xfe;
    try { text = new TextDecoder(utf16 ? "utf-16le" : "utf-8", { fatal: true }).decode(data); }
    catch { throw new PermanentError("The text file is not valid UTF-8."); }
    if (text.includes("\0")) throw new PermanentError("The file looks like binary data, not text.");
  }
  text = text.replace(/\0/g, "");
  if (text.replace(/\s/g, "").length < 30) throw new PermanentError("The document contains too little extractable text. Scanned PDFs need OCR before upload.");
  return text;
}
export function chunks(text: string, size = 1100, overlap = 160) {
  const clean = text.replace(/\r/g, "").replace(/[ \t]+/g, " ").trim();
  const out: string[] = [];
  let start = 0;
  while (start < clean.length) {
    let end = Math.min(start + size, clean.length);
    if (end < clean.length) {
      const boundary = clean.lastIndexOf(" ", end);
      if (boundary > start + size * 0.65) end = boundary;
    }
    const part = clean.slice(start, end).trim();
    if (part) out.push(part);
    if (end >= clean.length) break;
    start = Math.max(start + 1, end - overlap);
  }
  // Refuse rather than silently index only the beginning
  if (out.length > MAX_CHUNKS) throw new PermanentError("The document is too large to index. Split it into smaller files.");
  return out;
}
