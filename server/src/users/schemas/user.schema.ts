import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { TENANT_ROLES, type TenantRole } from '../../common/constants/roles.js';

@Schema({ collection: 'users', timestamps: true })
export class User {
  @Prop({ type: String, required: true, unique: true, lowercase: true, trim: true })
  email: string;

  @Prop({ type: String, required: true, select: false })
  passwordHash: string;

  @Prop({ type: String, required: true, trim: true, maxlength: 100 })
  name: string;

  @Prop({ type: Boolean, default: false })
  isSuperAdmin: boolean;

  /** Exactly one tenant for tenant users; null for Super Admin (PDF AUTH-3). */
  @Prop({ type: Types.ObjectId, ref: 'Tenant', default: null })
  tenantId: Types.ObjectId | null;

  @Prop({ type: String, enum: [...TENANT_ROLES, null], default: null })
  role: TenantRole | null;

  /** Incremented on logout; JWTs carrying an older value are rejected. */
  @Prop({ type: Number, default: 0 })
  tokenVersion: number;

  createdAt: Date;
  updatedAt: Date;
}

export type UserDocument = HydratedDocument<User>;
export const UserSchema = SchemaFactory.createForClass(User);
UserSchema.index({ tenantId: 1, role: 1 });

UserSchema.pre('validate', function () {
  if (this.isSuperAdmin) {
    if (this.tenantId || this.role) throw new Error('A Super Admin has no tenant membership');
  } else if (!this.tenantId || !this.role) {
    throw new Error('A tenant user must have exactly one tenant and one role');
  }
});
