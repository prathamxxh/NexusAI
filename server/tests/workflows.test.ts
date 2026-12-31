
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

let w: Workspace;

beforeAll(async () => {
  await resetDb();
  w = await makeWorkspace("acme");

  vi.stubEnv("GEMINI_API_KEY", "test-key");
  vi.stubGlobal("fetch", fakeGemini());

  await w.agent
    .post("/api/knowledge")
    .send({
      title: "Sign in problems",
      body: "If you cannot sign in, reset your password.",
    })
    .expect(201);

  await drainQueue();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

afterAll(() => db.$disconnect());

describe("ticket workflow", () => {
  it("runs from creation to closure with an audit trail", async () => {
    const { id } = await makeTicket(w.customer);

    await w.agent
      .patch(`/api/tickets/${id}`)
      .send({ assigneeId: w.users.agent.id })
      .expect(200);

    await w.agent
      .patch(`/api/tickets/${id}`)
      .send({ assigneeId: w.users.admin.id })
      .expect(403);

    await w.agent
      .patch(`/api/tickets/${id}`)
      .send({
        status: "PENDING",
        priority: "HIGH",
        tags: ["Login", "login "],
      })
      .expect(200);

    await w.agent
      .post(`/api/tickets/${id}/messages`)
      .send({ body: "Looking into it" })
      .expect(201);

    await w.agent
      .post(`/api/tickets/${id}/messages`)
      .send({ body: "private note", internal: true })
      .expect(201);

    await w.customer
      .post(`/api/tickets/${id}/messages`)
      .send({ body: "x", internal: true })
      .expect(403);

    await w.admin
      .patch(`/api/tickets/${id}`)
      .send({ status: "CLOSED" })
      .expect(200);

    const staff = (await w.agent.get(`/api/tickets/${id}`)).body.data;

    expect(staff).toMatchObject({
      status: "CLOSED",
      priority: "HIGH",
      assigneeId: w.users.agent.id,
    });

    expect(staff.tags.map((t: any) => t.tag.name)).toEqual(["login"]);
    expect(staff.messages).toHaveLength(3);

    expect(staff.activities.map((a: any) => a.type)).toEqual(
      expect.arrayContaining([
        "CREATED",
        "STATUS",
        "REPLY",
        "INTERNAL_NOTE",
      ])
    );

    const customer = (await w.customer.get(`/api/tickets/${id}`)).body.data;

    expect(customer.messages).toHaveLength(2);
    expect(JSON.stringify(customer.messages)).not.toContain("private note");
  });

  it("validates input", async () => {
    await w.customer
      .post("/api/tickets")
      .send({ subject: "", body: "x" })
      .expect(400);

    await w.customer
      .post("/api/tickets")
      .send({ subject: "x", body: "y", category: "NOPE" })
      .expect(400);
  });
});

describe("AI fallback", () => {
  const ai = (ticketId: string, path: string) =>
    w.agent.post(`/api/ai/${path}`).send({ ticketId });

  const outages: [
    string,
    (() => Response | Promise<Response>) | null
  ][] = [
    ["no API key", null],
    ["a provider error", () => new Response("down", { status: 500 })],
    ["a network failure", () => Promise.reject(new TypeError("fetch failed"))],
    ["an empty answer", () => Response.json({ candidates: [] })],
    ["a non-JSON body", () => new Response("<html>")],
  ];

  it.each(outages)("still answers with %s", async (_name, chat) => {
    if (!chat) {
      vi.stubEnv("GEMINI_API_KEY", "");
    } else {
      vi.stubEnv("GEMINI_API_KEY", "test-key");
      vi.stubGlobal("fetch", fakeGemini(chat));
    }

    const { id } = await makeTicket(w.customer);

    await w.agent
      .post(`/api/tickets/${id}/messages`)
      .send({ body: "private note", internal: true });

    const suggestion = (
      await ai(id, "suggest-reply").expect(200)
    ).body.data;

    expect(suggestion.fallback).toBe(true);
    expect(suggestion.sources[0].title).toBe("Sign in problems");

    const summary = (
      await ai(id, "summarise-ticket").expect(200)
    ).body.data;

    expect(summary.fallback).toBe(true);
    expect(summary.summary + suggestion.draft).not.toContain("private note");

    const classification = (
      await ai(id, "classify-ticket").expect(200)
    ).body.data;

    expect(classification).toMatchObject({
      fallback: true,
      category: "ACCOUNT",
      priority: "MEDIUM",
    });

    expect(
      await db.message.count({ where: { ticketId: id } })
    ).toBe(2);
  });

  it("uses the provider when it works", async () => {
    const { id } = await makeTicket(w.customer);

    vi.stubEnv("GEMINI_API_KEY", "test-key");
    vi.stubGlobal("fetch", fakeGemini());

    expect(
      (await ai(id, "suggest-reply")).body.data
    ).toMatchObject({
      fallback: false,
      draft: "AI reply",
    });
  });

  it("falls back when the provider returns unsupported labels", async () => {
    const { id } = await makeTicket(w.customer);

    vi.stubEnv("GEMINI_API_KEY", "test-key");

    vi.stubGlobal(
      "fetch",
      fakeGemini(() =>
        Response.json({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: '{"category":"SPAM","priority":"URGENT"}',
                  },
                ],
              },
            },
          ],
        })
      )
    );

    expect(
      (await ai(id, "classify-ticket")).body.data.fallback
    ).toBe(true);
  });
});
