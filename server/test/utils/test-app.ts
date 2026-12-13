import { INestApplication } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import type { Connection } from 'mongoose';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { loadAppConfig } from '../../src/config/app-config.js';
import { seedDevelopmentData, type SeedResult } from '../../src/seed/seed-data.js';

export const TEST_PASSWORD = 'Test-Only-Passw0rd';
export const CSRF = { 'X-CSRF-Protection': '1' } as const;
export const ALLOWED_ORIGIN = 'http://localhost:3000';

export interface TestContext {
  app: INestApplication<App>;
  connection: Connection;
  seed: SeedResult;
  /** Logs in and returns a supertest agent carrying the httpOnly auth cookie. */
  login(email: string, password?: string): Promise<ReturnType<typeof request.agent>>;
  close(): Promise<void>;
}

/**
 * Boots the real AppModule against a single-node in-memory replica set (so
 * transactions run for real) and seeds the two development tenants.
 */
export async function createTestApp(envOverrides: Record<string, string> = {}): Promise<TestContext> {
  const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  process.env.MONGODB_URI = replSet.getUri('publishing-test');
  process.env.JWT_SECRET = 'test-only-jwt-secret-that-is-long-enough-0123456789';
  process.env.JWT_EXPIRES_IN = '1h';
  process.env.CORS_ORIGIN = ALLOWED_ORIGIN;
  process.env.COOKIE_SECURE = 'false';
  // Tests drive the worker via processDueSchedules(); generous limits except in the rate-limit suite.
  process.env.SCHEDULER_INTERVAL_MS = '0';
  process.env.API_RATE_LIMIT = '100000';
  process.env.LOGIN_RATE_LIMIT = '1000';
  process.env.TRUST_PROXY = 'false';
  Object.assign(process.env, envOverrides);

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication<INestApplication<App>>();
  configureApp(app, loadAppConfig());
  await app.init();

  const connection = app.get<Connection>(getConnectionToken());
  const seed = await seedDevelopmentData(connection, TEST_PASSWORD);

  return {
    app,
    connection,
    seed,
    async login(email, password = TEST_PASSWORD) {
      const agent = request.agent(app.getHttpServer());
      await agent.post('/api/auth/login').set(CSRF).send({ email, password }).expect(200);
      return agent;
    },
    async close() {
      await app.close();
      await replSet.stop();
    },
  };
}
