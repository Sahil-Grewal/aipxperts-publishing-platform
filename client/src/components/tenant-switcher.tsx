"use client";

import { useEffect, useState } from "react";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { Tenant } from "@/lib/types";

/** Rendered only for Super Admin (PDF FE-1/FE-3). The server validates every switch. */
export function TenantSwitcher() {
  const { session, activeTenantId, selectTenant } = useAuth();
  const [tenants, setTenants] = useState<Tenant[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!session?.user.isSuperAdmin) return;
    apiFetch<Tenant[]>("/tenants")
      .then((list) => {
        setTenants(list);
        if (activeTenantId && !list.some((t) => t.id === activeTenantId)) selectTenant(null);
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : "Could not load tenants"));
    // Load once per session; the tenants page refreshes the list itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user.id]);

  if (!session?.user.isSuperAdmin) return null;
  if (error) return <span className="text-xs text-red-700">{error}</span>;

  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="text-zinc-500">Tenant</span>
      <select
        aria-label="Active tenant"
        className="rounded-md border border-zinc-300 bg-white px-2 py-1"
        value={activeTenantId ?? ""}
        disabled={!tenants}
        onChange={(e) => selectTenant(e.target.value || null)}
      >
        <option value="">{tenants ? "Select a tenant…" : "Loading…"}</option>
        {tenants?.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
    </label>
  );
}
