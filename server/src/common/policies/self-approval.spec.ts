import { isSelfApprovalBlocked } from './self-approval.js';

describe('isSelfApprovalBlocked', () => {
  it('blocks the author by default', () => {
    expect(isSelfApprovalBlocked({ allowSelfApproval: false, actorId: 'a', authorId: 'a', submittedById: 'b' })).toBe(true);
  });

  it('blocks the submitter by default', () => {
    expect(isSelfApprovalBlocked({ allowSelfApproval: false, actorId: 'b', authorId: 'a', submittedById: 'b' })).toBe(true);
  });

  it('allows a different reviewer', () => {
    expect(isSelfApprovalBlocked({ allowSelfApproval: false, actorId: 'c', authorId: 'a', submittedById: 'b' })).toBe(false);
  });

  it('allows self-approval only when the tenant explicitly enables it', () => {
    expect(isSelfApprovalBlocked({ allowSelfApproval: true, actorId: 'a', authorId: 'a', submittedById: 'a' })).toBe(false);
  });
});
