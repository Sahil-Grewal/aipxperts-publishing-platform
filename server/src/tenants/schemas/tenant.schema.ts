import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { DEFAULT_TENANT_LANGUAGES, PLATFORM_LANGUAGES } from '../../common/constants/languages.js';
import { defaultRolePermissions, type RolePermissionMap } from '../../common/constants/permissions.js';

@Schema({ _id: false })
export class TenantSettings {
  /** PDF APR-5 default: self-approval is blocked. */
  @Prop({ type: Boolean, default: false })
  allowSelfApproval: boolean;

  @Prop({ type: [String], enum: PLATFORM_LANGUAGES, default: () => [...DEFAULT_TENANT_LANGUAGES] })
  enabledLanguages: string[];
}
const TenantSettingsSchema = SchemaFactory.createForClass(TenantSettings);

@Schema({ collection: 'tenants', timestamps: true })
export class Tenant {
  @Prop({ type: String, required: true, trim: true, maxlength: 100 })
  name: string;

  @Prop({ type: String, required: true, unique: true, lowercase: true, trim: true })
  slug: string;

  @Prop({ type: TenantSettingsSchema, default: () => ({}) })
  settings: TenantSettings;

  /** Tenant-specific role → permission map (PDF TEN-2, our assumption A-4). */
  @Prop({
    type: {
      tenant_admin: [String],
      editor: [String],
      reviewer: [String],
      publisher: [String],
    },
    default: defaultRolePermissions,
  })
  rolePermissions: RolePermissionMap;

  createdAt: Date;
  updatedAt: Date;
}

export type TenantDocument = HydratedDocument<Tenant>;
export const TenantSchema = SchemaFactory.createForClass(Tenant);
