import { redactSecrets } from '../common/logging/safe-error.js';
import { existsSync } from 'node:fs';
import mongoose from 'mongoose';
import { seedDevelopmentData } from './seed-data.js';

// Development-only seed. Usage: `npm run seed` (reads server/.env).
if (existsSync('.env')) process.loadEnvFile('.env');

async function main() {
  if ((process.env.NODE_ENV ?? 'development') === 'production') {
    throw new Error('Refusing to seed: NODE_ENV=production. The seed is for development only.');
  }
  const uri = process.env.MONGODB_URI;
  const password = process.env.SEED_PASSWORD;
  if (!uri) throw new Error('MONGODB_URI is required.');
  if (!password) throw new Error('SEED_PASSWORD is required (development-only shared password for seeded accounts).');

  const connection = await mongoose.createConnection(uri).asPromise();
  try {
    const result = await seedDevelopmentData(connection, password);
    console.log('Seeded tenants:', Object.entries(result.tenants).map(([slug, t]) => `${t.name} (${slug})`).join(', '));
    console.table(result.users);
    console.log('All seeded accounts use the SEED_PASSWORD value.');
  } finally {
    await connection.close();
  }
}

main().catch((error: unknown) => {
  console.error(redactSecrets(error instanceof Error ? error.message : String(error)));
  process.exit(1);
});
