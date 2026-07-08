/**
 * Correlation (Decision Tree tab, "Relationships" branch: "Do two things
 * move together? -> Pearson correlation ... Spearman if non-normal or
 * outlier-heavy (auto-switch, logged)"). Every correlation result carries
 * a correlation-is-not-causation caveat at the UI/doc layer, not here -
 * this module only computes the numbers.
 */
import { mean } from './descriptives.js';
import { studentTTwoTailedPValue, standardNormalQuantile } from './distributions.js';
import { rank } from './rank.js';

/**
 * Pearson product-moment correlation, with a t-based significance test
 * and a Fisher-z confidence interval on r.
 *
 * With fewer than 3 pairs there aren't enough degrees of freedom to test
 * significance (df = n - 2 <= 0); this returns pValue = 1 and no
 * confidence interval rather than propagating scipy's inconsistent
 * edge-case behavior (it returns p=1 for `pearsonr` but p=nan for
 * `spearmanr` on the same n=2 input - see reference notes in the test
 * file). A column with zero variance makes r mathematically undefined;
 * this returns NaN (matches scipy) rather than throwing.
 *
 * @param {number[]} x
 * @param {number[]} y
 * @param {{confidenceLevel?: number}} [options]
 * @returns {{
 *   r: number, pValue: number, n: number,
 *   confidenceInterval: ({level: number, lower: number, upper: number}|null),
 * }}
 */
export function pearsonCorrelation(x, y, options = {}) {
  const confidenceLevel = options.confidenceLevel ?? 0.95;
  const n = x.length;
  const meanX = mean(x);
  const meanY = mean(y);

  let sumXY = 0;
  let sumXX = 0;
  let sumYY = 0;
  for (let i = 0; i < n; i++) {
    const dx = x[i] - meanX;
    const dy = y[i] - meanY;
    sumXY += dx * dy;
    sumXX += dx * dx;
    sumYY += dy * dy;
  }
  const r = sumXX === 0 || sumYY === 0 ? NaN : sumXY / Math.sqrt(sumXX * sumYY);
  const df = n - 2;

  let pValue;
  if (Number.isNaN(r)) {
    pValue = NaN;
  } else if (df <= 0) {
    pValue = 1;
  } else if (Math.abs(r) >= 1) {
    pValue = 0;
  } else {
    const t = r * Math.sqrt(df / (1 - r * r));
    pValue = studentTTwoTailedPValue(t, df);
  }

  let confidenceInterval = null;
  if (!Number.isNaN(r) && n > 3 && Math.abs(r) < 1) {
    const zr = Math.atanh(r);
    const standardError = 1 / Math.sqrt(n - 3);
    const zCritical = standardNormalQuantile(1 - (1 - confidenceLevel) / 2);
    confidenceInterval = {
      level: confidenceLevel,
      lower: Math.tanh(zr - zCritical * standardError),
      upper: Math.tanh(zr + zCritical * standardError),
    };
  }

  return { r, pValue, n, confidenceInterval };
}

/**
 * Spearman's rank correlation: Pearson's correlation computed on the
 * ranks of x and y (ties averaged), with the same t-based significance
 * approximation used by R and scipy for n >= ~10. This is the
 * non-parametric fallback named in the Decision Tree tab.
 * @param {number[]} x
 * @param {number[]} y
 * @returns {{rho: number, pValue: number, n: number}}
 */
export function spearmanCorrelation(x, y) {
  const rankedX = rank(x);
  const rankedY = rank(y);
  const { r, pValue } = pearsonCorrelation(rankedX, rankedY);
  return { rho: r, pValue, n: x.length };
}
