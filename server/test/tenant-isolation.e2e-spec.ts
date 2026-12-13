import { CSRF, createTestApp, type TestContext } from './utils/test-app.js';

describe('Tenant isolation and switching (e2e)', () => {
  let t: TestContext;
  let acmeId: string;
  let globexId: string;

  beforeAll(async () => {
    t = await createTestApp();
    acmeId = t.seed.tenants.acme.id;
    globexId = t.seed.tenants.globex.id;
  });

  afterAll(async () => {
    await t?.close();
  });

  const userId = async (email: string) =>
    String((await t.connection.collection('users').findOne({ email }))!._id);

  describe('tenant users (BR-2)', () => {
    it('always get their own tenant', async () => {
      const admin = await t.login('admin@acme.test');
      const res = await admin.get('/api/tenant').expect(200);
      expect(res.body.id).toBe(acmeId);
    });

    it('cannot switch tenant with X-Tenant-Id', async () => {
      const admin = await t.login('admin@acme.test');
      await admin.get('/api/tenant').set('X-Tenant-Id', globexId).expect(403);
      await admin.get('/api/users').set('X-Tenant-Id', globexId).expect(403);
    });

    it('may send their own tenant id harmlessly', async () => {
      const admin = await t.login('admin@acme.test');
      await admin.get('/api/tenant').set('X-Tenant-Id', acmeId).expect(200);
    });

    it('cannot smuggle a tenant id in the body or query', async () => {
      const admin = await t.login('admin@acme.test');
      await admin
        .post('/api/users')
        .set(CSRF)
        .send({ email: 'smuggle@acme.test', name: 'X', password: 'Password123', role: 'editor', tenantId: globexId })
        .expect(400);
      const res = await admin.get(`/api/users?tenantId=${globexId}`).expect(200);
      expect(res.body.every((u: { tenantId: string }) => u.tenantId === acmeId)).toBe(true);
    });

    it('cannot access platform tenant management', async () => {
      const admin = await t.login('admin@acme.test');
      await admin.get('/api/tenants').expect(403);
      await admin.post('/api/tenants').set(CSRF).send({ name: 'Evil', slug: 'evil' }).expect(403);
    });
  });

  describe('cross-tenant record access with manipulated ids (BR-1)', () => {
    it('lists only users of the caller tenant', async () => {
      const acme = await t.login('admin@acme.test');
      const res = await acme.get('/api/users').expect(200);
      expect(res.body.length).toBe(5);
      expect(res.body.every((u: { email: string; tenantId: string }) => u.email.endsWith('@acme.test') && u.tenantId === acmeId)).toBe(true);
    });

    it('returns 404 when changing the role of another tenant user', async () => {
      const acme = await t.login('admin@acme.test');
      const globexEditor = await userId('editor@globex.test');
      await acme.patch(`/api/users/${globexEditor}/role`).set(CSRF).send({ role: 'reviewer' }).expect(404);
      const after = await t.connection.collection('users').findOne({ email: 'editor@globex.test' });
      expect(after!.role).toBe('editor');
    });

    it('returns 404 for the Super Admin id and 400 for a malformed id', async () => {
      const acme = await t.login('admin@acme.test');
      const superAdmin = await userId('superadmin@platform.test');
      await acme.patch(`/api/users/${superAdmin}/role`).set(CSRF).send({ role: 'editor' }).expect(404);
      await acme.patch('/api/users/not-an-id/role').set(CSRF).send({ role: 'editor' }).expect(400);
    });

    it('creates users only in the caller tenant', async () => {
      const globex = await t.login('admin@globex.test');
      const res = await globex
        .post('/api/users')
        .set(CSRF)
        .send({ email: 'writer@globex.test', name: 'Writer', password: 'Password123', role: 'editor' })
        .expect(201);
      expect(res.body.tenantId).toBe(globexId);
      const acme = await t.login('admin@acme.test');
      const list = await acme.get('/api/users').expect(200);
      expect(list.body.map((u: { email: string }) => u.email)).not.toContain('writer@globex.test');
    });
  });

  describe('Super Admin tenant switching (AUTH-2)', () => {
    it('must select a tenant on tenant-scoped routes', async () => {
      const sa = await t.login('superadmin@platform.test');
      await sa.get('/api/tenant').expect(400);
    });

    it('switches between tenants with X-Tenant-Id', async () => {
      const sa = await t.login('superadmin@platform.test');
      const a = await sa.get('/api/users').set('X-Tenant-Id', acmeId).expect(200);
      const g = await sa.get('/api/users').set('X-Tenant-Id', globexId).expect(200);
      expect(a.body.every((u: { tenantId: string }) => u.tenantId === acmeId)).toBe(true);
      expect(g.body.every((u: { tenantId: string }) => u.tenantId === globexId)).toBe(true);
    });

    it('rejects an unknown or malformed tenant id', async () => {
      const sa = await t.login('superadmin@platform.test');
      await sa.get('/api/tenant').set('X-Tenant-Id', '64b7f0000000000000000000').expect(404);
      await sa.get('/api/tenant').set('X-Tenant-Id', 'acme').expect(400);
    });

    it('still cannot touch a record of tenant A while acting in tenant B', async () => {
      const sa = await t.login('superadmin@platform.test');
      const acmeEditor = await userId('editor@acme.test');
      await sa.patch(`/api/users/${acmeEditor}/role`).set('X-Tenant-Id', globexId).set(CSRF).send({ role: 'reviewer' }).expect(404);
    });

    it('lists, creates and renames tenants', async () => {
      const sa = await t.login('superadmin@platform.test');
      const list = await sa.get('/api/tenants').expect(200);
      expect(list.body.map((x: { slug: string }) => x.slug)).toEqual(expect.arrayContaining(['acme', 'globex']));

      const created = await sa.post('/api/tenants').set(CSRF).send({ name: 'Initech Press', slug: 'initech' }).expect(201);
      expect(created.body.settings).toEqual({ allowSelfApproval: false, enabledLanguages: ['en', 'pt'] });
      await sa.post('/api/tenants').set(CSRF).send({ name: 'Dup', slug: 'initech' }).expect(409);
      await sa.post('/api/tenants').set(CSRF).send({ name: 'Bad', slug: 'Not Kebab' }).expect(400);

      const renamed = await sa.patch(`/api/tenants/${created.body.id}`).set(CSRF).send({ name: 'Initech' }).expect(200);
      expect(renamed.body.name).toBe('Initech');

      // The first Tenant Admin of a new tenant is created by the Super Admin acting in it.
      const admin = await sa
        .post('/api/users')
        .set('X-Tenant-Id', created.body.id)
        .set(CSRF)
        .send({ email: 'admin@initech.test', name: 'Initech Admin', password: 'Password123', role: 'tenant_admin' })
        .expect(201);
      expect(admin.body.tenantId).toBe(created.body.id);
    });
  });
});
