import bcrypt from "bcryptjs";
import { createHash, createHmac, randomBytes } from "crypto";
import { User } from "@prisma/client";
import { db } from "../db";
import { HttpError } from "../errors";
const SESSION_MS = 8 * 3600_000;
export const hash = (t: string) => createHash("sha256").update(t).digest("hex");
export const hashPassword = (p: string) => bcrypt.hash(p, 12);
export const checkPassword = (p: string, hashed: string) => bcrypt.compare(p, hashed);
/** Bound to the session: only a same-origin page that can read API responses learns it. */
export const csrfToken = (sessionToken: string) => createHmac("sha256", sessionToken).update("csrf").digest("hex");
export const profile = (u: User) => ({ id: u.id, name: u.name, role: u.role });
export async function findSession(token: string) {
  if (!token) return null;
  const s = await db.session.findUnique({ where: { id: hash(token) }, include: { user: true } });
  return s && s.expiresAt > new Date() && !s.user.disabledAt ? s : null;
}
export async function createSession(u: User, userAgent?: string) {
  const token = randomBytes(32).toString("hex");
  await db.session.create({ data: { id: hash(token), userId: u.id, userAgent: userAgent?.slice(0, 200), expiresAt: new Date(Date.now() + SESSION_MS) } });
  return { token, user: profile(u) };
}
export const logout = (token: string) => db.session.deleteMany({ where: { id: hash(token) } });
export async function register(d: { name: string; email: string; password: string; org: string }, userAgent?: string) {
  const org = await db.organization.findUnique({ where: { slug: d.org } });
  if (!org) throw new HttpError(404, "Workspace not found");
  return createSession(await db.user.create({ data: { name: d.name, email: d.email, orgId: org.id, password: await hashPassword(d.password) } }), userAgent);
}
export async function login(d: { email: string; password: string }, userAgent?: string) {
  const u = await db.user.findUnique({ where: { email: d.email } });
  if (!u || !(await checkPassword(d.password, u.password)) || u.disabledAt) throw new HttpError(401, "Wrong email or password");
  return createSession(u, userAgent);
}
