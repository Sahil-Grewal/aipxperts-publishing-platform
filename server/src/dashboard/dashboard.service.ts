import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { CONTENT_STATUSES, type ContentStatus } from '../content/content.constants.js';
import { Content } from '../content/schemas/content.schema.js';
import type { RequestContext } from '../common/types/request-context.js';
import { Schedule } from '../publishing/schemas/schedule.schema.js';

/** PDF DSH-1 / A-18: per-tenant counts of language variants by derived status. */
@Injectable()
export class DashboardService {
  constructor(
    @InjectModel(Content.name) private readonly contentModel: Model<Content>,
    @InjectModel(Schedule.name) private readonly scheduleModel: Model<Schedule>,
  ) {}

  async stats(ctx: RequestContext, language?: string) {
    const match: Record<string, unknown> = { tenantId: ctx.tenantId, deletedAt: null };
    if (language) match.language = language;
    const scheduleMatch: Record<string, unknown> = { tenantId: ctx.tenantId, status: 'pending' };
    if (language) scheduleMatch.language = language;

    const [byStatus, live, pendingSchedules] = await Promise.all([
      this.contentModel.aggregate<{ _id: ContentStatus; count: number }>([
        { $match: match },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      this.contentModel.countDocuments({ ...match, publishedVersionId: { $ne: null } }),
      this.scheduleModel.countDocuments(scheduleMatch),
    ]);
    const counts = Object.fromEntries(CONTENT_STATUSES.map((s) => [s, 0])) as Record<ContentStatus, number>;
    for (const row of byStatus) counts[row._id] = row.count;
    const total = byStatus.reduce((sum, r) => sum + r.count, 0);
    return { language: language ?? null, total, ...counts, live, pendingSchedules };
  }
}
