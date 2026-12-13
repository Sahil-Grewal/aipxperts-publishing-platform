"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { LangBadge, LiveBadge, StatusBadge } from "@/components/badges";
import { RequireTenant } from "@/components/require-tenant";
import { EmptyState, ErrorMessage, Spinner } from "@/components/states";
import { CONTENT_STATUSES as STATUSES } from "@/lib/types";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { CONTENT_STATUSES, LANGUAGE_LABELS, type ContentItem, type Paged } from "@/lib/types";
import { useTenantLanguages } from "@/lib/use-tenant-languages";

const LIMIT = 10;

function ContentList() {
  const { can } = useAuth();
  const languages = useTenantLanguages();
  const params = useSearchParams();
  // Dashboard cards link here with ?status=&language= (initial filters only).
  const initialStatus = params.get("status") ?? "";
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState({
    search: "",
    status: (STATUSES as readonly string[]).includes(initialStatus) ? initialStatus : "",
    language: params.get("language") ?? "",
    sort: "updatedAt:desc",
    page: 1,
  });
  const [data, setData] = useState<Paged<ContentItem> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const [sortBy, sortOrder] = query.sort.split(":");
    const params = new URLSearchParams({ page: String(query.page), limit: String(LIMIT), sortBy, sortOrder });
    if (query.search) params.set("search", query.search);
    if (query.status) params.set("status", query.status);
    if (query.language) params.set("language", query.language);
    apiFetch<Paged<ContentItem>>(`/contents?${params}`)
      .then((d) => !cancelled && (setData(d), setError(null)))
      .catch((e) => !cancelled && setError(e instanceof ApiError ? e.message : "Could not load content"));
    return () => {
      cancelled = true;
    };
  }, [query, reload]);

  const update = (patch: Partial<typeof query>) => {
    setData(null);
    setQuery((q) => ({ ...q, page: 1, ...patch }));
  };
  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;
  const select = "rounded-md border border-zinc-300 bg-white px-2 py-2 text-sm";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Content</h1>
        {can("content.create") && (
          <Link href="/content/new" className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white">
            New content
          </Link>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <form
          className="flex min-w-56 flex-1 gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            update({ search: search.trim() });
          }}
        >
          <input
            aria-label="Search title or slug"
            placeholder="Search title or slug…"
            className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <button type="submit" className="rounded-md border border-zinc-300 px-3 py-2 text-sm hover:bg-zinc-50">Search</button>
        </form>
        <select aria-label="Status" className={select} value={query.status} onChange={(e) => update({ status: e.target.value })}>
          <option value="">All statuses</option>
          {CONTENT_STATUSES.map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}
        </select>
        <select aria-label="Language" className={select} value={query.language} onChange={(e) => update({ language: e.target.value })}>
          <option value="">All languages</option>
          {(languages ?? []).map((l) => <option key={l} value={l}>{LANGUAGE_LABELS[l] ?? l}</option>)}
        </select>
        <select aria-label="Sort" className={select} value={query.sort} onChange={(e) => update({ sort: e.target.value })}>
          <option value="updatedAt:desc">Recently updated</option>
          <option value="createdAt:desc">Newest</option>
          <option value="title:asc">Title A–Z</option>
          <option value="title:desc">Title Z–A</option>
        </select>
      </div>

      {error && <ErrorMessage message={error} onRetry={() => { setError(null); setReload((n) => n + 1); }} />}
      {!data && !error && <Spinner />}
      {data && data.items.length === 0 && (
        <EmptyState title={query.search || query.status || query.language ? "No content matches these filters" : "No content yet"}>
          {can("content.create") ? "Create the first item with “New content”." : null}
        </EmptyState>
      )}
      {data && data.items.length > 0 && (
        <>
          <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <thead className="border-b border-zinc-200 text-zinc-500">
                <tr>
                  <th className="px-4 py-2 font-medium">Title</th>
                  <th className="px-4 py-2 font-medium">Lang</th>
                  <th className="px-4 py-2 font-medium">Type / category</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                  <th className="px-4 py-2 font-medium">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {data.items.map((c) => (
                  <tr key={c.id} className="hover:bg-zinc-50">
                    <td className="px-4 py-2">
                      <Link href={`/content/${c.id}`} className="font-medium hover:underline">{c.title}</Link>
                      <div className="font-mono text-xs text-zinc-500">{c.slug} · v{c.latestVersionNumber}</div>
                    </td>
                    <td className="px-4 py-2"><LangBadge language={c.language} /></td>
                    <td className="px-4 py-2 text-zinc-600">{c.contentType} / {c.category}</td>
                    <td className="space-x-1 px-4 py-2"><StatusBadge status={c.status} /> {c.isLive && c.status !== "published" && <LiveBadge versionNumber={c.publishedVersionNumber} />}</td>
                    <td className="px-4 py-2 text-zinc-500">{new Date(c.updatedAt).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between text-sm text-zinc-600">
            <span>{data.total} item{data.total === 1 ? "" : "s"} · page {data.page} of {pages}</span>
            <div className="flex gap-2">
              <button type="button" disabled={query.page <= 1} onClick={() => { setData(null); setQuery((q) => ({ ...q, page: q.page - 1 })); }} className="rounded-md border border-zinc-300 px-3 py-1 disabled:opacity-40">Previous</button>
              <button type="button" disabled={query.page >= pages} onClick={() => { setData(null); setQuery((q) => ({ ...q, page: q.page + 1 })); }} className="rounded-md border border-zinc-300 px-3 py-1 disabled:opacity-40">Next</button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export default function ContentPage() {
  return (
    <RequireTenant>
      <Suspense fallback={<Spinner />}>
        <ContentList />
      </Suspense>
    </RequireTenant>
  );
}
