/** Fixed content types (our assumption A-17). */
export const CONTENT_TYPES = ['article', 'page', 'news'] as const;
export type ContentType = (typeof CONTENT_TYPES)[number];

/** Version workflow state (A-1/A-2). Publication is tracked on the content item, not here. */
export const VERSION_STATES = ['draft', 'in_review', 'approved', 'rejected', 'revoked'] as const;
export type VersionState = (typeof VERSION_STATES)[number];

/** Derived content status, one per language variant (A-1/A-2). */
export const CONTENT_STATUSES = ['draft', 'in_review', 'approved', 'rejected', 'scheduled', 'published'] as const;
export type ContentStatus = (typeof CONTENT_STATUSES)[number];

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Status of a variant, derived from its latest version (checked in this order):
 * published → scheduled → approved → in_review → rejected (rejected/revoked) → draft.
 */
export function deriveContentStatus(input: {
  latestState: VersionState;
  latestIsLive: boolean;
  latestHasPendingSchedule: boolean;
}): ContentStatus {
  if (input.latestIsLive) return 'published';
  if (input.latestState === 'approved' && input.latestHasPendingSchedule) return 'scheduled';
  if (input.latestState === 'approved') return 'approved';
  if (input.latestState === 'in_review') return 'in_review';
  if (input.latestState === 'rejected' || input.latestState === 'revoked') return 'rejected';
  return 'draft';
}
