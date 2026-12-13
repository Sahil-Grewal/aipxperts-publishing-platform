"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { TenantSwitcher } from "@/components/tenant-switcher";
import { Spinner } from "@/components/states";
import { useAuth } from "@/lib/auth-context";
import { ROLE_LABELS } from "@/lib/types";

function AppShell({ children }: { children: React.ReactNode }) {
  const { status, session, signedOutReason, logout, can } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    if (status === "unauthenticated") {
      router.replace(signedOutReason === "expired" ? "/login?reason=expired" : "/login");
    }
  }, [status, signedOutReason, router]);

  if (status !== "authenticated" || !session) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <Spinner label="Checking your session…" />
      </div>
    );
  }

  // Navigation mirrors server permissions; the server still enforces every call.
  const nav = [
    { href: "/overview", label: "Dashboard", show: true },
    { href: "/content", label: "Content", show: true },
    { href: "/reviews", label: "Approval queue", show: session.user.isSuperAdmin || can("review.decide") },
    { href: "/publishing", label: "Publishing", show: true },
    { href: "/tenants", label: "Tenants", show: session.user.isSuperAdmin },
    { href: "/users", label: "Users & roles", show: session.user.isSuperAdmin || can("users.manage") },
    { href: "/settings", label: "Settings", show: session.user.isSuperAdmin || can("settings.manage") || can("roles.manage") },
  ].filter((item) => item.show);

  const roleLabel = session.user.isSuperAdmin ? ROLE_LABELS.super_admin : session.user.role ? ROLE_LABELS[session.user.role] : "";

  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/overview" className="font-semibold">
              Publishing Platform
            </Link>
            {session.user.isSuperAdmin ? (
              <TenantSwitcher />
            ) : (
              <span className="rounded bg-zinc-100 px-2 py-0.5 text-sm text-zinc-700">{session.tenant?.name}</span>
            )}
          </div>
          <div className="flex items-center gap-3 text-sm">
            <span className="text-zinc-600">
              {session.user.email} · <span className="font-medium">{roleLabel}</span>
            </span>
            <button
              type="button"
              disabled={loggingOut}
              onClick={async () => {
                setLoggingOut(true);
                await logout();
                router.replace("/login");
              }}
              className="rounded-md border border-zinc-300 px-3 py-1 hover:bg-zinc-50 disabled:opacity-50"
            >
              {loggingOut ? "Signing out…" : "Sign out"}
            </button>
          </div>
        </div>
        <nav className="mx-auto flex w-full max-w-5xl gap-1 overflow-x-auto px-4">
          {nav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm ${
                (pathname === item.href || pathname.startsWith(`${item.href}/`)) ? "border-zinc-900 font-medium" : "border-transparent text-zinc-600 hover:text-zinc-900"
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">{children}</main>
    </div>
  );
}

/** Suspense lets dynamic routes (e.g. /content/[id]) read the pathname without blocking prerender. */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="flex flex-1 items-center justify-center">
          <Spinner label="Loading…" />
        </div>
      }
    >
      <AppShell>{children}</AppShell>
    </Suspense>
  );
}
