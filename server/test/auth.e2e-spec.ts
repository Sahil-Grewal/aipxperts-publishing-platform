import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { ALLOWED_ORIGIN, CSRF, TEST_PASSWORD, createTestApp, type TestContext } from './utils/test-app.js';

describe('Authentication (e2e)', () => {
  let t: TestContext;
  const server = () => t.app.getHttpServer();

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(async () => {
    await t?.close();
  });

  describe('login', () => {
    it('sets an httpOnly, SameSite=Lax cookie scoped to /api and never returns the token in the body', async () => {
      const res = await request(server())
        .post('/api/auth/login')
        .set(CSRF)
        .send({ email: 'EDITOR@acme.test', password: TEST_PASSWORD })
        .expect(200);

      const cookie = ([] as string[]).concat(res.headers['set-cookie'] ?? []).find((c) => c.startsWith('access_token='));
      expect(cookie).toBeDefined();
      expect(cookie).toMatch(/HttpOnly/);
      expect(cookie).toMatch(/SameSite=Lax/);
      expect(cookie).toMatch(/Path=\/api/);
      expect(cookie).not.toMatch(/Secure/); // COOKIE_SECURE=false in tests (local http)

      const token = cookie!.split(';')[0].split('=')[1];
      expect(JSON.stringify(res.body)).not.toContain(token);
      expect(res.body.user).toMatchObject({ email: 'editor@acme.test', role: 'editor', isSuperAdmin: false });
      expect(res.body.user).not.toHaveProperty('passwordHash');
      expect(res.body.tenant).toMatchObject({ slug: 'acme' });
      expect(res.body.permissions).toContain('content.create');
    });

    it('rejects a wrong password with 401 and sets no cookie', async () => {
      const res = await request(server())
        .post('/api/auth/login')
        .set(CSRF)
        .send({ email: 'editor@acme.test', password: 'wrong-password' })
        .expect(401);
      expect(res.headers['set-cookie']).toBeUndefined();
      expect(res.body.message).toBe('Invalid email or password');
    });

    it('rejects an unknown email with the same 401 message', async () => {
      const res = await request(server())
        .post('/api/auth/login')
        .set(CSRF)
        .send({ email: 'nobody@acme.test', password: TEST_PASSWORD })
        .expect(401);
      expect(res.body.message).toBe('Invalid email or password');
    });

    it('validates the login body', async () => {
      await request(server()).post('/api/auth/login').set(CSRF).send({ email: 'not-an-email' }).expect(400);
    });
  });

  describe('session and tokens', () => {
    it('GET /api/auth/me returns the session for a valid cookie', async () => {
      const agent = await t.login('reviewer@globex.test');
      const res = await agent.get('/api/auth/me').expect(200);
      expect(res.body.user).toMatchObject({ email: 'reviewer@globex.test', role: 'reviewer' });
      expect(res.body.tenant.slug).toBe('globex');
      expect(res.body.permissions).toContain('review.decide');
    });

    it('returns 401 without a cookie', async () => {
      await request(server()).get('/api/auth/me').expect(401);
    });

    it('returns 401 for a malformed or tampered token', async () => {
      await request(server()).get('/api/auth/me').set('Cookie', 'access_token=not-a-jwt').expect(401);

      const agent = await t.login('editor@acme.test');
      const login = await request(server()).post('/api/auth/login').set(CSRF).send({ email: 'editor@acme.test', password: TEST_PASSWORD });
      const token = String(login.headers['set-cookie']).split(';')[0].split('=')[1];
      const tampered = token.slice(0, -2) + (token.endsWith('aa') ? 'bb' : 'aa');
      await request(server()).get('/api/auth/me').set('Cookie', `access_token=${tampered}`).expect(401);
      await agent.get('/api/auth/me').expect(200);
    });

    it('returns 401 for a token signed with another secret', async () => {
      const foreign = new JwtService({ secret: 'some-other-secret-that-is-at-least-32-chars' });
      const user = await t.connection.collection('users').findOne({ email: 'editor@acme.test' });
      const token = await foreign.signAsync({ sub: String(user!._id), tv: 0 });
      await request(server()).get('/api/auth/me').set('Cookie', `access_token=${token}`).expect(401);
    });

    it('returns 401 "Session expired" for an expired token', async () => {
      const jwt = t.app.get(JwtService);
      const user = await t.connection.collection('users').findOne({ email: 'editor@acme.test' });
      const expired = await jwt.signAsync({ sub: String(user!._id), tv: user!.tokenVersion }, { expiresIn: -10 });
      const res = await request(server()).get('/api/auth/me').set('Cookie', `access_token=${expired}`).expect(401);
      expect(res.body.message).toBe('Session expired');
    });
  });

  describe('logout', () => {
    it('clears the cookie and invalidates the token server-side', async () => {
      const login = await request(server())
        .post('/api/auth/login')
        .set(CSRF)
        .send({ email: 'publisher@acme.test', password: TEST_PASSWORD })
        .expect(200);
      const cookie = String(login.headers['set-cookie']).split(';')[0];

      await request(server()).get('/api/auth/me').set('Cookie', cookie).expect(200);

      const out = await request(server()).post('/api/auth/logout').set(CSRF).set('Cookie', cookie).expect(204);
      expect(String(out.headers['set-cookie'])).toMatch(/access_token=;/);

      // A copy of the old token is rejected after logout (tokenVersion bumped).
      await request(server()).get('/api/auth/me').set('Cookie', cookie).expect(401);

      // Logging in again works.
      await t.login('publisher@acme.test');
    });

    it('is safe to call without a session', async () => {
      await request(server()).post('/api/auth/logout').set(CSRF).expect(204);
    });
  });

  describe('CSRF protection', () => {
    it('rejects unsafe requests without the CSRF header', async () => {
      await request(server())
        .post('/api/auth/login')
        .send({ email: 'editor@acme.test', password: TEST_PASSWORD })
        .expect(403);
    });

    it('rejects unsafe requests from a foreign Origin', async () => {
      await request(server())
        .post('/api/auth/login')
        .set(CSRF)
        .set('Origin', 'https://evil.example')
        .send({ email: 'editor@acme.test', password: TEST_PASSWORD })
        .expect(403);
    });

    it('accepts the allowlisted Origin', async () => {
      await request(server())
        .post('/api/auth/login')
        .set(CSRF)
        .set('Origin', ALLOWED_ORIGIN)
        .send({ email: 'editor@acme.test', password: TEST_PASSWORD })
        .expect(200);
    });
  });
});
