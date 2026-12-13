"use client";

import { useEffect, useState } from "react";
import { Forbidden, RequireTenant } from "@/components/require-tenant";
import { EmptyState, ErrorMessage, FieldError, Spinner } from "@/components/states";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { ROLE_LABELS, TENANT_ROLES, type TenantRole, type TenantUser } from "@/lib/types";

type FormErrors = Partial<Record<"email" | "name" | "password", string>>;

function UsersManager() {
  const { session } = useAuth();
  const [users, setUsers] = useState<TenantUser[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [form, setForm] = useState({ email: "", name: "", password: "", role: "editor" as TenantRole });
  const [errors, setErrors] = useState<FormErrors>({});
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    apiFetch<TenantUser[]>("/users")
      .then((list) => !cancelled && setUsers(list))
      .catch((e) => !cancelled && setLoadError(e instanceof ApiError ? e.message : "Could not load users"));
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const load = () => {
    setLoadError(null);
    setUsers(null);
    setReloadKey((k) => k + 1);
  };

  async function createUser(e: React.FormEvent) {
    e.preventDefault();
    const next: FormErrors = {};
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) next.email = "Enter a valid email";
    if (!form.name.trim()) next.name = "Name is required";
    if (form.password.length < 8) next.password = "At least 8 characters";
    setErrors(next);
    setActionError(null);
    if (Object.keys(next).length) return;
    setSaving(true);
    try {
      await apiFetch("/users", { method: "POST", body: { ...form, email: form.email.trim(), name: form.name.trim() } });
      setForm({ email: "", name: "", password: "", role: "editor" });
      load();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "Could not create the user");
    } finally {
      setSaving(false);
    }
  }

  async function changeRole(user: TenantUser, role: TenantRole) {
    setBusyId(user.id);
    setActionError(null);
    try {
      const updated = await apiFetch<TenantUser>(`/users/${user.id}/role`, { method: "PATCH", body: { role } });
      setUsers((list) => list?.map((u) => (u.id === updated.id ? updated : u)) ?? null);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "Could not change the role");
    } finally {
      setBusyId(null);
    }
  }

  const input = "mt-1 w-full rounded-md border border-zinc-300 px-3 py-2";

  return (
    <div className="space-y-6">
      <form onSubmit={createUser} noValidate className="grid gap-3 rounded-lg border border-zinc-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-5 lg:items-start">
        <div>
          <label className="text-sm font-medium" htmlFor="u-email">Email</label>
          <input id="u-email" type="email" className={input} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <FieldError message={errors.email} />
        </div>
        <div>
          <label className="text-sm font-medium" htmlFor="u-name">Name</label>
          <input id="u-name" className={input} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <FieldError message={errors.name} />
        </div>
        <div>
          <label className="text-sm font-medium" htmlFor="u-password">Password</label>
          <input id="u-password" type="password" autoComplete="new-password" className={input} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          <FieldError message={errors.password} />
        </div>
        <div>
          <label className="text-sm font-medium" htmlFor="u-role">Role</label>
          <select id="u-role" className={input} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as TenantRole })}>
            {TENANT_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
          </select>
        </div>
        <button type="submit" disabled={saving} className="rounded-md bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 lg:mt-6">
          {saving ? "Adding…" : "Add user"}
        </button>
      </form>

      {actionError && <ErrorMessage message={actionError} />}
      {loadError && <ErrorMessage message={loadError} onRetry={load} />}
      {!users && !loadError && <Spinner />}
      {users && users.length === 0 && <EmptyState title="No users in this tenant yet">Add the first user above.</EmptyState>}
      {users && users.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white">
          <table className="w-full min-w-[32rem] text-left text-sm">
            <thead className="border-b border-zinc-200 text-zinc-500">
              <tr><th className="px-4 py-2 font-medium">Name</th><th className="px-4 py-2 font-medium">Email</th><th className="px-4 py-2 font-medium">Role</th></tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-2">{u.name}</td>
                  <td className="px-4 py-2 text-zinc-600">{u.email}</td>
                  <td className="px-4 py-2">
                    <select
                      aria-label={`Role for ${u.email}`}
                      className="rounded-md border border-zinc-300 px-2 py-1 disabled:bg-zinc-50"
                      value={u.role ?? ""}
                      disabled={busyId === u.id || u.id === session?.user.id}
                      title={u.id === session?.user.id ? "You cannot change your own role" : undefined}
                      onChange={(e) => changeRole(u, e.target.value as TenantRole)}
                    >
                      {TENANT_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default function UsersPage() {
  const { session, can } = useAuth();
  // Super Admin holds every permission once a tenant is selected; RequireTenant handles "none selected".
  const allowed = session?.user.isSuperAdmin ? true : can("users.manage");
  if (!allowed) return <Forbidden />;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Users &amp; roles</h1>
      <RequireTenant>
        <UsersManager />
      </RequireTenant>
    </div>
  );
}
