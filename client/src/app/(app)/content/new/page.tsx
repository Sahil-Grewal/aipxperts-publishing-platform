"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ContentForm } from "@/components/content-form";
import { Forbidden, RequireTenant } from "@/components/require-tenant";
import { Spinner } from "@/components/states";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { ContentItem } from "@/lib/types";
import { useTenantLanguages } from "@/lib/use-tenant-languages";

function NewContent() {
  const router = useRouter();
  const languages = useTenantLanguages();
  if (!languages) return <Spinner />;
  return (
    <ContentForm
      initial={{ title: "", slug: "", body: "", contentType: "article", category: "", language: languages[0] ?? "" }}
      languages={languages}
      submitLabel="Create draft"
      onSubmit={async (values) => {
        const created = await apiFetch<ContentItem>("/contents", { method: "POST", body: values });
        router.push(`/content/${created.id}`);
      }}
    />
  );
}

export default function NewContentPage() {
  const { can, session } = useAuth();
  if (session && !session.user.isSuperAdmin && !can("content.create")) return <Forbidden />;
  return (
    <div className="space-y-4">
      <Link href="/content" className="text-sm text-zinc-600 hover:underline">← Content</Link>
      <h1 className="text-2xl font-semibold">New content</h1>
      <RequireTenant>
        <NewContent />
      </RequireTenant>
    </div>
  );
}
