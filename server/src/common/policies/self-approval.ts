/**
 * Self-approval rule (PDF APR-5 / BR-4: blocked by default; our assumption A-5
 * for the details). When `allowSelfApproval` is false, the version's author or
 * submitter may not approve or reject it. Applies to every user, Super Admin included.
 */
export function isSelfApprovalBlocked(params: {
  allowSelfApproval: boolean;
  actorId: string;
  authorId: string;
  submittedById?: string | null;
}): boolean {
  if (params.allowSelfApproval) return false;
  return params.actorId === params.authorId || params.actorId === params.submittedById;
}
