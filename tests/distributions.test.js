/**
 * Reference values: scipy.stats.t.sf / t.ppf / norm.cdf / norm.sf, e.g.
 *   2 * scipy.stats.t.sf(abs(t), df)   # two-tailed p
 *   scipy.stats.t.ppf(0.975, df)       # two-sided 95% critical value
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  studentTTwoTailedPValue,
  studentTQuantile,
  standardNormalCdf,
  normalTwoTailedPValue,
  standardNormalQuantile,
} from '../js/stats/distributions.js';

function assertClose(actual, expected, precision = 4) {
  assert.equal(Number(actual.toFixed(precision)), Number(expected.toFixed(precision)));
}

describe('Student t two-tailed p-value', () => {
  const cases = [
    [2.5, 10, 0.03144684423660882],
    [2.5, 7.03, 0.04085241281005986],
    [-3.1, 15.5, 0.0070899246826081255],
    [1.0, 5, 0.3632174676491229],
    [0.0, 20, 1.0],
    [5.0, 3, 0.015392438073302294],
  ];
  for (const [t, df, expected] of cases) {
    test(`t=${t}, df=${df}`, () => {
      assertClose(studentTTwoTailedPValue(t, df), expected);
    });
  }
});

describe('Student t quantile (inverse CDF, for confidence intervals)', () => {
  const cases = [
    [5, 2.5705818356363146],
    [10, 2.228138851986274],
    [7.03, 2.3625801902256605],
    [28.5, 2.0467893427202686],
  ];
  for (const [df, expected] of cases) {
    test(`df=${df}: t.ppf(0.975)`, () => {
      assertClose(studentTQuantile(0.975, df), expected);
    });
  }

  test('is symmetric around 0.5 (median is 0)', () => {
    assert.equal(studentTQuantile(0.5, 10), 0);
  });
});

describe('standard normal CDF and two-tailed p-value', () => {
  const cases = [
    [0, 0.5, 1.0],
    [1, 0.8413447460685429, 0.31731050786291415],
    [1.96, 0.9750021048517795, 0.04999579029644087],
    [2.5, 0.9937903346742238, 0.012419330651552265],
    [-0.5, 0.3085375387259869, 0.6170750774519738],
  ];
  for (const [z, expectedCdf, expectedP] of cases) {
    test(`z=${z}`, () => {
      assertClose(standardNormalCdf(z), expectedCdf);
      assertClose(normalTwoTailedPValue(z), expectedP);
    });
  }
});

describe('standard normal quantile (inverse CDF, for Fisher-z confidence intervals)', () => {
  // reference: scipy.stats.norm.ppf(p)
  const cases = [
    [0.975, 1.959963984540054],
    [0.95, 1.6448536269514722],
    [0.995, 2.5758293035489004],
    [0.8, 0.8416212335729143],
  ];
  for (const [p, expected] of cases) {
    test(`p=${p}`, () => {
      assertClose(standardNormalQuantile(p), expected);
    });
  }

  test('is 0 at p=0.5', () => {
    assert.equal(standardNormalQuantile(0.5), 0);
  });
});
