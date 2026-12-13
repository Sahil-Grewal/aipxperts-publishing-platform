import request from 'supertest';
import { TransactionService } from '../src/database/transaction.service.js';
import { createTestApp, type TestContext } from './utils/test-app.js';

describe('Foundation (e2e)', () => {
  let t: TestContext;

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(async () => {
    await t?.close();
  });

  it('GET /api/health reports liveness without authentication', async () => {
    await request(t.app.getHttpServer()).get('/api/health').expect(200, { status: 'ok' });
  });

  it('GET /api/health/ready reports database and transaction support', async () => {
    const res = await request(t.app.getHttpServer()).get('/api/health/ready').expect(200);
    expect(res.body).toMatchObject({ status: 'ok', database: 'up', transactions: true });
  });

  it('serves the OpenAPI document', async () => {
    const res = await request(t.app.getHttpServer()).get('/api/docs-json').expect(200);
    // Every endpoint group listed in the README is documented (SUB-3).
    for (const path of [
      '/api/auth/login',
      '/api/auth/logout',
      '/api/auth/me',
      '/api/tenants',
      '/api/tenant/settings',
      '/api/roles/{role}/permissions',
      '/api/users',
      '/api/users/{id}/role',
      '/api/contents',
      '/api/contents/{id}',
      '/api/contents/{id}/translations',
      '/api/contents/{id}/versions',
      '/api/contents/{id}/versions/{versionId}/restore',
      '/api/contents/{id}/versions/{versionId}/submit',
      '/api/contents/{id}/versions/{versionId}/approve',
      '/api/contents/{id}/versions/{versionId}/reject',
      '/api/contents/{id}/versions/{versionId}/revoke',
      '/api/reviews/queue',
      '/api/contents/{id}/publish',
      '/api/contents/{id}/unpublish',
      '/api/contents/{id}/schedules',
      '/api/schedules',
      '/api/schedules/{scheduleId}/cancel',
      '/api/contents/{id}/publication-history',
      '/api/publication-history',
      '/api/dashboard/stats',
      '/api/audit-logs',
    ]) {
      expect(res.body.paths, path).toHaveProperty([path]);
    }
    expect(res.body.components.securitySchemes).toHaveProperty('csrf');
    expect(res.body.components.securitySchemes).toHaveProperty('cookie');
    const ui = await request(t.app.getHttpServer()).get('/api/docs').expect(200);
    expect(ui.text).toContain('swagger-ui');
  });

  it('TransactionService commits together and rolls back together', async () => {
    const tx = t.app.get(TransactionService);
    const state = t.connection.collection('tx_state');
    const audit = t.connection.collection('tx_audit');

    await tx.run(async (session) => {
      await state.insertOne({ key: 'committed' }, { session });
      await audit.insertOne({ action: 'committed' }, { session });
    });

    await expect(
      tx.run(async (session) => {
        await state.insertOne({ key: 'rolled-back' }, { session });
        await audit.insertOne({ action: 'rolled-back' }, { session });
        throw new Error('simulated audit failure');
      }),
    ).rejects.toThrow('simulated audit failure');

    expect(await state.countDocuments()).toBe(1);
    expect(await audit.countDocuments()).toBe(1);
  });
});
