"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "./api";
import type { Tenant } from "./types";

/** Languages enabled for the active tenant (server-validated on create). */
export function useTenantLanguages(): string[] | null {
  const [languages, setLanguages] = useState<string[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    apiFetch<Tenant>("/tenant")
      .then((t) => !cancelled && setLanguages(t.settings.enabledLanguages))
      .catch(() => !cancelled && setLanguages([]));
    return () => {
      cancelled = true;
    };
  }, []);
  return languages;
}
