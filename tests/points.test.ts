import assert from 'node:assert/strict';
import test from 'node:test';
import { computeQuestionPoints, INITIAL_POINTS, RANK_UP_POINT_BONUS } from '../src/app/points.ts';

test('puan ekonomisi dopamin değerlerini korur (kredi x 25)', () => {
  assert.equal(INITIAL_POINTS, 100);
  assert.equal(RANK_UP_POINT_BONUS, 500);
  assert.equal(computeQuestionPoints(4), 100);
  assert.equal(computeQuestionPoints(2), 50);
  assert.equal(computeQuestionPoints(undefined), 50);
});
