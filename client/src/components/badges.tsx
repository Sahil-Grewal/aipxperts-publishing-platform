const STATUS_STYLES: Record<string, string> = {
  draft: "bg-zinc-100 text-zinc-700",
  in_review: "bg-amber-100 text-amber-800",
  approved: "bg-sky-100 text-sky-800",
  rejected: "bg-red-100 text-red-800",
  revoked: "bg-red-100 text-red-800",
  scheduled: "bg-violet-100 text-violet-800",
  published: "bg-emerald-100 text-emerald-800",
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[status] ?? "bg-zinc-100"}`}>
      {status.replace("_", " ")}
    </span>
  );
}

export function LiveBadge({ versionNumber }: { versionNumber: number | null }) {
  if (versionNumber == null) return null;
  return <span className="inline-block rounded bg-emerald-600 px-2 py-0.5 text-xs font-medium text-white">Live v{versionNumber}</span>;
}

export function LangBadge({ language }: { language: string }) {
  return <span className="inline-block rounded border border-zinc-300 px-1.5 py-0.5 font-mono text-xs uppercase text-zinc-700">{language}</span>;
}
