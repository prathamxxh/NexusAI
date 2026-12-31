import express from "express";
import cors from "cors";
import rateLimit from "express-rate-limit";
import { routes } from "./routes";
import { errorHandler } from "./middleware/error";
import { sendError } from "./utils/response";

export function createApp({ rateLimitMax = 20 } = {}) {
  const app = express();

// Trust Render's reverse proxy for client IP detection.
app.set("trust proxy", 1);

const origin = process.env.CLIENT_ORIGIN || "http://localhost:5173";
  const limiter = () => rateLimit({ windowMs: 60_000, limit: rateLimitMax, handler: (_req, res) => sendError(res, 429, "RATE_LIMITED", "Too many requests. Please try again shortly.") });
    // Configure CORS before custom request validation.
  app.use(cors({ origin, credentials: true }));

  // Reject state-changing requests sent from other sites.
  app.use((req, res, next) => {
    if (
      req.method !== "GET" &&
      req.method !== "OPTIONS" &&
      req.headers.origin &&
      req.headers.origin !== origin
    ) {
      return sendError(res, 403, "FORBIDDEN", "Invalid request origin");
    }

    next();
  });

  app.use(express.json({ limit: "100kb" }));
  // Only password-guessing and email-sending endpoints; /auth/me runs on every page load
  app.post(["/api/auth/login", "/api/auth/register", "/api/auth/forgot-password", "/api/auth/reset-password", "/api/account/password"], limiter());
  app.patch("/api/account", limiter());
  app.use("/api/ai", limiter());
  app.get("/health", (_req, res) => res.json({ success: true, data: { status: "ok", service: "nexusai-api" } }));
  app.use("/api", routes);
  app.use("/api", (_req, res) => sendError(res, 404, "ROUTE_NOT_FOUND", "API endpoint not found"));
  app.use(errorHandler);
  return app;
}
