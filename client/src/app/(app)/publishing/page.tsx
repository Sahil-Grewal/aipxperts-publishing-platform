"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LangBadge, StatusBadge } from "@/components/badges";
import { RequireTenant } from "@/components/require-tenant";
import { EmptyState, ErrorMessage, Spinner } from "@/components/states";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { skipReason, when, who } from "@/lib/format";
import { SCHEDULE_STATUSES, type Paged, type PublicationEvent, type ScheduleItem } from "@/lib/types";

const msg = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

function Pager({ page, total, limit, onPage }: { page: number; total: number; limit: number; onPage(p: number): void }) {
  const pages = Math.max(1, Math.ceil(total / limit));
  if (pages <= 1) return null;
  return (
    <div className="flex items-center justify-end gap-2 text-sm">
      <span className="text-zinc-600">Page {page} of {pages}</span>
      <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)} className="rounded-md border border-zinc-300 px-3 py-1 disabled:opacity-40">Previous</button>
      <button type="button" disabled={page >= pages} onClick={() => onPage(page + 1)} className="rounded-md border border-zinc-300 px-3 py-1 disabled:opacity-40">Next</button>
    </div>
  );
}

function Schedules() {
  const { can } = useAuth();
  const [status, setStatus] = useState("pending");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Paged<ScheduleItem> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({ page: String(page), limit: "10" });
    if (status) params.set("status", status);
    apiFetch<Paged<ScheduleItem>>(`/schedules?${params}`)
      .then((d) => !cancelled && (setData(d), setError(null)))
      .catch((e) => !cancelled && setError(msg(e, "Could not load schedules")));
    return () => {
      cancelled = true;
    };
  }, [status, page, reload]);

  async function cancel(s: ScheduleItem) {
    setBusy(s.id);
    setNotice(null);
    try {
      await apiFetch(`/schedules/${s.id}/cancel`, { method: "POST" });
      setNotice({ ok: true, text: `Cancelled the schedule for “${s.contentTitle ?? "content"}” v${s.versionNumber}.` });
      setReload((n) => n + 1);
    } catch (e) {
      setNotice({ ok: false, text: msg(e, "Could not cancel") });
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-medium">Schedules</h2>
        <select aria-label="Schedule status" className="rounded-md border border-zinc-300 bg-white px-2 py-2 text-sm" value={status} onChange={(e) => { setData(null); setPage(1); setStatus(e.target.value); }}>
          <option value="">All statuses</option>
          {SCHEDULE_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>
      {notice && (notice.ok ? <p role="status" className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice.text}</p> : <ErrorMessage message={notice.text} />)}
      {error && <ErrorMessage message={error} onRetry={() => { setError(null); setReload((n) => n + 1); }} />}
      {!data && !error && <Spinner />}
      {data && data.items.length === 0 && <EmptyState title={status ? `No ${status} schedules` : "No schedules yet"}>Schedule an approved version from its content page.</EmptyState>}
      {data && data.items.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead className="border-b border-zinc-200 text-zinc-500">
              <tr>
                <th className="px-4 py-2 font-medium">Content</th>
                <th className="px-4 py-2 font-medium">Publish at</th>
                <th className="px-4 py-2 font-medium">Status</th>
                <th className="px-4 py-2 font-medium">Scheduled by</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {data.items.map((s) => (
                <tr key={s.id}>
                  <td className="px-4 py-2">
                    <Link href={`/content/${s.contentId}`} className="font-medium hover:underline">{s.contentTitle ?? "(deleted)"}</Link>{" "}
                    <LangBadge language={s.language} /> <span className="font-mono text-xs text-zinc-500">v{s.versionNumber}</span>
                  </td>
                  <td className="px-4 py-2">{when(s.scheduledAt)}</td>
                  <td className="px-4 py-2">
                    <StatusBadge status={s.status} />
                    {s.skipReason && <div className="text-xs text-zinc-500">{skipReason(s.skipReason)}</div>}
                  </td>
                  <td className="px-4 py-2 text-zinc-600">{who(s.createdBy)}</td>
                  <td className="px-4 py-2 text-right">
                    {s.status === "pending" && can("publish.cancel") && (
                      <button type="button" disabled={busy === s.id} onClick={() => cancel(s)} className="rounded-md border border-zinc-300 px-2 py-1 text-xs disabled:opacity-50">Cancel</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && <Pager page={data.page} total={data.total} limit={data.limit} onPage={(p) => { setData(null); setPage(p); }} />}
    </section>
  );
}

function History() {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Paged<PublicationEvent> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    apiFetch<Paged<PublicationEvent>>(`/publication-history?page=${page}&limit=15`)
      .then((d) => !cancelled && (setData(d), setError(null)))
      .catch((e) => !cancelled && setError(msg(e, "Could not load publication history")));
    return () => {
      cancelled = true;
    };
  }, [page, reload]);

  return (
    <section className="space-y-3">
      <h2 className="text-lg font-medium">Publication history</h2>
      {error && <ErrorMessage message={error} onRetry={() => { setError(null); setReload((n) => n + 1); }} />}
      {!data && !error && <Spinner />}
      {data && data.items.length === 0 && <EmptyState title="Nothing published or scheduled yet" />}
      {data && data.items.length > 0 && (
        <ul className="divide-y divide-zinc-100 rounded-lg border border-zinc-200 bg-white text-sm">
          {data.items.map((h) => (
            <li key={h.id} className="flex flex-wrap items-center gap-2 px-4 py-2">
              <span className="font-medium">{h.action.replace(/_/g, " ")}</span>
              {h.contentId && <Link href={`/content/${h.contentId}`} className="hover:underline">{h.contentTitle ?? "(deleted)"}</Link>}
              <LangBadge language={h.language} />
              <span className="font-mono text-xs text-zinc-500">v{h.versionNumber}</span>
              <span className="text-zinc-600">· {h.source} · {who(h.actor)} · {when(h.createdAt)}</span>
              {h.reason && <span className="text-zinc-500">· {skipReason(h.reason)}</span>}
            </li>
          ))}
        </ul>
      )}
      {data && <Pager page={data.page} total={data.total} limit={data.limit} onPage={(p) => { setData(null); setPage(p); }} />}
    </section>
  );
}

export default function PublishingPage() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Publishing</h1>
      <RequireTenant>
        <div className="space-y-8">
          <Schedules />
          <History />
        </div>
      </RequireTenant>
    </div>
  );
}
