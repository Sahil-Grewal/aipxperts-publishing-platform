import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { CONTENT_TYPES, VERSION_STATES, type ContentType, type VersionState } from '../content.constants.js';

@Schema({ _id: false })
export class VersionSnapshot {
  @Prop({ type: String, required: true }) title: string;
  @Prop({ type: String, required: true }) slug: string;
  @Prop({ type: String, required: true }) body: string;
  @Prop({ type: String, required: true, enum: CONTENT_TYPES }) contentType: ContentType;
  @Prop({ type: String, required: true }) category: string;
}
const VersionSnapshotSchema = SchemaFactory.createForClass(VersionSnapshot);

@Schema({ _id: false })
export class VersionReview {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true }) reviewerId: Types.ObjectId;
  @Prop({ type: String, required: true, enum: ['approved', 'rejected'] }) decision: 'approved' | 'rejected';
  /** Approval comment or (required) rejection reason (PDF APR-2/APR-3). */
  @Prop({ type: String, default: null }) comment: string | null;
  @Prop({ type: Date, required: true }) decidedAt: Date;
}
const VersionReviewSchema = SchemaFactory.createForClass(VersionReview);

/**
 * Immutable content version (PDF VER-1/VER-2). The snapshot, number, author and
 * origin can never change; only the workflow fields (state, submission, review)
 * advance, through conditional updates on the expected current state.
 */
@Schema({ collection: 'content_versions', timestamps: { createdAt: true, updatedAt: false } })
export class ContentVersion {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, immutable: true })
  tenantId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Content', required: true, immutable: true })
  contentId: Types.ObjectId;

  @Prop({ type: String, required: true, immutable: true })
  language: string;

  @Prop({ type: Number, required: true, immutable: true })
  versionNumber: number;

  @Prop({ type: VersionSnapshotSchema, required: true, immutable: true })
  snapshot: VersionSnapshot;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, immutable: true })
  authorId: Types.ObjectId;

  @Prop({ type: Number, default: null, immutable: true })
  restoredFromVersionNumber: number | null;

  @Prop({ type: String, required: true, enum: VERSION_STATES, default: 'draft' })
  state: VersionState;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  submittedBy: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  submittedAt: Date | null;

  /** A-6: revocation of an approval (reason required). */
  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  revokedBy: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  revokedAt: Date | null;

  @Prop({ type: String, default: null })
  revokeReason: string | null;

  @Prop({ type: VersionReviewSchema, default: null })
  review: VersionReview | null;

  createdAt: Date;
}

export type ContentVersionDocument = HydratedDocument<ContentVersion>;
export const ContentVersionSchema = SchemaFactory.createForClass(ContentVersion);
ContentVersionSchema.index({ contentId: 1, versionNumber: 1 }, { unique: true });
ContentVersionSchema.index({ tenantId: 1, state: 1, submittedAt: 1 });

// Immutable fields can never be updated, including via dotted paths such as
// `snapshot.title`, which Mongoose's `immutable` option alone does not block.
const IMMUTABLE_PATHS = ['tenantId', 'contentId', 'language', 'versionNumber', 'snapshot', 'authorId', 'restoredFromVersionNumber'];
const touchesImmutable = (update: Record<string, unknown> | null | undefined): boolean =>
  !!update &&
  Object.entries(update).some(([key, value]) =>
    key.startsWith('$')
      ? touchesImmutable(value as Record<string, unknown>)
      : IMMUTABLE_PATHS.some((p) => key === p || key.startsWith(`${p}.`)),
  );
for (const op of ['updateOne', 'updateMany', 'findOneAndUpdate'] as const) {
  ContentVersionSchema.pre(op, function () {
    if (touchesImmutable(this.getUpdate() as Record<string, unknown>)) {
      throw new Error('Content versions are immutable: snapshot, number, author and origin cannot change');
    }
  });
}

// Versions are never deleted or replaced (PDF VER-4).
const blocked = function () {
  throw new Error('Content versions are immutable and cannot be deleted or replaced');
};
for (const op of ['deleteOne', 'deleteMany', 'findOneAndDelete', 'replaceOne', 'findOneAndReplace'] as const) {
  ContentVersionSchema.pre(op, blocked);
}
