import { Response } from "express";
export function sendData<T>(res: Response, data: T, status = 200) { return res.status(status).json({ success: true, data }); }
export function sendError(res: Response, status: number, code: string, message: string, details?: unknown) { return res.status(status).json({ success: false, error: { code, message, ...(details ? { details } : {}) } }); }
