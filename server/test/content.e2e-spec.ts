import { Types } from 'mongoose';
import request from 'supertest';
import { CSRF, createTestApp, type TestContext } from './utils/test-app.js';

type Agent = Awaited<ReturnType<TestContext['login']>>;

describe('Content, versioning, localization, approval and publishing (e2e)', () => {
  let t: TestContext;
  let editor: Agent, editor2: Agent, reviewer: Agent, publisher: Agent, admin: Agent;
  let globexEditor: Agent, superAdmin: Agent;
  let acmeId: string, globexId: string;
  let seq = 0;

  beforeAll(async () => {
    t = await createTestApp();
    acmeId = t.seed.tenants.acme.id;
    globexId = t.seed.tenants.globex.id;
    [editor, editor2, reviewer, publisher, admin, globexEditor, superAdmin] = await Promise.all([
      t.login('editor@acme.test'),
      t.login('editor2@acme.test'),
      t.login('reviewer@acme.test'),
      t.login('publisher@acme.test'),
      t.login('admin@acme.test'),
      t.login('editor@globex.test'),
      t.login('superadmin@platform.test'),
    ]);
  });

  afterAll(async () => {
    await t?.close();
  });

  const body = (over: Record<string, unknown> = {}) => ({
    title: `Article ${++seq}`,
    slug: `article-${seq}`,
    body: 'Body text',
    contentType: 'article',
    category: 'news',
    language: 'en',
    ...over,
  });
  const create = async (agent: Agent = editor, over: Record<string, unknown> = {}) =>
    (await agent.post('/api/contents').set(CSRF).send(body(over)).expect(201)).body;
  const versions = async (id: string, agent: Agent = editor) => (await agent.get(`/api/contents/${id}/versions`).expect(200)).body;
  const latestVersionId = async (id: string, agent: Agent = editor) => (await versions(id, agent))[0].id as string;
  const submit = (id: string, v: string, agent: Agent = editor) => agent.post(`/api/contents/${id}/versions/${v}/submit`).set(CSRF);
  const approve = (id: string, v: string, agent: Agent = reviewer) => agent.post(`/api/contents/${id}/versions/${v}/approve`).set(CSRF).send({});
  const publish = (id: string, v: string, agent: Agent = publisher) => agent.post(`/api/contents/${id}/publish`).set(CSRF).send({ versionId: v });

  /** Creates content and takes its v1 through submit → approve → publish. */
  async function publishedContent(over: Record<string, unknown> = {}) {
    const c = await create(editor, over);
    const v1 = await latestVersionId(c.id);
    await submit(c.id, v1).expect(200);
    await approve(c.id, v1).expect(200);
    await publish(c.id, v1).expect(200);
    return { id: c.id as string, v1 };
  }

  describe('content management', () => {
    it('creates content with all required fields, version 1 and an audit record', async () => {
      const c = await create();
      expect(c).toMatchObject({ tenantId: acmeId, language: 'en', status: 'draft', latestVersionNumber: 1, isLive: false, contentType: 'article', category: 'news' });
      expect(c.createdBy).toBeDefined();
      expect(c.createdAt).toBeDefined();
      const audit = await t.connection.collection('audit_logs').findOne({ action: 'content.created', targetId: new Types.ObjectId(c.id) });
      expect(audit).toMatchObject({ actorEmail: 'editor@acme.test' });
      expect(String(audit!.tenantId)).toBe(acmeId);
    });

    it('validates required fields and the enabled language', async () => {
      await editor.post('/api/contents').set(CSRF).send({ title: 'x' }).expect(400);
      await editor.post('/api/contents').set(CSRF).send(body({ slug: 'Not A Slug' })).expect(400);
      await editor.post('/api/contents').set(CSRF).send(body({ language: 'es' })).expect(400); // not enabled for acme
      await editor.post('/api/contents').set(CSRF).send(body({ tenantId: globexId })).expect(400); // never from the body
    });

    it('rejects duplicate slugs in the same tenant and language only (CNT-4)', async () => {
      await create(editor, { slug: 'unique-slug' });
      await editor.post('/api/contents').set(CSRF).send(body({ slug: 'unique-slug' })).expect(409);
      await create(editor, { slug: 'unique-slug', language: 'pt' }); // other language
      await create(globexEditor, { slug: 'unique-slug' }); // other tenant
    });

    it('searches, filters, sorts and paginates', async () => {
      await create(editor, { title: 'Zebra findme', slug: 'zebra-findme' });
      await create(editor, { title: 'Alpha findme', slug: 'alpha-findme', language: 'pt' });
      const res = await editor.get('/api/contents?search=FINDME&sortBy=title&sortOrder=asc').expect(200);
      expect(res.body.items.map((i: { title: string }) => i.title)).toEqual(['Alpha findme', 'Zebra findme']);
      const pt = await editor.get('/api/contents?search=findme&language=pt').expect(200);
      expect(pt.body.items).toHaveLength(1);
      const page = await editor.get('/api/contents?limit=2&page=1').expect(200);
      expect(page.body.items).toHaveLength(2);
      expect(page.body.total).toBeGreaterThan(2);
      const drafts = await editor.get('/api/contents?status=draft').expect(200);
      expect(drafts.body.items.every((i: { status: string }) => i.status === 'draft')).toBe(true);
      await editor.get('/api/contents?status=bogus').expect(400);
      // Regex metacharacters are treated literally.
      await editor.get('/api/contents?search=.*').expect(200);
    });

    it('enforces content permissions per role', async () => {
      const c = await create();
      await reviewer.post('/api/contents').set(CSRF).send(body()).expect(403);
      await publisher.patch(`/api/contents/${c.id}`).set(CSRF).send({ title: 'x' }).expect(403);
      await reviewer.delete(`/api/contents/${c.id}`).set(CSRF).expect(403);
      await reviewer.get(`/api/contents/${c.id}`).expect(200); // everyone can read
    });

    it('soft-deletes, hides the item and frees its slug; live content cannot be deleted', async () => {
      const c = await create(editor, { slug: 'to-delete' });
      await editor.delete(`/api/contents/${c.id}`).set(CSRF).expect(204);
      await editor.get(`/api/contents/${c.id}`).expect(404);
      expect(await t.connection.collection('content_versions').countDocuments({ contentId: new Types.ObjectId(c.id) })).toBe(1);
      await create(editor, { slug: 'to-delete' });

      const live = await publishedContent();
      await editor.delete(`/api/contents/${live.id}`).set(CSRF).expect(409);
    });
  });

  describe('tenant isolation on content (BR-1)', () => {
    it('another tenant cannot read, edit, delete, version, submit or publish by id', async () => {
      const c = await create();
      const v1 = await latestVersionId(c.id);
      await globexEditor.get(`/api/contents/${c.id}`).expect(404);
      await globexEditor.patch(`/api/contents/${c.id}`).set(CSRF).send({ title: 'hijack' }).expect(404);
      await globexEditor.delete(`/api/contents/${c.id}`).set(CSRF).expect(404);
      await globexEditor.get(`/api/contents/${c.id}/versions`).expect(404);
      await globexEditor.post(`/api/contents/${c.id}/versions/${v1}/restore`).set(CSRF).expect(404);
      await globexEditor.post(`/api/contents/${c.id}/versions/${v1}/submit`).set(CSRF).expect(404);
      await globexEditor.post(`/api/contents/${c.id}/translations`).set(CSRF).send({ language: 'pt', title: 'x', slug: 'x', body: 'x' }).expect(404);
      const list = await globexEditor.get('/api/contents?limit=50').expect(200);
      expect(list.body.items.every((i: { tenantId: string }) => i.tenantId === globexId)).toBe(true);
      const after = await editor.get(`/api/contents/${c.id}`).expect(200);
      expect(after.body.title).toBe(c.title);
    });

    it('a Super Admin acting in tenant B cannot reach tenant A content', async () => {
      const c = await create();
      await superAdmin.get(`/api/contents/${c.id}`).set('X-Tenant-Id', globexId).expect(404);
      await superAdmin.get(`/api/contents/${c.id}`).set('X-Tenant-Id', acmeId).expect(200);
    });

    it('a version id from another content item is rejected', async () => {
      const a = await create();
      const b = await create();
      const vb = await latestVersionId(b.id);
      await editor.post(`/api/contents/${a.id}/versions/${vb}/restore`).set(CSRF).expect(404);
    });
  });

  describe('versioning (VER-1..VER-5)', () => {
    it('creates a new version only for meaningful changes, with number, snapshot, author and timestamp', async () => {
      const c = await create();
      const same = await editor.patch(`/api/contents/${c.id}`).set(CSRF).send({ title: c.title }).expect(200);
      expect(same.body.versionCreated).toBe(false);
      const changed = await editor2.patch(`/api/contents/${c.id}`).set(CSRF).send({ title: 'Edited' }).expect(200);
      expect(changed.body).toMatchObject({ versionCreated: true, versionNumber: 2 });
      const list = await versions(c.id);
      expect(list.map((v: { versionNumber: number }) => v.versionNumber)).toEqual([2, 1]);
      expect(list[0]).toMatchObject({ snapshot: { title: 'Edited' }, author: { email: 'editor2@acme.test' }, state: 'draft' });
      expect(list[1]).toMatchObject({ snapshot: { title: c.title }, author: { email: 'editor@acme.test' } });
      expect(list[0].createdAt).toBeDefined();
    });

    it('versions are immutable at the model level', async () => {
      const c = await create();
      const model = t.connection.model('ContentVersion');
      const v1 = await latestVersionId(c.id);
      await expect(model.updateOne({ _id: v1 }, { $set: { 'snapshot.title': 'tampered' } })).rejects.toThrow(/immutable/);
      await expect(model.findOneAndUpdate({ _id: v1 }, { versionNumber: 99 })).rejects.toThrow(/immutable/);
      const stored = await t.connection.collection('content_versions').findOne({ _id: new Types.ObjectId(v1) });
      expect(stored!.snapshot.title).toBe(c.title);
      expect(stored!.versionNumber).toBe(1);
      await expect(model.deleteOne({ _id: v1 })).rejects.toThrow(/immutable/);
    });

    it('restoring v1 when v3 is current creates v4 with v1 snapshot and keeps history (BR-8)', async () => {
      const c = await create(editor, { title: 'Original' });
      await editor.patch(`/api/contents/${c.id}`).set(CSRF).send({ title: 'Second' }).expect(200);
      await editor.patch(`/api/contents/${c.id}`).set(CSRF).send({ title: 'Third' }).expect(200);
      const before = await versions(c.id);
      const v1 = before.find((v: { versionNumber: number }) => v.versionNumber === 1);

      const res = await editor.post(`/api/contents/${c.id}/versions/${v1.id}/restore`).set(CSRF).expect(201);
      expect(res.body.versionNumber).toBe(4);
      expect(res.body.content.title).toBe('Original');

      const after = await versions(c.id);
      expect(after.map((v: { versionNumber: number }) => v.versionNumber)).toEqual([4, 3, 2, 1]);
      expect(after[0]).toMatchObject({ restoredFromVersionNumber: 1, state: 'draft', snapshot: v1.snapshot });
      for (const old of before) expect(after.find((v: { id: string }) => v.id === old.id).snapshot).toEqual(old.snapshot);
    });

    it('editing published content creates a draft; the live version is unchanged (BR-3, VER-5)', async () => {
      const { id, v1 } = await publishedContent({ title: 'Live title' });
      await editor.patch(`/api/contents/${id}`).set(CSRF).send({ title: 'Draft title' }).expect(200);
      const res = await editor.get(`/api/contents/${id}`).expect(200);
      expect(res.body).toMatchObject({ status: 'draft', isLive: true, publishedVersionId: v1, publishedVersionNumber: 1, latestVersionNumber: 2, title: 'Draft title' });
      expect(res.body.liveSnapshot).toMatchObject({ versionNumber: 1, title: 'Live title' });
      const list = await versions(id);
      expect(list.find((v: { id: string }) => v.id === v1).isPublished).toBe(true);
    });
  });

  describe('approval workflow (APR-1..APR-5, BR-4)', () => {
    it('only users with review permission can approve or reject', async () => {
      const c = await create();
      const v = await latestVersionId(c.id);
      await submit(c.id, v).expect(200);
      for (const agent of [editor, editor2, publisher, admin]) {
        await approve(c.id, v, agent).expect(403);
        await agent.post(`/api/contents/${c.id}/versions/${v}/reject`).set(CSRF).send({ reason: 'no' }).expect(403);
      }
      await approve(c.id, v).expect(200);
    });

    it('blocks self-approval by default and allows it only when the tenant enables it', async () => {
      const c = await create(superAdmin.set('X-Tenant-Id', acmeId));
      const v = await latestVersionId(c.id);
      await submit(c.id, v, superAdmin).expect(200);
      const res = await approve(c.id, v, superAdmin).expect(403);
      expect(res.body.message).toMatch(/authored or submitted/);

      // A version submitted by someone else but authored by the reviewer is also blocked.
      await admin.patch('/api/tenant/settings').set(CSRF).send({ allowSelfApproval: true }).expect(200);
      await approve(c.id, v, superAdmin).expect(200);
      await admin.patch('/api/tenant/settings').set(CSRF).send({ allowSelfApproval: false }).expect(200);
    });

    it('requires a rejection reason and records reviewer, decision, reason and timestamp', async () => {
      const c = await create();
      const v = await latestVersionId(c.id);
      await submit(c.id, v).expect(200);
      await reviewer.post(`/api/contents/${c.id}/versions/${v}/reject`).set(CSRF).send({}).expect(400);
      await reviewer.post(`/api/contents/${c.id}/versions/${v}/reject`).set(CSRF).send({ reason: '   ' }).expect(400);
      const res = await reviewer.post(`/api/contents/${c.id}/versions/${v}/reject`).set(CSRF).send({ reason: 'Needs sources' }).expect(200);
      expect(res.body.state).toBe('rejected');
      expect(res.body.review).toMatchObject({ decision: 'rejected', comment: 'Needs sources' });
      expect(res.body.review.decidedAt).toBeDefined();
      const list = await versions(c.id);
      expect(list[0].review.reviewer.email).toBe('reviewer@acme.test');
      expect((await editor.get(`/api/contents/${c.id}`)).body.status).toBe('rejected');
      // A rejected version cannot be decided again or resubmitted (A-21).
      await approve(c.id, v).expect(409);
      await submit(c.id, v).expect(409);
      expect(await t.connection.collection('audit_logs').countDocuments({ action: 'version.rejected', targetId: new Types.ObjectId(v) })).toBe(1);
    });

    it('only the latest draft can be submitted; approval binds to that exact version', async () => {
      const c = await create(editor, { title: 'V1' });
      const v1 = await latestVersionId(c.id);
      await submit(c.id, v1).expect(200);
      await submit(c.id, v1).expect(409); // already in review

      await editor.patch(`/api/contents/${c.id}`).set(CSRF).send({ title: 'V2 after submit' }).expect(200);
      const v2 = await latestVersionId(c.id);
      await submit(c.id, v1).expect(409); // no longer latest... and not a draft

      await approve(c.id, v1).expect(200);
      await publish(c.id, v1).expect(200);
      const res = await editor.get(`/api/contents/${c.id}`).expect(200);
      expect(res.body.liveSnapshot.title).toBe('V1'); // not the later edit
      expect(res.body.publishedVersionNumber).toBe(1);
      const list = await versions(c.id);
      expect(list.find((v: { id: string }) => v.id === v2).state).toBe('draft');
    });

    it('lists the approval queue for reviewers only', async () => {
      const c = await create();
      const v = await latestVersionId(c.id);
      await submit(c.id, v).expect(200);
      const q = await reviewer.get('/api/reviews/queue?limit=50').expect(200);
      expect(q.body.items.some((i: { id: string; content: { id: string } }) => i.id === v && i.content.id === c.id)).toBe(true);
      await editor.get('/api/reviews/queue').expect(403);
    });
  });

  describe('publishing gate', () => {
    it('only an approved version can be published, by publishers only (APR-4)', async () => {
      const c = await create();
      const v = await latestVersionId(c.id);
      await publish(c.id, v).expect(409); // draft
      await submit(c.id, v).expect(200);
      await publish(c.id, v).expect(409); // in review
      await approve(c.id, v).expect(200);
      await publish(c.id, v, editor).expect(403);
      await publish(c.id, v, reviewer).expect(403);
      const ok = await publish(c.id, v).expect(200);
      expect(ok.body).toMatchObject({ published: true, versionNumber: 1 });
      const again = await publish(c.id, v).expect(200);
      expect(again.body.alreadyPublished).toBe(true);
      expect((await editor.get(`/api/contents/${c.id}`)).body.status).toBe('published');
    });

    it('two simultaneous publish requests produce one publication and one audit record', async () => {
      const c = await create();
      const v = await latestVersionId(c.id);
      await submit(c.id, v).expect(200);
      await approve(c.id, v).expect(200);
      const results = await Promise.all([publish(c.id, v), publish(c.id, v), publish(c.id, v)]);
      expect(results.every((r) => r.status === 200)).toBe(true);
      expect(results.filter((r) => r.body.published).length).toBe(1);
      const cid = new Types.ObjectId(c.id);
      expect(await t.connection.collection('publication_history').countDocuments({ contentId: cid, action: 'published' })).toBe(1);
      expect(await t.connection.collection('audit_logs').countDocuments({ targetId: cid, action: 'content.published' })).toBe(1);
      const history = await editor.get(`/api/contents/${c.id}/publication-history`).expect(200);
      expect(history.body).toHaveLength(1);
      expect(history.body[0]).toMatchObject({ action: 'published', source: 'manual', versionNumber: 1, actor: { email: 'publisher@acme.test' } });
    });
  });

  describe('localization (LOC-1..LOC-4, BR-7)', () => {
    it('links variants and keeps versions, approval and publication independent per language', async () => {
      const en = await create(editor, { title: 'Hello', slug: 'hello', language: 'en' });
      const ptRes = await editor
        .post(`/api/contents/${en.id}/translations`)
        .set(CSRF)
        .send({ language: 'pt', title: 'Olá', slug: 'hello', body: 'Corpo' })
        .expect(201);
      const pt = ptRes.body;
      expect(pt.translationGroupId).toBe(en.translationGroupId);
      expect(pt).toMatchObject({ language: 'pt', latestVersionNumber: 1, contentType: 'article', category: 'news' });
      await editor.post(`/api/contents/${en.id}/translations`).set(CSRF).send({ language: 'pt', title: 'Dup', slug: 'dup-pt', body: 'x' }).expect(409);

      const enV = await latestVersionId(en.id);
      const ptV = await latestVersionId(pt.id);
      await submit(en.id, enV).expect(200);
      await submit(pt.id, ptV).expect(200);
      await approve(en.id, enV).expect(200);
      await publish(en.id, enV).expect(200);

      const enNow = (await editor.get(`/api/contents/${en.id}`)).body;
      const ptNow = (await editor.get(`/api/contents/${pt.id}`)).body;
      expect(enNow).toMatchObject({ status: 'published', isLive: true });
      expect(ptNow).toMatchObject({ status: 'in_review', isLive: false, publishedVersionId: null });
      expect(enNow.variants.map((v: { language: string }) => v.language)).toEqual(['en', 'pt']);

      // A PT version id cannot be published through the EN item.
      await publish(en.id, ptV).expect(404);

      const ptOnly = await editor.get('/api/contents?language=pt&search=hello').expect(200);
      expect(ptOnly.body.items.map((i: { id: string }) => i.id)).toEqual([pt.id]);
    });
  });

  it('rejects unauthenticated content access', async () => {
    await request(t.app.getHttpServer()).get('/api/contents').expect(401);
  });
});
