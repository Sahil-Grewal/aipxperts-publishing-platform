import { ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ThrottlerGuard, type ThrottlerModuleOptions } from '@nestjs/throttler';
import type { Request } from 'express';
import type { AppConfig } from '../../config/app-config.js';

export const AUTH_THROTTLE_KEY = 'authThrottle';
/** Marks an endpoint (login) for the strict per IP + email limit. */
export const AuthRateLimited = () => SetMetadata(AUTH_THROTTLE_KEY, true);

const reflector = new Reflector();
const isAuthRoute = (ctx: ExecutionContext) =>
  !!reflector.getAllAndOverride<boolean>(AUTH_THROTTLE_KEY, [ctx.getHandler(), ctx.getClass()]);

/**
 * Two in-memory throttlers (single API process; see README limitations):
 * - `api`: every request, per client IP;
 * - `auth`: login only, per client IP + submitted email (brute-force guard
 *   that still works when many users share one proxy IP).
 */
export function throttlerOptions(config: AppConfig): ThrottlerModuleOptions {
  return {
    throttlers: [
      { name: 'api', ttl: 60_000, limit: config.apiRateLimit },
      {
        name: 'auth',
        ttl: 60_000,
        limit: config.loginRateLimit,
        skipIf: (ctx) => !isAuthRoute(ctx),
        getTracker: (req: Record<string, unknown>) => {
          const r = req as unknown as Request;
          const email = typeof r.body?.email === 'string' ? r.body.email.trim().toLowerCase().slice(0, 254) : '';
          return `${r.ip ?? 'unknown'}|${email}`;
        },
      },
    ],
    errorMessage: 'Too many requests, please try again later',
  };
}

@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {}
