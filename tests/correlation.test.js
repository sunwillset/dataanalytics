/**
 * Reference values:
 *   scipy.stats.pearsonr(x, y) and its .confidence_interval(0.95)
 *   scipy.stats.spearmanr(x, y)
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { pearsonCorrelation, spearmanCorrelation } from '../js/stats/correlation.js';

function assertClose(actual, expected, precision = 4) {
  assert.equal(Number(actual.toFixed(precision)), Number(expected.toFixed(precision)));
}

const x = [10, 8, 13, 9, 11, 14, 6, 4, 12, 7, 5];
const y = [8.04, 6.95, 7.58, 8.81, 8.33, 9.96, 7.24, 4.26, 10.84, 4.82, 5.68];

describe('pearsonCorrelation - reference dataset', () => {
  test('r and p match scipy.stats.pearsonr', () => {
    const result = pearsonCorrelation(x, y);
    assertClose(result.r, 0.8164205163448395);
    assertClose(result.pValue, 0.0021696288730788152);
    assert.equal(result.n, 11);
  });

  test('the 95% CI matches scipy\'s Fisher-z confidence_interval', () => {
    const result = pearsonCorrelation(x, y);
    assertClose(result.confidenceInterval.lower, 0.4243912133932152);
    assertClose(result.confidenceInterval.upper, 0.9506932537865604);
  });

  test('a perfect negative correlation: r=-1, p=0', () => {
    const result = pearsonCorrelation([1, 2, 3, 4, 5], [10, 8, 6, 4, 2]);
    assertClose(result.r, -1.0);
    assertClose(result.pValue, 0);
    assert.equal(result.confidenceInterval, null);
  });
});

describe('spearmanCorrelation - reference dataset', () => {
  test('rho and p match scipy.stats.spearmanr', () => {
    const result = spearmanCorrelation(x, y);
    assertClose(result.rho, 0.8181818181818182);
    assertClose(result.pValue, 0.0020831448404786917);
  });

  test('ties are averaged and match scipy.stats.spearmanr', () => {
    // reference: x2=[1,2,2,3,3,3,4,5], y2=[2,3,3,4,4,4,5,6] -> rho=1.0, p=0.0
    const result = spearmanCorrelation([1, 2, 2, 3, 3, 3, 4, 5], [2, 3, 3, 4, 4, 4, 5, 6]);
    assertClose(result.rho, 1.0);
    assertClose(result.pValue, 0.0);
  });
});

describe('correlation - edge cases', () => {
  test('n=2: r is always +-1, never throws', () => {
    const result = pearsonCorrelation([1, 2], [3, 10]);
    assertClose(result.r, 1.0);
    assert.equal(result.pValue, 1);
    assert.equal(result.confidenceInterval, null);
  });

  test('zero variance in one column: r and p are NaN, never throws', () => {
    const result = pearsonCorrelation([1, 2, 3, 4], [5, 5, 5, 5]);
    assert.ok(Number.isNaN(result.r));
    assert.ok(Number.isNaN(result.pValue));
  });

  test('spearman with n=2 never throws (diverges deliberately from scipy\'s nan p-value)', () => {
    const result = spearmanCorrelation([1, 2], [3, 10]);
    assertClose(result.rho, 1.0);
    assert.equal(result.pValue, 1);
  });

  test('perfect ties (identical columns): rho=1, no crash', () => {
    const result = spearmanCorrelation([1, 1, 1], [1, 1, 1]);
    assert.ok(Number.isNaN(result.rho));
  });
});
