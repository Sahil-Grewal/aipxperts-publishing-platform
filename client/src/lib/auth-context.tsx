"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { apiFetch, setApiTenant, setUnauthorizedHandler, ApiError } from "./api";
import type { Session } from "./types";

const TENANT_STORAGE_KEY = "pp.selectedTenantId";

type Status = "loading" | "authenticated" | "unauthenticated";

interface AuthState {
  status: Status;
  session: Session | null;
  /** Why the user was signed out, e.g. "expired". */
  signedOutReason: string | null;
  /** Active tenant id: own tenant for tenant users, selected tenant for Super Admin. */
  activeTenantId: string | null;
  login(email: string, password: string): Promise<void>;
  logout(): Promise<void>;
  selectTenant(tenantId: string | null): void;
  can(permission: string): boolean;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<Status>("loading");
  const [session, setSession] = useState<Session | null>(null);
  const [selectedTenantId, setSelectedTenantId] = useState<string | null>(null);
  const [signedOutReason, setSignedOutReason] = useState<string | null>(null);

  const applySession = useCallback((next: Session | null) => {
    setSession(next);
    setStatus(next ? "authenticated" : "unauthenticated");
    // Only a Super Admin may select a tenant; tenant users never send X-Tenant-Id.
    const stored = next?.user.isSuperAdmin ? window.localStorage.getItem(TENANT_STORAGE_KEY) : null;
    if (!next?.user.isSuperAdmin) window.localStorage.removeItem(TENANT_STORAGE_KEY);
    setSelectedTenantId(stored);
    setApiTenant(stored);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setSignedOutReason("expired");
      applySession(null);
    });
    apiFetch<Session>("/auth/me", { skipAuthRedirect: true })
      .then(applySession)
      .catch(() => applySession(null));
    return () => setUnauthorizedHandler(null);
  }, [applySession]);

  const login = useCallback(
    async (email: string, password: string) => {
      const next = await apiFetch<Session>("/auth/login", {
        method: "POST",
        body: { email, password },
        skipAuthRedirect: true,
      });
      setSignedOutReason(null);
      applySession(next);
    },
    [applySession],
  );

  const logout = useCallback(async () => {
    try {
      await apiFetch("/auth/logout", { method: "POST", skipAuthRedirect: true });
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
    } finally {
      window.localStorage.removeItem(TENANT_STORAGE_KEY);
      setSignedOutReason(null);
      applySession(null);
    }
  }, [applySession]);

  const selectTenant = useCallback(
    (tenantId: string | null) => {
      if (!session?.user.isSuperAdmin) return;
      if (tenantId) window.localStorage.setItem(TENANT_STORAGE_KEY, tenantId);
      else window.localStorage.removeItem(TENANT_STORAGE_KEY);
      setApiTenant(tenantId);
      setSelectedTenantId(tenantId);
    },
    [session],
  );

  const activeTenantId = session?.user.isSuperAdmin ? selectedTenantId : (session?.tenant?.id ?? null);

  const can = useCallback(
    (permission: string) => !!session && !!activeTenantId && session.permissions.includes(permission),
    [session, activeTenantId],
  );

  const value = useMemo<AuthState>(
    () => ({ status, session, signedOutReason, activeTenantId, login, logout, selectTenant, can }),
    [status, session, signedOutReason, activeTenantId, login, logout, selectTenant, can],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
