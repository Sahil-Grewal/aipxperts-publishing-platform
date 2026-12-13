import { deriveContentStatus } from './content.constants.js';

describe('deriveContentStatus', () => {
  const base = { latestIsLive: false, latestHasPendingSchedule: false };

  it('reports published only when the latest version is the live one', () => {
    expect(deriveContentStatus({ ...base, latestState: 'approved', latestIsLive: true })).toBe('published');
  });

  it('reports a new draft on live content as draft (live stays separately visible)', () => {
    expect(deriveContentStatus({ ...base, latestState: 'draft' })).toBe('draft');
  });

  it('maps workflow states', () => {
    expect(deriveContentStatus({ ...base, latestState: 'in_review' })).toBe('in_review');
    expect(deriveContentStatus({ ...base, latestState: 'approved' })).toBe('approved');
    expect(deriveContentStatus({ ...base, latestState: 'approved', latestHasPendingSchedule: true })).toBe('scheduled');
    expect(deriveContentStatus({ ...base, latestState: 'rejected' })).toBe('rejected');
    expect(deriveContentStatus({ ...base, latestState: 'revoked' })).toBe('rejected');
  });
});
