
import { HttpError } from "../errors";

export class AiError extends HttpError {
  constructor(status: number, message: string, public retryable = true) {
    super(status, message);
  }
}

export const EMBEDDING_DIMENSIONS = 1536;

export async function geminiChat(
  system: string,
  user: string,
  json = false
): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    throw new AiError(503, "Gemini is not configured.");
  }

  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: "POST",
      signal: AbortSignal.timeout(45000),
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        ...(json
          ? { generationConfig: { responseMimeType: "application/json" } }
          : {}),
      }),
    }
  ).catch(() => null);

  if (!response) {
    throw new AiError(502, "Gemini provider could not be reached.");
  }

  if (!response.ok) {
    const status = response.status;
    throw new AiError(
      status === 429 ? 503 : 502,
      `Gemini request failed (${status}).`,
      status !== 400
    );
  }

  let data: any;

  try {
    data = await response.json();
  } catch {
    throw new AiError(502, "Gemini provider returned invalid data.");
  }

  const text = data?.candidates?.[0]?.content?.parts
    ?.map((part: any) => part.text || "")
    .join("")
    .trim();

  if (!text) {
    throw new AiError(502, "Gemini returned an empty response.");
  }

  return text;
}

export async function geminiEmbed(
  texts: string[],
  taskType: "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY"
): Promise<number[][]> {
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    throw new AiError(503, "Gemini is not configured.");
  }

  if (!texts.length) return [];

  const model =
    process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-001";

  const requests = texts.map(text => ({
    model: `models/${model}`,
    content: {
      parts: [{ text }],
    },
    taskType,
    outputDimensionality: EMBEDDING_DIMENSIONS,
  }));

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:batchEmbedContents`,
    {
      method: "POST",
      signal: AbortSignal.timeout(45000),
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({ requests }),
    }
  ).catch(() => null);

  if (!response) {
    throw new AiError(502, "Gemini embedding provider could not be reached.");
  }

  if (!response.ok) {
    const status = response.status;
    throw new AiError(
      status === 429 ? 503 : 502,
      `Gemini embedding request failed (${status}).`,
      status !== 400
    );
  }

  let data: any;

  try {
    data = await response.json();
  } catch {
    throw new AiError(502, "Gemini returned invalid embedding data.");
  }

  const embeddings = data?.embeddings;

  if (!Array.isArray(embeddings) || embeddings.length !== texts.length) {
    throw new AiError(502, "Gemini returned the wrong number of embeddings.");
  }

  return embeddings.map((item: any) => {
    const vector = item?.values;

    if (!Array.isArray(vector)) {
      throw new AiError(502, "Gemini returned a missing embedding.", false);
    }

    if (vector.length !== EMBEDDING_DIMENSIONS) {
      throw new AiError(
        502,
        `Gemini returned an embedding with ${vector.length} dimensions; expected ${EMBEDDING_DIMENSIONS} dimensions.`,
        false
      );
    }

    if (!vector.every(Number.isFinite)) {
      throw new AiError(502, "Gemini returned an unusable embedding.", false);
    }

    if (vector.every((n: number) => n === 0)) {
      throw new AiError(502, "Gemini returned an unusable embedding.", false);
    }

    return vector as number[];
  });
}
