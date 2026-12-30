const API_BASE = (import.meta.env.VITE_API_URL || "http://localhost:4000").replace(/\/$/, "");
export { API_BASE };
// Held in memory only; refreshed by /auth/me on every page load
let csrfToken = "";
export async function api<T = any>(path: string, body?: unknown, method = body ? "POST" : "GET"): Promise<T> {
  const response = await fetch(API_BASE + "/api" + path, {
    method, credentials: "include",
    body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
    headers: { ...(body instanceof FormData ? {} : { "Content-Type": "application/json" }), ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error?.message || data?.error || `Request failed (${response.status}). Please try again.`);
  if (data?.data?.csrfToken) csrfToken = data.data.csrfToken;
  return (data && data.success === true && Object.prototype.hasOwnProperty.call(data, "data") ? data.data : data) as T;
}
export function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}
