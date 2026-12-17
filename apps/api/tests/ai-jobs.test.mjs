import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('reflect-metadata');
const { Types } = require('mongoose');
const { AiJobService } = require('../dist/ai/ai-job.service.js');
const { WorkerAuthGuard } = require('../dist/ai/worker-auth.guard.js');

test('worker authentication stores only a token hash and identifies the scoped worker', () => {
  const secret = 'a'.repeat(40);
  const hash = createHash('sha256').update(secret).digest('hex');
  const guard = new WorkerAuthGuard({ get: key => key === 'AI_WORKER_TOKENS' ? `rtx2060:${hash}` : undefined });
  const req = { header: () => `Bearer rtx2060.${secret}` };
  const context = { switchToHttp: () => ({ getRequest: () => req }) };
  assert.equal(guard.canActivate(context), true);
  assert.equal(req.aiWorkerId, 'rtx2060');
  assert.throws(() => guard.canActivate({
    switchToHttp: () => ({ getRequest: () => ({ header: () => 'Bearer rtx2060.wrong-token-value-that-is-long-enough' }) }),
  }), { name: 'UnauthorizedException' });
});

test('worker result keeps observations separate and attaches only catalogue-owned IDs', async () => {
  const foodId = new Types.ObjectId();
  const job = {
    _id: new Types.ObjectId(), status: 'claimed', claimedBy: 'rtx2060',
    inputImage: { provider: 'oci', key: 'meal-images/example.webp', size: 100, sha256: 'a'.repeat(64) },
    save: async () => {},
  };
  const jobs = { findOne: () => Promise.resolve(job) };
  let foodQueries = 0;
  const connection = { db: { collection: name => ({
    find: () => ({ limit: () => ({ toArray: async () => name === 'Foods'
      ? (++foodQueries === 1 ? [{ _id: foodId, name: 'Cooked rice' }] : []) : [] }) }),
  }) } };
  const service = new AiJobService(connection, jobs, {}, {});
  await service.complete(String(job._id), 'rtx2060', {
    model: 'qwen3-vl:4b-instruct-q4_K_M',
    observations: [
      { name: 'Cooked rice', alternatives: ['rice'], uncertainty: 'low' },
      { name: 'dal', alternatives: [], uncertainty: 'medium' },
    ],
  });
  assert.equal(job.status, 'succeeded');
  assert.equal(job.inputImage, undefined);
  assert.equal(job.result.items.length, 2);
  assert.equal(job.result.items[0].catalogueMatches[0].recordId, String(foodId));
  assert.equal(job.result.items[1].catalogueMatches.length, 0);
  assert.equal(JSON.stringify(job.result).includes('nutrition'), false);
});
