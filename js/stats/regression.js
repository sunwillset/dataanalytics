/**
 * Simple linear regression (Decision Tree tab, "Relationships" branch:
 * "Can one thing predict another? -> Simple linear regression (OLS)").
 * The same engine drives the "Time" branch's trend line, with time (as a
 * numeric ordinal) standing in for the predictor.
 *
 * Reports the slope's significance and confidence interval (the
 * "effect size" of interest here - e.g. "each extra $100 in ad spend ~
 * $340 in sales"), plus residuals and IQR-flagged residual outliers so
 * the assumption pipeline (Backlog #8) can build its heteroscedasticity
 * / influential-outlier caution on top, per that branch's documented
 * fallback ("flag heteroscedasticity / influential outliers; suggest
 * caution").
 */
import { mean, flagOutliersIqr } from './descriptives.js';
import { studentTTwoTailedPValue, studentTQuantile } from './distributions.js';

/**
 * Ordinary-least-squares fit of y = intercept + slope * x.
 * @param {number[]} x The predictor.
 * @param {number[]} y The outcome.
 * @param {{confidenceLevel?: number}} [options]
 * @returns {{
 *   slope: number, intercept: number, rSquared: number, n: number, df: number,
 *   standardErrorSlope: number, t: number, pValue: number,
 *   confidenceInterval: {level: number, lower: number, upper: number},
 *   predicted: number[], residuals: number[],
 *   residualOutliers: {value: number, index: number}[],
 * }}
 */
export function simpleLinearRegression(x, y, options = {}) {
  const confidenceLevel = options.confidenceLevel ?? 0.95;
  const n = x.length;
  const meanX = mean(x);
  const meanY = mean(y);

  let sumXX = 0;
  let sumXY = 0;
  for (let i = 0; i < n; i++) {
    const dx = x[i] - meanX;
    sumXX += dx * dx;
    sumXY += dx * (y[i] - meanY);
  }

  const slope = sumXX === 0 ? NaN : sumXY / sumXX;
  const intercept = meanY - slope * meanX;
  const predicted = x.map((xi) => intercept + slope * xi);
  const residuals = y.map((yi, i) => yi - predicted[i]);

  const sumSquaredResiduals = residuals.reduce((sum, r) => sum + r * r, 0);
  const totalSumSquares = y.reduce((sum, yi) => sum + (yi - meanY) ** 2, 0);
  const rSquared = totalSumSquares === 0 ? NaN : 1 - sumSquaredResiduals / totalSumSquares;

  const df = n - 2;

  let standardErrorSlope;
  let t;
  let pValue;
  if (df <= 0 || sumXX === 0) {
    // No residual degrees of freedom to estimate error from (n=2 fits a
    // line exactly), or a constant predictor (slope undefined).
    standardErrorSlope = 0;
    t = slope === 0 || Number.isNaN(slope) ? NaN : Math.sign(slope) * Infinity;
    pValue = Number.isNaN(slope) ? NaN : slope === 0 ? 1 : 0;
  } else {
    const residualStandardError = Math.sqrt(sumSquaredResiduals / df);
    standardErrorSlope = residualStandardError / Math.sqrt(sumXX);
    t = standardErrorSlope === 0 ? Infinity : slope / standardErrorSlope;
    pValue = standardErrorSlope === 0 ? 0 : studentTTwoTailedPValue(t, df);
  }

  let confidenceInterval;
  if (df <= 0) {
    confidenceInterval = { level: confidenceLevel, lower: slope, upper: slope };
  } else {
    const tCritical = studentTQuantile(1 - (1 - confidenceLevel) / 2, df);
    const marginOfError = tCritical * standardErrorSlope;
    confidenceInterval = {
      level: confidenceLevel,
      lower: slope - marginOfError,
      upper: slope + marginOfError,
    };
  }

  return {
    slope,
    intercept,
    rSquared,
    n,
    df,
    standardErrorSlope,
    t,
    pValue,
    confidenceInterval,
    predicted,
    residuals,
    residualOutliers: df > 0 ? flagOutliersIqr(residuals) : [],
  };
}
