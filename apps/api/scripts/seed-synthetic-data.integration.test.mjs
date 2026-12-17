import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import test from 'node:test';
import { MongoClient } from 'mongodb';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { buildSyntheticDataset, SYNTHETIC_DATASET_VERSION } from './synthetic-data.mjs';

const exec = promisify(execFile);
const confirmation = `replace-${SYNTHETIC_DATASET_VERSION}`;

test('CLI seeds idempotently and cleans only reserved records', { timeout: 120_000 }, async () => {
  const mongod = await MongoMemoryServer.create({ binary: { version: '7.0.24' }, instance: { dbName: 'Ayu' } });
  const uri = mongod.getUri('Ayu');
  const env = {
    ...process.env,
    NODE_ENV: 'test', MONGODB_URI: uri,
    AUTH_PASSWORD_PEPPER: 'synthetic-integration-password-pepper-123456789',
    AYU_SYNTHETIC_PASSWORD: 'Synthetic-test-password-123!',
    AYU_SYNTHETIC_CONFIRM_DATABASE: 'Ayu', AYU_SYNTHETIC_CONFIRM_HOST: '127.0.0.1',
    AYU_SYNTHETIC_SEED_CONFIRM: confirmation,
  };
  const client = new MongoClient(uri);
  try {
    const first = await exec(process.execPath, ['scripts/seed-synthetic-data.mjs'], { cwd: new URL('..', import.meta.url), env });
    const firstResult = JSON.parse(first.stdout);
    assert.equal(firstResult.action, 'seeded');
    assert.match(firstResult.pendingPatientActivationToken, /^[A-Za-z0-9_-]{40,}$/);

    const second = await exec(process.execPath, ['scripts/seed-synthetic-data.mjs'], { cwd: new URL('..', import.meta.url), env });
    assert.equal(JSON.parse(second.stdout).action, 'seeded');

    await client.connect();
    const expected = buildSyntheticDataset({ passwordHash: 'x', activationTokenHash: 'a'.repeat(64) });
    for (const [collection, records] of Object.entries(expected)) {
      assert.equal(await client.db('Ayu').collection(collection).countDocuments({ _id: { $in: records.map(record => record._id) } }), records.length);
    }

    const cleaned = await exec(process.execPath, ['scripts/seed-synthetic-data.mjs', '--clean'], { cwd: new URL('..', import.meta.url), env });
    assert.equal(JSON.parse(cleaned.stdout).action, 'cleaned');
    for (const [collection, records] of Object.entries(expected)) {
      assert.equal(await client.db('Ayu').collection(collection).countDocuments({ _id: { $in: records.map(record => record._id) } }), 0);
    }
  } finally {
    await client.close();
    await mongod.stop();
  }
});

test('CLI refuses production mode without the explicit synthetic-only flag', async () => {
  await assert.rejects(exec(process.execPath, ['scripts/seed-synthetic-data.mjs', '--clean'], {
    cwd: new URL('..', import.meta.url),
    env: {
      ...process.env, NODE_ENV: 'production', MONGODB_URI: 'mongodb://fixture.invalid/Ayu',
      AYU_SYNTHETIC_CONFIRM_DATABASE: 'Ayu', AYU_SYNTHETIC_CONFIRM_HOST: 'fixture.invalid',
      AYU_SYNTHETIC_SEED_CONFIRM: confirmation,
    },
  }), error => /Refusing a production runtime/.test(error.stderr));
});
