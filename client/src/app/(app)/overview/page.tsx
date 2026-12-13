"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { RequireTenant } from "@/components/require-tenant";
import { ErrorMessage, Spinner } from "@/components/states";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { LANGUAGE_LABELS, type DashboardStats, type Tenant } from "@/lib/types";

const CARDS: { key: keyof DashboardStats; label: string; href: string }[] = [
  { key: "draft", label: "Drafts", href: "/content?status=draft" },
  { key: "in_review", label: "Pending approval", href: "/content?status=in_review" },
  { key: "approved", label: "Approved", href: "/content?status=approved" },
  { key: "scheduled", label: "Scheduled", href: "/content?status=scheduled" },
  { key: "published", label: "Published", href: "/content?status=published" },
  { key: "rejected", label: "Rejected / revoked", href: "/content?status=rejected" },
];

/** PDF DSH-1: tenant-scoped workflow counts (language variants, A-18). */
function Dashboard() {
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [language, setLanguage] = useState("");
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    Promise.all([apiFetch<Tenant>("/tenant"), apiFetch<DashboardStats>(`/dashboard/stats${language ? `?language=${language}` : ""}`)])
      .then(([t, s]) => {
        if (cancelled) return;
        setTenant(t);
        setStats(s);
        setError(null);
      })
      .catch((e) => !cancelled && setError(e instanceof ApiError ? e.message : "Could not load the dashboard"));
    return () => {
      cancelled = true;
    };
  }, [language, attempt]);

  if (error) return <ErrorMessage message={error} onRetry={() => { setError(null); setAttempt((n) => n + 1); }} />;
  if (!stats || !tenant) return <Spinner />;
  const withLang = (href: string) => (language ? `${href}&language=${language}` : href);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-zinc-600">
          {tenant.name} · {stats.total} content item{stats.total === 1 ? "" : "s"} (language variants)
        </p>
        <select aria-label="Language" className="rounded-md border border-zinc-300 bg-white px-2 py-2 text-sm" value={language} onChange={(e) => { setStats(null); setLanguage(e.target.value); }}>
          <option value="">All languages</option>
          {tenant.settings.enabledLanguages.map((l) => <option key={l} value={l}>{LANGUAGE_LABELS[l] ?? l}</option>)}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {CARDS.map((c) => (
          <Link key={c.key} href={withLang(c.href)} className="rounded-lg border border-zinc-200 bg-white p-4 hover:border-zinc-400">
            <div className="text-3xl font-semibold tabular-nums">{stats[c.key] as number}</div>
            <div className="text-sm text-zinc-600">{c.label}</div>
          </Link>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Link href="/publishing" className="rounded-lg border border-zinc-200 bg-white p-4 hover:border-zinc-400">
          <div className="text-2xl font-semibold tabular-nums">{stats.pendingSchedules}</div>
          <div className="text-sm text-zinc-600">Pending schedules</div>
        </Link>
        <div className="rounded-lg border border-zinc-200 bg-white p-4">
          <div className="text-2xl font-semibold tabular-nums">{stats.live}</div>
          <div className="text-sm text-zinc-600">Live variants (including those with a newer draft)</div>
        </div>
      </div>
      <p className="text-xs text-zinc-500">
        Self-approval: {tenant.settings.allowSelfApproval ? "allowed" : "blocked (default)"} · Languages: {tenant.settings.enabledLanguages.map((l) => LANGUAGE_LABELS[l] ?? l).join(", ")}
      </p>
    </div>
  );
}

export default function OverviewPage() {
  const { session } = useAuth();
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Dashboard</h1>
      <p className="text-sm text-zinc-600">Welcome, {session?.user.name}</p>
      <RequireTenant>
        <Dashboard />
      </RequireTenant>
    </div>
  );
}
