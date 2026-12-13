import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export const SCHEDULE_STATUSES = ['pending', 'processing', 'published', 'skipped', 'cancelled'] as const;
export type ScheduleStatus = (typeof SCHEDULE_STATUSES)[number];
export const OPEN_SCHEDULE_STATUSES: ScheduleStatus[] = ['pending', 'processing'];

/**
 * A request to publish one exact approved version of one language variant at
 * a future time (PDF PUB-1). The worker revalidates before publishing (PUB-3).
 */
@Schema({ collection: 'schedules', timestamps: true })
export class Schedule {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, immutable: true }) tenantId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'Content', required: true, immutable: true }) contentId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'ContentVersion', required: true, immutable: true }) versionId: Types.ObjectId;
  @Prop({ type: Number, required: true, immutable: true }) versionNumber: number;
  @Prop({ type: String, required: true, immutable: true }) language: string;
  /** Stored in UTC (A-23). */
  @Prop({ type: Date, required: true, immutable: true }) scheduledAt: Date;
  @Prop({ type: String, required: true, enum: SCHEDULE_STATUSES, default: 'pending' }) status: ScheduleStatus;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, immutable: true }) createdBy: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'User', default: null }) cancelledBy: Types.ObjectId | null;
  @Prop({ type: Date, default: null }) cancelledAt: Date | null;
  /** Claim token for the worker (A-25). */
  @Prop({ type: Date, default: null }) claimedAt: Date | null;
  @Prop({ type: Date, default: null }) processedAt: Date | null;
  @Prop({ type: String, default: null }) skipReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export type ScheduleDocument = HydratedDocument<Schedule>;
export const ScheduleSchema = SchemaFactory.createForClass(Schedule);
// Worker scan for due schedules.
ScheduleSchema.index({ status: 1, scheduledAt: 1 });
// Tenant-wide lists.
ScheduleSchema.index({ tenantId: 1, status: 1, scheduledAt: 1 });
// Per-variant lists.
ScheduleSchema.index({ tenantId: 1, contentId: 1, createdAt: -1 });
// A-26: at most one open schedule per language variant.
ScheduleSchema.index(
  { contentId: 1 },
  { unique: true, name: 'uniq_open_schedule_per_variant', partialFilterExpression: { status: { $in: OPEN_SCHEDULE_STATUSES } } },
);
