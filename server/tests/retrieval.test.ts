
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  db,
  drainQueue,
  fakeGemini,
  makeTicket,
  makeWorkspace,
  resetDb,
  Workspace,
  wordVector,
} from "./helpers";
import { readCitations, retrieve } from "../src/services/knowledge";

// These use a word-overlap stand-in for the embedding model, so they test the retrieval pipeline
// (ranking, threshold, scoping, citations), not the model's understanding. See live-rag.test.ts.

let w: Workspace;

const articles = {
  "Refund policy": "A refund is paid to the original card within five business days.",
  "VPN troubleshooting": "If the VPN disconnects, restart the VPN client and reconnect.",
  "Password reset": "Reset a forgotten password with the link on the sign in page.",
};

beforeAll(async () => {
  await resetDb();
  w = await makeWorkspace("acme");

  vi.stubEnv("GEMINI_API_KEY", "test-key");
  vi.stubGlobal("fetch", fakeGemini());

  for (const [title, body] of Object.entries(articles)) {
    await w.agent.post("/api/knowledge").send({ title, body }).expect(201);
  }

  await drainQueue();
});

beforeEach(() => {
  vi.stubEnv("GEMINI_API_KEY", "test-key");
  vi.stubGlobal("fetch", fakeGemini());
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

afterAll(() => db.$disconnect());

describe("retrieval", () => {
  it.each([
    ["when is my refund paid to my card", "Refund policy"],
    ["VPN client keeps disconnecting, VPN will not reconnect", "VPN troubleshooting"],
    ["forgotten password on the sign in page", "Password reset"],
  ])("ranks the right article first: %s", async (question, title) => {
    const found = await retrieve(w.users.agent, question);

    expect(found[0].source.title).toBe(title);
    expect(found.map(f => f.score)).toEqual(
      found.map(f => f.score).sort((a, b) => b - a)
    );
  });

  it.each([
    "best chocolate cake recipe",
    "football results yesterday",
  ])("returns nothing for an unrelated question: %s", async question => {
    expect(await retrieve(w.users.agent, question)).toEqual([]);
  });

  it("finds a small organisation's chunk among many closer ones elsewhere", async () => {
    const big = await db.organization.create({
      data: { slug: "big" },
    });

    const d = await db.knowledgeDocument.create({
      data: {
        orgId: big.id,
        title: "noise",
        filename: "n.txt",
        mime: "text/plain",
        status: "READY",
      },
    });

    const vector = `[${wordVector("refund card").join(",")}]`;

    await db.$executeRaw`
      INSERT INTO "KnowledgeChunk"
      ("id", "documentId", "orgId", "content", "chunkIndex", "embedding")
      SELECT 'noise' || n, ${d.id}, ${big.id}, 'refund card', n, ${vector}::vector
      FROM generate_series(1, 500) n
    `;

    const found = await retrieve(w.users.agent, "refund card");

    expect(found[0].source.title).toBe("Refund policy");
    expect(found.every(f => f.content !== "refund card")).toBe(true);
  });
});

describe("citations", () => {
  const suggest = async (
    answer: string,
    subject = "refund to my card",
    calls: string[] = []
  ) => {
    const ticket = (await makeTicket(w.customer, subject)).id;

    vi.stubEnv("GEMINI_API_KEY", "test-key");

    vi.stubGlobal("fetch", async (url: unknown, init?: RequestInit) => {
      const endpoint = String(url);
      const request = JSON.parse(String(init?.body));

      if (endpoint.includes(":batchEmbedContents")) {
        return fakeGemini()(url, init);
      }

      if (endpoint.includes(":generateContent")) {
        calls.push(request.contents[0].parts[0].text);

        return Response.json({
          candidates: [
            {
              content: {
                parts: [{ text: answer }],
              },
            },
          ],
        });
      }

      return new Response("Unexpected API endpoint", { status: 500 });
    });

    return (
      await w.agent
        .post("/api/ai/suggest-reply")
        .send({ ticketId: ticket })
        .expect(200)
    ).body.data;
  };

  it("every source is a real retrieved chunk, numbered as the model saw it", async () => {
    const prompts: string[] = [];

    const data = await suggest(
      "Your refund arrives in five business days [1].",
      "refund to my card",
      prompts
    );

    expect(data.draft).toBe("Your refund arrives in five business days.");
    expect(data.warning).toBeUndefined();

    expect(data.sources.map((s: any) => s.cited)).toEqual(
      data.sources.map((_s: any, i: number) => i === 0)
    );

    for (const source of data.sources) {
      const chunk = await db.knowledgeChunk.findUniqueOrThrow({
        where: { id: source.chunkId },
        include: { document: true },
      });

      expect(chunk.documentId).toBe(source.documentId);
      expect(chunk.document.title).toBe(source.title);
      expect(chunk.content.startsWith(source.excerpt)).toBe(true);

      expect(prompts[0]).toContain(
        `[${source.ref}] ${source.title}\n${chunk.content}`
      );
    }
  });

  it.each([
    ["Refunds are instant [9].", /does not exist/],
    ["Refunds are instant.", /cites no source/],
  ])("warns about: %s", async (answer, warning) => {
    const data = await suggest(answer);

    expect(data.warning).toMatch(warning);
    expect(data.draft).toBe("Refunds are instant.");
  });

  it("does not call the model when nothing is relevant", async () => {
    const calls: string[] = [];

    const data = await suggest(
      "invented",
      "chocolate cake recipe",
      calls
    );

    expect(data).toMatchObject({
      sources: [],
      fallback: false,
      warning: expect.stringMatching(/No relevant knowledge/),
    });

    expect(calls).toEqual([]);
  });

  it("reads grouped and repeated markers", () => {
    expect(readCitations("A [1, 2]. B [1].", 2)).toEqual({
      draft: "A. B.",
      cited: new Set([1, 2]),
      invalid: false,
    });

    expect(readCitations("A [0].", 2).invalid).toBe(true);
  });
});
