import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { api, getErrorMessage } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { Button } from "../components/ui/Button";
import { Select } from "../components/ui/Field";
import type { User } from "../types";

type Member = { id: string; name: string; email: string; role: User["role"]; disabledAt: string | null };

export function Team() {
  const { user } = useAuth();
  const [members, setMembers] = useState<Member[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const load = async () => setMembers(await api<Member[]>("/users"));
  const isAdmin = user?.role === "ADMIN";
  useEffect(() => { if (isAdmin) load().catch(e => setError(getErrorMessage(e))); }, [isAdmin]);
  if (!isAdmin) return <Navigate to="/" replace />;
  async function run(action: () => Promise<unknown>, success: string) {
    setNotice(""); setError("");
    try { await action(); setNotice(success); } catch (e) { setError(getErrorMessage(e)); }
    await load().catch(e => setError(getErrorMessage(e)));
  }
  return <div className="space-y-5">
    <h1 className="text-3xl font-bold tracking-tight">Team</h1>
    {notice && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
    {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
    <div className="divide-y divide-border rounded-2xl border border-border bg-white">
      {members.map(m => <div key={m.id} className="flex flex-wrap items-center gap-3 p-4">
        <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{m.name}{m.disabledAt && " (disabled)"}</p><p className="truncate text-xs text-muted-foreground">{m.email}</p></div>
        {m.id === user.id ? <span className="text-xs text-muted-foreground">You · {m.role}</span> : <>
          <Select aria-label={`Role for ${m.name}`} value={m.role} onChange={e => { const role = e.target.value; if (confirm(`Change ${m.name} to ${role}?`)) void run(() => api(`/users/${m.id}`, { role }, "PATCH"), "Role changed."); }}>
            <option>CUSTOMER</option><option>AGENT</option><option>ADMIN</option>
          </Select>
          <Button size="sm" variant="outline" onClick={() => run(() => api(`/users/${m.id}/revoke-sessions`, undefined, "POST"), "User signed out.")}>Sign out</Button>
          <Button size="sm" variant="outline" onClick={() => { if (m.disabledAt || confirm(`Disable ${m.name}?`)) void run(() => api(`/users/${m.id}`, { disabled: !m.disabledAt }, "PATCH"), m.disabledAt ? "Account enabled." : "Account disabled."); }}>{m.disabledAt ? "Enable" : "Disable"}</Button>
        </>}
      </div>)}
    </div>
  </div>;
}
