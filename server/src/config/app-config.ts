export interface AppConfig {
  nodeEnv: string;
  port: number;
  mongodbUri: string;
  corsOrigins: string[];
  jwtSecret: string;
  /** JWT and cookie lifetime in seconds. */
  jwtExpiresInSeconds: number;
  cookieSecure: boolean;
  /** Scheduled-publishing worker interval; 0 disables the interval (A-25). */
  schedulerIntervalMs: number;
  /** Requests per minute per client IP for the whole API. */
  apiRateLimit: number;
  /** Login attempts per minute per client IP + email. */
  loginRateLimit: number;
  /** Express `trust proxy` value (e.g. `loopback` behind the Next.js proxy); false by default. */
  trustProxy: boolean | string;
}

const DURATION_PATTERN = /^(\d+)([smhd])?$/;
const UNIT_SECONDS: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400 };

/** Parses `3600`, `30m`, `1h`, `7d` into seconds. */
export function parseDurationSeconds(value: string): number {
  const match = DURATION_PATTERN.exec(value.trim());
  if (!match) {
    throw new Error(`Invalid duration "${value}" (use e.g. 3600, 30m, 1h, 7d).`);
  }
  const seconds = Number(match[1]) * UNIT_SECONDS[match[2] ?? 's'];
  if (seconds <= 0) throw new Error('Duration must be positive.');
  return seconds;
}

/**
 * Reads and validates environment configuration.
 * Fails fast when a required variable is missing or unsafe.
 * Only variables the code actually reads belong here and in `.env.example`.
 */
export function loadAppConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = env.NODE_ENV ?? 'development';

  const mongodbUri = env.MONGODB_URI?.trim();
  if (!mongodbUri) {
    throw new Error('MONGODB_URI is required (must point to a MongoDB replica set).');
  }

  const port = Number(env.PORT ?? 4000);
  if (!Number.isInteger(port) || port <= 0) {
    throw new Error('PORT must be a positive integer.');
  }

  const corsOrigins = (env.CORS_ORIGIN ?? 'http://localhost:3000')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (corsOrigins.some((o) => o === '*')) {
    throw new Error('CORS_ORIGIN must list explicit origins; "*" is not allowed with credentialed cookies.');
  }

  const jwtSecret = env.JWT_SECRET ?? '';
  if (jwtSecret.length < 32) {
    throw new Error('JWT_SECRET is required and must be at least 32 characters.');
  }

  const jwtExpiresInSeconds = parseDurationSeconds(env.JWT_EXPIRES_IN ?? '1h');

  const cookieSecure = (env.COOKIE_SECURE ?? 'false').toLowerCase() === 'true';
  if (nodeEnv === 'production' && !cookieSecure) {
    throw new Error('COOKIE_SECURE must be true in production.');
  }

  const schedulerIntervalMs = nonNegativeInt(env.SCHEDULER_INTERVAL_MS ?? '30000', 'SCHEDULER_INTERVAL_MS');
  const apiRateLimit = positiveInt(env.API_RATE_LIMIT ?? '300', 'API_RATE_LIMIT');
  const loginRateLimit = positiveInt(env.LOGIN_RATE_LIMIT ?? '5', 'LOGIN_RATE_LIMIT');
  const rawTrust = (env.TRUST_PROXY ?? 'false').trim();
  const trustProxy = rawTrust === 'false' || rawTrust === '' ? false : rawTrust === 'true' ? true : rawTrust;

  return {
    nodeEnv,
    port,
    mongodbUri,
    corsOrigins,
    jwtSecret,
    jwtExpiresInSeconds,
    cookieSecure,
    schedulerIntervalMs,
    apiRateLimit,
    loginRateLimit,
    trustProxy,
  };
}

function nonNegativeInt(value: string, name: string): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0) throw new Error(`${name} must be a non-negative integer.`);
  return n;
}

function positiveInt(value: string, name: string): number {
  const n = nonNegativeInt(value, name);
  if (n === 0) throw new Error(`${name} must be a positive integer.`);
  return n;
}
