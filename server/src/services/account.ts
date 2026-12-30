import { randomBytes } from "node:crypto";
import { Prisma, Role, User } from "@prisma/client";
import { db } from "../db";
import { HttpError } from "../errors";
import { checkPassword, createSession, hash, hashPassword } from "./auth";
import { sendPasswordReset } from "./mailer";

export const RESET_MS = 30 * 60_000;

export async function requestPasswordReset(email: string) {
  const u = await db.user.findUnique({ where: { email } });
  if (!u || u.disabledAt) return;
  const token = randomBytes(32).toString("hex");
  await db.$transaction([
    db.passwordResetToken.deleteMany({ where: { userId: u.id } }),
    db.passwordResetToken.create({ data: { id: hash(token), userId: u.id, expiresAt: new Date(Date.now() + RESET_MS) } }),
  ]);
  await sendPasswordReset(u.email, token);
}
export async function resetPassword(token: string, password: string) {
  const id = hash(token);
  const invalid = () => new HttpError(400, "This reset link is invalid or has expired. Request a new one.", "RESET_INVALID");
  const usable = { id, usedAt: null, expiresAt: { gt: new Date() }, user: { disabledAt: null } };
  if (!(await db.passwordResetToken.findFirst({ where: usable }))) throw invalid();
  const hashed = await hashPassword(password);
  await db.$transaction(async tx => {
    // The conditional update makes the token single-use, even for simultaneous requests
    const claimed = await tx.passwordResetToken.updateMany({ where: usable, data: { usedAt: new Date() } });
    if (claimed.count !== 1) throw invalid();
    const { userId } = await tx.passwordResetToken.findUniqueOrThrow({ where: { id } });
    await tx.user.update({ where: { id: userId }, data: { password: hashed } });
    await tx.session.deleteMany({ where: { userId } });
  });
}
export const account = (u: User) => ({ id: u.id, name: u.name, email: u.email, role: u.role });
export async function updateAccount(u: User, d: { name?: string; email?: string; currentPassword?: string }) {
  const emailChanged = d.email !== undefined && d.email !== u.email;
  if (emailChanged && !(d.currentPassword && (await checkPassword(d.currentPassword, u.password)))) throw new HttpError(400, "Enter your current password to change your email");
  const updated = await db.user.update({ where: { id: u.id }, data: { name: d.name, email: d.email } });
  // A reset link sent to the old address must stop working
  if (emailChanged) await db.passwordResetToken.deleteMany({ where: { userId: u.id } });
  return account(updated);
}
export async function changePassword(u: User, current: string, next: string, userAgent?: string) {
  if (!(await checkPassword(current, u.password))) throw new HttpError(400, "Your current password is wrong");
  const password = await hashPassword(next);
  await db.$transaction([
    db.user.update({ where: { id: u.id }, data: { password } }),
    db.session.deleteMany({ where: { userId: u.id } }),
    db.passwordResetToken.deleteMany({ where: { userId: u.id } }),
  ]);
  return createSession(u, userAgent);
}
export async function listSessions(u: User, currentId: string) {
  const rows = await db.session.findMany({ where: { userId: u.id, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" } });
  return rows.map(s => ({ id: s.id, userAgent: s.userAgent, createdAt: s.createdAt, expiresAt: s.expiresAt, current: s.id === currentId }));
}
export async function revokeSession(u: User, id: string) {
  const { count } = await db.session.deleteMany({ where: { id, userId: u.id } });
  if (!count) throw new HttpError(404, "Session not found");
  return { revoked: count };
}
export async function revokeOtherSessions(u: User, currentId: string) {
  const { count } = await db.session.deleteMany({ where: { userId: u.id, id: { not: currentId } } });
  return { revoked: count };
}

const member = { id: true, name: true, email: true, role: true, disabledAt: true } satisfies Prisma.UserSelect;
export const listUsers = (admin: User) => db.user.findMany({ where: { orgId: admin.orgId }, select: member, orderBy: { name: "asc" } });
async function findMember(tx: Prisma.TransactionClient, admin: User, id: string) {
  const target = await tx.user.findFirst({ where: { id, orgId: admin.orgId } });
  if (!target) throw new HttpError(404, "User not found");
  return target;
}
export async function updateUser(admin: User, id: string, d: { role?: Role; disabled?: boolean }) {
  // Serializable so two admins cannot demote each other at the same moment
  return db.$transaction(async tx => {
    const actor = await tx.user.findUnique({ where: { id: admin.id } });
    if (actor?.role !== "ADMIN" || actor.disabledAt) throw new HttpError(403, "Not allowed");
    const target = await findMember(tx, admin, id);
    if (target.id === admin.id) throw new HttpError(400, "You cannot change your own role or status");
    const role = d.role ?? target.role;
    const disabledAt = d.disabled === undefined ? target.disabledAt : d.disabled ? target.disabledAt ?? new Date() : null;
    const updated = await tx.user.update({ where: { id }, data: { role, disabledAt }, select: member });
    if (role !== target.role || disabledAt) {
      await tx.session.deleteMany({ where: { userId: id } });
      await tx.passwordResetToken.deleteMany({ where: { userId: id } });
    }
    if (role === "CUSTOMER" || disabledAt) await tx.ticket.updateMany({ where: { assigneeId: id, orgId: admin.orgId }, data: { assigneeId: null } });
    return updated;
  }, { isolationLevel: "Serializable" });
}
export async function revokeUserSessions(admin: User, id: string) {
  await findMember(db, admin, id);
  const { count } = await db.session.deleteMany({ where: { userId: id } });
  return { revoked: count };
}
