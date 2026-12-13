import { Logger } from '@nestjs/common';
import request from 'supertest';
import { ContentService } from '../src/content/content.service.js';
import { ALLOWED_ORIGIN, CSRF, createTestApp, TEST_PASSWORD, type TestContext } from './utils/test-app.js';

describe('Security hardening (e2e)', () => {
  let t: TestContext;
  const http = () => request(t.app.getHttpServer());

  beforeAll(async () => {
    // Small limits so the protections are observable.
    t = await createTestApp({ LOGIN_RATE_LIMIT: '3', API_RATE_LIMIT: '120' });
  });
  afterAll(async () => {
    await t?.close();
  });

  it('sends helmet security headers and hides the framework', async () => {
    const res = await http().get('/api/health').expect(200);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    // Local HTTP config (COOKIE_SECURE=false): no HSTS / upgrade-insecure-requests.
    expect(res.headers['strict-transport-security']).toBeUndefined();
    expect(res.headers['content-security-policy']).not.toContain('upgrade-insecure-requests');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('allows CORS only for configured origins, with credentials', async () => {
    const ok = await http().options('/api/contents').set('Origin', ALLOWED_ORIGIN).set('Access-Control-Request-Method', 'POST');
    expect(ok.headers['access-control-allow-origin']).toBe(ALLOWED_ORIGIN);
    expect(ok.headers['access-control-allow-credentials']).toBe('true');
    const bad = await http().options('/api/contents').set('Origin', 'https://evil.example').set('Access-Control-Request-Method', 'POST');
    expect(bad.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('rejects state-changing requests without the CSRF header or from a foreign origin', async () => {
    await http().post('/api/auth/login').send({ email: 'admin@acme.test', password: TEST_PASSWORD }).expect(403);
    await http().post('/api/auth/login').set(CSRF).set('Origin', 'https://evil.example').send({ email: 'admin@acme.test', password: TEST_PASSWORD }).expect(403);
  });

  it('rate-limits login per IP + email and returns 429, without blocking other accounts', async () => {
    const attempt = (email: string, password = 'wrong-password') => http().post('/api/auth/login').set(CSRF).send({ email, password });
    for (let i = 0; i < 3; i++) await attempt('reviewer@globex.test').expect(401);
    const limited = await attempt('reviewer@globex.test').expect(429);
    expect(limited.body.message).toMatch(/too many requests/i);
    // Even the right password is refused while limited.
    await attempt('reviewer@globex.test', TEST_PASSWORD).expect(429);
    // A different account from the same IP is unaffected.
    await attempt('publisher@globex.test', TEST_PASSWORD).expect(200);
  });

  it('rejects unexpected fields, malformed JSON, oversized bodies, bad ids and unsafe pagination', async () => {
    const editor = await t.login('editor@acme.test');
    const body = { title: 'T', slug: 'sec-t', body: 'b', contentType: 'page', category: 'c', language: 'en' };
    const extra = await editor.post('/api/contents').set(CSRF).send({ ...body, createdBy: '507f1f77bcf86cd799439011' }).expect(400);
    expect(JSON.stringify(extra.body)).toMatch(/createdBy should not exist/);
    await editor.post('/api/contents').set(CSRF).send({ ...body, status: 'published' }).expect(400);

    const malformed = await editor.post('/api/contents').set(CSRF).set('Content-Type', 'application/json').send('{"title": ').expect(400);
    expect(JSON.stringify(malformed.body)).not.toMatch(/at |node_modules|SyntaxError/);

    await editor.post('/api/contents').set(CSRF).send({ ...body, body: 'x'.repeat(300 * 1024) }).expect(413);
    await editor.get('/api/contents/not-an-id').expect(400);
    await editor.get('/api/contents?limit=1000').expect(400);
    await editor.get('/api/contents?page=0').expect(400);
    await editor.get('/api/contents?sortBy=passwordHash').expect(400);
  });

  it('never leaks internal error details in the response or the server log (R-1)', async () => {
    const editor = await t.login('editor@acme.test');
    const spy = vi.spyOn(t.app.get(ContentService), 'list').mockRejectedValueOnce(new Error('db password is hunter2 at /srv/secret.js'));
    const logged: string[] = [];
    const logSpy = vi.spyOn(Logger.prototype, 'error').mockImplementation((...args: unknown[]) => {
      logged.push(args.map(String).join(' '));
    });
    try {
      const res = await editor.get('/api/contents?search=topsecret').expect(500);
      expect(res.body).toEqual({ statusCode: 500, message: 'Internal server error', errorId: expect.stringMatching(/^[0-9a-f-]{36}$/) });
      const log = logged.join('\n');
      expect(log).toContain(res.body.errorId); // correlatable
      expect(log).toContain('GET /api/contents');
      expect(log).not.toMatch(/hunter2|secret\.js|password|topsecret/);
    } finally {
      logSpy.mockRestore();
      spy.mockRestore();
    }
  });

  it('requires authentication on every protected route and rejects tampered cookies', async () => {
    const routes: [string, string][] = [
      ['get', '/api/contents'],
      ['get', '/api/dashboard/stats'],
      ['get', '/api/schedules'],
      ['get', '/api/publication-history'],
      ['get', '/api/reviews/queue'],
      ['get', '/api/users'],
      ['get', '/api/audit-logs'],
      ['post', '/api/schedules/507f1f77bcf86cd799439011/cancel'],
    ];
    for (const [method, path] of routes) {
      const req = method === 'get' ? http().get(path) : http().post(path).set(CSRF);
      await req.expect(401);
      const tampered = method === 'get' ? http().get(path) : http().post(path).set(CSRF);
      await tampered.set('Cookie', 'access_token=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.forged').expect(401);
    }
  });

  it('never returns password hashes', async () => {
    const admin = await t.login('admin@acme.test');
    const users = await admin.get('/api/users').expect(200);
    expect(JSON.stringify(users.body)).not.toMatch(/passwordHash|\$2[aby]\$/);
    const me = await admin.get('/api/auth/me').expect(200);
    expect(JSON.stringify(me.body)).not.toMatch(/passwordHash|tokenVersion/);
  });

  it('rate-limits the API per client IP (429 after the configured limit)', async () => {
    let limited = 0;
    for (let i = 0; i < 130; i++) {
      const res = await http().get('/api/health');
      if (res.status === 429) limited++;
    }
    expect(limited).toBeGreaterThan(0);
  });
});
