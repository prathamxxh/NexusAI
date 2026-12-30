import { useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { api, getErrorMessage } from "../lib/api";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Field";

function Card({ title, children }: { title: string; children: ReactNode }) {
  return <main className="flex min-h-screen items-center justify-center bg-white px-5"><div className="w-full max-w-sm space-y-4"><h1 className="text-3xl font-bold tracking-tight">{title}</h1>{children}</div></main>;
}
function useSubmit(action: (data: Record<string, FormDataEntryValue>) => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setError("");
    try { await action(Object.fromEntries(new FormData(e.currentTarget))); }
    catch (err) { setError(getErrorMessage(err)); }
    finally { setBusy(false); }
  }
  return { busy, error, submit };
}
const Problem = ({ text }: { text: string }) => text ? <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{text}</p> : null;

export function ForgotPassword() {
  const [sent, setSent] = useState("");
  const { busy, error, submit } = useSubmit(async data => setSent((await api<{ message: string }>("/auth/forgot-password", data)).message));
  return <Card title="Reset your password">
    {sent ? <p role="status" className="text-sm">{sent}</p> : <form onSubmit={submit} className="space-y-4">
      <label className="block text-sm font-medium">Email address<Input name="email" type="email" autoComplete="email" required className="mt-2" /></label>
      <Problem text={error} />
      <Button disabled={busy} className="w-full">Send reset link</Button>
    </form>}
    <Link to="/login" className="block text-sm font-semibold text-primary">Back to sign in</Link>
  </Card>;
}

export function ResetPassword() {
  // Read once, then remove it from the address bar and history
  const [token] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "");
  const [done, setDone] = useState(false);
  const { busy, error, submit } = useSubmit(async data => {
    await api("/auth/reset-password", { token, password: data.password });
    window.history.replaceState(null, "", "/reset-password");
    setDone(true);
  });
  return <Card title="Choose a new password">
    {done ? <p role="status" className="text-sm">Your password has been changed and all sessions were signed out.</p>
      : !token ? <Problem text="This reset link is incomplete. Request a new one." />
      : <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-medium">New password (at least 8 characters)<Input name="password" type="password" autoComplete="new-password" minLength={8} maxLength={72} required className="mt-2" /></label>
        <Problem text={error} />
        <Button disabled={busy} className="w-full">Change password</Button>
      </form>}
    {/* A full page load, so any signed-in state from before the reset is dropped */}
    <a href="/login" className="block text-sm font-semibold text-primary">Go to sign in</a>
    <Link to="/forgot-password" className="block text-sm text-muted-foreground">Request a new link</Link>
  </Card>;
}
