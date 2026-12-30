/**
 * Password reset delivery. No email provider is configured yet: outside production the link is
 * printed to the server log. Replace the body of this function to send real email.
 */
export async function sendPasswordReset(email: string, token: string) {
  if (process.env.NODE_ENV === "production") {
    console.error("Password reset requested, but no email provider is configured (src/services/mailer.ts).");
    return;
  }
  // The token sits in the URL fragment, so it is not sent to web servers or in Referer headers
  console.log(`[dev] Password reset for ${email}: ${process.env.CLIENT_ORIGIN || "http://localhost:5173"}/reset-password#token=${token}`);
}
