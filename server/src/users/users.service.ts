import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import bcrypt from 'bcryptjs';
import { Model, Types } from 'mongoose';
import { AuditService } from '../audit/audit.service.js';
import { isDuplicateKeyError } from '../common/mongo-errors.js';
import type { AuthUser, RequestContext } from '../common/types/request-context.js';
import { TransactionService } from '../database/transaction.service.js';
import type { ChangeRoleDto, CreateUserDto } from './dto/user.dto.js';
import { User } from './schemas/user.schema.js';
import { toUserResponse, type UserResponse } from './user-response.js';

export const BCRYPT_COST = 10;

@Injectable()
export class UsersService {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<User>,
    private readonly tx: TransactionService,
    private readonly audit: AuditService,
  ) {}

  async findAuthUser(id: string): Promise<AuthUser | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    const user = await this.userModel.findById(id).lean();
    if (!user) return null;
    return {
      id: String(user._id),
      email: user.email,
      name: user.name,
      isSuperAdmin: user.isSuperAdmin,
      tenantId: user.tenantId ? String(user.tenantId) : null,
      role: user.role,
      tokenVersion: user.tokenVersion,
    };
  }

  findByEmailWithPassword(email: string) {
    return this.userModel.findOne({ email: email.trim().toLowerCase() }).select('+passwordHash').lean();
  }

  /** Server-side logout: invalidates every JWT carrying this tokenVersion. */
  async bumpTokenVersion(userId: string, tokenVersion: number): Promise<void> {
    await this.userModel.updateOne({ _id: userId, tokenVersion }, { $inc: { tokenVersion: 1 } });
  }

  async listForTenant(tenantId: Types.ObjectId): Promise<UserResponse[]> {
    const users = await this.userModel.find({ tenantId }).sort({ role: 1, email: 1 }).lean();
    return users.map(toUserResponse);
  }

  async create(ctx: RequestContext, dto: CreateUserDto): Promise<UserResponse> {
    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_COST);
    try {
      const user = await this.tx.run(async (session) => {
        const [created] = await this.userModel.create(
          [{ email: dto.email, name: dto.name, passwordHash, isSuperAdmin: false, tenantId: ctx.tenantId, role: dto.role }],
          { session },
        );
        await this.audit.record(session, {
          tenantId: ctx.tenantId,
          actor: { id: ctx.user.id, email: ctx.user.email },
          action: 'user.created',
          targetType: 'User',
          targetId: created._id,
          metadata: { email: created.email, role: created.role },
        });
        return created;
      });
      return toUserResponse(user.toObject());
    } catch (error) {
      if (isDuplicateKeyError(error)) throw new ConflictException('Email is already in use');
      throw error;
    }
  }

  async changeRole(ctx: RequestContext, userId: Types.ObjectId, dto: ChangeRoleDto): Promise<UserResponse> {
    if (String(userId) === ctx.user.id) {
      throw new BadRequestException('You cannot change your own role');
    }
    return this.tx.run(async (session) => {
      // Tenant filter makes users of other tenants indistinguishable from missing ones (BR-1).
      const existing = await this.userModel.findOne({ _id: userId, tenantId: ctx.tenantId }).session(session).lean();
      if (!existing) throw new NotFoundException('User not found');
      if (existing.role === dto.role) return toUserResponse(existing);

      const updated = await this.userModel
        .findOneAndUpdate({ _id: userId, tenantId: ctx.tenantId }, { $set: { role: dto.role } }, { returnDocument: 'after', session })
        .lean();
      if (!updated) throw new NotFoundException('User not found');
      await this.audit.record(session, {
        tenantId: ctx.tenantId,
        actor: { id: ctx.user.id, email: ctx.user.email },
        action: 'user.role_changed',
        targetType: 'User',
        targetId: userId,
        metadata: { from: existing.role, to: dto.role },
      });
      return toUserResponse(updated);
    });
  }
}
