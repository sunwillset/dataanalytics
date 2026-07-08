/**
 * Welch's t-test (Decision Tree tab, "Groups" and "Time" branches:
 * "2 groups: Welch's t-test"; "before/after: Welch's t-test, before vs
 * after"). Used as the default two-group comparison per the Claude Code
 * Brief tab ("Welch's t-test by default") because it does not assume
 * equal variances - Levene's test result is still computed and logged
 * by the assumption pipeline (Backlog #8), but no separate action is
 * needed here (Assumption Checks tab, "Equal variances" row: "Already
 * mitigated: Welch's t-test is the default").
 */
import { mean, sampleVariance } from './descriptives.js';
import { studentTTwoTailedPValue, studentTQuantile } from './distributions.js';

/**
 * Runs Welch's t-test comparing two independent groups.
 * @param {number[]} groupA
 * @param {number[]} groupB
 * @param {{confidenceLevel?: number}} [options]
 * @returns {{
 *   meanA: number, meanB: number, meanDiff: number,
 *   t: number, df: number, pValue: number, cohensD: number,
 *   confidenceInterval: {level: number, lower: number, upper: number},
 *   n1: number, n2: number,
 * }}
 */
export function welchTTest(groupA, groupB, options = {}) {
  const confidenceLevel = options.confidenceLevel ?? 0.95;
  const n1 = groupA.length;
  const n2 = groupB.length;

  const meanA = mean(groupA);
  const meanB = mean(groupB);
  const meanDiff = meanA - meanB;
  const varA = sampleVariance(groupA);
  const varB = sampleVariance(groupB);
  const se1 = varA / n1;
  const se2 = varB / n2;
  const standardError = Math.sqrt(se1 + se2);

  // Welch-Satterthwaite degrees of freedom. Degenerates to NaN when both
  // groups have zero variance (nothing to apportion), in which case the
  // t-statistic and p-value are decided directly below instead.
  const df = standardError === 0
    ? n1 + n2 - 2
    : (se1 + se2) ** 2 / (se1 ** 2 / (n1 - 1) + se2 ** 2 / (n2 - 1));

  let t;
  let pValue;
  if (standardError === 0) {
    t = meanDiff === 0 ? 0 : Math.sign(meanDiff) * Infinity;
    pValue = meanDiff === 0 ? 1 : 0;
  } else {
    t = meanDiff / standardError;
    pValue = studentTTwoTailedPValue(t, df);
  }

  const pooledVariance = ((n1 - 1) * varA + (n2 - 1) * varB) / (n1 + n2 - 2);
  const cohensD = pooledVariance === 0 ? 0 : meanDiff / Math.sqrt(pooledVariance);

  const alpha = 1 - confidenceLevel;
  const tCritical = standardError === 0 ? 0 : studentTQuantile(1 - alpha / 2, df);
  const marginOfError = tCritical * standardError;

  return {
    meanA,
    meanB,
    meanDiff,
    t,
    df,
    pValue,
    cohensD,
    confidenceInterval: {
      level: confidenceLevel,
      lower: meanDiff - marginOfError,
      upper: meanDiff + marginOfError,
    },
    n1,
    n2,
  };
}
