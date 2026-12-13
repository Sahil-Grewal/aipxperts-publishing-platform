import type { NextFunction, Request, Response } from 'express';

export const CSRF_HEADER = 'x-csrf-protection';
const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * CSRF defence for cookie auth (architecture §4.1): unsafe methods must carry
 * `X-CSRF-Protection: 1` (cross-origin pages cannot set it without a CORS
 * preflight) and, when an Origin header is present, it must be allowlisted.
 */
export function csrfMiddleware(allowedOrigins: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!UNSAFE.has(req.method)) return next();
    const origin = req.headers.origin;
    if (req.headers[CSRF_HEADER] !== '1' || (origin && !allowedOrigins.includes(origin))) {
      res.status(403).json({ statusCode: 403, message: 'CSRF check failed', error: 'Forbidden' });
      return;
    }
    next();
  };
}
