import type { CookieOptions, Response } from 'express';
import type { AppConfig } from '../config/app-config.js';

export const AUTH_COOKIE = 'access_token';

/** httpOnly, SameSite=Lax, Path=/api; Secure via COOKIE_SECURE (architecture §4.1). */
export function authCookieOptions(config: AppConfig): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    path: '/api',
  };
}

export function setAuthCookie(res: Response, token: string, config: AppConfig): void {
  res.cookie(AUTH_COOKIE, token, { ...authCookieOptions(config), maxAge: config.jwtExpiresInSeconds * 1000 });
}

export function clearAuthCookie(res: Response, config: AppConfig): void {
  res.clearCookie(AUTH_COOKIE, authCookieOptions(config));
}
