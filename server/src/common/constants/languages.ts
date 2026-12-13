/** Platform languages (our assumption A-12). Tenants enable a subset. */
export const PLATFORM_LANGUAGES = ['en', 'pt', 'es'] as const;
export type LanguageCode = (typeof PLATFORM_LANGUAGES)[number];
export const DEFAULT_TENANT_LANGUAGES: LanguageCode[] = ['en', 'pt'];
