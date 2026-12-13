"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";

type Status = "loading" | "ok" | "error";

export function ApiStatus() {
  const [status, setStatus] = useState<Status>("loading");

  useEffect(() => {
    let cancelled = false;
    apiFetch<{ status: string }>("/health/ready")
      .then(() => !cancelled && setStatus("ok"))
      .catch(() => !cancelled && setStatus("error"));
    return () => {
      cancelled = true;
    };
  }, []);

  const styles: Record<Status, string> = {
    loading: "bg-zinc-100 text-zinc-700",
    ok: "bg-emerald-100 text-emerald-800",
    error: "bg-red-100 text-red-800",
  };
  const labels: Record<Status, string> = {
    loading: "Checking API…",
    ok: "API and database ready",
    error: "API unreachable: start the server (see README)",
  };

  return (
    <p role="status" className={`rounded-md px-3 py-2 text-sm font-medium ${styles[status]}`}>
      {labels[status]}
    </p>
  );
}
