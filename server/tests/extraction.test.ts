import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { chunks, extractText, PermanentError } from "../src/services/extraction";

const pdf = (name: string) => readFileSync(new URL(`./fixtures/${name}.pdf`, import.meta.url));
const txt = (s: string) => extractText(Buffer.from(s), "text/plain");
const sentence = "Refunds are processed within five business days.";
/** A copy placed inside a larger pool, as small Node buffers usually are. */
const pooled = (data: Buffer) => { const b = Buffer.alloc(data.length + 4096); data.copy(b, 1000); return b.subarray(1000, 1000 + data.length); };

describe("TXT extraction", () => {
  it("reads UTF-8, a byte order mark and UTF-16", async () => {
    const text = "Café refunds take five business days — naïve résumé.";
    expect(await txt(text)).toBe(text);
    expect(await txt(`\ufeff${text}`)).toBe(text);
    expect(await extractText(Buffer.from(`\ufeff${text}`, "utf16le"), "text/plain")).toBe(text);
  });
  it.each([
    ["binary data", Buffer.from("abc\0def".repeat(20))],
    ["invalid UTF-8", Buffer.from([0xc3, 0x28, ...Buffer.alloc(60, 97)])],
    ["too little text", Buffer.from("   hi   ")],
  ])("rejects %s", async (_name, data) => {
    await expect(extractText(data, "text/plain")).rejects.toThrow(PermanentError);
  });
});

describe("PDF extraction", () => {
  it("reads a single page", async () => {
    expect(await extractText(pdf("small"), "application/pdf")).toContain(sentence);
  });
  it("reads every page of a compressed file", async () => {
    const text = await extractText(pdf("multi"), "application/pdf");
    expect(text).toContain("Page one explains refunds");
    expect(text).toContain("Page two explains VPN");
  });
  it("is reliable for buffers that share a memory pool", async () => {
    for (let i = 0; i < 3; i++) for (const name of ["small", "multi"]) await expect(extractText(pooled(pdf(name)), "application/pdf")).resolves.toBeTruthy();
  });
  it.each([
    ["scan", /OCR/],
    ["locked", /Password-protected/],
  ])("explains why %s.pdf cannot be indexed", async (name, message) => {
    await expect(extractText(pdf(name), "application/pdf")).rejects.toThrow(message);
  });
  it("rejects a damaged file", async () => {
    await expect(extractText(Buffer.from("%PDF-1.4 garbage"), "application/pdf")).rejects.toThrow(PermanentError);
  });
});

describe("chunking", () => {
  const words = Array.from({ length: 2000 }, (_, i) => `word${i}`);
  it("keeps every word within the size limit, with overlap", () => {
    const parts = chunks(words.join(" "));
    expect(parts.every(p => p.length <= 1100)).toBe(true);
    const seen = new Set(parts.join(" ").split(" "));
    expect(words.filter(w => !seen.has(w))).toEqual([]);
    expect(parts[0]).toContain(parts[1].split(" ")[1]);
  });
  it("refuses an oversized document instead of cutting it off", () => {
    expect(() => chunks("word ".repeat(120_000))).toThrow(/too large/);
  });
});
