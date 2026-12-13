import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export const PUBLICATION_ACTIONS = ['published', 'unpublished', 'scheduled', 'schedule_cancelled', 'schedule_skipped'] as const;
export type PublicationAction = (typeof PUBLICATION_ACTIONS)[number];

/** Append-only publication history (PDF PUB-4). */
@Schema({ collection: 'publication_history', timestamps: { createdAt: true, updatedAt: false } })
export class PublicationHistory {
  @Prop({ type: Types.ObjectId, required: true }) tenantId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true }) contentId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true }) versionId: Types.ObjectId;
  @Prop({ type: Number, required: true }) versionNumber: number;
  @Prop({ type: String, required: true }) language: string;
  @Prop({ type: String, required: true, enum: PUBLICATION_ACTIONS }) action: PublicationAction;
  @Prop({ type: String, required: true, enum: ['manual', 'scheduler'] }) source: 'manual' | 'scheduler';
  @Prop({ type: Types.ObjectId, ref: 'User', default: null }) actorId: Types.ObjectId | null;
  @Prop({ type: Types.ObjectId, default: null }) scheduleId: Types.ObjectId | null;
  @Prop({ type: String, default: null }) reason: string | null;
  createdAt: Date;
}

export type PublicationHistoryDocument = HydratedDocument<PublicationHistory>;
export const PublicationHistorySchema = SchemaFactory.createForClass(PublicationHistory);
PublicationHistorySchema.index({ tenantId: 1, contentId: 1, createdAt: -1 });
PublicationHistorySchema.index({ tenantId: 1, createdAt: -1 });
// Tenant-wide history list, optionally per language.
PublicationHistorySchema.index({ tenantId: 1, language: 1, createdAt: -1 });
