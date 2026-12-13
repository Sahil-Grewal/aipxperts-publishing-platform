import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { ClientSession, Model } from 'mongoose';
import { Types } from 'mongoose';
import { AuditLog } from './schemas/audit-log.schema.js';

export interface AuditActor {
  id: string | null;
  email: string;
}

export interface AuditEntry {
  tenantId: Types.ObjectId | string | null;
  actor: AuditActor;
  action: string;
  targetType: string;
  targetId: Types.ObjectId | string;
  metadata?: Record<string, unknown>;
}

export const SYSTEM_SCHEDULER_ACTOR: AuditActor = { id: null, email: 'system:scheduler' };

/**
 * Mandatory audit recording (PDF AUD-1/AUD-2). The `session` argument is
 * required: audit writes must share the transaction of the business change
 * (architecture §7), so a failed audit write rolls the change back.
 */
@Injectable()
export class AuditService {
  constructor(@InjectModel(AuditLog.name) private readonly auditModel: Model<AuditLog>) {}

  async record(session: ClientSession, entry: AuditEntry): Promise<void> {
    if (!session) throw new Error('AuditService.record requires a transaction session');
    await this.auditModel.create(
      [
        {
          tenantId: entry.tenantId ? new Types.ObjectId(String(entry.tenantId)) : null,
          actorId: entry.actor.id ? new Types.ObjectId(entry.actor.id) : null,
          actorEmail: entry.actor.email,
          action: entry.action,
          targetType: entry.targetType,
          targetId: new Types.ObjectId(String(entry.targetId)),
          metadata: entry.metadata ?? {},
        },
      ],
      { session },
    );
  }

  async list(tenantId: Types.ObjectId, page: number, limit: number, action?: string) {
    const filter: Record<string, unknown> = { tenantId };
    if (action) filter.action = action;
    const [items, total] = await Promise.all([
      this.auditModel
        .find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.auditModel.countDocuments(filter),
    ]);
    return {
      items: items.map((log) => ({
        id: String(log._id),
        tenantId: log.tenantId ? String(log.tenantId) : null,
        actorId: log.actorId ? String(log.actorId) : null,
        actorEmail: log.actorEmail,
        action: log.action,
        targetType: log.targetType,
        targetId: String(log.targetId),
        metadata: log.metadata,
        createdAt: log.createdAt,
      })),
      total,
      page,
      limit,
    };
  }
}
