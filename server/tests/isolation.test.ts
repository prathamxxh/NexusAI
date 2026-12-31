
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  db,
  drainQueue,
  fakeGemini,
  makeTicket,
  makeWorkspace,
  resetDb,
  Workspace,
} from "./helpers";

let a: Workspace;
let b: Workspace;
let ticketId: string;
let attachmentId: string;
let articleId: string;
let documentId: string;

const png = Buffer.from([
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0,
]);

beforeAll(async () => {
  await resetDb();

  a = await makeWorkspace("acme");
  b = await makeWorkspace("globex");

  ticketId = (
    await makeTicket(a.customer, "Acme secret problem")
  ).id;

  attachmentId = (
    await a.customer
      .post(`/api/tickets/${ticketId}/attachments`)
      .attach("file", png, "a.png")
  ).body.data.id;

  await a.agent
    .patch(`/api/tickets/${ticketId}`)
    .send({ tags: ["vip"] });

  vi.stubEnv("GEMINI_API_KEY", "test-key");
  vi.stubGlobal("fetch", fakeGemini());

  const res = await a.agent
    .post("/api/knowledge")
    .send({
      title: "Acme runbook",
      body: "Acme-only instructions for a secret problem.",
    });

  articleId = res.body.data.article.id;
  documentId = res.body.data.documentId;

  await drainQueue();

  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

afterAll(() => db.$disconnect());

describe("ticket isolation", () => {
  it("another tenant's admin cannot read or change a ticket", async () => {
    const calls = [
      b.admin.get(`/api/tickets/${ticketId}`),
      b.admin.patch(`/api/tickets/${ticketId}`).send({
        status: "CLOSED",
      }),
      b.admin
        .post(`/api/tickets/${ticketId}/messages`)
        .send({ body: "intrusion" }),
      b.admin
        .post(`/api/tickets/${ticketId}/attachments`)
        .attach("file", png, "b.png"),
      b.admin.get(`/api/attachments/${attachmentId}`),
      ...[
        "suggest-reply",
        "summarise-ticket",
        "classify-ticket",
      ].map(path =>
        b.admin
          .post(`/api/ai/${path}`)
          .send({ ticketId })
      ),
    ];

    for (const res of await Promise.all(calls)) {
      expect(res.status, (res as any).req.path).toBe(404);
    }

    expect(
      await db.message.count({ where: { ticketId } })
    ).toBe(1);
  });

  it("list filters and search never cross tenants", async () => {
    for (const query of [
      "",
      "?q=secret",
      "?tag=vip",
      `?q=${ticketId}`,
    ]) {
      expect(
        (await b.admin.get(`/api/tickets${query}`)).body.data.total,
        query
      ).toBe(0);
    }
  });

  it("a customer cannot see another customer in the same tenant", async () => {
    await a.other
      .get(`/api/tickets/${ticketId}`)
      .expect(404);

    await a.other
      .get(`/api/attachments/${attachmentId}`)
      .expect(404);

    expect(
      (await a.other.get("/api/tickets")).body.data.total
    ).toBe(0);
  });

  it("staff and users from another tenant cannot be assigned or managed", async () => {
    await a.admin
      .patch(`/api/tickets/${ticketId}`)
      .send({ assigneeId: b.users.agent.id })
      .expect(400);

    await b.admin
      .patch(`/api/users/${a.users.agent.id}`)
      .send({ disabled: true })
      .expect(404);

    await b.admin
      .post(`/api/users/${a.users.agent.id}/revoke-sessions`)
      .expect(404);

    await a.agent.get("/api/auth/me").expect(200);

    const emails = (
      await b.admin.get("/api/users")
    ).body.data.map((u: any) => u.email);

    expect(
      emails.every((email: string) =>
        email.endsWith("@globex.test")
      )
    ).toBe(true);
  });
});

describe("knowledge isolation", () => {
  it("another tenant cannot list, edit or delete knowledge", async () => {
    expect(
      (await b.agent.get("/api/knowledge")).body.data
    ).toEqual({
      documents: [],
      articles: [],
    });

    await b.admin
      .patch(`/api/knowledge/articles/${articleId}`)
      .send({ title: "Stolen" })
      .expect(404);

    await b.admin
      .delete(`/api/knowledge/articles/${articleId}`)
      .expect(404);

    await b.admin
      .delete(`/api/knowledge/documents/${documentId}`)
      .expect(404);

    await b.admin
      .post(`/api/knowledge/documents/${documentId}/retry`)
      .expect(404);

    expect(
      (await db.article.findUniqueOrThrow({
        where: { id: articleId },
      })).title
    ).toBe("Acme runbook");
  });

  it("AI and keyword retrieval only use the caller's tenant", async () => {
    const own = (
      await makeTicket(
        b.customer,
        "Acme secret problem instructions"
      )
    ).id;

    const keyword = await b.agent
      .post("/api/ai/suggest-reply")
      .send({ ticketId: own })
      .expect(200);

    expect(keyword.body.data.sources).toEqual([]);

    vi.stubEnv("GEMINI_API_KEY", "test-key");

    const prompts: string[] = [];
    const fake = fakeGemini();

    vi.stubGlobal(
      "fetch",
      (url: unknown, init?: RequestInit) => {
        prompts.push(String(init?.body));
        return fake(url, init);
      }
    );

    const vector = await b.agent
      .post("/api/ai/suggest-reply")
      .send({ ticketId: own })
      .expect(200);

    expect(vector.body.data.sources).toEqual([]);
    expect(prompts.join()).not.toContain("Acme-only");

    const mine = await a.agent
      .post("/api/ai/suggest-reply")
      .send({ ticketId })
      .expect(200);

    expect(mine.body.data.sources[0].title).toBe(
      "Acme runbook"
    );
  });
});
