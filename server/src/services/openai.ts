import { HttpError } from "../errors";

export const EMBEDDING_DIMENSIONS = 1536; // must match vector(1536) in the database

export class AiError extends HttpError {
  constructor(status: number, message: string, public retryable = true) { super(status, message); }
}
export async function openAI(path: string, body: unknown): Promise<any> {
  if (!process.env.OPENAI_API_KEY) throw new AiError(503, "AI is not configured. Set OPENAI_API_KEY.");
  const response = await fetch(`https://api.openai.com/v1/${path}`, {
    method: "POST", signal: AbortSignal.timeout(45_000),
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
    body: JSON.stringify(body),
  }).catch(() => null);
  if (!response) throw new AiError(502, "AI provider could not be reached.");
  // 400 means this input will never be accepted; other failures may clear up
  if (!response.ok) throw new AiError(502, `AI provider request failed (${response.status}).`, response.status !== 400);
  return response.json().catch(() => { throw new AiError(502, "AI provider returned invalid data."); });
}
export async function embed(texts: string[]): Promise<number[][]> {
  const model = process.env.OPENAI_EMBEDDING_MODEL || "text-embedding-3-small";
  // text-embedding-3 models can be asked for the size the database column expects
  const data = await openAI("embeddings", { model, input: texts, ...(model.startsWith("text-embedding-3") ? { dimensions: EMBEDDING_DIMENSIONS } : {}) });
  if (!Array.isArray(data?.data) || data.data.length !== texts.length) throw new AiError(502, "AI provider returned the wrong number of embeddings.");
  const vectors: number[][] = [];
  for (const item of data.data) vectors[item.index] = item.embedding;
  for (let i = 0; i < texts.length; i++) {
    const v = vectors[i];
    if (!Array.isArray(v) || v.length !== EMBEDDING_DIMENSIONS) throw new AiError(502, `Embedding model returned ${Array.isArray(v) ? v.length : 0} dimensions; ${EMBEDDING_DIMENSIONS} are required.`, false);
    // Cosine distance is undefined for a zero vector
    if (!v.every(Number.isFinite) || v.every(n => n === 0)) throw new AiError(502, "AI provider returned an unusable embedding.");
  }
  return vectors;
}
