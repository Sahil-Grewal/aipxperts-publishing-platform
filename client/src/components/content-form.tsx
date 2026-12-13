"use client";

import { useState } from "react";
import { FieldError, ErrorMessage } from "./states";
import { CONTENT_TYPES, LANGUAGE_LABELS, type ContentType, type Snapshot } from "@/lib/types";

export type ContentFormValues = Snapshot & { language: string };
type Errors = Partial<Record<keyof ContentFormValues, string>>;

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const slugify = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 120);

export function validateContent(v: ContentFormValues, needLanguage: boolean): Errors {
  const e: Errors = {};
  if (!v.title.trim()) e.title = "Title is required";
  if (!SLUG.test(v.slug)) e.slug = "Use lowercase letters, numbers and single hyphens";
  if (!v.body.trim()) e.body = "Body is required";
  if (!v.category.trim()) e.category = "Category is required";
  if (needLanguage && !v.language) e.language = "Choose a language";
  return e;
}

interface Props {
  initial: ContentFormValues;
  /** Languages offered in the selector; omit to hide it (language is fixed after creation). */
  languages?: string[];
  submitLabel: string;
  onSubmit(values: ContentFormValues): Promise<void>;
  disabled?: boolean;
}

export function ContentForm({ initial, languages, submitLabel, onSubmit, disabled }: Props) {
  const [values, setValues] = useState(initial);
  const [slugTouched, setSlugTouched] = useState(!!initial.slug);
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const set = <K extends keyof ContentFormValues>(key: K, value: ContentFormValues[K]) =>
    setValues((v) => ({ ...v, [key]: value, ...(key === "title" && !slugTouched ? { slug: slugify(String(value)) } : {}) }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const next = validateContent(values, !!languages);
    setErrors(next);
    setError(null);
    if (Object.keys(next).length) return;
    setSaving(true);
    try {
      await onSubmit({ ...values, title: values.title.trim(), category: values.category.trim() });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    } finally {
      setSaving(false);
    }
  }

  const input = "mt-1 w-full rounded-md border border-zinc-300 px-3 py-2 disabled:bg-zinc-50";
  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {error && <ErrorMessage message={error} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="text-sm font-medium" htmlFor="cf-title">Title</label>
          <input id="cf-title" className={input} disabled={disabled} value={values.title} onChange={(e) => set("title", e.target.value)} />
          <FieldError message={errors.title} />
        </div>
        <div>
          <label className="text-sm font-medium" htmlFor="cf-slug">Slug</label>
          <input
            id="cf-slug"
            className={`${input} font-mono text-sm`}
            disabled={disabled}
            value={values.slug}
            onChange={(e) => {
              setSlugTouched(true);
              set("slug", e.target.value.toLowerCase());
            }}
          />
          <FieldError message={errors.slug} />
        </div>
        <div>
          <label className="text-sm font-medium" htmlFor="cf-type">Content type</label>
          <select id="cf-type" className={input} disabled={disabled} value={values.contentType} onChange={(e) => set("contentType", e.target.value as ContentType)}>
            {CONTENT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
        <div>
          <label className="text-sm font-medium" htmlFor="cf-category">Category</label>
          <input id="cf-category" className={input} disabled={disabled} value={values.category} onChange={(e) => set("category", e.target.value)} />
          <FieldError message={errors.category} />
        </div>
        {languages && (
          <div>
            <label className="text-sm font-medium" htmlFor="cf-language">Language</label>
            <select id="cf-language" className={input} disabled={disabled} value={values.language} onChange={(e) => set("language", e.target.value)}>
              <option value="">Select…</option>
              {languages.map((l) => <option key={l} value={l}>{LANGUAGE_LABELS[l] ?? l}</option>)}
            </select>
            <FieldError message={errors.language} />
          </div>
        )}
      </div>
      <div>
        <label className="text-sm font-medium" htmlFor="cf-body">Body / description</label>
        <textarea id="cf-body" rows={8} className={input} disabled={disabled} value={values.body} onChange={(e) => set("body", e.target.value)} />
        <FieldError message={errors.body} />
      </div>
      {!disabled && (
        <button type="submit" disabled={saving} className="rounded-md bg-zinc-900 px-4 py-2 font-medium text-white disabled:opacity-50">
          {saving ? "Saving…" : submitLabel}
        </button>
      )}
    </form>
  );
}
