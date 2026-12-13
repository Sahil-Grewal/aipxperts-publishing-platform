"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ErrorMessage, FieldError } from "@/components/states";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

export function LoginForm() {
  const { status, login } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (status === "authenticated") router.replace("/overview");
  }, [status, router]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const next: typeof errors = {};
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) next.email = "Enter a valid email address";
    if (!password) next.password = "Enter your password";
    setErrors(next);
    setError(null);
    if (Object.keys(next).length) return;
    setSubmitting(true);
    try {
      await login(email.trim(), password);
      router.replace("/overview");
    } catch (err) {
      setError(err instanceof ApiError && err.status === 401 ? "Invalid email or password." : err instanceof Error ? err.message : "Sign-in failed.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {params.get("reason") === "expired" && !error && (
        <p role="status" className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Your session has expired. Please sign in again.
        </p>
      )}
      {error && <ErrorMessage message={error} />}
      <div>
        <label htmlFor="email" className="text-sm font-medium">Email</label>
        <input id="email" type="email" autoComplete="username" className="mt-1 w-full rounded-md border border-zinc-300 px-3 py-2" value={email} onChange={(e) => setEmail(e.target.value)} />
        <FieldError message={errors.email} />
      </div>
      <div>
        <label htmlFor="password" className="text-sm font-medium">Password</label>
        <input id="password" type="password" autoComplete="current-password" className="mt-1 w-full rounded-md border border-zinc-300 px-3 py-2" value={password} onChange={(e) => setPassword(e.target.value)} />
        <FieldError message={errors.password} />
      </div>
      <button type="submit" disabled={submitting || status === "loading"} className="w-full rounded-md bg-zinc-900 px-4 py-2 font-medium text-white disabled:opacity-50">
        {submitting ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
