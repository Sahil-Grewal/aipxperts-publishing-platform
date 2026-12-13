import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AuditService } from '../audit/audit.service.js';
import { isSelfApprovalBlocked } from '../common/policies/self-approval.js';
import type { RequestContext } from '../common/types/request-context.js';
import { ContentService, toVersionResponse, type VersionLean } from '../content/content.service.js';
import { ContentVersion } from '../content/schemas/content-version.schema.js';
import { Content } from '../content/schemas/content.schema.js';
import { TransactionService } from '../database/transaction.service.js';
import { TenantsService } from '../tenants/tenants.service.js';
import type { QueueQueryDto } from './dto/review.dto.js';

const actorOf = (ctx: RequestContext) => ({ id: ctx.user.id, email: ctx.user.email });

/**
 * Approval workflow (PDF §4 APR-1..APR-5, BR-4). Every decision targets one exact,
 * immutable version and is applied with a conditional update on its expected state.
 */
@Injectable()
export class ReviewsService {
  constructor(
    @InjectModel(ContentVersion.name) private readonly versionModel: Model<ContentVersion>,
    @InjectModel(Content.name) private readonly contentModel: Model<Content>,
    private readonly content: ContentService,
    private readonly tenants: TenantsService,
    private readonly tx: TransactionService,
    private readonly audit: AuditService,
  ) {}

  /** APR-1: only the latest version, only from draft (A-21). */
  async submit(ctx: RequestContext, contentId: Types.ObjectId, versionId: Types.ObjectId) {
    return this.tx.run(async (session) => {
      const content = await this.content.findOrFail(ctx, contentId, session);
      const version = await this.content.findVersionOrFail(ctx, content, versionId, session);
      if (version.versionNumber !== content.latestVersionNumber) {
        throw new ConflictException('Only the latest version can be submitted for review');
      }
      const updated = await this.versionModel
        .findOneAndUpdate(
          { _id: version._id, tenantId: ctx.tenantId, state: 'draft' },
          { $set: { state: 'in_review', submittedBy: new Types.ObjectId(ctx.user.id), submittedAt: new Date() } },
          { session, returnDocument: 'after' },
        )
        .lean<VersionLean>();
      if (!updated) throw new ConflictException(`Version is ${version.state}, only drafts can be submitted`);
      await this.content.recomputeStatus(content._id, session);
      await this.audit.record(session, {
        tenantId: ctx.tenantId,
        actor: actorOf(ctx),
        action: 'version.submitted',
        targetType: 'ContentVersion',
        targetId: version._id,
        metadata: { contentId: String(content._id), versionNumber: version.versionNumber, language: version.language },
      });
      return toVersionResponse(updated, content.publishedVersionId);
    });
  }

  approve(ctx: RequestContext, contentId: Types.ObjectId, versionId: Types.ObjectId, comment?: string) {
    return this.decide(ctx, contentId, versionId, 'approved', comment?.trim() || null);
  }

  reject(ctx: RequestContext, contentId: Types.ObjectId, versionId: Types.ObjectId, reason: string) {
    return this.decide(ctx, contentId, versionId, 'rejected', reason);
  }

  private async decide(
    ctx: RequestContext,
    contentId: Types.ObjectId,
    versionId: Types.ObjectId,
    decision: 'approved' | 'rejected',
    comment: string | null,
  ) {
    const tenant = await this.tenants.findById(ctx.tenantId);
    return this.tx.run(async (session) => {
      const content = await this.content.findOrFail(ctx, contentId, session);
      const version = await this.content.findVersionOrFail(ctx, content, versionId, session);

      // APR-5 / BR-4: self-approval blocked unless the tenant explicitly allows it (A-5).
      if (
        isSelfApprovalBlocked({
          allowSelfApproval: tenant?.settings?.allowSelfApproval ?? false,
          actorId: ctx.user.id,
          authorId: String(version.authorId),
          submittedById: version.submittedBy ? String(version.submittedBy) : null,
        })
      ) {
        throw new ForbiddenException('You cannot review a version you authored or submitted');
      }

      const updated = await this.versionModel
        .findOneAndUpdate(
          { _id: version._id, tenantId: ctx.tenantId, state: 'in_review' },
          {
            $set: {
              state: decision,
              review: { reviewerId: new Types.ObjectId(ctx.user.id), decision, comment, decidedAt: new Date() },
            },
          },
          { session, returnDocument: 'after' },
        )
        .lean<VersionLean>();
      if (!updated) throw new ConflictException(`Version is ${version.state}, only versions in review can be decided`);

      await this.content.recomputeStatus(content._id, session);
      await this.audit.record(session, {
        tenantId: ctx.tenantId,
        actor: actorOf(ctx),
        action: decision === 'approved' ? 'version.approved' : 'version.rejected',
        targetType: 'ContentVersion',
        targetId: version._id,
        metadata: { contentId: String(content._id), versionNumber: version.versionNumber, language: version.language, comment },
      });
      return toVersionResponse(updated, content.publishedVersionId);
    });
  }

  /**
   * A-6 / BR-5: revoke an approved, non-live version. Pending schedules are kept
   * so the scheduler visibly skips them after revalidation.
   */
  async revoke(ctx: RequestContext, contentId: Types.ObjectId, versionId: Types.ObjectId, reason: string) {
    return this.tx.run(async (session) => {
      const content = await this.content.findOrFail(ctx, contentId, session);
      const version = await this.content.findVersionOrFail(ctx, content, versionId, session);
      if (content.publishedVersionId && String(content.publishedVersionId) === String(version._id)) {
        throw new ConflictException('A live version cannot be revoked; unpublish it first');
      }
      const updated = await this.versionModel
        .findOneAndUpdate(
          { _id: version._id, tenantId: ctx.tenantId, state: 'approved' },
          { $set: { state: 'revoked', revokedBy: new Types.ObjectId(ctx.user.id), revokedAt: new Date(), revokeReason: reason } },
          { session, returnDocument: 'after' },
        )
        .lean<VersionLean>();
      if (!updated) throw new ConflictException(`Version is ${version.state}, only approved versions can be revoked`);
      // Re-check inside the transaction: a concurrent publish of this version conflicts on the content doc.
      await this.contentModel.updateOne(
        { _id: content._id, tenantId: ctx.tenantId, publishedVersionId: { $ne: version._id } },
        { $set: { updatedAt: new Date() } },
        { session },
      );
      await this.content.recomputeStatus(content._id, session);
      await this.audit.record(session, {
        tenantId: ctx.tenantId,
        actor: actorOf(ctx),
        action: 'version.revoked',
        targetType: 'ContentVersion',
        targetId: version._id,
        metadata: { contentId: String(content._id), versionNumber: version.versionNumber, language: version.language, reason },
      });
      return toVersionResponse(updated, content.publishedVersionId);
    });
  }

  /** Versions awaiting review in the active tenant (FE-8); excludes soft-deleted content. */
  async queue(ctx: RequestContext, q: QueueQueryDto) {
    const match: Record<string, unknown> = { tenantId: ctx.tenantId, state: 'in_review' };
    if (q.language) match.language = q.language;
    // Uses the {tenantId, state, submittedAt} index, then joins each page item's content.
    const [result] = await this.versionModel.aggregate<{
      items: (VersionLean & { content: { _id: Types.ObjectId; title: string; language: string; latestVersionNumber: number; publishedVersionNumber: number | null } })[];
      total: { n: number }[];
    }>([
      { $match: match },
      { $sort: { submittedAt: 1, _id: 1 } },
      {
        $lookup: {
          from: this.contentModel.collection.name,
          let: { cid: '$contentId' },
          pipeline: [
            { $match: { $expr: { $eq: ['$_id', '$$cid'] }, deletedAt: null } },
            { $project: { title: 1, language: 1, latestVersionNumber: 1, publishedVersionNumber: 1 } },
          ],
          as: 'content',
        },
      },
      { $unwind: '$content' },
      { $facet: { items: [{ $skip: (q.page - 1) * q.limit }, { $limit: q.limit }], total: [{ $count: 'n' }] } },
    ]);
    type QueueRow = (typeof result.items)[number];
    const versions = (await this.versionModel.populate(result.items, [
      { path: 'authorId', select: 'name email' },
      { path: 'submittedBy', select: 'name email' },
    ])) as unknown as QueueRow[];
    const tenant = await this.tenants.findById(ctx.tenantId);
    const allowSelfApproval = tenant?.settings?.allowSelfApproval ?? false;
    const idOf = (ref: unknown) =>
      ref instanceof Types.ObjectId ? String(ref) : ref && typeof ref === 'object' && '_id' in ref ? String((ref as { _id: Types.ObjectId })._id) : null;
    return {
      items: versions.map((v) => ({
        ...toVersionResponse(v),
        content: {
          id: String(v.content._id),
          title: v.content.title,
          language: v.content.language,
          latestVersionNumber: v.content.latestVersionNumber,
          publishedVersionNumber: v.content.publishedVersionNumber,
        },
        // UX hint only; the decision endpoint enforces the rule.
        canDecide: !isSelfApprovalBlocked({
          allowSelfApproval,
          actorId: ctx.user.id,
          authorId: idOf(v.authorId) ?? '',
          submittedById: idOf(v.submittedBy),
        }),
      })),
      total: result.total[0]?.n ?? 0,
      page: q.page,
      limit: q.limit,
    };
  }
}
