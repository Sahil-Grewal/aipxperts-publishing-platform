import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AuditService } from '../audit/audit.service.js';
import {
  CONFIGURABLE_PERMISSIONS,
  IMPLICIT_PERMISSIONS,
  LOCKED_PERMISSIONS,
  defaultRolePermissions,
  type Permission,
} from '../common/constants/permissions.js';
import { TENANT_ROLES, isTenantRole, type TenantRole } from '../common/constants/roles.js';
import { isDuplicateKeyError } from '../common/mongo-errors.js';
import type { AuthUser, RequestContext } from '../common/types/request-context.js';
import { TransactionService } from '../database/transaction.service.js';
import type { CreateTenantDto, RenameTenantDto, UpdateTenantSettingsDto } from './dto/tenant.dto.js';
import { Tenant } from './schemas/tenant.schema.js';

type TenantLean = Tenant & { _id: Types.ObjectId };

function toTenantResponse(tenant: TenantLean) {
  return {
    id: String(tenant._id),
    name: tenant.name,
    slug: tenant.slug,
    settings: {
      allowSelfApproval: tenant.settings?.allowSelfApproval ?? false,
      enabledLanguages: tenant.settings?.enabledLanguages ?? [],
    },
    createdAt: tenant.createdAt,
  };
}

const actorOf = (user: AuthUser) => ({ id: user.id, email: user.email });

@Injectable()
export class TenantsService {
  constructor(
    @InjectModel(Tenant.name) private readonly tenantModel: Model<Tenant>,
    private readonly tx: TransactionService,
    private readonly audit: AuditService,
  ) {}

  findById(id: Types.ObjectId): Promise<TenantLean | null> {
    return this.tenantModel.findById(id).lean<TenantLean>();
  }

  async getById(id: Types.ObjectId) {
    const tenant = await this.findById(id);
    if (!tenant) throw new NotFoundException('Tenant not found');
    return toTenantResponse(tenant);
  }

  // ---- Platform (Super Admin) ------------------------------------------------

  async list() {
    const tenants = await this.tenantModel.find().sort({ name: 1 }).lean<TenantLean[]>();
    return tenants.map(toTenantResponse);
  }

  async create(actor: AuthUser, dto: CreateTenantDto) {
    try {
      const tenant = await this.tx.run(async (session) => {
        const [created] = await this.tenantModel.create(
          [{ name: dto.name, slug: dto.slug, rolePermissions: defaultRolePermissions() }],
          { session },
        );
        await this.audit.record(session, {
          tenantId: created._id,
          actor: actorOf(actor),
          action: 'tenant.created',
          targetType: 'Tenant',
          targetId: created._id,
          metadata: { name: created.name, slug: created.slug },
        });
        return created;
      });
      return toTenantResponse(tenant.toObject() as TenantLean);
    } catch (error) {
      if (isDuplicateKeyError(error)) throw new ConflictException('Tenant slug already exists');
      throw error;
    }
  }

  async rename(actor: AuthUser, id: Types.ObjectId, dto: RenameTenantDto) {
    return this.tx.run(async (session) => {
      const before = await this.tenantModel.findById(id).session(session).lean<TenantLean>();
      if (!before) throw new NotFoundException('Tenant not found');
      const updated = await this.tenantModel
        .findByIdAndUpdate(id, { $set: { name: dto.name } }, { returnDocument: 'after', session })
        .lean<TenantLean>();
      await this.audit.record(session, {
        tenantId: id,
        actor: actorOf(actor),
        action: 'tenant.updated',
        targetType: 'Tenant',
        targetId: id,
        metadata: { from: before.name, to: dto.name },
      });
      return toTenantResponse(updated!);
    });
  }

  // ---- Tenant-scoped (current tenant from RequestContext) --------------------

  async updateSettings(ctx: RequestContext, dto: UpdateTenantSettingsDto) {
    const set: Record<string, unknown> = {};
    if (dto.allowSelfApproval !== undefined) set['settings.allowSelfApproval'] = dto.allowSelfApproval;
    if (dto.enabledLanguages !== undefined) set['settings.enabledLanguages'] = dto.enabledLanguages;
    if (!Object.keys(set).length) throw new BadRequestException('No settings provided');

    return this.tx.run(async (session) => {
      const before = await this.tenantModel.findById(ctx.tenantId).session(session).lean<TenantLean>();
      if (!before) throw new NotFoundException('Tenant not found');
      const updated = await this.tenantModel
        .findByIdAndUpdate(ctx.tenantId, { $set: set }, { returnDocument: 'after', session })
        .lean<TenantLean>();
      await this.audit.record(session, {
        tenantId: ctx.tenantId,
        actor: actorOf(ctx.user),
        action: 'tenant.settings_changed',
        targetType: 'Tenant',
        targetId: ctx.tenantId,
        metadata: { before: before.settings, after: updated!.settings },
      });
      return toTenantResponse(updated!);
    });
  }

  async getRolePermissions(tenantId: Types.ObjectId) {
    const tenant = await this.findById(tenantId);
    if (!tenant) throw new NotFoundException('Tenant not found');
    return {
      roles: TENANT_ROLES,
      configurablePermissions: CONFIGURABLE_PERMISSIONS,
      implicitPermissions: IMPLICIT_PERMISSIONS,
      lockedPermissions: LOCKED_PERMISSIONS,
      rolePermissions: tenant.rolePermissions,
    };
  }

  async updateRolePermissions(ctx: RequestContext, role: string, permissions: string[]) {
    if (!isTenantRole(role)) throw new BadRequestException(`Unknown role "${role}"`);
    const unknown = permissions.filter((p) => !(CONFIGURABLE_PERMISSIONS as readonly string[]).includes(p));
    if (unknown.length) throw new BadRequestException(`Not configurable: ${unknown.join(', ')}`);
    const locked = LOCKED_PERMISSIONS[role as TenantRole] ?? [];
    const missingLocked = locked.filter((p) => !permissions.includes(p));
    if (missingLocked.length) {
      throw new BadRequestException(`Cannot remove locked permissions from ${role}: ${missingLocked.join(', ')}`);
    }
    const next = [...new Set(permissions)].sort() as Permission[];

    return this.tx.run(async (session) => {
      const before = await this.tenantModel.findById(ctx.tenantId).session(session).lean<TenantLean>();
      if (!before) throw new NotFoundException('Tenant not found');
      const updated = await this.tenantModel
        .findByIdAndUpdate(ctx.tenantId, { $set: { [`rolePermissions.${role}`]: next } }, { returnDocument: 'after', session })
        .lean<TenantLean>();
      await this.audit.record(session, {
        tenantId: ctx.tenantId,
        actor: actorOf(ctx.user),
        action: 'role.permissions_changed',
        targetType: 'Tenant',
        targetId: ctx.tenantId,
        metadata: { role, before: before.rolePermissions?.[role as TenantRole] ?? [], after: next },
      });
      return { role, permissions: updated!.rolePermissions[role as TenantRole] };
    });
  }
}
