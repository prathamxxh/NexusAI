
import { geminiEmbed, EMBEDDING_DIMENSIONS } from "./gemini";
import { AiError } from "./gemini";

export { AiError, EMBEDDING_DIMENSIONS };

export async function embed(
  texts: string[],
  taskType: "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY" = "RETRIEVAL_DOCUMENT"
): Promise<number[][]> {
  return geminiEmbed(texts, taskType);
}
