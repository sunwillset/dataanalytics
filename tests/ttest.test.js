/**
 * Reference values: scipy.stats.ttest_ind(a, b, equal_var=False) for
 * t/p/df; Cohen's d and the 95% CI computed by hand from the same
 * pooled-variance / Welch-Satterthwaite formulas this module implements,
 * cross-checked against scipy's df and `t.ppf` (itself verified in
 * distributions.test.js).
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { welchTTest } from '../js/stats/ttest.js';

function assertClose(actual, expected, precision = 4) {
  assert.equal(Number(actual.toFixed(precision)), Number(expected.toFixed(precision)));
}

describe('welchTTest - reference datasets', () => {
  test('before/after style groups (unequal variance, equal n)', () => {
    const result = welchTTest(
      [23, 25, 21, 30, 28, 24, 27, 22],
      [30, 33, 28, 35, 31, 29, 32, 34],
    );
    assertClose(result.meanA, 25);
    assertClose(result.meanB, 31.5);
    assertClose(result.t, -4.637789442082393);
    assertClose(result.df, 13.2592360676268);
    assertClose(result.pValue, 0.00044154477950517464);
    assertClose(result.cohensD, -2.3188947210411963);
    assertClose(result.confidenceInterval.lower, -9.52181433576485);
    assertClose(result.confidenceInterval.upper, -3.4781856642351503);
  });

  test('unequal variance, unequal group sizes', () => {
    const result = welchTTest([5, 6, 7, 5, 6, 120], [50, 52, 49, 51, 53, 52, 50, 49]);
    assertClose(result.t, -1.3609511889159542);
    assertClose(result.df, 5.007639224885625);
    assertClose(result.pValue, 0.23157365336087996);
    assertClose(result.cohensD, -0.8604565640620304);
  });
});

describe('welchTTest - edge cases', () => {
  test('n=2 per group (the sample-size floor is enforced upstream, not here)', () => {
    // reference: scipy.stats.ttest_ind([10,12],[20,22], equal_var=False)
    const result = welchTTest([10, 12], [20, 22]);
    assertClose(result.t, -7.071067811865475);
    assertClose(result.df, 2.0);
    assertClose(result.pValue, 0.019419324309079843);
    assertClose(result.cohensD, -7.071067811865475);
  });

  test('identical groups: t=0, p=1, Cohen\'s d=0, never throws', () => {
    const result = welchTTest([5, 5, 5, 5], [5, 5, 5, 5]);
    assert.equal(result.t, 0);
    assert.equal(result.pValue, 1);
    assert.equal(result.cohensD, 0);
  });

  test('zero variance in both groups but different means: maximally significant, never throws', () => {
    const result = welchTTest([5, 5, 5], [7, 7, 7]);
    assert.equal(result.t, -Infinity);
    assert.equal(result.pValue, 0);
  });

  test('the confidence interval brackets the observed mean difference', () => {
    const result = welchTTest([1, 2, 3, 4, 5], [10, 11, 9, 12, 8]);
    assert.ok(result.confidenceInterval.lower < result.meanDiff);
    assert.ok(result.confidenceInterval.upper > result.meanDiff);
  });
});
