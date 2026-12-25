import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import mongoose from 'mongoose';
import { Db } from '../../src/database/db.service.js';
import { readSeed, SEED_FILES, seedDatabase } from '../../src/database/seed.js';
import { testMongoUri } from '../support/test-db.js';

const uri = testMongoUri();
const connections: mongoose.Connection[] = [];

/** What the server does at every start. */
async function start(): Promise<Db> {
  const connection = await mongoose.createConnection(uri, { serverSelectionTimeoutMS: 5000 }).asPromise();
  connections.push(connection);
  const db = new Db(connection);
  await db.prepare(seedDatabase);
  return db;
}

async function counts(db: Db): Promise<Record<string, number>> {
  const entries = SEED_FILES.map(async (name) => [name, await db[name as 'users'].countDocuments()]);
  return Object.fromEntries(await Promise.all(entries));
}

let db: Db;

before(async () => {
  db = await start();
});

after(async () => {
  await connections[0]?.dropDatabase();
  await Promise.all(connections.map((connection) => connection.close()));
});

test('an empty database is filled, and the counters start after it', async () => {
  const expected = Object.fromEntries(SEED_FILES.map((name) => [name, readSeed(name).length]));
  assert.deepEqual(await counts(db), expected);
  assert.equal((await db.parameters.findById('EMAIL_FROM').lean())?.value, 'sbrwserver@sbrw.com');
});

test('a second start changes nothing, also not what the operator changed', async () => {
  await db.parameters.updateOne({ _id: 'EMAIL_FROM' }, { value: 'me@example.org' });
  await db.products.deleteOne({ _id: 1026 });
  const before = await counts(db);

  const again = await start();

  assert.deepEqual(await counts(again), before);
  assert.equal((await again.parameters.findById('EMAIL_FROM').lean())?.value, 'me@example.org');
});

test('a start that was interrupted is completed, and ids go on after the highest one', async () => {
  const half = readSeed('products').slice(0, 1856).map((row) => row._id as number);
  await db.products.deleteMany({ _id: { $nin: half } });
  await db.connection.db!.collection<{ _id: string }>('meta').updateOne({ _id: 'seed' }, { $pull: { done: 'products' } } as object);

  const again = await start();

  assert.equal(await again.products.countDocuments(), 3712);
  assert.equal(await again.nextId('products'), 7377);
});
