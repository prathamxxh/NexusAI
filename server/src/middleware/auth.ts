import { Request, Response, NextFunction } from "express";
import { Role } from "@prisma/client";
import { db } from "../db";
import { HttpError } from "../errors";
import { csrfToken, findSession } from "../services/auth";
import { timingSafeEqual } from "node:crypto";
export const handle = (fn: (req: Request, res: Response, next: NextFunction) => unknown) =>
  (req: Request, res: Response, next: NextFunction) => { Promise.resolve(fn(req, res, next)).catch(next); };
export const cookie = (req: Request) => /(?:^|; )sid=([a-f0-9]{64})/.exec(req.headers.cookie ?? "")?.[1] ?? "";
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
export function verifyCsrf(req: Request) {
  if (SAFE_METHODS.has(req.method)) return;
  const sent = Buffer.from(req.get("x-csrf-token") ?? "");
  const expected = Buffer.from(csrfToken(cookie(req)));
  if (sent.length !== expected.length || !timingSafeEqual(sent, expected)) throw new HttpError(403, "Your security token is missing or out of date. Reload the page and try again.", "CSRF_INVALID");
}
export const authenticate = handle(async (req, res, next) => {
  const s = await findSession(cookie(req));
  if (!s) throw new HttpError(401, "Please log in again");
  verifyCsrf(req);
  res.locals.user = s.user;
  res.locals.sessionId = s.id;
  next();
});
export const allow = (...roles: Role[]) => handle((_req, res, next) => {
  if (!roles.includes(res.locals.user.role)) throw new HttpError(403, "Not allowed");
  next();
});
