import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app, db, login, makeTicket, makeUser, makeWorkspace, PASSWORD, resetDb, Workspace } from "./helpers";

let w: Workspace, ticketId: string;
beforeAll(async () => { await resetDb(); w = await makeWorkspace("acme"); ticketId = (await makeTicket(w.customer)).id; });
afterAll(() => db.$disconnect());

describe("role permissions", () => {
  it("blocks customers from every staff and admin route", async () => {
    const c = w.customer;
    const calls = [
      c.get("/api/staff"), c.get("/api/knowledge"), c.get("/api/users"),
      c.patch(`/api/tickets/${ticketId}`).send({ status: "CLOSED" }),
      c.post("/api/ai/suggest-reply").send({ ticketId }), c.post("/api/ai/summarise-ticket").send({ ticketId }), c.post("/api/ai/classify-ticket").send({ ticketId }),
      c.post("/api/knowledge").send({}), c.post("/api/knowledge/upload"), c.delete("/api/knowledge/documents/x"),
      c.patch("/api/knowledge/articles/x").send({}), c.delete("/api/knowledge/articles/x"),
      c.patch(`/api/users/${w.users.other.id}`).send({ disabled: true }), c.post(`/api/users/${w.users.other.id}/revoke-sessions`),
    ];
    for (const res of await Promise.all(calls)) expect(res.status, (res as any).req.path).toBe(403);
  });
  it("keeps user management for admins and ticket creation for customers", async () => {
    await w.agent.get("/api/users").expect(403);
    await w.agent.patch(`/api/users/${w.users.customer.id}`).send({ role: "ADMIN" }).expect(403);
    await w.agent.post("/api/tickets").send({ subject: "x", body: "y" }).expect(403);
    const res = await w.admin.get("/api/users").expect(200);
    expect(res.body.data[0]).not.toHaveProperty("password");
  });
  it("stops admins changing themselves", async () => {
    await w.admin.patch(`/api/users/${w.users.admin.id}`).send({ role: "CUSTOMER" }).expect(400);
  });
  it("a role change ends sessions and unassigns tickets", async () => {
    const u = await makeUser("acme", "demoted", "AGENT");
    const s = await login(u.email);
    await s.patch(`/api/tickets/${ticketId}`).send({ assigneeId: u.id }).expect(200);
    await w.admin.patch(`/api/users/${u.id}`).send({ role: "CUSTOMER" }).expect(200);
    await s.get("/api/auth/me").expect(401);
    expect((await db.ticket.findUniqueOrThrow({ where: { id: ticketId } })).assigneeId).toBeNull();
    await (await login(u.email)).get("/api/knowledge").expect(403);
  });
  it("a disabled account is signed out, cannot log in and cannot be assigned", async () => {
    const u = await makeUser("acme", "disabled", "AGENT");
    const s = await login(u.email);
    await w.admin.patch(`/api/users/${u.id}`).send({ disabled: true }).expect(200);
    await s.get("/api/auth/me").expect(401);
    await request(app).post("/api/auth/login").send({ email: u.email, password: PASSWORD }).expect(401);
    await w.admin.patch(`/api/tickets/${ticketId}`).send({ assigneeId: u.id }).expect(400);
    await w.admin.patch(`/api/users/${u.id}`).send({ disabled: false }).expect(200);
    await login(u.email);
  });
  it("an admin can sign a user out everywhere", async () => {
    const u = await makeUser("acme", "kicked");
    const s = await login(u.email);
    await w.admin.post(`/api/users/${u.id}/revoke-sessions`).expect(200);
    await s.get("/api/auth/me").expect(401);
  });
});
