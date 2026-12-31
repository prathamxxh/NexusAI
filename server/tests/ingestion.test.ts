
import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db, drainQueue, makeWorkspace, resetDb, Workspace, wordVector } from "./helpers";
import { processNextDocument, STALE_MS } from "../src/services/ingestion";
import { embed } from "../src/services/openai";

let w: Workspace;
const body = "Refunds are processed within five business days of approval.";

beforeAll(async () => {
  await resetDb();
  w = await makeWorkspace("acme");
});

beforeEach(async () => {
  await db.article.deleteMany();
  await db.knowledgeDocument.deleteMany();
  vi.stubEnv("GEMINI_API_KEY", "test-key");
  vi.stubGlobal("fetch", geminiEmbeddingMock());
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

afterAll(() => db.$disconnect());

function geminiEmbeddingMock(
  make: (input: string[]) => number[][] = input => input.map(wordVector)
) {
  return async (_url: unknown, init?: RequestInit) => {
    const requests = JSON.parse(String(init?.body)).requests;
    return Response.json({
      embeddings: make(requests.map((r: any) =>
        r.content.parts.map((p: any) => p.text).join("")
      )).map(values => ({ values }))
    });
  };
}

const upload = (data: Buffer | string, name = "policy.txt", type = "text/plain") =>
  w.agent.post("/api/knowledge/upload").attach("file", Buffer.from(data), {
    filename: name,
    contentType: type
  });

const doc = (id: string) =>
  db.knowledgeDocument.findUniqueOrThrow({
    where: { id },
    include: { chunks: { orderBy: { chunkIndex: "asc" } } }
  });

const provider = (status: number) =>
  vi.stubGlobal("fetch", async () => new Response("no", { status }));

const later = () => new Date(Date.now() + 2 * 3600_000);

const respondWith = (make: (input: string[]) => number[][]) =>
  vi.stubGlobal("fetch", geminiEmbeddingMock(make));

describe("embeddings and vector insertion", () => {
  it("asks for 1536 dimensions and keeps input order", async () => {
    let sent: any;

    vi.stubGlobal("fetch", async (_url: unknown, init?: RequestInit) => {
      sent = JSON.parse(String(init?.body));

      return Response.json({
        embeddings: sent.requests.map((r: any) => ({
          values: wordVector(r.content.parts[0].text)
        }))
      });
    });

    const result = await embed(["alpha", "beta"]);

    expect(result).toEqual([
      wordVector("alpha"),
      wordVector("beta")
    ]);

    expect(sent.requests[0].outputDimensionality).toBe(1536);
    expect(sent.requests).toHaveLength(2);
  });

  it.each([
    ["too short", () => [Array(768).fill(0.1)], /768 dimensions/],
    ["too long", () => [Array(3072).fill(0.1)], /3072 dimensions/],
    ["all zeros", () => [Array(1536).fill(0)], /unusable/],
    ["not numbers", () => [Array(1536).fill("x") as any], /unusable/],
    ["missing", () => [], /wrong number/]
  ])("rejects a vector that is %s", async (_name, make, message) => {
    respondWith(make);
    await expect(embed(["text"])).rejects.toThrow(message);
  });

  it("stores one 1536-dimension vector per chunk", async () => {
    const id = (await upload("refund policy details ".repeat(300)).expect(202)).body.data.id;
    await drainQueue();

    const saved = await doc(id);
    expect(saved).toMatchObject({ status: "READY", error: null, source: null });
    expect(saved.chunks.length).toBeGreaterThan(1);

    const rows = await db.$queryRaw<{ dims: number; content: string }[]>`
      SELECT vector_dims(embedding) AS dims, content
      FROM "KnowledgeChunk"
      WHERE "documentId" = ${id}
    `;

    expect(rows).toHaveLength(saved.chunks.length);
    expect(rows.every(r => r.dims === 1536)).toBe(true);
    expect(saved.chunks.map(c => c.chunkIndex)).toEqual(
      saved.chunks.map((_c, i) => i)
    );
  });

  it("the database itself refuses the wrong size", async () => {
    const id = (await upload(body)).body.data.id;

    await expect(db.$executeRaw`
      INSERT INTO "KnowledgeChunk"
      ("id","documentId","orgId","content","chunkIndex","embedding")
      VALUES ('bad', ${id}, 'o', 'x', 0, '[1,2,3]'::vector)
    `).rejects.toThrow(/1536/);
  });

  it("fails at once, leaving no chunks, when the model has the wrong size", async () => {
    const id = (await upload(body)).body.data.id;
    respondWith(input => input.map(() => [1, 2, 3]));

    await drainQueue();
    expect(await doc(id)).toMatchObject({
      status: "FAILED",
      attempts: 1,
      chunks: []
    });
  });
});

describe("background processing and retries", () => {
  it("accepts an upload at once and indexes it later", async () => {
    const res = await upload(
      readFileSync(new URL("./fixtures/multi.pdf", import.meta.url)),
      "guide.pdf",
      "application/pdf"
    ).expect(202);

    expect(res.body.data.status).toBe("QUEUED");
    expect(res.body.data).not.toHaveProperty("source");

    await drainQueue();
    expect((await doc(res.body.data.id)).status).toBe("READY");
  });

  it("rejects obviously unusable files immediately", async () => {
    await upload("", "empty.txt").expect(422);
    await upload("not a pdf at all", "fake.pdf", "application/pdf").expect(415);
  });

  it("backs off after a temporary failure, then succeeds", async () => {
    const id = (await upload(body)).body.data.id;
    provider(429);

    const start = new Date();
    await processNextDocument(start);

    const first = await doc(id);
    expect(first).toMatchObject({ status: "QUEUED", attempts: 1 });
    expect(first.nextAttemptAt.getTime() - start.getTime()).toBe(30_000);
    expect(await processNextDocument(start)).toBe(false);

    await processNextDocument(new Date(start.getTime() + 30_000));
    expect((await doc(id)).nextAttemptAt.getTime() - start.getTime()).toBe(90_000);

    vi.stubGlobal("fetch", geminiEmbeddingMock());
    await processNextDocument(later());

    expect(await doc(id)).toMatchObject({
      status: "READY",
      attempts: 3,
      error: null
    });
  });

  it("gives up after the attempt limit and can be retried by hand", async () => {
    vi.stubEnv("INGEST_MAX_ATTEMPTS", "2");

    const id = (await upload(body)).body.data.id;
    await w.agent.post(`/api/knowledge/documents/${id}/retry`).expect(409);

    provider(500);
    await processNextDocument();
    await processNextDocument(later());

    expect(await doc(id)).toMatchObject({
      status: "FAILED",
      attempts: 2,
      error: "Gemini embedding request failed (500)."
    });

    await w.customer.post(`/api/knowledge/documents/${id}/retry`).expect(403);
    await w.agent.post(`/api/knowledge/documents/${id}/retry`).expect(202);

    vi.stubGlobal("fetch", geminiEmbeddingMock());
    await drainQueue();

    expect((await doc(id)).status).toBe("READY");
  });

  it("does not retry a file that can never work", async () => {
    const id = (await upload("%PDF-1.4 broken", "broken.pdf", "application/pdf")).body.data.id;
    await drainQueue();

    expect(await doc(id)).toMatchObject({
      status: "FAILED",
      attempts: 1
    });
  });

  it("recovers a job abandoned by a crashed process, but not a live one", async () => {
    const id = (await upload(body)).body.data.id;

    await db.knowledgeDocument.update({
      where: { id },
      data: {
        status: "PROCESSING",
        lockId: "dead",
        lockedAt: new Date(),
        attempts: 1
      }
    });

    expect(await processNextDocument()).toBe(false);
    await processNextDocument(new Date(Date.now() + STALE_MS + 1000));

    expect(await doc(id)).toMatchObject({
      status: "READY",
      attempts: 2
    });
  });

  it("two workers never index the same document twice", async () => {
    const id = (await upload(body)).body.data.id;

    const results = await Promise.all([
      processNextDocument(),
      processNextDocument()
    ]);

    expect(results.sort()).toEqual([false, true]);
    expect((await doc(id)).chunks).toHaveLength(1);
  });
});

describe("article updates and re-indexing", () => {
  const create = async (title = "Refunds", text = body) =>
    (await w.agent.post("/api/knowledge").send({ title, body: text }).expect(201))
      .body.data as { article: { id: string }; documentId: string };

  const contents = async (id: string) =>
    (await doc(id)).chunks.map(c => c.content).join();

  it("drops old text at once and indexes the new version into the same document", async () => {
    const { article, documentId } = await create();
    await drainQueue();

    await w.agent.patch(`/api/knowledge/articles/${article.id}`)
      .send({ body: "Refunds now take ten business days after approval." })
      .expect(200);

    expect(await doc(documentId)).toMatchObject({ status: "QUEUED", chunks: [] });

    await drainQueue();

    expect(await contents(documentId)).toContain("ten business days");
    expect(await contents(documentId)).not.toContain("five");

    await w.agent.patch(`/api/knowledge/articles/${article.id}`)
      .send({ title: "Money back" })
      .expect(200);

    await drainQueue();

    expect(await db.knowledgeDocument.findMany()).toMatchObject([
      { id: documentId, title: "Money back", status: "READY" }
    ]);
  });

  it("does nothing when the text is unchanged", async () => {
    const { article, documentId } = await create();
    await drainQueue();

    await w.agent.patch(`/api/knowledge/articles/${article.id}`)
      .send({ body })
      .expect(200);

    expect(await doc(documentId)).toMatchObject({
      status: "READY",
      attempts: 1
    });
  });

  it("discards a run that was overtaken by an edit", async () => {
    const { article, documentId } = await create();
    let edited = false;

    vi.stubGlobal("fetch", async (url: unknown, init?: RequestInit) => {
      if (!edited) {
        edited = true;
        await w.agent.patch(`/api/knowledge/articles/${article.id}`)
          .send({ body: "This newer text must win the race." })
          .expect(200);
      }

      return geminiEmbeddingMock()(url, init);
    });

    await processNextDocument();

    expect(await doc(documentId)).toMatchObject({
      status: "QUEUED",
      chunks: []
    });

    await drainQueue();
    expect(await contents(documentId)).toBe("This newer text must win the race.");
  });

  it("leaves an uploaded file with the same title alone", async () => {
    const uploaded = (await upload(body, "Refunds.txt")).body.data.id;
    const { article, documentId } = await create();

    await w.agent.delete(`/api/knowledge/documents/${documentId}`).expect(409);

    await w.agent.patch(`/api/knowledge/articles/${article.id}`)
      .send({ body: "Completely different wording for this article." })
      .expect(200);

    await w.agent.delete(`/api/knowledge/articles/${article.id}`).expect(200);

    expect((await db.knowledgeDocument.findMany()).map(d => d.id)).toEqual([uploaded]);
  });
});
