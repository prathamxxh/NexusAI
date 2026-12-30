import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { app, db, login, makeUser, makeWorkspace, PASSWORD, resetDb, Workspace } from "./helpers";
import * as mailer from "../src/services/mailer";
import { cleanupExpired } from "../src/services/cleanup";
import { hash } from "../src/services/auth";
import { createApp } from "../src/app";

let w: Workspace;
beforeAll(async () => { await resetDb(); w = await makeWorkspace("acme"); });
afterAll(() => db.$disconnect());

/** Requests a reset and captures the token that would have been emailed. */
async function resetToken(email: string) {
  const spy = vi.spyOn(mailer, "sendPasswordReset").mockResolvedValue();
  await request(app).post("/api/auth/forgot-password").send({ email }).expect(200);
  await vi.waitFor(() => expect(spy).toHaveBeenCalled());
  const token = spy.mock.calls[0][1];
  spy.mockRestore();
  return token;
}

describe("registration and login", () => {
  it("registers a customer and sets a protected cookie", async () => {
    const res = await request(app).post("/api/auth/register").send({ name: "New", email: "New@Acme.test", password: PASSWORD, org: "acme", role: "ADMIN" });
    expect(res.status).toBe(201);
    expect(res.body.data.role).toBe("CUSTOMER");
    expect(res.headers["set-cookie"][0]).toMatch(/HttpOnly.*SameSite=Strict/);
  });
  it("rejects bad credentials the same way for known and unknown emails", async () => {
    const a = await request(app).post("/api/auth/login").send({ email: w.users.customer.email, password: "wrong-password" });
    const b = await request(app).post("/api/auth/login").send({ email: "nobody@acme.test", password: "wrong-password" });
    expect([a.status, b.status]).toEqual([401, 401]);
    expect(a.body).toEqual(b.body);
  });
  it("requires a session", async () => {
    await request(app).get("/api/tickets").expect(401);
    await request(app).get("/api/account").set("Cookie", `sid=${"0".repeat(64)}`).expect(401);
  });
  it("rate limits login but not /auth/me", async () => {
    const limited = createApp({ rateLimitMax: 2 });
    const attempt = () => request(limited).post("/api/auth/login").send({});
    await attempt(); await attempt();
    expect((await attempt()).status).toBe(429);
    for (let i = 0; i < 5; i++) expect((await request(limited).get("/api/auth/me")).status).toBe(401);
  });
});

describe("CSRF protection", () => {
  it("rejects writes with a missing, wrong or another session's token", async () => {
    const body = { subject: "x", body: "y" };
    for (const token of [undefined, "0".repeat(64), w.other.csrf]) {
      const req = w.customer.agent.post("/api/tickets");
      if (token) req.set("x-csrf-token", token);
      const res = await req.send(body);
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("CSRF_INVALID");
    }
    expect(await db.ticket.count()).toBe(0);
  });
  it("protects logout and uploads", async () => {
    await w.customer.agent.post("/api/auth/logout").expect(403);
    await w.agent.agent.post("/api/knowledge/upload").attach("file", Buffer.from("hello"), "a.txt").expect(403);
    await w.customer.get("/api/auth/me").expect(200);
  });
  it("returns the token from /auth/me and blocks foreign origins even with it", async () => {
    expect((await w.customer.get("/api/auth/me")).body.data.csrfToken).toBe(w.customer.csrf);
    await w.customer.post("/api/tickets").set("Origin", "http://evil.test").send({ subject: "x", body: "y" }).expect(403);
  });
});

describe("sessions", () => {
  it("lists, revokes one and revokes all others", async () => {
    const u = await makeUser("acme", "sessions");
    const [a, b, c] = [await login(u.email), await login(u.email), await login(u.email)];
    const list = (await a.get("/api/account/sessions")).body.data;
    expect(list).toHaveLength(3);
    expect(list.filter((s: any) => s.current)).toHaveLength(1);
    const bId = (await b.get("/api/account/sessions")).body.data.find((s: any) => s.current).id;
    await a.delete(`/api/account/sessions/${bId}`).expect(200);
    await b.get("/api/auth/me").expect(401);
    await a.post("/api/account/sessions/revoke-others").expect(200);
    await c.get("/api/auth/me").expect(401);
    await a.get("/api/auth/me").expect(200);
  });
  it("cannot revoke someone else's session", async () => {
    const theirs = (await w.other.get("/api/account/sessions")).body.data[0].id;
    await w.customer.delete(`/api/account/sessions/${theirs}`).expect(404);
    await w.other.get("/api/auth/me").expect(200);
  });
  it("logout ends the session", async () => {
    const u = await makeUser("acme", "leaver");
    const s = await login(u.email);
    await s.post("/api/auth/logout").expect(204);
    await s.get("/api/auth/me").expect(401);
  });
  it("rejects expired sessions and cleanup removes only expired or used rows", async () => {
    const u = await makeUser("acme", "expiry");
    const live = await login(u.email);
    const past = new Date(Date.now() - 1000), future = new Date(Date.now() + 60_000);
    await db.session.create({ data: { id: hash("a".repeat(64)), userId: u.id, expiresAt: past } });
    await db.passwordResetToken.createMany({ data: [
      { id: "expired", userId: u.id, expiresAt: past },
      { id: "used", userId: u.id, expiresAt: future, usedAt: past },
      { id: "valid", userId: u.id, expiresAt: future },
    ] });
    await request(app).get("/api/auth/me").set("Cookie", `sid=${"a".repeat(64)}`).expect(401);
    expect(await cleanupExpired()).toEqual({ sessions: 1, resetTokens: 2 });
    expect(await db.passwordResetToken.count({ where: { userId: u.id } })).toBe(1);
    await live.get("/api/auth/me").expect(200);
  });
});

describe("password reset", () => {
  it("does not reveal whether an email exists", async () => {
    const spy = vi.spyOn(mailer, "sendPasswordReset").mockResolvedValue();
    const unknown = await request(app).post("/api/auth/forgot-password").send({ email: "nobody@acme.test" });
    const known = await request(app).post("/api/auth/forgot-password").send({ email: w.users.other.email });
    expect(unknown.status).toBe(200);
    expect(unknown.body).toEqual(known.body);
    await vi.waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
    spy.mockRestore();
  });
  it("works once, stores only a hash and ends existing sessions", async () => {
    const u = await makeUser("acme", "forgetful");
    const before = await login(u.email);
    const token = await resetToken(u.email);
    expect((await db.passwordResetToken.findFirstOrThrow({ where: { userId: u.id } })).id).toBe(hash(token));
    const reset = () => request(app).post("/api/auth/reset-password").send({ token, password: "brand-new-password" });
    const results = await Promise.all([reset(), reset()]);
    expect(results.map(r => r.status).sort()).toEqual([200, 400]);
    await before.get("/api/auth/me").expect(401);
    await request(app).post("/api/auth/login").send({ email: u.email, password: PASSWORD }).expect(401);
    await login(u.email, "brand-new-password");
  });
  it("rejects expired and superseded links", async () => {
    const u = await makeUser("acme", "slow");
    const first = await resetToken(u.email);
    const second = await resetToken(u.email);
    await request(app).post("/api/auth/reset-password").send({ token: first, password: "brand-new-password" }).expect(400);
    await db.passwordResetToken.updateMany({ where: { userId: u.id }, data: { expiresAt: new Date(0) } });
    await request(app).post("/api/auth/reset-password").send({ token: second, password: "brand-new-password" }).expect(400);
  });
});

describe("account management", () => {
  it("changes the name, and requires the password to change the email", async () => {
    const u = await makeUser("acme", "profile");
    const s = await login(u.email);
    await s.patch("/api/account").send({ name: "Renamed" }).expect(200);
    await s.patch("/api/account").send({ email: "moved@acme.test" }).expect(400);
    await s.patch("/api/account").send({ email: w.users.admin.email, currentPassword: PASSWORD }).expect(409);
    await s.patch("/api/account").send({ role: "ADMIN" }).expect(400);
    await s.patch("/api/account").send({ email: "moved@acme.test", currentPassword: PASSWORD }).expect(200);
    await login("moved@acme.test");
  });
  it("changing the password rotates this session and ends the others", async () => {
    const u = await makeUser("acme", "rotate");
    const a = await login(u.email), b = await login(u.email);
    await a.post("/api/account/password").send({ currentPassword: "wrong-password", newPassword: "brand-new-password" }).expect(400);
    const res = await a.post("/api/account/password").send({ currentPassword: PASSWORD, newPassword: "brand-new-password" }).expect(200);
    expect(res.body.data.csrfToken).not.toBe(a.csrf);
    a.csrf = res.body.data.csrfToken;
    await a.patch("/api/account").send({ name: "Still here" }).expect(200);
    await b.get("/api/auth/me").expect(401);
  });
});
