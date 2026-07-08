/**
 * Reference values throughout are computed with numpy/scipy:
 *   numpy.mean, numpy.median, numpy.std(x, ddof=1),
 *   numpy.percentile(x, p, method='linear') - the same convention as
 *   R's quantile(type=7) and Excel's PERCENTILE.INC.
 * See the reference-generation commands in each test's comment.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  mean,
  median,
  sampleVariance,
  sampleStdDev,
  quantile,
  iqr,
  iqrOutlierBounds,
  flagOutliersIqr,
  flagOutliersZScore,
  describeNumeric,
  frequencyTable,
} from '../js/stats/descriptives.js';

function assertClose(actual, expected, precision = 4) {
  assert.equal(Number(actual.toFixed(precision)), Number(expected.toFixed(precision)));
}

describe('descriptives - reference dataset [2,4,4,4,5,5,7,9]', () => {
  // reference: numpy.mean([2,4,4,4,5,5,7,9]) etc.
  const data = [2, 4, 4, 4, 5, 5, 7, 9];

  test('mean matches numpy.mean', () => {
    assertClose(mean(data), 5.0);
  });

  test('median matches numpy.median', () => {
    assertClose(median(data), 4.5);
  });

  test('sample std dev matches numpy.std(x, ddof=1)', () => {
    assertClose(sampleStdDev(data), 2.138089935299395);
  });

  test('q1/q3/iqr match numpy.percentile(method="linear")', () => {
    assertClose(quantile(data, 0.25), 4.0);
    assertClose(quantile(data, 0.75), 5.5);
    assertClose(iqr(data), 1.5);
  });
});

describe('IQR outlier flagging - reference dataset with one clear outlier', () => {
  // reference: data2 = [10,12,12,13,12,11,14,13,15,10,10,100]
  // np.percentile(data2,25)=10.75, np.percentile(data2,75)=13.25, iqr=2.5
  // bounds: [7.0, 17.0]
  const data = [10, 12, 12, 13, 12, 11, 14, 13, 15, 10, 10, 100];

  test('bounds match the reference IQR calculation', () => {
    const { lower, upper } = iqrOutlierBounds(data);
    assertClose(lower, 7.0);
    assertClose(upper, 17.0);
  });

  test('flags exactly the 100, never removes it from consideration', () => {
    const flagged = flagOutliersIqr(data);
    assert.equal(flagged.length, 1);
    assert.equal(flagged[0].value, 100);
    assert.equal(flagged[0].index, 11);
  });

  test('describeNumeric bundles mean/median/stdDev/min/max/iqr/outliers', () => {
    const summary = describeNumeric(data);
    assertClose(summary.mean, 19.333333333333332);
    assertClose(summary.stdDev, 25.453463180455188);
    assert.equal(summary.min, 10);
    assert.equal(summary.max, 100);
    assert.equal(summary.outliers.length, 1);
  });
});

describe('z-score outlier flagging', () => {
  // reference: 15 tens + one 100; np.std(data, ddof=0) = 21.7855..., the
  // 100 has a population z-score of 3.87 (exceeds threshold=3), the 10s
  // have z=-0.258 (do not).
  const data = Array(15).fill(10).concat([100]);

  test('flags only the value whose |z| > 3', () => {
    const flagged = flagOutliersZScore(data);
    assert.equal(flagged.length, 1);
    assert.equal(flagged[0].value, 100);
    assertClose(flagged[0].zScore, 3.872983346207417);
  });

  test('a zero-variance column flags nothing (avoids divide-by-zero)', () => {
    assert.deepEqual(flagOutliersZScore([5, 5, 5, 5]), []);
  });
});

describe('edge cases', () => {
  test('n=2: mean/median/stdDev/quartiles all defined', () => {
    // reference: [3,7] -> mean=5, median=5, std(ddof=1)=2.8284271247461903, q1=4, q3=6
    const data = [3, 7];
    assertClose(mean(data), 5.0);
    assertClose(median(data), 5.0);
    assertClose(sampleStdDev(data), 2.8284271247461903);
    assertClose(quantile(data, 0.25), 4.0);
    assertClose(quantile(data, 0.75), 6.0);
  });

  test('zero variance: std dev is 0, IQR is 0, nothing throws', () => {
    const data = [5, 5, 5, 5];
    assert.equal(sampleStdDev(data), 0);
    assert.equal(iqr(data), 0);
    assert.deepEqual(flagOutliersIqr(data), []);
  });

  test('a single value: stdDev is 0 (sampleVariance guards n<2), quartiles equal the value', () => {
    const data = [42];
    assert.equal(mean(data), 42);
    assert.equal(median(data), 42);
    assert.equal(sampleStdDev(data), 0);
    assert.equal(quantile(data, 0.25), 42);
  });

  test('negative numbers', () => {
    // reference: [-10,-5,-2,-1,0,3,8] -> mean=-1, median=-1,
    // std(ddof=1)=5.715476066494082, q1=-3.5, q3=1.5
    const data = [-10, -5, -2, -1, 0, 3, 8];
    assertClose(mean(data), -1.0);
    assertClose(median(data), -1.0);
    assertClose(sampleStdDev(data), 5.715476066494082);
    assertClose(quantile(data, 0.25), -3.5);
    assertClose(quantile(data, 0.75), 1.5);
  });

  test('ties in the data do not break quantile interpolation', () => {
    // reference: [1,2,2,2,3,3,4] -> median=2, q1=2, q3=3
    const data = [1, 2, 2, 2, 3, 3, 4];
    assertClose(median(data), 2.0);
    assertClose(quantile(data, 0.25), 2.0);
    assertClose(quantile(data, 0.75), 3.0);
  });

  test('sampleVariance is defined (0) for n<2, never throws', () => {
    assert.equal(sampleVariance([1]), 0);
    assert.equal(sampleVariance([]), 0);
  });

  test('input order does not affect results (quantile sorts internally)', () => {
    const sorted = [1, 2, 3, 4, 5];
    const shuffled = [4, 1, 5, 2, 3];
    assertClose(median(sorted), median(shuffled));
    assertClose(quantile(sorted, 0.25), quantile(shuffled, 0.25));
  });
});

describe('frequencyTable (categorical Summarize branch)', () => {
  test('counts and sorts descending, with correct percentages', () => {
    const values = ['Downtown', 'Uptown', 'Downtown', 'Downtown', 'Suburb', 'Uptown'];
    const table = frequencyTable(values);
    assert.deepEqual(table, [
      { value: 'Downtown', count: 3, pct: 0.5 },
      { value: 'Uptown', count: 2, pct: 1 / 3 },
      { value: 'Suburb', count: 1, pct: 1 / 6 },
    ]);
  });
});
