import bcrypt from 'bcryptjs';
import type { Connection, Model } from 'mongoose';
import { defaultRolePermissions } from '../common/constants/permissions.js';
import type { TenantRole } from '../common/constants/roles.js';
import { Tenant, TenantSchema } from '../tenants/schemas/tenant.schema.js';
import { User, UserSchema } from '../users/schemas/user.schema.js';

/**
 * DEVELOPMENT-ONLY seed (PDF TEN-1, SUB-4): a Super Admin and two tenants, each
 * with a Tenant Admin, two Editors (to demonstrate the self-approval rule), a
 * Reviewer and a Publisher. All accounts share one password supplied by the
 * caller (SEED_PASSWORD); nothing secret is hard-coded. Idempotent: re-running
 * resets these accounts to the seeded state without touching other data.
 */
export const SEED_SUPER_ADMIN_EMAIL = 'superadmin@platform.test';

export const SEED_TENANTS = [
  { slug: 'acme', name: 'Acme Media' },
  { slug: 'globex', name: 'Globex News' },
] as const;

const TENANT_USERS: { local: string; name: string; role: TenantRole }[] = [
  { local: 'admin', name: 'Tenant Admin', role: 'tenant_admin' },
  { local: 'editor', name: 'Editor', role: 'editor' },
  { local: 'editor2', name: 'Second Editor', role: 'editor' },
  { local: 'reviewer', name: 'Reviewer', role: 'reviewer' },
  { local: 'publisher', name: 'Publisher', role: 'publisher' },
];

export interface SeedResult {
  tenants: Record<string, { id: string; name: string }>;
  users: { email: string; role: string; tenant: string | null }[];
}

function modelFor<T>(connection: Connection, name: string, schema: import('mongoose').Schema<T>): Model<T> {
  return (connection.models[name] as Model<T>) ?? connection.model<T>(name, schema);
}

export async function seedDevelopmentData(connection: Connection, password: string): Promise<SeedResult> {
  if (!password || password.length < 8) throw new Error('Seed password must be at least 8 characters.');
  const tenantModel = modelFor(connection, Tenant.name, TenantSchema);
  const userModel = modelFor(connection, User.name, UserSchema);
  await Promise.all([tenantModel.init(), userModel.init()]);

  const passwordHash = await bcrypt.hash(password, 10);
  const result: SeedResult = { tenants: {}, users: [] };

  await userModel.findOneAndUpdate(
    { email: SEED_SUPER_ADMIN_EMAIL },
    { $set: { name: 'Super Admin', passwordHash, isSuperAdmin: true, tenantId: null, role: null }, $setOnInsert: { tokenVersion: 0 } },
    { upsert: true },
  );
  result.users.push({ email: SEED_SUPER_ADMIN_EMAIL, role: 'super_admin', tenant: null });

  for (const { slug, name } of SEED_TENANTS) {
    const tenant = await tenantModel.findOneAndUpdate(
      { slug },
      {
        $set: { name },
        $setOnInsert: {
          settings: { allowSelfApproval: false, enabledLanguages: ['en', 'pt'] },
          rolePermissions: defaultRolePermissions(),
        },
      },
      { upsert: true, returnDocument: 'after' },
    );
    result.tenants[slug] = { id: String(tenant!._id), name };

    for (const user of TENANT_USERS) {
      const email = `${user.local}@${slug}.test`;
      await userModel.findOneAndUpdate(
        { email },
        {
          $set: { name: `${name} ${user.name}`, passwordHash, isSuperAdmin: false, tenantId: tenant!._id, role: user.role },
          $setOnInsert: { tokenVersion: 0 },
        },
        { upsert: true },
      );
      result.users.push({ email, role: user.role, tenant: slug });
    }
  }
  return result;
}
