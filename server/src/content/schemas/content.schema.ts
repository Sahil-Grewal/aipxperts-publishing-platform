import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { PLATFORM_LANGUAGES } from '../../common/constants/languages.js';
import { CONTENT_STATUSES, CONTENT_TYPES, type ContentStatus, type ContentType } from '../content.constants.js';

/**
 * One language variant of a content item (PDF CNT-2, LOC-1; our assumption A-13).
 * The working-copy fields mirror the latest version; the live content is always
 * read from the version referenced by publishedVersionId (BR-3).
 */
@Schema({ collection: 'contents', timestamps: true })
export class Content {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, immutable: true })
  tenantId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, immutable: true })
  translationGroupId: Types.ObjectId;

  @Prop({ type: String, required: true, enum: PLATFORM_LANGUAGES, immutable: true })
  language: string;

  @Prop({ type: String, required: true })
  title: string;

  @Prop({ type: String, required: true })
  slug: string;

  @Prop({ type: String, required: true })
  body: string;

  @Prop({ type: String, required: true, enum: CONTENT_TYPES })
  contentType: ContentType;

  @Prop({ type: String, required: true })
  category: string;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, immutable: true })
  createdBy: Types.ObjectId;

  @Prop({ type: String, required: true, enum: CONTENT_STATUSES, default: 'draft' })
  status: ContentStatus;

  @Prop({ type: Number, required: true, default: 0 })
  latestVersionNumber: number;

  @Prop({ type: Types.ObjectId, default: null })
  latestVersionId: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, default: null })
  publishedVersionId: Types.ObjectId | null;

  @Prop({ type: Number, default: null })
  publishedVersionNumber: number | null;

  @Prop({ type: Date, default: null })
  publishedAt: Date | null;

  @Prop({ type: Date, default: null })
  deletedAt: Date | null;

  @Prop({ type: Types.ObjectId, default: null })
  deletedBy: Types.ObjectId | null;

  createdAt: Date;
  updatedAt: Date;
}

export type ContentDocument = HydratedDocument<Content>;
export const ContentSchema = SchemaFactory.createForClass(Content);

// PDF CNT-4: unique slug per tenant + language among non-deleted items (A-14).
ContentSchema.index(
  { tenantId: 1, language: 1, slug: 1 },
  { unique: true, partialFilterExpression: { deletedAt: null }, name: 'uniq_slug_per_tenant_language' },
);
// One variant per language per translation group.
ContentSchema.index(
  { tenantId: 1, translationGroupId: 1, language: 1 },
  { unique: true, partialFilterExpression: { deletedAt: null }, name: 'uniq_language_per_group' },
);
ContentSchema.index({ tenantId: 1, status: 1, language: 1, updatedAt: -1 });
