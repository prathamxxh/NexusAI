
import { randomUUID } from "node:crypto";
import { db } from "../db";
import { AiError, embed } from "./openai";
import { chunks, extractText, PermanentError } from "./extraction";

const setting = (name: string, fallback: number) => {
  const n = Number(process.env[name]);
  return process.env[name] && Number.isFinite(n) && n >= 0
    ? n
    : fallback;
};

const maxAttempts = () =>
  Math.max(1, setting("INGEST_MAX_ATTEMPTS", 5));

const retryDelayMs = (attempt: number) =>
  Math.min(
    setting("INGEST_RETRY_BASE_SECONDS", 30) * 2 ** (attempt - 1),
    3600
  ) * 1000;

/** A job not heard from for this long belongs to a crashed process and may be taken over. */
export const STALE_MS = 5 * 60_000;

class Superseded extends Error {}

async function claim(now: Date) {
  const due = {
    OR: [
      {
        status: "QUEUED",
        nextAttemptAt: { lte: now }
      },
      {
        status: "PROCESSING",
        lockedAt: {
          lt: new Date(now.getTime() - STALE_MS)
        }
      }
    ]
  };

  for (;;) {
    const next = await db.knowledgeDocument.findFirst({
      where: due,
      orderBy: { nextAttemptAt: "asc" },
      select: { id: true }
    });

    if (!next) return null;

    const lockId = randomUUID();

    // Conditional update: only one worker can win, even across several server processes.
    const won = await db.knowledgeDocument.updateMany({
      where: {
        id: next.id,
        ...due
      },
      data: {
        status: "PROCESSING",
        lockId,
        lockedAt: now,
        attempts: { increment: 1 }
      }
    });

    if (won.count) {
      return db.knowledgeDocument.findFirst({
        where: {
          id: next.id,
          lockId
        },
        include: { article: true }
      });
    }
  }
}

type Job = NonNullable<Awaited<ReturnType<typeof claim>>>;

async function index(job: Job) {
  let text: string;

  if (job.article) {
    text = job.article.body;
  } else if (job.source) {
    text = await extractText(Buffer.from(job.source), job.mime);
  } else {
    throw new PermanentError(
      "The original file is no longer stored. Upload it again."
    );
  }

  const parts = chunks(text);

  if (!parts.length) {
    throw new PermanentError(
      "No readable text was found in this document."
    );
  }

  const owned = {
    id: job.id,
    lockId: job.lockId
  };

  const vectors: number[][] = [];

  // Generate Gemini embeddings in batches.
  for (let i = 0; i < parts.length; i += 64) {
    const batch = parts.slice(i, i + 64);

    const batchVectors = await embed(
      batch,
      "RETRIEVAL_DOCUMENT"
    );

    if (batchVectors.length !== batch.length) {
      throw new AiError(
        502,
        "Gemini returned the wrong number of embeddings.",
        false
      );
    }

    vectors.push(...batchVectors);

    const alive = await db.knowledgeDocument.updateMany({
      where: owned,
      data: { lockedAt: new Date() }
    });

    if (!alive.count) {
      throw new Superseded();
    }
  }

  // All chunks appear together, and only if the document was not changed or deleted meanwhile.
  await db.$transaction(
    async tx => {
      const done = await tx.knowledgeDocument.updateMany({
        where: owned,
        data: {
          status: "READY",
          error: null,
          source: null,
          lockId: null,
          lockedAt: null
        }
      });

      if (!done.count) {
        throw new Superseded();
      }

      await tx.knowledgeChunk.deleteMany({
        where: { documentId: job.id }
      });

      for (let i = 0; i < parts.length; i++) {
        await tx.$executeRaw`
          INSERT INTO "KnowledgeChunk"
          ("id","documentId","orgId","content","chunkIndex","embedding")
          VALUES (
            ${randomUUID()},
            ${job.id},
            ${job.orgId},
            ${parts[i]},
            ${i},
            ${`[${vectors[i].join(",")}]`}::vector
          )
        `;
      }
    },
    { timeout: 60_000 }
  );
}

/** Processes one due document. Returns false when there is nothing to do. */
export async function processNextDocument(now = new Date()) {
  const job = await claim(now);

  if (!job) return false;

  try {
    // A job that keeps crashing the process must not be retried forever.
    if (job.attempts > maxAttempts()) {
      throw new PermanentError("Processing failed repeatedly.");
    }

    await index(job);
  } catch (e) {
    if (e instanceof Superseded) {
      return true;
    }

    const retry =
      !(e instanceof PermanentError) &&
      !(e instanceof AiError && !e.retryable) &&
      job.attempts < maxAttempts();

    // Internal errors are logged, not shown to users.
    const known =
      e instanceof PermanentError ||
      e instanceof AiError;

    if (!known) {
      console.error(`Indexing document ${job.id} failed`, e);
    }

    await db.knowledgeDocument.updateMany({
      where: {
        id: job.id,
        lockId: job.lockId
      },
      data: {
        status: retry ? "QUEUED" : "FAILED",
        error: known
          ? (e as Error).message.slice(0, 500)
          : "Indexing failed.",
        lockId: null,
        lockedAt: null,
        ...(retry
          ? {
              nextAttemptAt: new Date(
                now.getTime() + retryDelayMs(job.attempts)
              )
            }
          : {})
      }
    });
  }

  return true;
}

/** Polls for work, one document at a time. Returns a function that stops it. */
export function startWorker(
  pollMs = Math.max(
    0.5,
    setting("INGEST_POLL_SECONDS", 2)
  ) * 1000
) {
  let stopped = false;
  let timer: NodeJS.Timeout;

  const tick = async () => {
    try {
      while (!stopped && (await processNextDocument())) {
        // Drain the queue.
      }
    } catch (e) {
      console.error("Document worker failed", e);
    }

    if (!stopped) {
      timer = setTimeout(tick, pollMs);
    }
  };

  void tick();

  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
