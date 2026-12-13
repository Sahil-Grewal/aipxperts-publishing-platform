import { SKIP_REASON_LABELS, type UserRef } from "./types";

export const who = (u: UserRef | null | undefined) => u?.name ?? u?.email ?? "system";
export const when = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString() : "—");
export const skipReason = (r: string | null | undefined) => (r ? SKIP_REASON_LABELS[r] ?? r : "");

/** `datetime-local` value (browser local time) for a Date (A-23). */
export function toLocalInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
