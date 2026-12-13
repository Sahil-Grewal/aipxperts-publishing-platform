import { loadAppConfig, parseDurationSeconds } from './app-config.js';

const base = {
  MONGODB_URI: 'mongodb://127.0.0.1:27017/test?replicaSet=rs0',
  JWT_SECRET: 'x'.repeat(32),
};

describe('loadAppConfig', () => {
  it('requires MONGODB_URI', () => {
    expect(() => loadAppConfig({ JWT_SECRET: base.JWT_SECRET })).toThrow(/MONGODB_URI/);
  });

  it('requires a JWT_SECRET of at least 32 characters', () => {
    expect(() => loadAppConfig({ MONGODB_URI: base.MONGODB_URI })).toThrow(/JWT_SECRET/);
    expect(() => loadAppConfig({ ...base, JWT_SECRET: 'short' })).toThrow(/JWT_SECRET/);
  });

  it('applies defaults and parses CORS_ORIGIN as a list', () => {
    const config = loadAppConfig({
      ...base,
      CORS_ORIGIN: 'http://localhost:3000, http://127.0.0.1:3000',
    });
    expect(config.port).toBe(4000);
    expect(config.jwtExpiresInSeconds).toBe(3600);
    expect(config.cookieSecure).toBe(false);
    expect(config.corsOrigins).toEqual(['http://localhost:3000', 'http://127.0.0.1:3000']);
  });

  it('rejects an invalid PORT', () => {
    expect(() => loadAppConfig({ ...base, PORT: 'abc' })).toThrow(/PORT/);
  });

  it('requires secure cookies in production', () => {
    expect(() => loadAppConfig({ ...base, NODE_ENV: 'production' })).toThrow(/COOKIE_SECURE/);
    expect(loadAppConfig({ ...base, NODE_ENV: 'production', COOKIE_SECURE: 'true' }).cookieSecure).toBe(true);
  });
});

describe('parseDurationSeconds', () => {
  it.each([
    ['3600', 3600],
    ['30m', 1800],
    ['1h', 3600],
    ['7d', 604800],
  ])('parses %s', (input, expected) => {
    expect(parseDurationSeconds(input)).toBe(expected);
  });

  it('rejects invalid input', () => {
    expect(() => parseDurationSeconds('1 hour')).toThrow();
    expect(() => parseDurationSeconds('0')).toThrow();
  });
});
