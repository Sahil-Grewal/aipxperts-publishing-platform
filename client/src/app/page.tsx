import Link from "next/link";
import { ApiStatus } from "@/components/api-status";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-6 px-6 py-16">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">Content Publishing Platform</h1>
        <p className="text-zinc-600">Multi-tenant content management, approval and publishing.</p>
      </div>
      <ApiStatus />
      <Link href="/login" className="self-start rounded-md bg-zinc-900 px-4 py-2 font-medium text-white">
        Sign in
      </Link>
    </main>
  );
}
