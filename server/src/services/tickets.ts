import { Prisma, User } from "@prisma/client";
import { z } from "zod";
import { db } from "../db";
import { HttpError } from "../errors";
import * as S from "../schemas";

const scope = (u: User): Prisma.TicketWhereInput => ({ orgId: u.orgId, ...(u.role === "CUSTOMER" ? { customerId: u.id } : {}) });
const cleanTags = (tags: string[]) => [...new Set(tags.map(t => t.trim().toLowerCase()).filter(Boolean))];
async function activity(ticketId: string, actorId: string, type: string, detail: string) {
  await db.ticketActivity.create({ data: { ticketId, actorId, type, detail } });
}
export async function list(u: User, f: z.infer<typeof S.listQuery>) {
  const date: Prisma.DateTimeFilter = {};
  if (f.createdFrom) date.gte = f.createdFrom;
  if (f.createdTo) date.lte = f.createdTo;
  const where: Prisma.TicketWhereInput = { ...scope(u), status: f.status, priority: f.priority, category: f.category, assigneeId: f.assigneeId,
    ...(f.createdFrom || f.createdTo ? { createdAt: date } : {}),
    ...(f.tag ? { tags: { some: { tag: { name: f.tag.toLowerCase(), orgId: u.orgId } } } } : {}),
    ...(f.q ? { OR: [ { subject: { contains: f.q, mode: "insensitive" } }, { customer: { name: { contains: f.q, mode: "insensitive" } } }, { customer: { email: { contains: f.q, mode: "insensitive" } } }, { id: { contains: f.q, mode: "insensitive" } } ] } : {})
  };
  const orderBy: Prisma.TicketOrderByWithRelationInput[] = f.sort === "priority" ? [{ priority: "desc" }, { createdAt: "desc" }] : f.sort === "oldest" ? [{ createdAt: "asc" }] : f.sort === "updated" ? [{ updatedAt: "desc" }] : [{ createdAt: "desc" }];
  const [items, total] = await db.$transaction([
    db.ticket.findMany({ where, orderBy, skip: (f.page - 1) * f.pageSize, take: f.pageSize, include: { assignee: { select: { name: true } }, customer: { select: { name: true, email: true } }, tags: { include: { tag: true } } } }),
    db.ticket.count({ where }),
  ]);
  return { items, total, page: f.page, pageSize: f.pageSize, pages: Math.max(1, Math.ceil(total / f.pageSize)) };
}
export async function get(u: User, id: string) {
  const t = await db.ticket.findFirst({ where: { id, ...scope(u) }, include: { assignee: { select: { name: true } }, customer: { select: { id: true, name: true, email: true } }, tags: { include: { tag: true } }, attachments: { select: { id: true, name: true, mime: true } }, activities: { orderBy: { createdAt: "desc" }, take: 100, include: { actor: { select: { name: true, role: true } } } }, messages: { where: u.role === "CUSTOMER" ? { internal: false } : {}, orderBy: { createdAt: "asc" }, include: { author: { select: { name: true, role: true } } } } } });
  if (!t) throw new HttpError(404, "Ticket not found");
  return t;
}
export async function create(u: User, d: z.infer<typeof S.newTicket>) {
  const ticket = await db.ticket.create({ data: { subject: d.subject, category: d.category, orgId: u.orgId, customerId: u.id, messages: { create: { body: d.body, authorId: u.id } } } });
  await activity(ticket.id, u.id, "CREATED", "Ticket created");
  return get(u, ticket.id);
}
async function setTags(ticketId: string, orgId: string, names: string[]) {
  const normalized = cleanTags(names);
  await db.ticketTag.deleteMany({ where: { ticketId } });
  for (const name of normalized) {
    const tag = await db.tag.upsert({ where: { orgId_name: { orgId, name } }, create: { orgId, name }, update: {} });
    await db.ticketTag.create({ data: { ticketId, tagId: tag.id } });
  }
}
export async function update(u: User, id: string, d: z.infer<typeof S.changes>) {
  const t = await get(u, id);
  if (d.assigneeId !== undefined && d.assigneeId !== t.assigneeId) {
    const own = d.assigneeId === u.id ? !t.assigneeId : d.assigneeId === null && t.assigneeId === u.id;
    if (u.role !== "ADMIN" && !own) throw new HttpError(403, "Only an admin can reassign this ticket");
    if (d.assigneeId && !(await db.user.findFirst({ where: { id: d.assigneeId, orgId: u.orgId, role: { in: ["AGENT", "ADMIN"] }, disabledAt: null } }))) throw new HttpError(400, "Choose a staff member from your organisation");
  }
  const { tags, ...changes } = d;
  if (Object.keys(changes).length) {
    await db.ticket.updateMany({ where: { id, ...scope(u) }, data: changes });
    for (const [key, value] of Object.entries(changes)) await activity(id, u.id, key.toUpperCase(), `${key} changed to ${String(value)}`);
  }
  if (tags !== undefined) { await setTags(id, u.orgId, tags); await activity(id, u.id, "TAGS_UPDATED", "Ticket tags updated"); }
  return get(u, id);
}
export async function reply(u: User, id: string, body: string, internal: boolean) {
  if (internal && u.role === "CUSTOMER") throw new HttpError(403, "Not allowed");
  await get(u, id);
  const message = await db.message.create({ data: { body, internal, ticketId: id, authorId: u.id } });
  await activity(id, u.id, internal ? "INTERNAL_NOTE" : "REPLY", internal ? "Internal note added" : "Reply sent");
  return message;
}
export const staff = (u: User) => db.user.findMany({ where: { orgId: u.orgId, role: { in: ["AGENT", "ADMIN"] }, disabledAt: null }, select: { id: true, name: true } });
const signatures: Record<string, (b: Buffer) => boolean> = {
  "image/png": b => b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])),
  "image/jpeg": b => b.length >= 4 && b[0] === 0xff && b[1] === 0xd8 && b[b.length-2] === 0xff && b[b.length-1] === 0xd9,
  "application/pdf": b => b.length >= 8 && b.subarray(0, 5).toString() === "%PDF-" && b.includes(Buffer.from("%%EOF")),
};
export async function attach(u: User, ticketId: string, f?: { originalname: string; mimetype: string; buffer: Buffer }) {
  const t = await get(u, ticketId);
  if (!f || !signatures[f.mimetype]?.(f.buffer)) throw new HttpError(400, "Upload a valid PNG, JPEG or PDF file");
  if (f.buffer.length > 5 * 1024 * 1024) throw new HttpError(413, "File exceeds the 5 MB limit");
  if (t.attachments.length >= 5) throw new HttpError(400, "A ticket can have 5 files at most");
  const safeName = f.originalname.replace(/[\\/\x00-\x1f]/g, "_").slice(-100) || "attachment";
  const result = await db.attachment.create({ data: { ticketId, name: safeName, mime: f.mimetype, data: f.buffer }, select: { id: true, name: true } });
  await activity(ticketId, u.id, "ATTACHMENT_ADDED", `Attachment added: ${safeName}`);
  return result;
}
export async function file(u: User, id: string) {
  const f = await db.attachment.findFirst({ where: { id, ticket: { ...scope(u) } } });
  if (!f) throw new HttpError(404, "File not found");
  return f;
}
