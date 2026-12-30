import { db } from "../db";
export async function cleanupExpired(now = new Date()) {
  const [sessions, resetTokens] = await db.$transaction([
    db.session.deleteMany({ where: { expiresAt: { lte: now } } }),
    db.passwordResetToken.deleteMany({ where: { OR: [{ expiresAt: { lte: now } }, { usedAt: { not: null } }] } }),
  ]);
  return { sessions: sessions.count, resetTokens: resetTokens.count };
}
/** Runs once at start-up, then on an interval. Returns a function that stops it. */
export function startCleanup(intervalMs = Number(process.env.CLEANUP_INTERVAL_MINUTES || 60) * 60_000) {
  const run = () => void cleanupExpired().catch(e => console.error("Session cleanup failed", e));
  run();
  const timer = setInterval(run, intervalMs > 0 ? intervalMs : 3600_000);
  timer.unref();
  return () => clearInterval(timer);
}
