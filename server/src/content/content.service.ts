import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, Types } from 'mongoose';
import { AuditService } from '../audit/audit.service.js';
import { isDuplicateKeyError } from '../common/mongo-errors.js';
import type { RequestContext } from '../common/types/request-context.js';
import { TransactionService } from '../database/transaction.service.js';
import { TenantsService } from '../tenants/tenants.service.js';
import { deriveContentStatus, type ContentType } from './content.constants.js';
import type { CreateContentDto, CreateTranslationDto, ListContentQueryDto, UpdateContentDto } from './dto/content.dto.js';
import { ContentVersion } from './schemas/content-version.schema.js';

/** Plain snapshot data (PDF VER-2). */
export interface SnapshotData {
  title: string;
  slug: string;
  body: string;
  contentType: ContentType;
  category: string;
}
import { Content } from './schemas/content.schema.js';
import { OPEN_SCHEDULE_STATUSES, Schedule } from '../publishing/schemas/schedule.schema.js';

export type ContentLean = Content & { _id: Types.ObjectId };
export type VersionLean = ContentVersion & { _id: Types.ObjectId };

const SNAPSHOT_FIELDS = ['title', 'slug', 'body', 'contentType', 'category'] as const;

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const actorOf = (ctx: RequestContext) => ({ id: ctx.user.id, email: ctx.user.email });

export function toContentResponse(c: ContentLean) {
  return {
    id: String(c._id),
    tenantId: String(c.tenantId),
    translationGroupId: String(c.translationGroupId),
    language: c.language,
    title: c.title,
    slug: c.slug,
    body: c.body,
    contentType: c.contentType,
    category: c.category,
    createdBy: String(c.createdBy),
    status: c.status,
    latestVersionNumber: c.latestVersionNumber,
    latestVersionId: c.latestVersionId ? String(c.latestVersionId) : null,
    publishedVersionId: c.publishedVersionId ? String(c.publishedVersionId) : null,
    publishedVersionNumber: c.publishedVersionNumber,
    publishedAt: c.publishedAt,
    isLive: !!c.publishedVersionId,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

type PopulatedUser = { _id: Types.ObjectId; name: string; email: string } | Types.ObjectId | null;
const userRef = (u: PopulatedUser) =>
  !u ? null : u instanceof Types.ObjectId ? { id: String(u) } : { id: String(u._id), name: u.name, email: u.email };

export function toVersionResponse(v: VersionLean, publishedVersionId?: Types.ObjectId | null) {
  const review = v.review as (VersionLean['review'] & { reviewerId: PopulatedUser }) | null;
  return {
    id: String(v._id),
    contentId: String(v.contentId),
    language: v.language,
    versionNumber: v.versionNumber,
    snapshot: v.snapshot,
    author: userRef(v.authorId as unknown as PopulatedUser),
    restoredFromVersionNumber: v.restoredFromVersionNumber,
    state: v.state,
    submittedBy: userRef(v.submittedBy as unknown as PopulatedUser),
    submittedAt: v.submittedAt,
    review: review
      ? { reviewer: userRef(review.reviewerId), decision: review.decision, comment: review.comment, decidedAt: review.decidedAt }
      : null,
    revocation: v.revokedAt
      ? { revokedBy: userRef(v.revokedBy as unknown as PopulatedUser), reason: v.revokeReason, revokedAt: v.revokedAt }
      : null,
    isPublished: !!publishedVersionId && String(publishedVersionId) === String(v._id),
    createdAt: v.createdAt,
  };
}

@Injectable()
export class ContentService {
  constructor(
    @InjectModel(Content.name) private readonly contentModel: Model<Content>,
    @InjectModel(ContentVersion.name) private readonly versionModel: Model<ContentVersion>,
    @InjectModel(Schedule.name) private readonly scheduleModel: Model<Schedule>,
    private readonly tx: TransactionService,
    private readonly audit: AuditService,
    private readonly tenants: TenantsService,
  ) {}

  // ---- reads ---------------------------------------------------------------

  async list(ctx: RequestContext, q: ListContentQueryDto) {
    const filter: Record<string, unknown> = { tenantId: ctx.tenantId, deletedAt: null };
    if (q.status) filter.status = q.status;
    if (q.language) filter.language = q.language;
    if (q.contentType) filter.contentType = q.contentType;
    if (q.category) filter.category = q.category;
    if (q.live !== undefined) filter.publishedVersionId = q.live ? { $ne: null } : null;
    if (q.search?.trim()) {
      const re = new RegExp(escapeRegex(q.search.trim()), 'i');
      filter.$or = [{ title: re }, { slug: re }];
    }
    const sort: Record<string, 1 | -1> = { [q.sortBy]: q.sortOrder === 'asc' ? 1 : -1, _id: -1 };
    const [items, total] = await Promise.all([
      this.contentModel.find(filter).sort(sort).skip((q.page - 1) * q.limit).limit(q.limit).lean<ContentLean[]>(),
      this.contentModel.countDocuments(filter),
    ]);
    return { items: items.map(toContentResponse), total, page: q.page, limit: q.limit };
  }

  /** Tenant-scoped lookup: another tenant's id is indistinguishable from a missing one (BR-1). */
  async findOrFail(ctx: RequestContext, id: Types.ObjectId, session?: ClientSession): Promise<ContentLean> {
    const content = await this.contentModel
      .findOne({ _id: id, tenantId: ctx.tenantId, deletedAt: null })
      .session(session ?? null)
      .lean<ContentLean>();
    if (!content) throw new NotFoundException('Content not found');
    return content;
  }

  async findVersionOrFail(ctx: RequestContext, content: ContentLean, versionId: Types.ObjectId, session?: ClientSession) {
    const version = await this.versionModel
      .findOne({ _id: versionId, contentId: content._id, tenantId: ctx.tenantId })
      .session(session ?? null)
      .lean<VersionLean>();
    if (!version) throw new NotFoundException('Version not found');
    return version;
  }

  async get(ctx: RequestContext, id: Types.ObjectId) {
    const content = await this.findOrFail(ctx, id);
    const [latest, live, variants] = await Promise.all([
      content.latestVersionId ? this.versionModel.findById(content.latestVersionId).lean<VersionLean>() : null,
      content.publishedVersionId ? this.versionModel.findById(content.publishedVersionId).lean<VersionLean>() : null,
      this.contentModel
        .find({ tenantId: ctx.tenantId, translationGroupId: content.translationGroupId, deletedAt: null })
        .sort({ language: 1 })
        .lean<ContentLean[]>(),
    ]);
    return {
      ...toContentResponse(content),
      latestVersionState: latest?.state ?? null,
      // BR-3: the live snapshot comes from the published version, never from the working copy.
      liveSnapshot: live ? { versionNumber: live.versionNumber, ...this.snapshotOf(live.snapshot) } : null,
      variants: variants.map((v) => ({
        id: String(v._id),
        language: v.language,
        title: v.title,
        status: v.status,
        isLive: !!v.publishedVersionId,
        publishedVersionNumber: v.publishedVersionNumber,
      })),
    };
  }

  async listVersions(ctx: RequestContext, id: Types.ObjectId) {
    const content = await this.findOrFail(ctx, id);
    const versions = await this.versionModel
      .find({ contentId: content._id, tenantId: ctx.tenantId })
      .sort({ versionNumber: -1 })
      .populate('authorId', 'name email')
      .populate('submittedBy', 'name email')
      .populate('review.reviewerId', 'name email')
      .populate('revokedBy', 'name email')
      .lean<VersionLean[]>();
    return versions.map((v) => toVersionResponse(v, content.publishedVersionId));
  }

  async getVersion(ctx: RequestContext, id: Types.ObjectId, versionId: Types.ObjectId) {
    const content = await this.findOrFail(ctx, id);
    const version = await this.findVersionOrFail(ctx, content, versionId);
    return toVersionResponse(version, content.publishedVersionId);
  }

  // ---- writes (each in one transaction with its audit record) ---------------

  async create(ctx: RequestContext, dto: CreateContentDto) {
    await this.assertLanguageEnabled(ctx, dto.language);
    const snapshot = this.snapshotOf(dto);
    return this.withConflicts(() =>
      this.tx.run(async (session) => {
        const content = await this.createVariant(ctx, session, new Types.ObjectId(), dto.language, snapshot);
        await this.audit.record(session, {
          tenantId: ctx.tenantId,
          actor: actorOf(ctx),
          action: 'content.created',
          targetType: 'Content',
          targetId: content._id,
          metadata: { language: dto.language, slug: snapshot.slug, versionNumber: 1 },
        });
        return toContentResponse(content);
      }),
    );
  }

  async createTranslation(ctx: RequestContext, sourceId: Types.ObjectId, dto: CreateTranslationDto) {
    const source = await this.findOrFail(ctx, sourceId);
    await this.assertLanguageEnabled(ctx, dto.language);
    const snapshot = this.snapshotOf({
      title: dto.title,
      slug: dto.slug,
      body: dto.body,
      contentType: dto.contentType ?? source.contentType,
      category: dto.category ?? source.category,
    });
    return this.withConflicts(
      () =>
        this.tx.run(async (session) => {
          const content = await this.createVariant(ctx, session, source.translationGroupId, dto.language, snapshot);
          await this.audit.record(session, {
            tenantId: ctx.tenantId,
            actor: actorOf(ctx),
            action: 'content.translation_created',
            targetType: 'Content',
            targetId: content._id,
            metadata: { language: dto.language, sourceContentId: String(source._id), translationGroupId: String(source.translationGroupId) },
          });
          return toContentResponse(content);
        }),
      'A variant in this language already exists for this content, or the slug is taken',
    );
  }

  /** PDF VER-1/VER-5, BR-3: a meaningful edit creates a new draft version; the live pointer is untouched. */
  async update(ctx: RequestContext, id: Types.ObjectId, dto: UpdateContentDto) {
    const content = await this.findOrFail(ctx, id);
    const next: SnapshotData = { ...this.snapshotOf(content), ...this.defined(dto) };
    const changed = SNAPSHOT_FIELDS.some((f) => next[f] !== content[f]);
    if (!changed) return { content: toContentResponse(content), versionCreated: false };

    return this.withConflicts(() =>
      this.tx.run(async (session) => {
        const { content: updated, version } = await this.appendVersion(ctx, session, content._id, next, null);
        await this.audit.record(session, {
          tenantId: ctx.tenantId,
          actor: actorOf(ctx),
          action: 'content.updated',
          targetType: 'Content',
          targetId: content._id,
          metadata: { versionNumber: version.versionNumber, changed: SNAPSHOT_FIELDS.filter((f) => next[f] !== content[f]) },
        });
        return { content: toContentResponse(updated), versionCreated: true, versionNumber: version.versionNumber };
      }),
    );
  }

  /** PDF VER-4, BR-8: restoring creates a new draft version with the old snapshot. */
  async restore(ctx: RequestContext, id: Types.ObjectId, versionId: Types.ObjectId) {
    const content = await this.findOrFail(ctx, id);
    const source = await this.findVersionOrFail(ctx, content, versionId);
    return this.withConflicts(
      () =>
        this.tx.run(async (session) => {
          const { content: updated, version } = await this.appendVersion(
            ctx,
            session,
            content._id,
            this.snapshotOf(source.snapshot),
            source.versionNumber,
          );
          await this.audit.record(session, {
            tenantId: ctx.tenantId,
            actor: actorOf(ctx),
            action: 'content.restored',
            targetType: 'Content',
            targetId: content._id,
            metadata: { restoredFromVersionNumber: source.versionNumber, newVersionNumber: version.versionNumber },
          });
          return { content: toContentResponse(updated), versionNumber: version.versionNumber };
        }),
      'The restored slug is now used by another item in this language',
    );
  }

  /** A-9: soft delete; blocked while live or scheduled. Versions, history and audit are kept. */
  async remove(ctx: RequestContext, id: Types.ObjectId) {
    await this.tx.run(async (session) => {
      const scheduled = await this.scheduleModel
        .exists({ tenantId: ctx.tenantId, contentId: id, status: { $in: OPEN_SCHEDULE_STATUSES } })
        .session(session);
      if (scheduled) throw new ConflictException('Cancel the pending schedule before deleting this content');
      const deleted = await this.contentModel.findOneAndUpdate(
        { _id: id, tenantId: ctx.tenantId, deletedAt: null, publishedVersionId: null },
        { $set: { deletedAt: new Date(), deletedBy: new Types.ObjectId(ctx.user.id) } },
        { session, returnDocument: 'after' },
      );
      if (!deleted) {
        const exists = await this.contentModel.exists({ _id: id, tenantId: ctx.tenantId, deletedAt: null }).session(session);
        if (exists) throw new ConflictException('Unpublish the content before deleting it');
        throw new NotFoundException('Content not found');
      }
      await this.audit.record(session, {
        tenantId: ctx.tenantId,
        actor: actorOf(ctx),
        action: 'content.deleted',
        targetType: 'Content',
        targetId: id,
        metadata: { slug: deleted.slug, language: deleted.language },
      });
    });
  }

  /** Recomputes the derived status from the latest version (A-1/A-2). Call inside the transaction. */
  async recomputeStatus(contentId: Types.ObjectId, session: ClientSession) {
    const content = await this.contentModel.findById(contentId).session(session).lean<ContentLean>();
    if (!content?.latestVersionId) return;
    const latest = await this.versionModel.findById(content.latestVersionId).session(session).lean<VersionLean>();
    if (!latest) return;
    const hasPendingSchedule = !!(await this.scheduleModel
      .exists({ contentId, versionId: latest._id, status: { $in: OPEN_SCHEDULE_STATUSES } })
      .session(session));
    const status = deriveContentStatus({
      latestState: latest.state,
      latestIsLive: !!content.publishedVersionId && String(content.publishedVersionId) === String(latest._id),
      latestHasPendingSchedule: hasPendingSchedule,
    });
    if (status !== content.status) {
      await this.contentModel.updateOne({ _id: contentId }, { $set: { status } }, { session });
    }
  }

  // ---- helpers ---------------------------------------------------------------

  private async createVariant(
    ctx: RequestContext,
    session: ClientSession,
    translationGroupId: Types.ObjectId,
    language: string,
    snapshot: SnapshotData,
  ): Promise<ContentLean> {
    const contentId = new Types.ObjectId();
    const versionId = new Types.ObjectId();
    const creator = new Types.ObjectId(ctx.user.id);
    const [content] = await this.contentModel.create(
      [
        {
          _id: contentId,
          tenantId: ctx.tenantId,
          translationGroupId,
          language,
          ...snapshot,
          createdBy: creator,
          status: 'draft',
          latestVersionNumber: 1,
          latestVersionId: versionId,
        },
      ],
      { session },
    );
    await this.versionModel.create(
      [{ _id: versionId, tenantId: ctx.tenantId, contentId, language, versionNumber: 1, snapshot, authorId: creator, state: 'draft' }],
      { session },
    );
    return content.toObject() as ContentLean;
  }

  /** Atomically reserves the next version number, inserts the version and updates the working copy. */
  private async appendVersion(
    ctx: RequestContext,
    session: ClientSession,
    contentId: Types.ObjectId,
    snapshot: SnapshotData,
    restoredFromVersionNumber: number | null,
  ) {
    const versionId = new Types.ObjectId();
    const reserved = await this.contentModel.findOneAndUpdate(
      { _id: contentId, tenantId: ctx.tenantId, deletedAt: null },
      { $inc: { latestVersionNumber: 1 }, $set: { ...snapshot, latestVersionId: versionId, status: 'draft' } },
      { session, returnDocument: 'after' },
    );
    if (!reserved) throw new NotFoundException('Content not found');
    const [version] = await this.versionModel.create(
      [
        {
          _id: versionId,
          tenantId: ctx.tenantId,
          contentId,
          language: reserved.language,
          versionNumber: reserved.latestVersionNumber,
          snapshot,
          authorId: new Types.ObjectId(ctx.user.id),
          restoredFromVersionNumber,
          state: 'draft',
        },
      ],
      { session },
    );
    return { content: reserved.toObject() as ContentLean, version };
  }

  private snapshotOf(src: SnapshotData): SnapshotData {
    return { title: src.title, slug: src.slug, body: src.body, contentType: src.contentType, category: src.category };
  }

  private defined<T extends object>(obj: T): Partial<T> {
    return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as Partial<T>;
  }

  private async assertLanguageEnabled(ctx: RequestContext, language: string) {
    const tenant = await this.tenants.findById(ctx.tenantId);
    if (!tenant?.settings?.enabledLanguages?.includes(language)) {
      throw new BadRequestException(`Language "${language}" is not enabled for this tenant`);
    }
  }

  private async withConflicts<T>(work: () => Promise<T>, message = 'Slug already exists for this tenant and language'): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (isDuplicateKeyError(error)) throw new ConflictException(message);
      throw error;
    }
  }
}
