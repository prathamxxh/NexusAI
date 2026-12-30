import { sendData } from "../utils/response";
import { Response } from "express";
import { handle, cookie, verifyCsrf } from "../middleware/auth";
import * as S from "../schemas";
import * as auth from "../services/auth";
import * as tickets from "../services/tickets";
import * as knowledge from "../services/knowledge";
import * as K from "../schemas/knowledge";
export const options = { httpOnly: true, sameSite: "strict" as const, secure: process.env.NODE_ENV === "production", path: "/api" };
export const signIn = (res: Response, s: Awaited<ReturnType<typeof auth.login>>, code = 200) =>
  res.cookie("sid", s.token, { ...options, maxAge: 8 * 3600_000 }).status(code).json({ success: true, data: { ...s.user, csrfToken: auth.csrfToken(s.token) } });
export const register = handle(async (req, res) => signIn(res, await auth.register(S.register.parse(req.body), req.get("user-agent")), 201));
export const login = handle(async (req, res) => signIn(res, await auth.login(S.login.parse(req.body), req.get("user-agent"))));
export const logout = handle(async (req, res) => { if (await auth.findSession(cookie(req))) { verifyCsrf(req); await auth.logout(cookie(req)); } res.clearCookie("sid", options).status(204).end(); });
export const me = handle((_req, res) => sendData(res, { ...auth.profile(res.locals.user), csrfToken: auth.csrfToken(cookie(_req)) }));
export const staff = handle(async (_req, res) => sendData(res, await tickets.staff(res.locals.user)));
export const attach = handle(async (req, res) => sendData(res, await tickets.attach(res.locals.user, S.id.parse(req.params).id, req.file), 201));
export const download = handle(async (req, res) => {
  const f = await tickets.file(res.locals.user, S.id.parse(req.params).id);
  res.attachment(f.name).set("X-Content-Type-Options", "nosniff").set("Content-Security-Policy", "default-src 'none'").type(f.mime).send(Buffer.from(f.data));
});
export const list = handle(async (req, res) => sendData(res, await tickets.list(res.locals.user, S.listQuery.parse(req.query))));
export const get = handle(async (req, res) => sendData(res, await tickets.get(res.locals.user, S.id.parse(req.params).id)));
export const create = handle(async (req, res) => sendData(res, await tickets.create(res.locals.user, S.newTicket.parse(req.body)), 201));
export const update = handle(async (req, res) => sendData(res, await tickets.update(res.locals.user, S.id.parse(req.params).id, S.changes.parse(req.body))));
export const reply = handle(async (req, res) => { const m = S.message.parse(req.body); sendData(res, await tickets.reply(res.locals.user, S.id.parse(req.params).id, m.body, m.internal), 201); });
export const suggest = handle(async (req, res) => sendData(res, await knowledge.suggest(res.locals.user, S.suggest.parse(req.body).ticketId)));

export const knowledgeList = handle(async (_req, res) => sendData(res, await knowledge.list(res.locals.user)));
export const knowledgeCreate = handle(async (req, res) => sendData(res, await knowledge.createArticle(res.locals.user, K.articleInput.parse(req.body)), 201));
export const knowledgeRetry = handle(async (req, res) => sendData(res, await knowledge.retry(res.locals.user, S.id.parse(req.params).id), 202));
export const knowledgeDelete = handle(async (req, res) => sendData(res, await knowledge.remove(res.locals.user, S.id.parse(req.params).id)));
export const articleUpdate = handle(async (req, res) => sendData(res, await knowledge.updateArticle(res.locals.user, S.id.parse(req.params).id, K.articleUpdate.parse(req.body))));
export const articleDelete = handle(async (req, res) => sendData(res, await knowledge.removeArticle(res.locals.user, S.id.parse(req.params).id)));
export const knowledgeUpload = handle(async (req, res) => {
  const meta = K.documentTitle.parse(req.body || {});
  sendData(res, await knowledge.upload(res.locals.user, req.file, meta.title), 202);
});
export const summarizeTicket = handle(async (req, res) => sendData(res, await knowledge.summarize(res.locals.user, S.suggest.parse(req.body).ticketId)));
export const classifyTicket = handle(async (req, res) => sendData(res, await knowledge.classify(res.locals.user, S.suggest.parse(req.body).ticketId)));
