"use client";

import { useAuth } from "@/lib/auth-context";
import { EmptyState } from "./states";

/** Super Admin must select a tenant before tenant-scoped views (architecture §13). */
export function RequireTenant({ children }: { children: React.ReactNode }) {
  const { activeTenantId } = useAuth();
  if (!activeTenantId) {
    return <EmptyState title="No tenant selected">Choose a tenant with the selector in the header.</EmptyState>;
  }
  // Remount on tenant switch so every view refetches for the new tenant.
  return <div key={activeTenantId}>{children}</div>;
}

export function Forbidden() {
  return <EmptyState title="Not available">Your role does not have access to this page.</EmptyState>;
}
