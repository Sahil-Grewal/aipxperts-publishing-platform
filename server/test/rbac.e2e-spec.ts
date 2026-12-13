import { vi } from 'vitest';
import { AuditService } from '../src/audit/audit.service.js';
import { CSRF, createTestApp, type TestContext } from './utils/test-app.js';

describe('Roles, permissions, user management and audit (e2e)', () => {
  let t: TestContext;
  let acmeId: string;

  beforeAll(async () => {
    t = await createTestApp();
    acmeId = t.seed.tenants.acme.id;
  });

  afterAll(async () => {
    await t?.close();
  });

  const userId = async (email: string) =>
    String((await t.connection.collection('users').findOne({ email }))!._id);
  const auditFor = (action: string) =>
    t.connection.collection('audit_logs').find({ action }).sort({ createdAt: -1 }).toArray();

  describe('role-based access restrictions (AUTH-6)', () => {
    it.each(['editor@acme.test', 'reviewer@acme.test', 'publisher@acme.test'])(
      '%s cannot manage users, roles, settings or audit logs',
      async (email) => {
        const agent = await t.login(email);
        await agent.get('/api/users').expect(403);
        await agent.post('/api/users').set(CSRF).send({ email: 'x@acme.test', name: 'X', password: 'Password123', role: 'editor' }).expect(403);
        await agent.get('/api/roles').expect(403);
        await agent.patch('/api/tenant/settings').set(CSRF).send({ allowSelfApproval: true }).expect(403);
        await agent.get('/api/audit-logs').expect(403);
        await agent.get('/api/tenants').expect(403);
      },
    );

    it('every tenant member can read their own tenant', async () => {
      const editor = await t.login('editor@acme.test');
      await editor.get('/api/tenant').expect(200);
    });

    it('editors do not hold approval permission by default', async () => {
      const editor = await t.login('editor@acme.test');
      const me = await editor.get('/api/auth/me').expect(200);
      expect(me.body.permissions).not.toContain('review.decide');
      const tenant = await editor.get('/api/tenant').expect(200);
      expect(tenant.body.settings.allowSelfApproval).toBe(false);
    });
  });

  describe('tenant user management (Tenant Admin)', () => {
    it('creates a user, rejecting duplicates and invalid roles', async () => {
      const admin = await t.login('admin@acme.test');
      const res = await admin
        .post('/api/users')
        .set(CSRF)
        .send({ email: 'New.Reviewer@acme.test', name: 'New Reviewer', password: 'Password123', role: 'reviewer' })
        .expect(201);
      expect(res.body).toMatchObject({ email: 'new.reviewer@acme.test', role: 'reviewer', tenantId: acmeId });
      expect(res.body).not.toHaveProperty('passwordHash');

      await admin.post('/api/users').set(CSRF).send({ email: 'new.reviewer@acme.test', name: 'Dup', password: 'Password123', role: 'editor' }).expect(409);
      await admin.post('/api/users').set(CSRF).send({ email: 'sa@acme.test', name: 'SA', password: 'Password123', role: 'super_admin' }).expect(400);
      await admin.post('/api/users').set(CSRF).send({ email: 'short@acme.test', name: 'S', password: 'short', role: 'editor' }).expect(400);

      // The new user can log in and gets the reviewer permissions of this tenant.
      const reviewer = await t.login('new.reviewer@acme.test', 'Password123');
      const me = await reviewer.get('/api/auth/me').expect(200);
      expect(me.body.tenant.id).toBe(acmeId);

      const [audit] = await auditFor('user.created');
      expect(audit).toMatchObject({ actorEmail: 'admin@acme.test', targetType: 'User' });
      expect(String(audit.tenantId)).toBe(acmeId);
      expect(String(audit.targetId)).toBe(res.body.id);
      expect(audit.createdAt).toBeInstanceOf(Date);
    });

    it('changes a member role and audits it', async () => {
      const admin = await t.login('admin@acme.test');
      const target = await userId('editor2@acme.test');
      const res = await admin.patch(`/api/users/${target}/role`).set(CSRF).send({ role: 'publisher' }).expect(200);
      expect(res.body.role).toBe('publisher');
      const [audit] = await auditFor('user.role_changed');
      expect(audit.metadata).toEqual({ from: 'editor', to: 'publisher' });
      expect(String(audit.tenantId)).toBe(acmeId);
      await admin.patch(`/api/users/${target}/role`).set(CSRF).send({ role: 'editor' }).expect(200);
    });

    it('cannot change its own role or assign super_admin', async () => {
      const admin = await t.login('admin@acme.test');
      const self = await userId('admin@acme.test');
      await admin.patch(`/api/users/${self}/role`).set(CSRF).send({ role: 'editor' }).expect(400);
      const other = await userId('reviewer@acme.test');
      await admin.patch(`/api/users/${other}/role`).set(CSRF).send({ role: 'super_admin' }).expect(400);
    });
  });

  describe('tenant-specific role permissions (TEN-2)', () => {
    it('applies a changed permission immediately and only in that tenant', async () => {
      const admin = await t.login('admin@acme.test');
      const editor = await t.login('editor@acme.test');
      const globexEditor = await t.login('editor@globex.test');

      const roles = await admin.get('/api/roles').expect(200);
      expect(roles.body.rolePermissions.editor).toContain('content.create');

      await admin.put('/api/roles/editor/permissions').set(CSRF).send({ permissions: ['content.update', 'content.submit'] }).expect(200);

      const me = await editor.get('/api/auth/me').expect(200);
      expect(me.body.permissions).not.toContain('content.create');
      expect(me.body.permissions).toContain('content.read'); // implicit

      const other = await globexEditor.get('/api/auth/me').expect(200);
      expect(other.body.permissions).toContain('content.create');

      const [audit] = await auditFor('role.permissions_changed');
      expect(audit.metadata.role).toBe('editor');
      expect(audit.metadata.after).toEqual(['content.submit', 'content.update']);
    });

    it('rejects unknown permissions, unknown roles and removing locked permissions', async () => {
      const admin = await t.login('admin@acme.test');
      await admin.put('/api/roles/editor/permissions').set(CSRF).send({ permissions: ['root.everything'] }).expect(400);
      await admin.put('/api/roles/super_admin/permissions').set(CSRF).send({ permissions: [] }).expect(400);
      await admin.put('/api/roles/tenant_admin/permissions').set(CSRF).send({ permissions: ['users.manage'] }).expect(400);
    });
  });

  describe('tenant settings', () => {
    it('lets the Tenant Admin configure the self-approval rule, with an audit record', async () => {
      const admin = await t.login('admin@acme.test');
      const res = await admin.patch('/api/tenant/settings').set(CSRF).send({ allowSelfApproval: true }).expect(200);
      expect(res.body.settings.allowSelfApproval).toBe(true);
      const [audit] = await auditFor('tenant.settings_changed');
      expect(audit.metadata.before.allowSelfApproval).toBe(false);
      expect(audit.metadata.after.allowSelfApproval).toBe(true);
      await admin.patch('/api/tenant/settings').set(CSRF).send({ allowSelfApproval: false }).expect(200);
      await admin.patch('/api/tenant/settings').set(CSRF).send({ enabledLanguages: ['fr'] }).expect(400);
    });
  });

  describe('audit log', () => {
    it('Tenant Admin reads only its own tenant audit records', async () => {
      const admin = await t.login('admin@acme.test');
      const res = await admin.get('/api/audit-logs?limit=50').expect(200);
      expect(res.body.total).toBeGreaterThan(0);
      expect(res.body.items.every((i: { tenantId: string }) => i.tenantId === acmeId)).toBe(true);
    });

    it('rolls back the business change when the audit write fails (transaction)', async () => {
      const audit = t.app.get(AuditService);
      const spy = vi.spyOn(audit, 'record').mockRejectedValueOnce(new Error('audit store down'));
      const admin = await t.login('admin@acme.test');
      await admin
        .post('/api/users')
        .set(CSRF)
        .send({ email: 'ghost@acme.test', name: 'Ghost', password: 'Password123', role: 'editor' })
        .expect(500);
      spy.mockRestore();
      expect(await t.connection.collection('users').countDocuments({ email: 'ghost@acme.test' })).toBe(0);
    });
  });
});
