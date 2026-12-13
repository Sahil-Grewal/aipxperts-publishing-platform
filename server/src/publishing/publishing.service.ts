import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, Types } from 'mongoose';
import { AuditService, type AuditActor } from '../audit/audit.service.js';
import { isDuplicateKeyError } from '../common/mongo-errors.js';
import type { RequestContext } from '../common/types/request-context.js';
import { ContentService, type ContentLean, type VersionLean } from '../content/content.service.js';
import { ContentVersion } from '../content/schemas/content-version.schema.js';
import { Content } from '../content/schemas/content.schema.js';
import { TransactionService } from '../database/transaction.service.js';
import type { HistoryQueryDto, ScheduleListQueryDto } from './dto/publish.dto.js';
import { PublicationHistory, type PublicationAction } from './schemas/publication-history.schema.js';
import { Schedule, type ScheduleStatus } from './schemas/schedule.schema.js';

export type IneligibleReason = 'not_found' | 'content_deleted' | 'not_approved' | 'approval_revoked' | 'newer_version_live';

export type PublishOutcome =
  | { status: 'published'; versionNumber: number }
  | { status: 'already_published'; versionNumber: number }
  | { status: 'ineligible'; reason: IneligibleReason };

const INELIGIBLE_MESSAGES: Record<IneligibleReason, string> = {
  not_found: 'Version not found',
  content_deleted: 'Content has been deleted',
  not_approved: 'Only an approved version can be published or scheduled',
  approval_revoked: 'The approval of this version was revoked',
  newer_version_live: 'This version or a newer one is already live',
};

const actorOf = (ctx: RequestContext): AuditActor => ({ id: ctx.user.id, email: ctx.user.email });
type PopulatedUser = { _id: Types.ObjectId; name: string; email: string } | null;
const userRef = (u: unknown) => {
  const p = u as PopulatedUser;
  return p && typeof p === 'object' && 'email' in p ? { id: String(p._id), name: p.name, email: p.email } : null;
};

/**
 * One publish path for manual requests and the scheduler (architecture §10).
 * Revalidates immediately before publishing (PUB-3) and publishes with a single
 * atomic conditional update (PUB-5, BR-6); only the winning attempt writes
 * history and audit, in the same transaction.
 */
@Injectable()
export class PublishingService {
  constructor(
    @InjectModel(Content.name) private readonly contentModel: Model<Content>,
    @InjectModel(ContentVersion.name) private readonly versionModel: Model<ContentVersion>,
    @InjectModel(PublicationHistory.name) private readonly historyModel: Model<PublicationHistory>,
    @InjectModel(Schedule.name) private readonly scheduleModel: Model<Schedule>,
    private readonly content: ContentService,
    private readonly tx: TransactionService,
    private readonly audit: AuditService,
  ) {}

  /** Eligibility checks shared by publish and schedule (A-8). */
  private async checkEligibility(
    session: ClientSession,
    tenantId: Types.ObjectId,
    contentId: Types.ObjectId,
    versionId: Types.ObjectId,
  ): Promise<{ ok: true; content: ContentLean; version: VersionLean } | { ok: false; reason: IneligibleReason; content?: ContentLean; version?: VersionLean }> {
    const content = await this.contentModel.findOne({ _id: contentId, tenantId }).session(session).lean<ContentLean>();
    if (!content) return { ok: false, reason: 'not_found' };
    if (content.deletedAt) return { ok: false, reason: 'content_deleted', content };
    const version = await this.versionModel.findOne({ _id: versionId, contentId, tenantId }).session(session).lean<VersionLean>();
    if (!version) return { ok: false, reason: 'not_found', content };
    if (version.state === 'revoked') return { ok: false, reason: 'approval_revoked', content, version };
    if (version.state !== 'approved') return { ok: false, reason: 'not_approved', content, version };
    return { ok: true, content, version };
  }

  async publishVersion(
    session: ClientSession,
    tenantId: Types.ObjectId,
    contentId: Types.ObjectId,
    versionId: Types.ObjectId,
    actor: AuditActor,
    source: 'manual' | 'scheduler',
    scheduleId: Types.ObjectId | null = null,
  ): Promise<PublishOutcome> {
    const check = await this.checkEligibility(session, tenantId, contentId, versionId);
    if (!check.ok) return { status: 'ineligible', reason: check.reason };
    const { version } = check;

    const now = new Date();
    // Atomic, conditional: only one concurrent attempt can move the live pointer (BR-6).
    const won = await this.contentModel.findOneAndUpdate(
      {
        _id: contentId,
        tenantId,
        deletedAt: null,
        $or: [{ publishedVersionNumber: null }, { publishedVersionNumber: { $lt: version.versionNumber } }],
      },
      { $set: { publishedVersionId: version._id, publishedVersionNumber: version.versionNumber, publishedAt: now } },
      { session, returnDocument: 'after' },
    );
    if (!won) {
      const current = await this.contentModel.findById(contentId).session(session).lean<ContentLean>();
      if (current?.publishedVersionId && String(current.publishedVersionId) === String(version._id)) {
        return { status: 'already_published', versionNumber: version.versionNumber };
      }
      return { status: 'ineligible', reason: 'newer_version_live' };
    }

    await this.writeHistory(session, { tenantId, contentId, version, action: 'published', source, actor, scheduleId });
    await this.audit.record(session, {
      tenantId,
      actor,
      action: 'content.published',
      targetType: 'Content',
      targetId: contentId,
      metadata: { versionId: String(version._id), versionNumber: version.versionNumber, language: version.language, source, scheduleId: scheduleId ? String(scheduleId) : null },
    });
    await this.content.recomputeStatus(contentId, session);
    return { status: 'published', versionNumber: version.versionNumber };
  }

  /** Manual publish (PUB-6, APR-4). Idempotent: repeating it returns alreadyPublished. */
  async publish(ctx: RequestContext, contentId: Types.ObjectId, versionId: Types.ObjectId) {
    await this.content.findOrFail(ctx, contentId);
    const outcome = await this.tx.run((session) => this.publishVersion(session, ctx.tenantId, contentId, versionId, actorOf(ctx), 'manual'));
    if (outcome.status === 'ineligible') this.throwIneligible(outcome.reason);
    return { published: outcome.status === 'published', alreadyPublished: outcome.status === 'already_published', versionNumber: outcome.versionNumber };
  }

  /** A-7: clears the live pointer of this variant only; other languages are untouched. */
  async unpublish(ctx: RequestContext, contentId: Types.ObjectId) {
    return this.tx.run(async (session) => {
      const before = await this.contentModel.findOneAndUpdate(
        { _id: contentId, tenantId: ctx.tenantId, deletedAt: null, publishedVersionId: { $ne: null } },
        { $set: { publishedVersionId: null, publishedVersionNumber: null, publishedAt: null } },
        { session, returnDocument: 'before' },
      );
      if (!before) {
        await this.content.findOrFail(ctx, contentId, session);
        return { changed: false };
      }
      const version = await this.versionModel.findById(before.publishedVersionId).session(session).lean<VersionLean>();
      if (!version) throw new NotFoundException('Version not found');
      await this.writeHistory(session, { tenantId: ctx.tenantId, contentId, version, action: 'unpublished', source: 'manual', actor: actorOf(ctx) });
      await this.audit.record(session, {
        tenantId: ctx.tenantId,
        actor: actorOf(ctx),
        action: 'content.unpublished',
        targetType: 'Content',
        targetId: contentId,
        metadata: { versionId: String(version._id), versionNumber: version.versionNumber, language: version.language },
      });
      await this.content.recomputeStatus(contentId, session);
      return { changed: true };
    });
  }

  /** PUB-1/APR-4: only an approved version, only for a future time, one open schedule per variant (A-26). */
  async schedule(ctx: RequestContext, contentId: Types.ObjectId, versionId: Types.ObjectId, scheduledAtIso: string) {
    const scheduledAt = new Date(scheduledAtIso);
    if (Number.isNaN(scheduledAt.getTime())) throw new BadRequestException('scheduledAt must be a valid date');
    if (scheduledAt.getTime() <= Date.now()) throw new BadRequestException('scheduledAt must be in the future');
    await this.content.findOrFail(ctx, contentId);
    try {
      return await this.tx.run(async (session) => {
        const check = await this.checkEligibility(session, ctx.tenantId, contentId, versionId);
        if (!check.ok) this.throwIneligible(check.reason);
        const { content, version } = check;
        if ((content.publishedVersionNumber ?? 0) >= version.versionNumber) this.throwIneligible('newer_version_live');

        // Touch the content document so a concurrent delete/schedule conflicts and retries.
        await this.contentModel.updateOne({ _id: contentId, tenantId: ctx.tenantId, deletedAt: null }, { $set: { updatedAt: new Date() } }, { session });
        const [schedule] = await this.scheduleModel.create(
          [
            {
              tenantId: ctx.tenantId,
              contentId,
              versionId: version._id,
              versionNumber: version.versionNumber,
              language: version.language,
              scheduledAt,
              status: 'pending',
              createdBy: new Types.ObjectId(ctx.user.id),
            },
          ],
          { session },
        );
        await this.writeHistory(session, { tenantId: ctx.tenantId, contentId, version, action: 'scheduled', source: 'manual', actor: actorOf(ctx), scheduleId: schedule._id });
        await this.audit.record(session, {
          tenantId: ctx.tenantId,
          actor: actorOf(ctx),
          action: 'schedule.created',
          targetType: 'Schedule',
          targetId: schedule._id,
          metadata: { contentId: String(contentId), versionId: String(version._id), versionNumber: version.versionNumber, language: version.language, scheduledAt: scheduledAt.toISOString() },
        });
        await this.content.recomputeStatus(contentId, session);
        return this.toScheduleResponse(schedule.toObject());
      });
    } catch (error) {
      if (isDuplicateKeyError(error)) throw new ConflictException('This language variant already has a pending schedule; cancel it first');
      throw error;
    }
  }

  /** PUB-4: pending → cancelled with a conditional update; anything else is 409. */
  async cancelSchedule(ctx: RequestContext, scheduleId: Types.ObjectId) {
    return this.tx.run(async (session) => {
      const cancelled = await this.scheduleModel
        .findOneAndUpdate(
          { _id: scheduleId, tenantId: ctx.tenantId, status: 'pending' },
          { $set: { status: 'cancelled', cancelledBy: new Types.ObjectId(ctx.user.id), cancelledAt: new Date() } },
          { session, returnDocument: 'after' },
        )
        .lean();
      if (!cancelled) {
        const existing = await this.scheduleModel.findOne({ _id: scheduleId, tenantId: ctx.tenantId }).session(session).lean();
        if (!existing) throw new NotFoundException('Schedule not found');
        throw new ConflictException(`Schedule is ${existing.status} and can no longer be cancelled`);
      }
      const version = await this.versionModel.findById(cancelled.versionId).session(session).lean<VersionLean>();
      if (!version) throw new NotFoundException('Version not found');
      await this.writeHistory(session, { tenantId: ctx.tenantId, contentId: cancelled.contentId, version, action: 'schedule_cancelled', source: 'manual', actor: actorOf(ctx), scheduleId });
      await this.audit.record(session, {
        tenantId: ctx.tenantId,
        actor: actorOf(ctx),
        action: 'schedule.cancelled',
        targetType: 'Schedule',
        targetId: scheduleId,
        metadata: { contentId: String(cancelled.contentId), versionNumber: cancelled.versionNumber, language: cancelled.language },
      });
      await this.content.recomputeStatus(cancelled.contentId, session);
      return this.toScheduleResponse(cancelled);
    });
  }

  /**
   * Worker step for one claimed schedule (A-8, A-25): revalidate + publish +
   * final schedule status + history + audit commit together. The final status
   * update is conditional on the claim, so a reclaimed duplicate cannot finalize twice.
   */
  async completeClaimedSchedule(scheduleId: Types.ObjectId, claimedAt: Date, actor: AuditActor) {
    return this.tx.run(async (session) => {
      const schedule = await this.scheduleModel.findOne({ _id: scheduleId, status: 'processing', claimedAt }).session(session).lean();
      if (!schedule) return { status: 'lost_claim' as const };
      const outcome = await this.publishVersion(session, schedule.tenantId, schedule.contentId, schedule.versionId, actor, 'scheduler', schedule._id);
      const finalStatus: ScheduleStatus = outcome.status === 'published' ? 'published' : 'skipped';
      const skipReason = outcome.status === 'published' ? null : outcome.status === 'already_published' ? 'already_published' : outcome.reason;

      const finalized = await this.scheduleModel.findOneAndUpdate(
        { _id: schedule._id, status: 'processing', claimedAt },
        { $set: { status: finalStatus, skipReason, processedAt: new Date() } },
        { session, returnDocument: 'after' },
      );
      if (!finalized) throw new ConflictException('Schedule claim lost during processing'); // rolls back the publish too

      if (finalStatus === 'skipped') {
        const version = await this.versionModel.findById(schedule.versionId).session(session).lean<VersionLean>();
        await this.historyModel.create(
          [
            {
              tenantId: schedule.tenantId,
              contentId: schedule.contentId,
              versionId: schedule.versionId,
              versionNumber: schedule.versionNumber,
              language: version?.language ?? schedule.language,
              action: 'schedule_skipped',
              source: 'scheduler',
              actorId: null,
              scheduleId: schedule._id,
              reason: skipReason,
            },
          ],
          { session },
        );
        await this.audit.record(session, {
          tenantId: schedule.tenantId,
          actor,
          action: 'schedule.skipped',
          targetType: 'Schedule',
          targetId: schedule._id,
          metadata: { contentId: String(schedule.contentId), versionNumber: schedule.versionNumber, language: schedule.language, reason: skipReason },
        });
        await this.content.recomputeStatus(schedule.contentId, session);
      }
      return { status: finalStatus, skipReason };
    });
  }

  // ---- reads ---------------------------------------------------------------

  async contentSchedules(ctx: RequestContext, contentId: Types.ObjectId) {
    await this.content.findOrFail(ctx, contentId);
    const items = await this.scheduleModel
      .find({ tenantId: ctx.tenantId, contentId })
      .sort({ createdAt: -1 })
      .limit(50)
      .populate('createdBy', 'name email')
      .populate('cancelledBy', 'name email')
      .lean();
    return items.map((s) => this.toScheduleResponse(s));
  }

  async listSchedules(ctx: RequestContext, q: ScheduleListQueryDto) {
    const filter: Record<string, unknown> = { tenantId: ctx.tenantId };
    if (q.status) filter.status = q.status;
    if (q.language) filter.language = q.language;
    const [items, total] = await Promise.all([
      this.scheduleModel
        .find(filter)
        .sort({ scheduledAt: q.status === 'pending' ? 1 : -1, _id: -1 })
        .skip((q.page - 1) * q.limit)
        .limit(q.limit)
        .populate('createdBy', 'name email')
        .populate('cancelledBy', 'name email')
        .lean(),
      this.scheduleModel.countDocuments(filter),
    ]);
    const titles = await this.contentTitles(ctx, items.map((s) => s.contentId));
    return {
      items: items.map((s) => ({ ...this.toScheduleResponse(s), contentTitle: titles.get(String(s.contentId)) ?? null })),
      total,
      page: q.page,
      limit: q.limit,
    };
  }

  async history(ctx: RequestContext, contentId: Types.ObjectId) {
    await this.content.findOrFail(ctx, contentId);
    const items = await this.historyModel
      .find({ tenantId: ctx.tenantId, contentId })
      .sort({ createdAt: -1, _id: -1 })
      .limit(100)
      .populate('actorId', 'name email')
      .lean();
    return items.map((h) => this.toHistoryResponse(h));
  }

  async tenantHistory(ctx: RequestContext, q: HistoryQueryDto) {
    const filter: Record<string, unknown> = { tenantId: ctx.tenantId };
    if (q.language) filter.language = q.language;
    const [items, total] = await Promise.all([
      this.historyModel
        .find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((q.page - 1) * q.limit)
        .limit(q.limit)
        .populate('actorId', 'name email')
        .lean(),
      this.historyModel.countDocuments(filter),
    ]);
    const titles = await this.contentTitles(ctx, items.map((h) => h.contentId));
    return {
      items: items.map((h) => ({ ...this.toHistoryResponse(h), contentId: String(h.contentId), contentTitle: titles.get(String(h.contentId)) ?? null })),
      total,
      page: q.page,
      limit: q.limit,
    };
  }

  // ---- helpers ---------------------------------------------------------------

  private throwIneligible(reason: IneligibleReason): never {
    if (reason === 'not_found') throw new NotFoundException(INELIGIBLE_MESSAGES.not_found);
    throw new ConflictException(INELIGIBLE_MESSAGES[reason]);
  }

  private async writeHistory(
    session: ClientSession,
    e: {
      tenantId: Types.ObjectId;
      contentId: Types.ObjectId;
      version: VersionLean;
      action: PublicationAction;
      source: 'manual' | 'scheduler';
      actor: AuditActor;
      scheduleId?: Types.ObjectId | null;
      reason?: string | null;
    },
  ) {
    await this.historyModel.create(
      [
        {
          tenantId: e.tenantId,
          contentId: e.contentId,
          versionId: e.version._id,
          versionNumber: e.version.versionNumber,
          language: e.version.language,
          action: e.action,
          source: e.source,
          actorId: e.actor.id ? new Types.ObjectId(e.actor.id) : null,
          scheduleId: e.scheduleId ?? null,
          reason: e.reason ?? null,
        },
      ],
      { session },
    );
  }

  private async contentTitles(ctx: RequestContext, ids: Types.ObjectId[]) {
    const docs = await this.contentModel
      .find({ _id: { $in: ids }, tenantId: ctx.tenantId })
      .select('title')
      .lean();
    return new Map(docs.map((d) => [String(d._id), d.title]));
  }

  private toScheduleResponse(s: Schedule & { _id: Types.ObjectId }) {
    return {
      id: String(s._id),
      contentId: String(s.contentId),
      versionId: String(s.versionId),
      versionNumber: s.versionNumber,
      language: s.language,
      scheduledAt: s.scheduledAt,
      status: s.status,
      createdBy: userRef(s.createdBy) ?? { id: String(s.createdBy) },
      cancelledBy: userRef(s.cancelledBy),
      cancelledAt: s.cancelledAt,
      processedAt: s.processedAt,
      skipReason: s.skipReason,
      createdAt: s.createdAt,
    };
  }

  private toHistoryResponse(h: PublicationHistory & { _id: Types.ObjectId }) {
    return {
      id: String(h._id),
      action: h.action,
      source: h.source,
      versionId: String(h.versionId),
      versionNumber: h.versionNumber,
      language: h.language,
      actor: userRef(h.actorId),
      scheduleId: h.scheduleId ? String(h.scheduleId) : null,
      reason: h.reason,
      createdAt: h.createdAt,
    };
  }
}
