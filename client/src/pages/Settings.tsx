import { useEffect, useState, type FormEvent } from "react";
import { api, getErrorMessage } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Field";

type Session = { id: string; userAgent: string | null; createdAt: string; current: boolean };
const card = "space-y-3 rounded-2xl border border-border bg-white p-5 shadow-sm";

export function Settings() {
  const { refresh } = useAuth();
  const [profile, setProfile] = useState({ name: "", email: "" });
  const [sessions, setSessions] = useState<Session[]>([]);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const loadSessions = async () => setSessions(await api<Session[]>("/account/sessions"));
  useEffect(() => {
    Promise.all([api<{ name: string; email: string }>("/account").then(a => setProfile({ name: a.name, email: a.email })), loadSessions()]).catch(e => setError(getErrorMessage(e)));
  }, []);
  async function run(action: () => Promise<unknown>, success: string) {
    setNotice(""); setError("");
    try { await action(); setNotice(success); await loadSessions(); }
    catch (e) { setError(getErrorMessage(e)); }
  }
  function onSubmit(success: string, action: (data: Record<string, string>) => Promise<unknown>) {
    return (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const form = e.currentTarget;
      const data = Object.fromEntries(new FormData(form)) as Record<string, string>;
      void run(async () => { await action(data); form.querySelectorAll<HTMLInputElement>("input[type=password]").forEach(i => { i.value = ""; }); }, success);
    };
  }
  return <div className="max-w-2xl space-y-5">
    <h1 className="text-3xl font-bold tracking-tight">Account settings</h1>
    {notice && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
    {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
    <form className={card} onSubmit={onSubmit("Profile saved.", async d => { await api("/account", { name: d.name, email: d.email, ...(d.currentPassword ? { currentPassword: d.currentPassword } : {}) }, "PATCH"); await refresh(); })}>
      <h2 className="font-semibold">Profile</h2>
      <label className="block text-sm">Name<Input name="name" required value={profile.name} onChange={e => setProfile({ ...profile, name: e.target.value })} /></label>
      <label className="block text-sm">Email<Input name="email" type="email" required value={profile.email} onChange={e => setProfile({ ...profile, email: e.target.value })} /></label>
      <label className="block text-sm">Current password (only needed to change email)<Input name="currentPassword" type="password" autoComplete="current-password" /></label>
      <Button>Save profile</Button>
    </form>
    <form className={card} onSubmit={onSubmit("Password changed. Other sessions were signed out.", d => api("/account/password", d))}>
      <h2 className="font-semibold">Change password</h2>
      <label className="block text-sm">Current password<Input name="currentPassword" type="password" autoComplete="current-password" required /></label>
      <label className="block text-sm">New password<Input name="newPassword" type="password" autoComplete="new-password" minLength={8} maxLength={72} required /></label>
      <Button>Change password</Button>
    </form>
    <section className={card}>
      <h2 className="font-semibold">Active sessions</h2>
      {sessions.map(s => <div key={s.id} className="flex items-center justify-between gap-3 border-t border-border pt-3 text-sm">
        <div className="min-w-0"><p className="truncate">{s.userAgent || "Unknown device"}</p><p className="text-xs text-muted-foreground">Signed in {new Date(s.createdAt).toLocaleString()}{s.current && " · this device"}</p></div>
        {!s.current && <Button size="sm" variant="outline" onClick={() => run(() => api(`/account/sessions/${s.id}`, undefined, "DELETE"), "Session signed out.")}>Sign out</Button>}
      </div>)}
      <Button variant="outline" onClick={() => run(() => api("/account/sessions/revoke-others", undefined, "POST"), "Other sessions signed out.")}>Sign out all other sessions</Button>
    </section>
  </div>;
}
