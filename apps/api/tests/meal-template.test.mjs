import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('reflect-metadata');
const { Types, model, deleteModel } = require('mongoose');
const { MealTemplateService } = require('../dist/planning/meal-template.service.js');
const { MealTemplateSchema } = require('../dist/persistence/schemas.js');

const riceId = new Types.ObjectId();
const dalId = new Types.ObjectId();
const records = {
  Foods: [{
    _id: riceId, name: 'Cooked rice', nutritionPer100g: {
      caloriesKcal: 130, proteinG: 2.5, carbohydrateG: 28, fatG: 0.3, fibreG: 0.4,
    }, portions: [{ id: 'rice-bowl', unit: 'bowls', amount: 1, grams: 180 }],
  }],
  Recipes: [{
    _id: dalId, name: 'Dal tadka', nutritionPerServing: {
      calories: 200, protein: 10, carbs: 28, fat: 6,
    }, portions: [],
  }],
};
const connection = { db: { collection: name => ({
  find: query => ({ toArray: async () => records[name].filter(item =>
    query._id.$in.some(id => String(id) === String(item._id))) }),
}) } };
const service = new MealTemplateService(connection, {}, {});

test('food and recipe nutrition is deterministic and missing nutrients remain incomplete', async () => {
  const result = await service.calculate([
    { recordType: 'food', recordId: String(riceId), amount: 150, unit: 'grams' },
    { recordType: 'recipe', recordId: String(dalId), amount: 2, unit: 'servings' },
  ]);
  assert.ok(Math.abs(result.totals.calories - 595) < 1e-6);
  assert.ok(Math.abs(result.totals.protein - 23.75) < 1e-6);
  assert.equal(result.complete.fibre, false);
  assert.equal(result.missing.fibre, 1);
  assert.ok(Math.abs(result.totals.fibre - 0.6) < 1e-6);
});

test('explicit food portions convert to grams and untrusted conversions fail closed', async () => {
  const result = await service.calculate([
    { recordType: 'food', recordId: String(riceId), amount: 2, unit: 'bowls', portionId: 'rice-bowl' },
  ]);
  assert.ok(Math.abs(result.totals.calories - 468) < 1e-6);
  await assert.rejects(() => service.calculate([
    { recordType: 'recipe', recordId: String(dalId), amount: 1, unit: 'bowls' },
  ]), /trusted catalogue conversion/);
});

test('strict MealTemplate schema rejects unknown internal fields', () => {
  const Template = model('StrictMealTemplateTest', MealTemplateSchema);
  assert.throws(() => new Template({
    name: 'Lunch', createdBy: new Types.ObjectId(),
    components: [{ recordType: 'food', recordId: riceId, amount: 100, unit: 'grams' }],
    unexpected: 'must fail',
  }), /strict mode/);
  deleteModel('StrictMealTemplateTest');
});
