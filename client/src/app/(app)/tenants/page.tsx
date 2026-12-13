"use client";

import { useEffect, useState } from "react";
import { Forbidden } from "@/components/require-tenant";
import { EmptyState, ErrorMessage, FieldError, Spinner } from "@/components/states";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { Tenant } from "@/lib/types";

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export default function TenantsPage() {
  const { session, activeTenantId, selectTenant } = useAuth();
  const [tenants, setTenants] = useState<Tenant[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", slug: "" });
  const [fieldErrors, setFieldErrors] = useState<{ name?: string; slug?: string }>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [reloadKey, setReloadKey] = useState(0);
  const isSuperAdmin = !!session?.user.isSuperAdmin;

  useEffect(() => {
    if (!isSuperAdmin) return;
    let cancelled = false;
    apiFetch<Tenant[]>("/tenants")
      .then((list) => !cancelled && setTenants(list))
      .catch((e) => !cancelled && setLoadError(e instanceof ApiError ? e.message : "Could not load tenants"));
    return () => {
      cancelled = true;
    };
  }, [isSuperAdmin, reloadKey]);

  const load = () => {
    setLoadError(null);
    setTenants(null);
    setReloadKey((k) => k + 1);
  };

  if (!session?.user.isSuperAdmin) return <Forbidden />;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const errors: typeof fieldErrors = {};
    if (!form.name.trim()) errors.name = "Name is required";
    if (!SLUG.test(form.slug)) errors.slug = "Use lowercase letters, numbers and hyphens (e.g. acme-media)";
    setFieldErrors(errors);
    setSubmitError(null);
    if (Object.keys(errors).length) return;
    setSaving(true);
    try {
      await apiFetch<Tenant>("/tenants", { method: "POST", body: { name: form.name.trim(), slug: form.slug } });
      setForm({ name: "", slug: "" });
      load();
    } catch (err) {
      setSubmitError(err instanceof ApiError ? err.message : "Could not create the tenant");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Tenants</h1>

      <form onSubmit={onSubmit} noValidate className="grid gap-3 rounded-lg border border-zinc-200 bg-white p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-start">
        <div>
          <label className="text-sm font-medium" htmlFor="tenant-name">Name</label>
          <input id="tenant-name" className="mt-1 w-full rounded-md border border-zinc-300 px-3 py-2" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <FieldError message={fieldErrors.name} />
        </div>
        <div>
          <label className="text-sm font-medium" htmlFor="tenant-slug">Slug</label>
          <input id="tenant-slug" className="mt-1 w-full rounded-md border border-zinc-300 px-3 py-2" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value.toLowerCase() })} />
          <FieldError message={fieldErrors.slug} />
        </div>
        <button type="submit" disabled={saving} className="rounded-md bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 sm:mt-6">
          {saving ? "Creating…" : "Create tenant"}
        </button>
        {submitError && <div className="sm:col-span-3"><ErrorMessage message={submitError} /></div>}
      </form>

      {loadError && <ErrorMessage message={loadError} onRetry={load} />}
      {!tenants && !loadError && <Spinner />}
      {tenants && tenants.length === 0 && <EmptyState title="No tenants yet">Create the first tenant above.</EmptyState>}
      {tenants && tenants.length > 0 && (
        <ul className="divide-y divide-zinc-200 rounded-lg border border-zinc-200 bg-white">
          {tenants.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <div>
                <p className="font-medium">{t.name}</p>
                <p className="text-sm text-zinc-500">{t.slug}</p>
              </div>
              {activeTenantId === t.id ? (
                <span className="text-sm font-medium text-emerald-700">Active</span>
              ) : (
                <button type="button" onClick={() => selectTenant(t.id)} className="rounded-md border border-zinc-300 px-3 py-1 text-sm hover:bg-zinc-50">
                  Switch to tenant
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
