"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LangBadge } from "@/components/badges";
import { Forbidden, RequireTenant } from "@/components/require-tenant";
import { EmptyState, ErrorMessage, FieldError, Spinner } from "@/components/states";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { LANGUAGE_LABELS, type Paged, type QueueItem } from "@/lib/types";
import { useTenantLanguages } from "@/lib/use-tenant-languages";

function ReviewCard({ item, onDone }: { item: QueueItem; onDone(message: string): void }) {
  const [comment, setComment] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function decide(kind: "approve" | "reject") {
    if (kind === "reject" && !reason.trim()) {
      setReasonError("A rejection reason is required");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/contents/${item.contentId}/versions/${item.id}/${kind}`, {
        method: "POST",
        body: kind === "approve" ? (comment.trim() ? { comment: comment.trim() } : {}) : { reason: reason.trim() },
      });
      onDone(`${kind === "approve" ? "Approved" : "Rejected"} “${item.snapshot.title}” v${item.versionNumber}.`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not record the decision");
      setBusy(false);
    }
  }

  return (
    <li className="space-y-3 rounded-lg border border-zinc-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <LangBadge language={item.language} />
          <Link href={`/content/${item.contentId}`} className="font-medium hover:underline">{item.snapshot.title}</Link>
          <span className="font-mono text-sm text-zinc-500">v{item.versionNumber}</span>
        </div>
        <span className="text-xs text-zinc-500">
          Submitted by {item.submittedBy?.name ?? item.submittedBy?.email ?? "—"}
          {item.submittedAt && ` · ${new Date(item.submittedAt).toLocaleString()}`}
        </span>
      </div>
      <p className="line-clamp-4 whitespace-pre-wrap text-sm text-zinc-700">{item.snapshot.body}</p>
      {item.content && item.content.latestVersionNumber > item.versionNumber && (
        <p className="text-xs text-amber-700">Newer drafts exist (latest v{item.content.latestVersionNumber}); this decision applies only to v{item.versionNumber}.</p>
      )}
      {error && <ErrorMessage message={error} />}
      {!item.canDecide ? (
        <p className="text-sm text-zinc-600">You authored or submitted this version, so self-approval rules prevent you from reviewing it.</p>
      ) : rejecting ? (
        <div className="space-y-2">
          <label className="text-sm font-medium" htmlFor={`reason-${item.id}`}>Rejection reason (required)</label>
          <textarea id={`reason-${item.id}`} rows={3} className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm" value={reason} onChange={(e) => { setReason(e.target.value); setReasonError(undefined); }} />
          <FieldError message={reasonError} />
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={() => decide("reject")} className="rounded-md bg-red-700 px-3 py-1.5 text-sm text-white disabled:opacity-50">Confirm rejection</button>
            <button type="button" disabled={busy} onClick={() => setRejecting(false)} className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm">Cancel</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <input aria-label="Approval comment (optional)" placeholder="Comment (optional)" className="min-w-48 flex-1 rounded-md border border-zinc-300 px-3 py-1.5 text-sm" value={comment} onChange={(e) => setComment(e.target.value)} />
          <button type="button" disabled={busy} onClick={() => decide("approve")} className="rounded-md bg-emerald-700 px-3 py-1.5 text-sm text-white disabled:opacity-50">Approve</button>
          <button type="button" disabled={busy} onClick={() => setRejecting(true)} className="rounded-md border border-red-300 px-3 py-1.5 text-sm text-red-700">Reject…</button>
        </div>
      )}
    </li>
  );
}

function Queue() {
  const languages = useTenantLanguages();
  const [language, setLanguage] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Paged<QueueItem> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({ page: String(page), limit: "10" });
    if (language) params.set("language", language);
    apiFetch<Paged<QueueItem>>(`/reviews/queue?${params}`)
      .then((d) => !cancelled && (setData(d), setError(null)))
      .catch((e) => !cancelled && setError(e instanceof ApiError ? e.message : "Could not load the queue"));
    return () => {
      cancelled = true;
    };
  }, [language, page, reload]);

  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Approval queue</h1>
        <select aria-label="Language" className="rounded-md border border-zinc-300 bg-white px-2 py-2 text-sm" value={language} onChange={(e) => { setData(null); setPage(1); setLanguage(e.target.value); }}>
          <option value="">All languages</option>
          {(languages ?? []).map((l) => <option key={l} value={l}>{LANGUAGE_LABELS[l] ?? l}</option>)}
        </select>
      </div>
      {notice && <p role="status" className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice}</p>}
      {error && <ErrorMessage message={error} onRetry={() => { setError(null); setReload((n) => n + 1); }} />}
      {!data && !error && <Spinner />}
      {data && data.items.length === 0 && <EmptyState title="Nothing waiting for review" />}
      {data && data.items.length > 0 && (
        <>
          <ul className="space-y-3">
            {data.items.map((item) => (
              <ReviewCard key={item.id} item={item} onDone={(m) => { setNotice(m); setReload((n) => n + 1); }} />
            ))}
          </ul>
          {pages > 1 && (
            <div className="flex justify-end gap-2 text-sm">
              <button type="button" disabled={page <= 1} onClick={() => { setData(null); setPage((p) => p - 1); }} className="rounded-md border border-zinc-300 px-3 py-1 disabled:opacity-40">Previous</button>
              <button type="button" disabled={page >= pages} onClick={() => { setData(null); setPage((p) => p + 1); }} className="rounded-md border border-zinc-300 px-3 py-1 disabled:opacity-40">Next</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function ReviewsPage() {
  const { can, session } = useAuth();
  if (session && !session.user.isSuperAdmin && !can("review.decide")) return <Forbidden />;
  return (
    <RequireTenant>
      <Queue />
    </RequireTenant>
  );
}
