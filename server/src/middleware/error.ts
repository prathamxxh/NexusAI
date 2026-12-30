import { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { HttpError } from "../errors";
import { sendError } from "../utils/response";
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof ZodError) return void sendError(res, 400, "VALIDATION_ERROR", "Check the fields you entered", err.flatten().fieldErrors);
  if (err instanceof HttpError) return void sendError(res, err.status, err.code, err.message);
  if (err?.code === "P2002") return void sendError(res, 409, "CONFLICT", "That record already exists");
  if (err?.code === "P2025") return void sendError(res, 404, "NOT_FOUND", "The requested record was not found");
  if (err?.type === "entity.parse.failed") return void sendError(res, 400, "INVALID_JSON", "Invalid JSON");
  if (err?.type === "entity.too.large") return void sendError(res, 413, "PAYLOAD_TOO_LARGE", "Request is too large");
  if (err?.name === "MulterError") return void sendError(res, 400, "UPLOAD_ERROR", err.code === "LIMIT_FILE_SIZE" ? "File is too large" : "Upload a single file");
  if (err?.message === "Only PNG, JPEG and PDF files are accepted" || err?.message === "Only PDF and TXT documents are accepted") return void sendError(res, 415, "UNSUPPORTED_FILE_TYPE", err.message);
  console.error(err);
  return void sendError(res, 500, "INTERNAL_ERROR", "Something went wrong");
};
