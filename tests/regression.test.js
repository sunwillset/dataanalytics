/**
 * Reference values: scipy.stats.linregress(x, y), with the slope's 95% CI
 * computed as `slope +- t.ppf(0.975, df) * stderr` (linregress doesn't
 * return a CI directly).
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { simpleLinearRegression } from '../js/stats/regression.js';

function assertClose(actual, expected, precision = 4) {
  assert.equal(Number(actual.toFixed(precision)), Number(expected.toFixed(precision)));
}

const x = [10, 8, 13, 9, 11, 14, 6, 4, 12, 7, 5];
const y = [8.04, 6.95, 7.58, 8.81, 8.33, 9.96, 7.24, 4.26, 10.84, 4.82, 5.68];

describe('simpleLinearRegression - reference dataset', () => {
  const result = simpleLinearRegression(x, y);

  test('slope, intercept, r-squared match scipy.stats.linregress', () => {
    assertClose(result.slope, 0.5000909090909091);
    assertClose(result.intercept, 3.0000909090909103);
    assertClose(result.rSquared, 0.666542459508775);
  });

  test('the slope significance test matches (t, p, stderr)', () => {
    assertClose(result.standardErrorSlope, 0.11790550059563408);
    assertClose(result.pValue, 0.0021696288730787905);
  });

  test('the 95% CI on the slope matches slope +- t.ppf(0.975, df) * stderr', () => {
    assertClose(result.confidenceInterval.lower, 0.2333701363851875);
    assertClose(result.confidenceInterval.upper, 0.7668116817966308);
  });

  test('residuals sum to (approximately) zero, as OLS guarantees', () => {
    const sum = result.residuals.reduce((s, r) => s + r, 0);
    assert.ok(Math.abs(sum) < 1e-8, `expected ~0, got ${sum}`);
  });
});

describe('simpleLinearRegression - a dataset with one influential outlier', () => {
  // reference: x=[1..8], y=[2,4,6,8,10,12,14,50] (last point way off the
  // otherwise-perfect y=2x line)
  const result = simpleLinearRegression([1, 2, 3, 4, 5, 6, 7, 8], [2, 4, 6, 8, 10, 12, 14, 50]);

  test('slope/intercept/r-squared/p-value match scipy.stats.linregress', () => {
    assertClose(result.slope, 4.833333333333333);
    assertClose(result.intercept, -8.5);
    assertClose(result.rSquared, 0.5926708949964763);
    assertClose(result.pValue, 0.02545810390546658);
  });

  test('flags the outlying point\'s residual (never auto-removes it)', () => {
    assert.equal(result.residualOutliers.length, 1);
    assert.equal(result.residualOutliers[0].index, 7);
    assert.equal(result.residuals.length, 8);
  });
});

describe('simpleLinearRegression - edge cases', () => {
  test('n=2: a line fits exactly, df=0, never throws', () => {
    const result = simpleLinearRegression([1, 2], [3, 7]);
    assertClose(result.slope, 4.0);
    assertClose(result.intercept, -1.0);
    assert.equal(result.rSquared, 1);
    assert.deepEqual(result.residuals, [0, 0]);
  });

  test('a perfect linear fit (zero residuals, df>0): infinite t, ~zero p, never throws', () => {
    const result = simpleLinearRegression([1, 2, 3, 4], [2, 4, 6, 8]);
    assertClose(result.slope, 2.0);
    assert.equal(result.rSquared, 1);
    assert.equal(result.t, Infinity);
    assertClose(result.pValue, 0);
  });

  test('a constant predictor (zero variance in x): slope is NaN, never throws', () => {
    const result = simpleLinearRegression([5, 5, 5, 5], [1, 2, 3, 4]);
    assert.ok(Number.isNaN(result.slope));
  });

  test('a constant outcome (zero variance in y): r-squared is NaN, never throws', () => {
    const result = simpleLinearRegression([1, 2, 3, 4], [5, 5, 5, 5]);
    assertClose(result.slope, 0);
    assert.ok(Number.isNaN(result.rSquared));
  });
});
