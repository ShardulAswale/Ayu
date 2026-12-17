#!/usr/bin/env node
import { createHash, createHmac, randomBytes } from 'node:crypto';
import * as argon2 from 'argon2';
import { MongoClient } from 'mongodb';
import { buildSyntheticDataset, SYNTHETIC_DATASET_VERSION, syntheticRecordCounts, syntheticUsers } from './synthetic-data.mjs';

const clean = process.argv.includes('--clean');
const uri = process.env.MONGODB_URI || '';
const confirmation = `replace-${SYNTHETIC_DATASET_VERSION}`;

function assertConfiguration() {
  if (!/^mongodb(?:\+srv)?:\/\//.test(uri)) throw new Error('MONGODB_URI must be a MongoDB connection string.');
  const databaseName = decodeURIComponent(new URL(uri).pathname.slice(1).split('/')[0] || '');
  if (!databaseName || process.env.AYU_SYNTHETIC_CONFIRM_DATABASE !== databaseName) {
    throw new Error('AYU_SYNTHETIC_CONFIRM_DATABASE must exactly match the database selected by MONGODB_URI.');
  }
  const host = process.env.AYU_SYNTHETIC_CONFIRM_HOST || '';
  if (host.length < 4 || !uri.includes(host)) throw new Error('AYU_SYNTHETIC_CONFIRM_HOST must identify the intended MongoDB host.');
  if (process.env.AYU_SYNTHETIC_SEED_CONFIRM !== confirmation) {
    throw new Error(`Set AYU_SYNTHETIC_SEED_CONFIRM=${confirmation}.`);
  }
  if (process.env.NODE_ENV === 'production' && process.env.AYU_SYNTHETIC_ALLOW_PRODUCTION_RUNTIME !== 'synthetic-test-only') {
    throw new Error('Refusing a production runtime without AYU_SYNTHETIC_ALLOW_PRODUCTION_RUNTIME=synthetic-test-only.');
  }
  if (!clean) {
    if (!process.env.AUTH_PASSWORD_PEPPER || process.env.AUTH_PASSWORD_PEPPER.length < 32) throw new Error('AUTH_PASSWORD_PEPPER must match the API.');
    if (!process.env.AYU_SYNTHETIC_PASSWORD || process.env.AYU_SYNTHETIC_PASSWORD.length < 12) throw new Error('AYU_SYNTHETIC_PASSWORD must contain at least 12 characters.');
  }
  return databaseName;
}

async function passwordHash() {
  const digest = createHmac('sha256', process.env.AUTH_PASSWORD_PEPPER).update(process.env.AYU_SYNTHETIC_PASSWORD, 'utf8').digest();
  return argon2.hash(digest, { type: argon2.argon2id, memoryCost: 65536, timeCost: 3, parallelism: 1 });
}

async function main() {
  const databaseName = assertConfiguration();
  const activationToken = randomBytes(32).toString('base64url');
  const dataset = buildSyntheticDataset({
    passwordHash: clean ? 'unused-cleanup-hash' : await passwordHash(),
    activationTokenHash: createHash('sha256').update(activationToken).digest('hex'),
  });
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10_000 });
  await client.connect();
  try {
    const db = client.db(databaseName);
    if (!clean) {
      const seededIds = new Set(dataset.Users.map(user => String(user._id)));
      const conflicts = await db.collection('Users').find({
        email: { $in: syntheticUsers.map(user => user.email) },
        _id: { $nin: dataset.Users.map(user => user._id) },
      }, { projection: { _id: 1, email: 1 } }).toArray();
      if (conflicts.length) throw new Error(`Synthetic email already belongs to another record: ${conflicts.map(item => item.email).join(', ')}`);
      if (seededIds.size !== dataset.Users.length) throw new Error('Synthetic user IDs are not unique.');
      for (const [collectionName, records] of Object.entries(dataset)) {
        if (!records.length) continue;
        await db.collection(collectionName).bulkWrite(records.map(record => ({
          replaceOne: { filter: { _id: record._id }, replacement: record, upsert: true },
        })), { ordered: true });
      }
      process.stdout.write(`${JSON.stringify({
        action: 'seeded', dataset: SYNTHETIC_DATASET_VERSION, database: databaseName,
        counts: syntheticRecordCounts(dataset), accounts: syntheticUsers.map(({ email, role, active }) => ({ email, role, active })),
        pendingPatientActivationToken: activationToken,
      }, null, 2)}\n`);
      return;
    }
    const deleted = {};
    for (const [collectionName, records] of Object.entries(dataset).reverse()) {
      const result = await db.collection(collectionName).deleteMany({ _id: { $in: records.map(record => record._id) } });
      deleted[collectionName] = result.deletedCount;
    }
    process.stdout.write(`${JSON.stringify({ action: 'cleaned', dataset: SYNTHETIC_DATASET_VERSION, database: databaseName, deleted }, null, 2)}\n`);
  } finally {
    await client.close();
  }
}

main().catch(error => {
  process.stderr.write(`Synthetic seed failed: ${error.message}\n`);
  process.exitCode = 1;
});
