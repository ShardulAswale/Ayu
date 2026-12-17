import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
process.env.AUTH_RATE_LIMIT = '100';
require('reflect-metadata');
const request = require('supertest');
const { NestFactory } = require('@nestjs/core');
const { getConnectionToken } = require('@nestjs/mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { Types } = require('mongoose');
const { AppModule } = require('../dist/app.module.js');
const { configureHttpApplication } = require('../dist/app.setup.js');
const { PasswordService } = require('../dist/auth/password.service.js');
const { MfaService } = require('../dist/auth/mfa.service.js');

const SESSION_SECRET = 'http-safety-net-session-secret-at-least-32-characters';
const PASSWORD_PEPPER = 'http-safety-net-password-pepper-at-least-32-characters';
const PASSWORD = 'Ayu-test-password-123!';

let mongod;
let app;
let db;
let patientId;
let otherPatientId;
let adminId;

before(async () => {
  // Pin the test engine independently of the driver. MongoDB 7 is supported
  // by Atlas and avoids workstation-specific MongoDB 8 runtime requirements.
  mongod = await MongoMemoryServer.create({ binary: { version: '7.0.24' }, instance: { dbName: 'Ayu' } });
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = mongod.getUri('Ayu');
  process.env.SESSION_SECRET = SESSION_SECRET;
  process.env.AUTH_PASSWORD_PEPPER = PASSWORD_PEPPER;
  process.env.MFA_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  process.env.SWAGGER_ENABLED = 'false';
  process.env.SESSION_STORE = 'memory';
  process.env.CORS_ORIGINS = 'http://localhost:5173';

  app = await NestFactory.create(AppModule, { logger: false });
  configureHttpApplication(app);
  await app.init();

  const connection = app.get(getConnectionToken());
  db = connection.db;
  const passwords = app.get(PasswordService);
  const passwordHash = await passwords.hash(PASSWORD);
  patientId = new Types.ObjectId();
  otherPatientId = new Types.ObjectId();
  adminId = new Types.ObjectId();
  await db.collection('Users').insertMany([
    { _id: patientId, email: 'patient@example.test', passwordHash, role: 'patient', active: true, sessionVersion: 0 },
    { _id: otherPatientId, email: 'other@example.test', passwordHash, role: 'patient', active: true, sessionVersion: 0 },
    { _id: adminId, email: 'admin@example.test', passwordHash, role: 'admin', active: true, sessionVersion: 0, mfaEnabled: false },
  ]);
});

after(async () => {
  if (app) await app.close();
  if (mongod) await mongod.stop();
});

async function login(email = 'patient@example.test') {
  const agent = request.agent(app.getHttpServer());
  const bootstrap = await agent.get('/auth/csrf').expect(200);
  assert.match(bootstrap.body.csrfToken, /^[a-f0-9]{64}$/);
  const response = await agent.post('/auth/login')
    .set('x-ayu-csrf', bootstrap.body.csrfToken)
    .send({ email, password: PASSWORD })
    .expect(200);
  return { agent, csrf: response.body.csrfToken };
}

test('health is public while protected route groups require authentication', async () => {
  await request(app.getHttpServer()).get('/health').expect(200, { status: 'ok', service: 'ayu-api' });
  await request(app.getHttpServer()).get('/dashboard/summary').expect(401);
  await request(app.getHttpServer()).get('/workspace/entries').expect(401);
});

test('login requires CSRF and creates a usable server-side session', async () => {
  await request(app.getHttpServer()).post('/auth/login')
    .send({ email: 'patient@example.test', password: PASSWORD })
    .expect(403);
  const { agent } = await login();
  const me = await agent.get('/auth/me').expect(200);
  assert.deepEqual(me.body.user, {
    id: String(patientId), email: 'patient@example.test', role: 'patient',
  });
  assert.match(me.headers['cache-control'], /no-store/);
});

test('wrong roles receive 403 and authenticated writes still require CSRF', async () => {
  const { agent, csrf } = await login();
  await agent.get('/workspace/plan-templates').expect(403);
  const progress = {
    measuredAt: new Date().toISOString(), metric: 'weight', value: 70, unit: 'kg',
  };
  await agent.post('/workspace/progress').send(progress).expect(403);
  const created = await agent.post('/workspace/progress')
    .set('x-ayu-csrf', csrf).send(progress).expect(201);
  assert.match(created.body.id, /^[a-f0-9]{24}$/);
});

test('patient-scoped routes reject cross-patient access', async () => {
  const { agent } = await login();
  await agent.get('/workspace/entries').query({ patientId: String(otherPatientId) }).expect(403);
  await agent.get('/workspace/entries').query({ patientId: String(patientId) }).expect(200, []);
});

test('response validation rejects unknown input fields', async () => {
  const agent = request.agent(app.getHttpServer());
  const bootstrap = await agent.get('/auth/csrf').expect(200);
  const response = await agent.post('/auth/activate')
    .set('x-ayu-csrf', bootstrap.body.csrfToken)
    .send({ token: 'a'.repeat(48), password: PASSWORD, role: 'admin' })
    .expect(400);
  assert.equal(response.body.statusCode, 400);
});

test('recognition nutrition reloads catalogue records and calculates known totals', async () => {
  const foodId = new Types.ObjectId();
  await db.collection('Foods').insertOne({
    _id: foodId,
    name: 'Test dal',
    nutritionPer100g: {
      caloriesKcal: 120, proteinG: 7.5, carbsG: 20, fatG: 1.2, fiberG: 6,
    },
  });
  const { agent, csrf } = await login();
  const calculated = await agent.post('/workspace/recognition/nutrition')
    .set('x-ayu-csrf', csrf)
    .send({ components: [{ recordType: 'food', recordId: String(foodId), amount: 150, unit: 'grams' }] })
    .expect(201);
  assert.equal(calculated.body.items[0].recordId, String(foodId));
  assert.equal(calculated.body.totals.calories, 180);
  assert.equal(calculated.body.totals.protein, 11.25);
  assert.equal(calculated.body.complete.calories, true);

  await agent.post('/workspace/recognition/nutrition')
    .set('x-ayu-csrf', csrf)
    .send({ components: [{ recordType: 'food', recordId: String(new Types.ObjectId()), amount: 100, unit: 'grams' }] })
    .expect(400);
});

test('staff can enrol TOTP and subsequent login requires a one-time code', async () => {
  const agent = request.agent(app.getHttpServer());
  const bootstrap = await agent.get('/auth/csrf').expect(200);
  const loggedIn = await agent.post('/auth/login')
    .set('x-ayu-csrf', bootstrap.body.csrfToken)
    .send({ email: 'admin@example.test', password: PASSWORD })
    .expect(200);
  assert.equal(loggedIn.body.mfaEnrollmentRequired, true);

  const enrolment = await agent.post('/auth/mfa/enrol')
    .set('x-ayu-csrf', loggedIn.body.csrfToken).send({}).expect(200);
  assert.match(enrolment.body.secret, /^[A-Z2-7]+$/);
  assert.match(enrolment.body.provisioningUri, /^otpauth:\/\/totp\//);
  const mfa = app.get(MfaService);
  const counter = Math.floor(Date.now() / 30_000);
  const confirmation = await agent.post('/auth/mfa/confirm')
    .set('x-ayu-csrf', loggedIn.body.csrfToken)
    .send({ code: mfa.code(enrolment.body.secret, counter) }).expect(200);
  assert.equal(confirmation.body.enabled, true);
  assert.equal(confirmation.body.recoveryCodes.length, 10);

  await agent.post('/auth/logout').set('x-ayu-csrf', loggedIn.body.csrfToken).expect(204);
  const secondAgent = request.agent(app.getHttpServer());
  const secondBootstrap = await secondAgent.get('/auth/csrf').expect(200);
  const pending = await secondAgent.post('/auth/login')
    .set('x-ayu-csrf', secondBootstrap.body.csrfToken)
    .send({ email: 'admin@example.test', password: PASSWORD }).expect(200);
  assert.equal(pending.body.mfaRequired, true);
  assert.equal(pending.body.user, undefined);
  const verified = await secondAgent.post('/auth/mfa/verify')
    .set('x-ayu-csrf', pending.body.csrfToken)
    .send({ code: mfa.code(enrolment.body.secret, counter + 1) }).expect(200);
  assert.equal(verified.body.user.role, 'admin');
  await secondAgent.get('/auth/me').expect(200);
});
