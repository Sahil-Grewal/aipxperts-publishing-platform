import { Logger } from '@nestjs/common';
import { Types } from 'mongoose';
import { PublishingService } from '../src/publishing/publishing.service.js';
import { SchedulerService } from '../src/publishing/scheduler.service.js';
import { CSRF, createTestApp, type TestContext } from './utils/test-app.js';

type Agent = Awaited<ReturnType<TestContext['login']>>;

describe('Scheduled publishing, revoke, unpublish and dashboard (e2e)', () => {
  let t: TestContext;
  let scheduler: SchedulerService;
  let editor: Agent, reviewer: Agent, publisher: Agent, globexEditor: Agent, globexPublisher: Agent;
  let seq = 0;

  beforeAll(async () => {
    t = await createTestApp();
    scheduler = t.app.get(SchedulerService);
    [editor, reviewer, publisher, globexEditor, globexPublisher] = await Promise.all([
      t.login('editor@acme.test'),
      t.login('reviewer@acme.test'),
      t.login('publisher@acme.test'),
      t.login('editor@globex.test'),
      t.login('publisher@globex.test'),
    ]);
  });
  afterAll(async () => {
    await t?.close();
  });

  const future = (ms = 60_000) => new Date(Date.now() + ms).toISOString();
  const later = () => new Date(Date.now() + 10 * 60_000); // "now" for the worker, after every schedule is due
  const col = (name: string) => t.connection.collection(name);

  async function approvedContent(language = 'en', over: Record<string, unknown> = {}) {
    seq++;
    const c = (
      await editor.post('/api/contents').set(CSRF).send({ title: `Sched ${seq}`, slug: `sched-${seq}`, body: 'b', contentType: 'news', category: 'c', language, ...over }).expect(201)
    ).body;
    const v = (await editor.get(`/api/contents/${c.id}/versions`).expect(200)).body[0].id as string;
    await editor.post(`/api/contents/${c.id}/versions/${v}/submit`).set(CSRF).expect(200);
    await reviewer.post(`/api/contents/${c.id}/versions/${v}/approve`).set(CSRF).send({}).expect(200);
    return { id: c.id as string, v, groupId: c.translationGroupId as string };
  }
  const schedule = (id: string, v: string, at = future(), agent: Agent = publisher) =>
    agent.post(`/api/contents/${id}/schedules`).set(CSRF).send({ versionId: v, scheduledAt: at });
  const get = async (id: string) => (await editor.get(`/api/contents/${id}`).expect(200)).body;

  describe('creating schedules (PUB-1, APR-4, A-26)', () => {
    it('only approved versions, only future times, only publishers; stores the exact version and language', async () => {
      seq++;
      const draft = (await editor.post('/api/contents').set(CSRF).send({ title: 'D', slug: `draft-${seq}`, body: 'b', contentType: 'news', category: 'c', language: 'en' }).expect(201)).body;
      const dv = (await editor.get(`/api/contents/${draft.id}/versions`)).body[0].id;
      await schedule(draft.id, dv).expect(409);

      const { id, v } = await approvedContent();
      await schedule(id, v, new Date(Date.now() - 1000).toISOString()).expect(400);
      await schedule(id, v, 'tomorrow').expect(400);
      await publisher.post(`/api/contents/${id}/schedules`).set(CSRF).send({ versionId: v, scheduledAt: future(), tenantId: 'x' }).expect(400);
      await schedule(id, v, future(), editor).expect(403);
      await schedule(id, v, future(), reviewer).expect(403);

      const res = await schedule(id, v).expect(201);
      expect(res.body).toMatchObject({ contentId: id, versionId: v, versionNumber: 1, language: 'en', status: 'pending' });
      expect((await get(id)).status).toBe('scheduled');
      await schedule(id, v).expect(409); // one open schedule per variant
      await editor.delete(`/api/contents/${id}`).set(CSRF).expect(409); // delete blocked while scheduled

      const list = (await editor.get(`/api/contents/${id}/schedules`).expect(200)).body;
      expect(list).toHaveLength(1);
      expect(await col('audit_logs').countDocuments({ action: 'schedule.created', targetId: new Types.ObjectId(res.body.id) })).toBe(1);
      const history = (await editor.get(`/api/contents/${id}/publication-history`)).body;
      expect(history[0]).toMatchObject({ action: 'scheduled', versionNumber: 1 });
    });

    it('is tenant-isolated', async () => {
      const { id, v } = await approvedContent();
      await schedule(id, v, future(), globexPublisher).expect(404);
      const s = (await schedule(id, v).expect(201)).body;
      await globexPublisher.post(`/api/schedules/${s.id}/cancel`).set(CSRF).expect(404);
      const globexList = (await globexEditor.get('/api/schedules?limit=50').expect(200)).body;
      expect(globexList.items.find((i: { id: string }) => i.id === s.id)).toBeUndefined();
      await publisher.post(`/api/schedules/${s.id}/cancel`).set(CSRF).expect(200);
    });
  });

  describe('worker (PUB-2, PUB-3, PUB-5, BR-5, BR-6)', () => {
    it('publishes a due schedule once, via the scheduler, with history and audit', async () => {
      const { id, v } = await approvedContent();
      const s = (await schedule(id, v, future(2_000)).expect(201)).body;

      const early = await scheduler.processDueSchedules(new Date());
      expect(early.processed.find((p) => p.scheduleId === s.id)).toBeUndefined();
      expect((await get(id)).isLive).toBe(false);

      const run = await scheduler.processDueSchedules(later());
      expect(run.processed).toContainEqual({ scheduleId: s.id, status: 'published', skipReason: null });
      const c = await get(id);
      expect(c).toMatchObject({ isLive: true, publishedVersionId: v, status: 'published' });
      const stored = await col('schedules').findOne({ _id: new Types.ObjectId(s.id) });
      expect(stored).toMatchObject({ status: 'published' });

      const history = (await editor.get(`/api/contents/${id}/publication-history`)).body;
      expect(history.filter((h: { action: string }) => h.action === 'published')).toEqual([
        expect.objectContaining({ source: 'scheduler', actor: null, scheduleId: s.id }),
      ]);
      const audit = await col('audit_logs').find({ action: 'content.published', targetId: new Types.ObjectId(id) }).toArray();
      expect(audit).toHaveLength(1);
      expect(audit[0]).toMatchObject({ actorEmail: 'system:scheduler', actorId: null });
    });

    it('concurrent worker runs publish the schedule exactly once', async () => {
      const { id, v } = await approvedContent();
      const s = (await schedule(id, v, future(1_000)).expect(201)).body;
      const runs = await Promise.all([scheduler.processDueSchedules(later()), scheduler.processDueSchedules(later()), scheduler.processDueSchedules(later())]);
      const mine = runs.flatMap((r) => r.processed).filter((p) => p.scheduleId === s.id);
      expect(mine).toEqual([{ scheduleId: s.id, status: 'published', skipReason: null }]);
      const cid = new Types.ObjectId(id);
      expect(await col('publication_history').countDocuments({ contentId: cid, action: 'published' })).toBe(1);
      expect(await col('audit_logs').countDocuments({ targetId: cid, action: 'content.published' })).toBe(1);
      // A later run finds nothing to do.
      const again = await scheduler.processDueSchedules(later());
      expect(again.processed.find((p) => p.scheduleId === s.id)).toBeUndefined();
    });

    it('skips a schedule whose approval was revoked, and records why (BR-5)', async () => {
      const { id, v } = await approvedContent();
      const s = (await schedule(id, v, future(1_000)).expect(201)).body;

      await reviewer.post(`/api/contents/${id}/versions/${v}/revoke`).set(CSRF).send({}).expect(400);
      await editor.post(`/api/contents/${id}/versions/${v}/revoke`).set(CSRF).send({ reason: 'x' }).expect(403);
      const rev = await reviewer.post(`/api/contents/${id}/versions/${v}/revoke`).set(CSRF).send({ reason: 'Legal hold' }).expect(200);
      expect(rev.body).toMatchObject({ state: 'revoked', revocation: { reason: 'Legal hold' } });

      const run = await scheduler.processDueSchedules(later());
      expect(run.processed).toContainEqual({ scheduleId: s.id, status: 'skipped', skipReason: 'approval_revoked' });
      expect((await get(id)).isLive).toBe(false);
      expect(await col('audit_logs').countDocuments({ action: 'schedule.skipped', targetId: new Types.ObjectId(s.id) })).toBe(1);
      const history = (await editor.get(`/api/contents/${id}/publication-history`)).body;
      expect(history[0]).toMatchObject({ action: 'schedule_skipped', reason: 'approval_revoked' });
      // A revoked version can be neither published nor scheduled.
      await publisher.post(`/api/contents/${id}/publish`).set(CSRF).send({ versionId: v }).expect(409);
      await schedule(id, v).expect(409);
    });

    it('skips when the version was already published manually; no duplicate publication', async () => {
      const { id, v } = await approvedContent();
      const s = (await schedule(id, v, future(1_000)).expect(201)).body;
      await publisher.post(`/api/contents/${id}/publish`).set(CSRF).send({ versionId: v }).expect(200);
      const run = await scheduler.processDueSchedules(later());
      expect(run.processed).toContainEqual({ scheduleId: s.id, status: 'skipped', skipReason: 'already_published' });
      expect(await col('publication_history').countDocuments({ contentId: new Types.ObjectId(id), action: 'published' })).toBe(1);
    });

    it('cancelled schedules never publish; cancel is permission-checked and only from pending', async () => {
      const { id, v } = await approvedContent();
      const s = (await schedule(id, v, future(1_000)).expect(201)).body;
      await reviewer.post(`/api/schedules/${s.id}/cancel`).set(CSRF).expect(403);
      const res = await publisher.post(`/api/schedules/${s.id}/cancel`).set(CSRF).expect(200);
      expect(res.body.status).toBe('cancelled');
      expect((await get(id)).status).toBe('approved');
      await publisher.post(`/api/schedules/${s.id}/cancel`).set(CSRF).expect(409);
      await scheduler.processDueSchedules(later());
      expect((await get(id)).isLive).toBe(false);
      expect(await col('audit_logs').countDocuments({ action: 'schedule.cancelled', targetId: new Types.ObjectId(s.id) })).toBe(1);
      // After cancelling, the variant can be rescheduled.
      await schedule(id, v).expect(201);
    });

    it('a failing schedule is logged without its error message and left for retry (R-1)', async () => {
      const { id, v } = await approvedContent();
      const s = (await schedule(id, v, future(1_000)).expect(201)).body;
      const fail = vi
        .spyOn(t.app.get(PublishingService), 'completeClaimedSchedule')
        .mockRejectedValueOnce(new Error('connection mongodb://admin:hunter2@db failed'));
      const logged: string[] = [];
      const logSpy = vi.spyOn(Logger.prototype, 'error').mockImplementation((...args: unknown[]) => {
        logged.push(args.map(String).join(' '));
      });
      try {
        const run = await scheduler.processDueSchedules(later());
        expect(run.processed).toContainEqual({ scheduleId: s.id, status: 'error' });
        expect(logged.join('\n')).toContain(`Schedule ${s.id} failed`);
        expect(logged.join('\n')).not.toMatch(/hunter2|admin:|mongodb:/);
      } finally {
        logSpy.mockRestore();
        fail.mockRestore();
      }
      // Nothing was published; the claim stays for the stale-claim reset to retry.
      expect((await get(id)).isLive).toBe(false);
      expect(await col('schedules').findOne({ _id: new Types.ObjectId(s.id) })).toMatchObject({ status: 'processing' });
      const retry = await scheduler.processDueSchedules(new Date(Date.now() + 10 * 60_000));
      expect(retry.processed).toContainEqual({ scheduleId: s.id, status: 'published', skipReason: null });
    });

    it('recovers a stale processing claim and still publishes once', async () => {
      const { id, v } = await approvedContent();
      const s = (await schedule(id, v, future(1_000)).expect(201)).body;
      await col('schedules').updateOne({ _id: new Types.ObjectId(s.id) }, { $set: { status: 'processing', claimedAt: new Date(Date.now() - 6 * 60_000) } });
      const run = await scheduler.processDueSchedules(later());
      expect(run.reset).toBeGreaterThanOrEqual(1);
      expect(run.processed).toContainEqual({ scheduleId: s.id, status: 'published', skipReason: null });
    });

    it('publishing one language never changes another (BR-7, LOC-4)', async () => {
      const en = await approvedContent('en', { slug: `loc-${seq + 1}` });
      const pt = (
        await editor.post(`/api/contents/${en.id}/translations`).set(CSRF).send({ language: 'pt', title: 'PT', slug: `loc-pt-${seq}`, body: 'b' }).expect(201)
      ).body;
      const ptV = (await editor.get(`/api/contents/${pt.id}/versions`)).body[0].id;
      await editor.post(`/api/contents/${pt.id}/versions/${ptV}/submit`).set(CSRF).expect(200);
      await reviewer.post(`/api/contents/${pt.id}/versions/${ptV}/approve`).set(CSRF).send({}).expect(200);

      const sEn = (await schedule(en.id, en.v, future(1_000)).expect(201)).body;
      const sPt = (await schedule(pt.id, ptV, future(1_000)).expect(201)).body;
      await reviewer.post(`/api/contents/${pt.id}/versions/${ptV}/revoke`).set(CSRF).send({ reason: 'Translation error' }).expect(200);

      const run = await scheduler.processDueSchedules(later());
      expect(run.processed).toContainEqual({ scheduleId: sEn.id, status: 'published', skipReason: null });
      expect(run.processed).toContainEqual({ scheduleId: sPt.id, status: 'skipped', skipReason: 'approval_revoked' });
      expect(await get(en.id)).toMatchObject({ isLive: true, status: 'published' });
      expect(await get(pt.id)).toMatchObject({ isLive: false, status: 'rejected' });

      // Unpublishing EN leaves PT alone; repeating it is a no-op.
      const ptBefore = await get(pt.id);
      await editor.post(`/api/contents/${en.id}/unpublish`).set(CSRF).expect(403);
      expect((await publisher.post(`/api/contents/${en.id}/unpublish`).set(CSRF).expect(200)).body).toEqual({ changed: true });
      expect((await publisher.post(`/api/contents/${en.id}/unpublish`).set(CSRF).expect(200)).body).toEqual({ changed: false });
      expect(await get(en.id)).toMatchObject({ isLive: false, publishedVersionId: null, status: 'approved' });
      const ptAfter = await get(pt.id);
      delete ptBefore.variants;
      delete ptAfter.variants;
      expect(ptAfter).toEqual(ptBefore);
      const enHistory = (await editor.get(`/api/contents/${en.id}/publication-history`)).body;
      expect(enHistory[0]).toMatchObject({ action: 'unpublished', versionNumber: 1 });
    });

    it('a live version cannot be revoked', async () => {
      const { id, v } = await approvedContent();
      await publisher.post(`/api/contents/${id}/publish`).set(CSRF).send({ versionId: v }).expect(200);
      await reviewer.post(`/api/contents/${id}/versions/${v}/revoke`).set(CSRF).send({ reason: 'x' }).expect(409);
    });
  });

  describe('lists and dashboard', () => {
    it('lists tenant schedules and history with filters and safe pagination', async () => {
      const { id, v } = await approvedContent();
      await schedule(id, v).expect(201);
      const pending = (await editor.get('/api/schedules?status=pending&limit=50').expect(200)).body;
      expect(pending.items.every((s: { status: string }) => s.status === 'pending')).toBe(true);
      expect(pending.items.some((s: { contentId: string; contentTitle: string }) => s.contentId === id && s.contentTitle)).toBe(true);
      await editor.get('/api/schedules?limit=500').expect(400);
      await editor.get('/api/schedules?status=bogus').expect(400);
      const history = (await editor.get('/api/publication-history?limit=5').expect(200)).body;
      expect(history.items.length).toBeLessThanOrEqual(5);
      expect(history.total).toBeGreaterThan(0);
    });

    it('counts drafts, pending approval, approved, scheduled and published per tenant and language', async () => {
      const before = (await globexEditor.get('/api/dashboard/stats').expect(200)).body;
      const acmeBefore = (await editor.get('/api/dashboard/stats').expect(200)).body;

      const mk = async (slug: string) =>
        (await globexEditor.post('/api/contents').set(CSRF).send({ title: slug, slug, body: 'b', contentType: 'page', category: 'c', language: 'en' }).expect(201)).body;
      const a = await mk('dash-a'); // draft
      const b = await mk('dash-b'); // in review
      const bv = (await globexEditor.get(`/api/contents/${b.id}/versions`)).body[0].id;
      await globexEditor.post(`/api/contents/${b.id}/versions/${bv}/submit`).set(CSRF).expect(200);
      expect(a.status).toBe('draft');

      const after = (await globexEditor.get('/api/dashboard/stats').expect(200)).body;
      expect(after.draft - before.draft).toBe(1);
      expect(after.in_review - before.in_review).toBe(1);
      expect(after.total - before.total).toBe(2);
      for (const key of ['approved', 'scheduled', 'published', 'rejected', 'live', 'pendingSchedules']) expect(after).toHaveProperty(key);

      const acmeAfter = (await editor.get('/api/dashboard/stats').expect(200)).body;
      expect(acmeAfter).toEqual(acmeBefore); // other tenant unaffected
      const pt = (await globexEditor.get('/api/dashboard/stats?language=pt').expect(200)).body;
      expect(pt.language).toBe('pt');
      await globexEditor.get('/api/dashboard/stats?language=xx').expect(400);

      // Acme's counts reflect earlier scheduling/publishing activity.
      expect(acmeAfter.scheduled).toBeGreaterThan(0);
      expect(acmeAfter.published).toBeGreaterThan(0);
    });
  });
});
