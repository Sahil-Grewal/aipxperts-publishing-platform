import { redactSecrets, safeErrorSummary } from './safe-error.js';

describe('safeErrorSummary', () => {
  it('never includes the error message, only class, code and frames', () => {
    const error = Object.assign(new Error('db password is hunter2 at /srv/secret.js'), { code: 'E_CONN' });
    const summary = safeErrorSummary(error);
    expect(summary).not.toMatch(/hunter2|secret\.js|password/);
    expect(summary).toMatch(/^Error code=E_CONN/);
    expect(summary).toMatch(/\n {4}at /);
  });

  it('drops codes that could carry data and handles non-Error values', () => {
    const error = Object.assign(new TypeError('x'), { code: 'user=admin pass=secret' });
    expect(safeErrorSummary(error)).toMatch(/^TypeError\n/);
    expect(safeErrorSummary('token=abc')).toBe('Non-Error value thrown (string)');
  });
});

describe('redactSecrets', () => {
  it('removes credentials from MongoDB connection strings', () => {
    expect(redactSecrets('failed: mongodb+srv://app:S3cret@cluster0/db')).toBe('failed: mongodb+srv://***@cluster0/db');
  });
});
