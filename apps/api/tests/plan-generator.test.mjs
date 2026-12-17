import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('reflect-metadata');
const { PlanGeneratorService } = require('../dist/planning/plan-generator.service.js');
const service = new PlanGeneratorService({}, {}, {}, {}, {}, {});

test('adult target suggestion uses versioned Mifflin-St Jeor, UK protein and fibre defaults', () => {
  const result = service.suggest({
    age: 40, sex: 'female', weightKg: 70, heightCm: 165, activityFactor: 1.49, clinicalExclusion: false,
  });
  const bmr = 10 * 70 + 6.25 * 165 - 5 * 40 - 161;
  assert.ok(Math.abs(result.calories - bmr * 1.49) < 1e-6);
  assert.equal(result.protein, 52.5);
  assert.equal(result.fibre, 30);
  assert.equal(result.requiresDietitianConfirmation, true);
  assert.equal(result.version, 'ayu-target-suggestion-v1');
});

test('clinical exclusions disable automatic target suggestions', () => {
  assert.throws(() => service.suggest({
    age: 40, sex: 'male', weightKg: 70, heightCm: 175, activityFactor: 1.49, clinicalExclusion: true,
  }), { name: 'BadRequestException' });
});

test('deterministic scoring penalises repetition without changing nutrient arithmetic', () => {
  const meal = { calories: 600, protein: 30, carbohydrate: 70, fat: 20, fibre: 10 };
  const targets = { calories: 1800, protein: 90, carbohydrate: 210, fat: 60, fibre: 30 };
  const accumulated = { calories: 0, protein: 0, carbohydrate: 0, fat: 0, fibre: 0 };
  const fresh = service.score(meal, targets, accumulated, 3, false);
  const repeated = service.score(meal, targets, accumulated, 3, true);
  assert.equal(fresh, 0);
  assert.equal(repeated, 0.25);
});
