import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSyntheticDataset, calculateSyntheticNutrition, SYNTHETIC_DATASET_VERSION, syntheticUsers } from './synthetic-data.mjs';

const dataset = buildSyntheticDataset({
  now: new Date('2026-12-15T12:00:00.000Z'), passwordHash: 'test-password-hash', activationTokenHash: 'a'.repeat(64),
});

test('synthetic accounts are reserved, unique and cover every role and lifecycle', () => {
  assert.equal(new Set(syntheticUsers.map(user => user.email)).size, syntheticUsers.length);
  assert.ok(syntheticUsers.every(user => user.email.endsWith('@example.test')));
  assert.deepEqual(new Set(syntheticUsers.map(user => user.role)), new Set(['admin', 'dietitian', 'patient']));
  assert.ok(syntheticUsers.some(user => user.role === 'patient' && !user.active));
});

test('all reserved IDs are unique across collections', () => {
  const ids = Object.values(dataset).flat().map(record => String(record._id));
  assert.equal(new Set(ids).size, ids.length);
});

test('the dataset covers the end-to-end workflow collections', () => {
  for (const collection of ['Users','PatientProfiles','PatientAssignments','Tags','Foods','Recipes','MealTemplates',
    'DietPlanTemplates','DietPlans','DietPlanRevisions','FoodEntries','Appointments','PatientMessages','ClinicalNotes',
    'ProgressEntries','DashboardLayouts','AuditEvents','AccountTokens','AiJobs']) {
    assert.ok(dataset[collection]?.length > 0, `${collection} must contain synthetic records`);
  }
  assert.ok(dataset.FoodEntries.some(entry => entry.nutritionAvailable === false));
  assert.ok(dataset.MealTemplates.some(template => template.isApproved === false));
  assert.ok(dataset.AiJobs.some(job => job.status === 'succeeded'));
  assert.ok(dataset.AiJobs.some(job => job.status === 'failed'));
});

test('all catalogue, patient and staff references resolve', () => {
  const users = new Set(dataset.Users.map(record => String(record._id)));
  const patients = new Set(dataset.Users.filter(record => record.role === 'patient').map(record => String(record._id)));
  const catalogue = new Set([...dataset.Foods, ...dataset.Recipes].map(record => String(record._id)));
  for (const assignment of dataset.PatientAssignments) {
    assert.ok(patients.has(String(assignment.patientId)));
    assert.ok(users.has(String(assignment.dietitianId)));
  }
  for (const template of dataset.MealTemplates) {
    assert.ok(users.has(String(template.createdBy)));
    assert.ok(template.components.every(component => catalogue.has(String(component.recordId))));
  }
  for (const plan of dataset.DietPlans) {
    assert.ok(patients.has(String(plan.patientId)));
    assert.ok(plan.components.every(component => catalogue.has(String(component.recordId))));
  }
});

test('published nutrition snapshots are deterministic and complete', () => {
  const catalogue = new Map([...dataset.Foods, ...dataset.Recipes].map(record => [String(record._id), record]));
  for (const plan of dataset.DietPlans.filter(item => item.status === 'published')) {
    const expected = calculateSyntheticNutrition(plan.components, catalogue);
    assert.deepEqual(plan.nutritionSnapshot.totals, expected.totals);
    assert.ok(Object.values(plan.nutritionSnapshot.complete).every(Boolean));
  }
});

test('seeded image workflows never fabricate object-storage pointers or bytes', () => {
  assert.ok(dataset.FoodEntries.every(entry => !entry.imageStorage && !entry.imageId));
  assert.ok(JSON.stringify(dataset).includes(SYNTHETIC_DATASET_VERSION));
  assert.doesNotMatch(JSON.stringify(dataset), /data:image|base64/i);
});
