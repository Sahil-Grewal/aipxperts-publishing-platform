"use client";

import { useEffect, useState } from "react";
import { Forbidden, RequireTenant } from "@/components/require-tenant";
import { ErrorMessage, FieldError, Spinner } from "@/components/states";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { LANGUAGE_LABELS, ROLE_LABELS, type RolePermissionsInfo, type Tenant, type TenantRole } from "@/lib/types";

const msg = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);
const PLATFORM_LANGUAGES = ["en", "pt", "es"];

/** A-15: self-approval policy and enabled languages (`settings.manage`). */
function TenantSettings() {
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [allowSelf, setAllowSelf] = useState(false);
  const [languages, setLanguages] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    apiFetch<Tenant>("/tenant")
      .then((t) => {
        if (cancelled) return;
        setTenant(t);
        setAllowSelf(t.settings.allowSelfApproval);
        setLanguages(t.settings.enabledLanguages);
      })
      .catch((e) => !cancelled && setError(msg(e, "Could not load settings")));
    return () => {
      cancelled = true;
    };
  }, []);

  if (error && !tenant) return <ErrorMessage message={error} />;
  if (!tenant) return <Spinner />;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (languages.length === 0) return setFieldError("Enable at least one language");
    setFieldError(undefined);
    setSaving(true);
    setNotice(null);
    setError(null);
    try {
      const t = await apiFetch<Tenant>("/tenant/settings", { method: "PATCH", body: { allowSelfApproval: allowSelf, enabledLanguages: languages } });
      setTenant(t);
      setNotice("Settings saved.");
    } catch (err) {
      setError(msg(err, "Could not save settings"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} noValidate className="space-y-4 rounded-lg border border-zinc-200 bg-white p-4">
      <h2 className="font-medium">Tenant settings · {tenant.name}</h2>
      {notice && <p role="status" className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice}</p>}
      {error && <ErrorMessage message={error} />}
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={allowSelf} onChange={(e) => setAllowSelf(e.target.checked)} />
        <span>
          Allow self-approval
          <span className="block text-zinc-500">Off by default: the author or submitter of a version cannot approve or reject it.</span>
        </span>
      </label>
      <fieldset>
        <legend className="text-sm font-medium">Enabled languages</legend>
        <div className="mt-1 flex flex-wrap gap-4">
          {PLATFORM_LANGUAGES.map((l) => (
            <label key={l} className="flex items-center gap-1 text-sm">
              <input type="checkbox" checked={languages.includes(l)} onChange={(e) => setLanguages((cur) => (e.target.checked ? [...cur, l] : cur.filter((x) => x !== l)))} />
              {LANGUAGE_LABELS[l] ?? l}
            </label>
          ))}
        </div>
        <FieldError message={fieldError} />
      </fieldset>
      <button type="submit" disabled={saving} className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
        {saving ? "Saving…" : "Save settings"}
      </button>
    </form>
  );
}

/** PDF §5: configurable, tenant-specific role permissions (`roles.manage`). */
function RolePermissions() {
  const [info, setInfo] = useState<RolePermissionsInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    apiFetch<RolePermissionsInfo>("/roles")
      .then((i) => !cancelled && setInfo(i))
      .catch((e) => !cancelled && setError(msg(e, "Could not load role permissions")));
    return () => {
      cancelled = true;
    };
  }, []);

  if (error && !info) return <ErrorMessage message={error} />;
  if (!info) return <Spinner />;

  async function toggle(role: TenantRole, permission: string, on: boolean) {
    if (!info) return;
    const current = info.rolePermissions[role] ?? [];
    const next = on ? [...current, permission] : current.filter((p) => p !== permission);
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/roles/${role}/permissions`, { method: "PUT", body: { permissions: next } });
      setInfo({ ...info, rolePermissions: { ...info.rolePermissions, [role]: next } });
      setNotice(`${ROLE_LABELS[role]} permissions updated. They apply on the next request.`);
    } catch (e) {
      setError(msg(e, "Could not update permissions"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3 rounded-lg border border-zinc-200 bg-white p-4">
      <h2 className="font-medium">Role permissions</h2>
      <p className="text-sm text-zinc-500">
        Every member can also {info.implicitPermissions.join(" and ")}. Locked permissions keep tenant administration possible.
      </p>
      {notice && <p role="status" className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice}</p>}
      {error && <ErrorMessage message={error} />}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[36rem] text-left text-sm">
          <thead className="text-zinc-500">
            <tr>
              <th className="py-1 pr-3 font-medium">Permission</th>
              {info.roles.map((r) => <th key={r} className="px-2 py-1 text-center font-medium">{ROLE_LABELS[r]}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {info.configurablePermissions.map((p) => (
              <tr key={p}>
                <td className="py-1 pr-3 font-mono text-xs">{p}</td>
                {info.roles.map((r) => {
                  const locked = info.lockedPermissions[r]?.includes(p) ?? false;
                  const checked = info.rolePermissions[r]?.includes(p) ?? false;
                  return (
                    <td key={r} className="px-2 py-1 text-center">
                      <input type="checkbox" aria-label={`${ROLE_LABELS[r]}: ${p}`} checked={checked} disabled={busy || locked} onChange={(e) => toggle(r, p, e.target.checked)} />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function SettingsPage() {
  const { can, session } = useAuth();
  const superAdmin = !!session?.user.isSuperAdmin;
  if (session && !superAdmin && !can("settings.manage") && !can("roles.manage")) return <Forbidden />;
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Settings</h1>
      <RequireTenant>
        <div className="space-y-6">
          {(superAdmin || can("settings.manage")) && <TenantSettings />}
          {(superAdmin || can("roles.manage")) && <RolePermissions />}
        </div>
      </RequireTenant>
    </div>
  );
}
