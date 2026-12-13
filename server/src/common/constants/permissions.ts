import type { TenantRole } from './roles.js';

/** Fixed permission catalog (our assumption A-4). */
export const PERMISSIONS = [
  'content.read',
  'content.create',
  'content.update',
  'content.delete',
  'content.restore',
  'content.submit',
  'review.decide',
  'review.revoke',
  'publish.publish',
  'publish.schedule',
  'publish.cancel',
  'publish.unpublish',
  'users.manage',
  'roles.manage',
  'settings.manage',
  'audit.read',
  'dashboard.read',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

/** Every tenant member always has these; they are not configurable. */
export const IMPLICIT_PERMISSIONS: readonly Permission[] = ['content.read', 'dashboard.read'];

/** Permissions a tenant admin may toggle per role. */
export const CONFIGURABLE_PERMISSIONS: readonly Permission[] = PERMISSIONS.filter(
  (p) => !IMPLICIT_PERMISSIONS.includes(p),
);

/** Lock-out guard: these can never be removed from `tenant_admin`. */
export const LOCKED_PERMISSIONS: Readonly<Partial<Record<TenantRole, readonly Permission[]>>> = {
  tenant_admin: ['users.manage', 'roles.manage'],
};

export type RolePermissionMap = Record<TenantRole, Permission[]>;

/** Default role → permission map seeded into every new tenant (A-4 table). */
export function defaultRolePermissions(): RolePermissionMap {
  return {
    tenant_admin: ['content.delete', 'users.manage', 'roles.manage', 'settings.manage', 'audit.read'],
    editor: ['content.create', 'content.update', 'content.delete', 'content.restore', 'content.submit'],
    reviewer: ['review.decide', 'review.revoke'],
    publisher: ['publish.publish', 'publish.schedule', 'publish.cancel', 'publish.unpublish'],
  };
}

export function isPermission(value: unknown): value is Permission {
  return typeof value === 'string' && (PERMISSIONS as readonly string[]).includes(value);
}

/**
 * Effective permissions for a tenant user: the tenant's configured permissions
 * for the role (unknown values dropped) plus the implicit ones. Sorted, unique.
 */
export function resolveTenantPermissions(
  map: Partial<Record<TenantRole, readonly string[]>> | undefined,
  role: TenantRole,
): Permission[] {
  const configured = (map?.[role] ?? []).filter(isPermission);
  return [...new Set<Permission>([...IMPLICIT_PERMISSIONS, ...configured])].sort();
}

/** Super Admin acting in a selected tenant has every tenant permission (A-11). */
export function allPermissions(): Permission[] {
  return [...PERMISSIONS].sort();
}
