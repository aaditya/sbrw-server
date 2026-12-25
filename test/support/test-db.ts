import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { Db } from '../../src/database/db.service.js';

/** The URI of a database with a random name on the server of TEST_MONGO_URI. */
export function testMongoUri(): string {
  const base = process.env['TEST_MONGO_URI'];
  if (!base) {
    throw new Error('TEST_MONGO_URI is not set: the e2e tests need a MongoDB, for example mongodb://127.0.0.1:27017');
  }
  const url = new URL(base);
  url.pathname = `/sbrw-test-${randomBytes(8).toString('hex')}`;
  return url.toString();
}

export async function openTestDb(): Promise<{ db: Db; uri: string; close(): Promise<void> }> {
  const uri = testMongoUri();
  const connection = await mongoose.createConnection(uri, { serverSelectionTimeoutMS: 5000 }).asPromise();
  const db = new Db(connection);
  await db.prepare();
  return {
    db,
    uri,
    close: async () => {
      await connection.dropDatabase();
      await connection.close();
    },
  };
}
