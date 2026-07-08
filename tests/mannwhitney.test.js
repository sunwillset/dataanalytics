/**
 * Reference values:
 *   scipy.stats.mannwhitneyu(a, b, alternative='two-sided',
 *                            method='asymptotic', use_continuity=True)
 * `method='asymptotic'` is specified deliberately so the reference
 * matches the normal-approximation algorithm this module implements
 * (scipy's default 'auto' uses an exact permutation method for small,
 * tie-free samples instead).
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mannWhitneyUTest } from '../js/stats/mannwhitney.js';

function assertClose(actual, expected, precision = 4) {
  assert.equal(Number(actual.toFixed(precision)), Number(expected.toFixed(precision)));
}

describe('mannWhitneyUTest - reference datasets', () => {
  test('no ties', () => {
    const result = mannWhitneyUTest([23, 25, 21, 30, 28], [30, 33, 28, 35, 31]);
    assertClose(result.U, 2.0);
    assertClose(result.pValue, 0.0355788332395941);
    assertClose(result.rankBiserialR, -0.84);
  });

  test('with ties (tie-correction applied)', () => {
    const result = mannWhitneyUTest([1, 2, 2, 2, 3, 3, 4], [2, 3, 3, 4, 4, 5, 5]);
    assertClose(result.U, 9.5);
    assertClose(result.pValue, 0.056670974036041724);
    assertClose(result.rankBiserialR, -0.6122448979591837);
  });
});

describe('mannWhitneyUTest - edge cases', () => {
  test('n=2 per group, never throws', () => {
    const result = mannWhitneyUTest([1, 2], [3, 4]);
    assertClose(result.U, 0.0);
    assertClose(result.pValue, 0.2452781168067728);
    assertClose(result.rankBiserialR, -1.0);
  });

  test('identical groups (zero variance): U is symmetric, p=1, never divides by zero', () => {
    const result = mannWhitneyUTest([5, 5, 5, 5], [5, 5, 5, 5]);
    assertClose(result.U, 8.0);
    assert.equal(result.pValue, 1);
    assert.equal(result.rankBiserialR, 0);
  });

  test('U1 + U2 always equals n1*n2', () => {
    const result = mannWhitneyUTest([1, 5, 3, 9, 2], [4, 8, 6, 7]);
    assert.equal(result.u1 + result.u2, 5 * 4);
  });
});
