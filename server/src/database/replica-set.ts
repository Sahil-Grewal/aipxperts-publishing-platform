import type { Connection } from 'mongoose';

/** Returns the replica set name, or null for a standalone server. */
export async function getReplicaSetName(connection: Connection): Promise<string | null> {
  const db = connection.db;
  if (!db) return null;
  const hello = await db.admin().command({ hello: 1 });
  return typeof hello.setName === 'string' ? hello.setName : null;
}
