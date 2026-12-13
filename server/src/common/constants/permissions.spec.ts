import {
  CONFIGURABLE_PERMISSIONS,
  IMPLICIT_PERMISSIONS,
  LOCKED_PERMISSIONS,
  defaultRolePermissions,
  resolveTenantPermissions,
} from './permissions.js';

describe('permission resolution', () => {
  it('adds implicit permissions to every tenant role', () => {
    const perms = resolveTenantPermissions(defaultRolePermissions(), 'reviewer');
    for (const implicit of IMPLICIT_PERMISSIONS) expect(perms).toContain(implicit);
    expect(perms).toContain('review.decide');
    expect(perms).not.toContain('publish.publish');
  });

  it('uses the tenant-specific map, not the defaults', () => {
    const map = { ...defaultRolePermissions(), editor: ['content.create'] };
    const perms = resolveTenantPermissions(map, 'editor');
    expect(perms).toContain('content.create');
    expect(perms).not.toContain('content.update');
  });

  it('drops unknown permission strings', () => {
    const perms = resolveTenantPermissions({ editor: ['content.create', 'root.everything'] }, 'editor');
    expect(perms).not.toContain('root.everything');
  });

  it('keeps editors from approving by default', () => {
    expect(resolveTenantPermissions(defaultRolePermissions(), 'editor')).not.toContain('review.decide');
  });

  it('locks user and role management on tenant_admin, and excludes implicit perms from configuration', () => {
    expect(LOCKED_PERMISSIONS.tenant_admin).toEqual(['users.manage', 'roles.manage']);
    for (const implicit of IMPLICIT_PERMISSIONS) expect(CONFIGURABLE_PERMISSIONS).not.toContain(implicit);
  });
});
