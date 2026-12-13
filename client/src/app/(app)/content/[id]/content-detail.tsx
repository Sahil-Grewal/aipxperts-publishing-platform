"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useEffect, useState } from "react";
import { LangBadge, LiveBadge, StatusBadge } from "@/components/badges";
import { ContentForm } from "@/components/content-form";
import { RequireTenant } from "@/components/require-tenant";
import { EmptyState, ErrorMessage, FieldError, Spinner } from "@/components/states";
import { skipReason, toLocalInput, when } from "@/lib/format";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { LANGUAGE_LABELS, type ContentDetail, type PublicationEvent, type ScheduleItem, type Version } from "@/lib/types";
import { useTenantLanguages } from "@/lib/use-tenant-languages";

const msg = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);
const who = (u: { name?: string; email?: string } | null) => u?.name ?? u?.email ?? "system";

const OPEN = ["pending", "processing"];
const isFuture = (d: Date) => !Number.isNaN(d.getTime()) && d.getTime() > Date.now();

function Detail({ id }: { id: string }) {
  const { can } = useAuth();
  const router = useRouter();
  const languages = useTenantLanguages();
  const [content, setContent] = useState<ContentDetail | null>(null);
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [history, setHistory] = useState<PublicationEvent[] | null>(null);
  const [schedules, setSchedules] = useState<ScheduleItem[] | null>(null);
  const [scheduleVersion, setScheduleVersion] = useState("");
  const [scheduleAt, setScheduleAt] = useState("");
  const [scheduleError, setScheduleError] = useState<string | undefined>();
  const [revokeFor, setRevokeFor] = useState<string | null>(null);
  const [revokeReason, setRevokeReason] = useState("");
  const [revokeError, setRevokeError] = useState<string | undefined>();
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [openVersion, setOpenVersion] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      apiFetch<ContentDetail>(`/contents/${id}`),
      apiFetch<Version[]>(`/contents/${id}/versions`),
      apiFetch<PublicationEvent[]>(`/contents/${id}/publication-history`),
      apiFetch<ScheduleItem[]>(`/contents/${id}/schedules`),
    ])
      .then(([c, v, h, sch]) => {
        if (cancelled) return;
        setContent(c);
        setVersions(v);
        setHistory(h);
        setSchedules(sch);
        setLoadError(null);
      })
      .catch((e) => !cancelled && setLoadError(e instanceof ApiError && e.status === 404 ? "Content not found in this tenant." : msg(e, "Could not load content")));
    return () => {
      cancelled = true;
    };
  }, [id, reload]);

  const refresh = () => setReload((n) => n + 1);

  async function act(key: string, fn: () => Promise<string>) {
    setBusy(key);
    setNotice(null);
    try {
      const text = await fn();
      setNotice({ kind: "ok", text });
      refresh();
    } catch (e) {
      setNotice({ kind: "error", text: msg(e, "Action failed") });
    } finally {
      setBusy(null);
    }
  }

  if (loadError) return <ErrorMessage message={loadError} onRetry={() => { setLoadError(null); refresh(); }} />;
  if (!content || !versions || !history || !schedules) return <Spinner />;

  const latest = versions[0];
  const openSchedule = schedules.find((s) => OPEN.includes(s.status));
  // Only approved versions newer than the live one can be published or scheduled (APR-4, A-8).
  const publishable = versions.filter((v) => v.state === "approved" && (content.publishedVersionNumber ?? 0) < v.versionNumber);
  const canSchedule = can("publish.schedule") && !openSchedule && publishable.length > 0;

  async function submitSchedule(e: React.FormEvent) {
    e.preventDefault();
    const versionId = scheduleVersion || publishable[0]?.id;
    if (!scheduleAt) return setScheduleError("Choose a date and time");
    const at = new Date(scheduleAt);
    if (!isFuture(at)) return setScheduleError("Choose a time in the future");
    setScheduleError(undefined);
    await act("schedule", async () => {
      await apiFetch(`/contents/${id}/schedules`, { method: "POST", body: { versionId, scheduledAt: at.toISOString() } });
      setScheduleAt("");
      return `Scheduled for ${at.toLocaleString()}.`;
    });
  }
  const missingLanguages = (languages ?? []).filter((l) => !content.variants.some((v) => v.language === l));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <Link href="/content" className="text-sm text-zinc-600 hover:underline">← Content</Link>
          <h1 className="text-2xl font-semibold">{content.title}</h1>
          <div className="flex flex-wrap items-center gap-2 text-sm text-zinc-600">
            <LangBadge language={content.language} />
            <StatusBadge status={content.status} />
            <LiveBadge versionNumber={content.publishedVersionNumber} />
            <span className="font-mono text-xs">{content.slug}</span>
            <span>· latest v{content.latestVersionNumber}</span>
          </div>
        </div>
        {can("content.delete") && (
          <button
            type="button"
            disabled={content.isLive || busy === "delete"}
            title={content.isLive ? "Live content cannot be deleted" : undefined}
            onClick={async () => {
              if (!window.confirm("Delete this language variant? Its version history is kept.")) return;
              setBusy("delete");
              try {
                await apiFetch(`/contents/${id}`, { method: "DELETE" });
                router.push("/content");
              } catch (e) {
                setNotice({ kind: "error", text: msg(e, "Could not delete") });
                setBusy(null);
              }
            }}
            className="rounded-md border border-red-300 px-3 py-1.5 text-sm text-red-700 hover:bg-red-50 disabled:opacity-40"
          >
            Delete
          </button>
        )}
      </div>

      {notice && (notice.kind === "error" ? <ErrorMessage message={notice.text} /> : <p role="status" className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice.text}</p>)}

      {/* Language variants (LOC-1/LOC-2): each has its own status and live version. */}
      <section className="rounded-lg border border-zinc-200 bg-white p-4">
        <h2 className="font-medium">Language variants</h2>
        <ul className="mt-2 flex flex-wrap gap-2">
          {content.variants.map((v) => (
            <li key={v.id}>
              <Link href={`/content/${v.id}`} className={`flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm ${v.id === id ? "border-zinc-900" : "border-zinc-200 hover:bg-zinc-50"}`}>
                <LangBadge language={v.language} /> <StatusBadge status={v.status} /> {v.isLive && <LiveBadge versionNumber={v.publishedVersionNumber} />}
              </Link>
            </li>
          ))}
        </ul>
        {can("content.create") && missingLanguages.length > 0 && (
          <details className="mt-3">
            <summary className="cursor-pointer text-sm font-medium">Add translation</summary>
            <div className="mt-3">
              <ContentForm
                initial={{ title: "", slug: content.slug, body: "", contentType: content.contentType, category: content.category, language: missingLanguages[0] }}
                languages={missingLanguages}
                submitLabel="Create translation draft"
                onSubmit={async (values) => {
                  const created = await apiFetch<{ id: string }>(`/contents/${id}/translations`, { method: "POST", body: values });
                  router.push(`/content/${created.id}`);
                }}
              />
            </div>
          </details>
        )}
      </section>

      {content.liveSnapshot && content.publishedVersionNumber !== content.latestVersionNumber && (
        <section className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm">
          <h2 className="font-medium text-emerald-900">Live version v{content.liveSnapshot.versionNumber} (unchanged by later drafts)</h2>
          <p className="mt-1 font-medium">{content.liveSnapshot.title}</p>
          <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-emerald-900/80">{content.liveSnapshot.body}</p>
        </section>
      )}

      <section className="space-y-3 rounded-lg border border-zinc-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-medium">Publishing</h2>
          {content.isLive && can("publish.unpublish") && (
            <button type="button" disabled={!!busy} className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm disabled:opacity-50"
              onClick={() => {
                if (!window.confirm(`Unpublish the ${LANGUAGE_LABELS[content.language] ?? content.language} variant? Other languages are not affected.`)) return;
                void act("unpublish", async () => {
                  await apiFetch(`/contents/${id}/unpublish`, { method: "POST" });
                  return "Unpublished. This variant is no longer live.";
                });
              }}>
              Unpublish
            </button>
          )}
        </div>
        <p className="text-sm text-zinc-600">
          {content.isLive ? `Live: version ${content.publishedVersionNumber} since ${when(content.publishedAt)}.` : "Not live."}{" "}
          {publishable.length === 0 && "No approved version is waiting to be published."}
        </p>
        {openSchedule && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-violet-50 px-3 py-2 text-sm text-violet-900">
            <span>Version {openSchedule.versionNumber} is scheduled for {when(openSchedule.scheduledAt)} ({openSchedule.status}).</span>
            {openSchedule.status === "pending" && can("publish.cancel") && (
              <button type="button" disabled={!!busy} className="rounded-md border border-violet-300 bg-white px-2 py-1 text-xs disabled:opacity-50"
                onClick={() => act("cancel", async () => {
                  await apiFetch(`/schedules/${openSchedule.id}/cancel`, { method: "POST" });
                  return "Schedule cancelled.";
                })}>
                Cancel schedule
              </button>
            )}
          </div>
        )}
        {canSchedule && (
          <form onSubmit={submitSchedule} noValidate className="flex flex-wrap items-end gap-2">
            <div>
              <label htmlFor="sch-version" className="block text-xs font-medium text-zinc-600">Approved version</label>
              <select id="sch-version" className="rounded-md border border-zinc-300 px-2 py-1.5 text-sm" value={scheduleVersion || publishable[0]?.id} onChange={(e) => setScheduleVersion(e.target.value)}>
                {publishable.map((v) => <option key={v.id} value={v.id}>v{v.versionNumber}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="sch-at" className="block text-xs font-medium text-zinc-600">Publish at (your local time)</label>
              <input id="sch-at" type="datetime-local" min={toLocalInput(new Date())} className="rounded-md border border-zinc-300 px-2 py-1.5 text-sm" value={scheduleAt} onChange={(e) => { setScheduleAt(e.target.value); setScheduleError(undefined); }} />
            </div>
            <button type="submit" disabled={!!busy} className="rounded-md bg-violet-700 px-3 py-1.5 text-sm text-white disabled:opacity-50">Schedule</button>
            <div className="w-full"><FieldError message={scheduleError} /></div>
          </form>
        )}
        {schedules.length > 0 && (
          <details>
            <summary className="cursor-pointer text-sm font-medium">Schedules ({schedules.length})</summary>
            <ul className="mt-2 space-y-1 text-sm text-zinc-700">
              {schedules.map((s) => (
                <li key={s.id}>
                  v{s.versionNumber} · {when(s.scheduledAt)} · <span className="font-medium">{s.status}</span>
                  {s.skipReason && <> ({skipReason(s.skipReason)})</>} · by {who(s.createdBy)}
                  {s.cancelledBy && <> · cancelled by {who(s.cancelledBy)}</>}
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <section className="rounded-lg border border-zinc-200 bg-white p-4">
        <h2 className="mb-3 font-medium">{can("content.update") ? "Edit (saving creates a new draft version)" : "Current draft"}</h2>
        <ContentForm
          key={`${content.latestVersionNumber}`}
          initial={{ title: content.title, slug: content.slug, body: content.body, contentType: content.contentType, category: content.category, language: content.language }}
          submitLabel="Save new version"
          disabled={!can("content.update")}
          onSubmit={async (values) => {
            const { language: _language, ...patch } = values;
            void _language;
            const res = await apiFetch<{ versionCreated: boolean; versionNumber?: number }>(`/contents/${id}`, { method: "PATCH", body: patch });
            setNotice({ kind: "ok", text: res.versionCreated ? `Saved as version ${res.versionNumber}.` : "No changes to save." });
            refresh();
          }}
        />
      </section>

      {/* Version history (VER-3) with workflow actions on exact versions. */}
      <section className="rounded-lg border border-zinc-200 bg-white p-4">
        <h2 className="mb-3 font-medium">Version history</h2>
        <ul className="divide-y divide-zinc-100">
          {versions.map((v) => {
            const isLatest = v.id === latest?.id;
            const canPublish = can("publish.publish") && v.state === "approved" && (content.publishedVersionNumber ?? 0) < v.versionNumber;
            return (
              <li key={v.id} className="py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-mono font-medium">v{v.versionNumber}</span>
                    <StatusBadge status={v.state} />
                    {v.isPublished && <LiveBadge versionNumber={v.versionNumber} />}
                    <span className="text-zinc-600">by {who(v.author)} · {new Date(v.createdAt).toLocaleString()}</span>
                    {v.restoredFromVersionNumber && <span className="text-zinc-500">(restored from v{v.restoredFromVersionNumber})</span>}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="rounded-md border border-zinc-300 px-2 py-1 text-xs" onClick={() => setOpenVersion(openVersion === v.id ? null : v.id)}>
                      {openVersion === v.id ? "Hide" : "View"}
                    </button>
                    {isLatest && v.state === "draft" && can("content.submit") && (
                      <button type="button" disabled={!!busy} className="rounded-md bg-amber-600 px-2 py-1 text-xs text-white disabled:opacity-50"
                        onClick={() => act(`submit-${v.id}`, async () => {
                          await apiFetch(`/contents/${id}/versions/${v.id}/submit`, { method: "POST" });
                          return `Version ${v.versionNumber} submitted for review.`;
                        })}>
                        Submit for review
                      </button>
                    )}
                    {!isLatest && can("content.restore") && (
                      <button type="button" disabled={!!busy} className="rounded-md border border-zinc-300 px-2 py-1 text-xs disabled:opacity-50"
                        onClick={() => act(`restore-${v.id}`, async () => {
                          const res = await apiFetch<{ versionNumber: number }>(`/contents/${id}/versions/${v.id}/restore`, { method: "POST" });
                          return `Restored v${v.versionNumber} as new version ${res.versionNumber}.`;
                        })}>
                        Restore
                      </button>
                    )}
                    {canPublish && (
                      <button type="button" disabled={!!busy} className="rounded-md bg-emerald-700 px-2 py-1 text-xs text-white disabled:opacity-50"
                        onClick={() => act(`publish-${v.id}`, async () => {
                          const res = await apiFetch<{ alreadyPublished: boolean }>(`/contents/${id}/publish`, { method: "POST", body: { versionId: v.id } });
                          return res.alreadyPublished ? "This version is already live." : `Version ${v.versionNumber} is now live.`;
                        })}>
                        Publish
                      </button>
                    )}
                    {v.state === "approved" && !v.isPublished && can("review.revoke") && (
                      <button type="button" disabled={!!busy} className="rounded-md border border-red-300 px-2 py-1 text-xs text-red-700 disabled:opacity-50"
                        onClick={() => { setRevokeFor(revokeFor === v.id ? null : v.id); setRevokeReason(""); setRevokeError(undefined); }}>
                        Revoke approval
                      </button>
                    )}
                  </div>
                </div>
                {revokeFor === v.id && (
                  <div className="mt-2 space-y-2 rounded-md bg-red-50 p-3">
                    <label htmlFor={`revoke-${v.id}`} className="text-sm font-medium">Reason for revoking v{v.versionNumber} (required)</label>
                    <textarea id={`revoke-${v.id}`} rows={2} className="w-full rounded-md border border-zinc-300 px-2 py-1 text-sm" value={revokeReason} onChange={(e) => { setRevokeReason(e.target.value); setRevokeError(undefined); }} />
                    <FieldError message={revokeError} />
                    <button type="button" disabled={!!busy} className="rounded-md bg-red-700 px-3 py-1 text-xs text-white disabled:opacity-50"
                      onClick={() => {
                        if (!revokeReason.trim()) return setRevokeError("A revocation reason is required");
                        void act(`revoke-${v.id}`, async () => {
                          await apiFetch(`/contents/${id}/versions/${v.id}/revoke`, { method: "POST", body: { reason: revokeReason.trim() } });
                          setRevokeFor(null);
                          return `Approval of v${v.versionNumber} revoked. Any pending schedule for it will be skipped.`;
                        });
                      }}>
                      Confirm revoke
                    </button>
                  </div>
                )}
                {v.review && (
                  <p className="mt-1 text-xs text-zinc-600">
                    {v.review.decision === "approved" ? "Approved" : "Rejected"} by {who(v.review.reviewer)} on {new Date(v.review.decidedAt).toLocaleString()}
                    {v.review.comment && <>: “{v.review.comment}”</>}
                  </p>
                )}
                {v.revocation && (
                  <p className="mt-1 text-xs text-red-700">
                    Approval revoked by {who(v.revocation.revokedBy)} on {when(v.revocation.revokedAt)}: “{v.revocation.reason}”
                  </p>
                )}
                {openVersion === v.id && (
                  <div className="mt-2 rounded-md bg-zinc-50 p-3 text-sm">
                    <p className="font-medium">{v.snapshot.title}</p>
                    <p className="font-mono text-xs text-zinc-500">{v.snapshot.slug} · {v.snapshot.contentType} / {v.snapshot.category}</p>
                    <p className="mt-2 whitespace-pre-wrap">{v.snapshot.body}</p>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="rounded-lg border border-zinc-200 bg-white p-4">
        <h2 className="mb-2 font-medium">Publication history</h2>
        {history.length === 0 ? (
          <EmptyState title="Not published yet" />
        ) : (
          <ul className="space-y-1 text-sm">
            {history.map((h) => (
              <li key={h.id} className="text-zinc-700">
                <span className="font-medium">{h.action.replace(/_/g, " ")}</span> v{h.versionNumber} ({LANGUAGE_LABELS[h.language] ?? h.language}) · {h.source} · {who(h.actor)} · {when(h.createdAt)}
                {h.reason && <> · {skipReason(h.reason)}</>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export function ContentDetailView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <RequireTenant>
      <Detail id={id} />
    </RequireTenant>
  );
}
