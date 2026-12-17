import test from 'node:test';
import assert from 'node:assert/strict';
import { scaleNutrients, sumNutrition } from '../dist/index.js';

test('nutrition scaling preserves full precision and missing values', () => {
  const result = scaleNutrients({ calories: 123.4, protein: 5 }, 1.5);
  assert.equal(result.nutrients.calories, 185.10000000000002);
  assert.equal(result.nutrients.protein, 7.5);
  assert.equal(result.complete.fibre, false);
});

test('known subtotals report missing nutrient counts', () => {
  const total = sumNutrition([
    scaleNutrients({ calories: 100, protein: 2 }, 1),
    scaleNutrients({ calories: 50 }, 2),
  ]);
  assert.equal(total.nutrients.calories, 200);
  assert.equal(total.nutrients.protein, 2);
  assert.equal(total.complete.protein, false);
  assert.equal(total.missing.protein, 1);
});
