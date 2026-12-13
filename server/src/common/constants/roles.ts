/**
 * The five roles from the assignment PDF (§3 User Roles).
 * `super_admin` is platform-level and has no tenant membership; the other four
 * are tenant roles. Each tenant user has exactly one role in one tenant (A-10).
 */
export const TENANT_ROLES = ['tenant_admin', 'editor', 'reviewer', 'publisher'] as const;
export type TenantRole = (typeof TENANT_ROLES)[number];

export const SUPER_ADMIN_ROLE = 'super_admin' as const;
export type PlatformRole = typeof SUPER_ADMIN_ROLE | TenantRole;

export function isTenantRole(value: unknown): value is TenantRole {
  return typeof value === 'string' && (TENANT_ROLES as readonly string[]).includes(value);
}
