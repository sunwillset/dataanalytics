/**
 * Shared probability-distribution helpers: the regularized incomplete beta
 * function (drives the Student's t CDF, needed for Welch's t-test with its
 * generally non-integer Welch-Satterthwaite degrees of freedom) and the
 * standard normal CDF (drives the Mann-Whitney U normal approximation, and
 * will drive the z-based pieces of later modules).
 *
 * simple-statistics doesn't ship a t-distribution CDF or an incomplete
 * beta function, so this fills that coverage gap using the same
 * continued-fraction method (Lentz's algorithm) that Numerical Recipes,
 * and by extension most reference implementations including scipy, use.
 * Reused across ttest.js, mannwhitney.js, and (later) anova.js,
 * chisquare.js, correlation.js, regression.js, so it lives here once
 * rather than being re-derived per module.
 *
 * Pure functions only, no DOM, no state.
 */
import { gammaln, errorFunction } from '../vendor/simple-statistics.mjs';

const MAX_ITERATIONS = 200;
const EPSILON = 3e-16;
const MIN_FLOAT = 1e-300;

/**
 * Continued-fraction evaluation used by the regularized incomplete beta
 * function (Lentz's algorithm, as in Numerical Recipes' `betacf`).
 * @param {number} a
 * @param {number} b
 * @param {number} x
 * @returns {number}
 */
function betaContinuedFraction(a, b, x) {
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < MIN_FLOAT) d = MIN_FLOAT;
  d = 1 / d;
  let h = d;

  for (let m = 1; m <= MAX_ITERATIONS; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < MIN_FLOAT) d = MIN_FLOAT;
    c = 1 + aa / c;
    if (Math.abs(c) < MIN_FLOAT) c = MIN_FLOAT;
    d = 1 / d;
    h *= d * c;

    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < MIN_FLOAT) d = MIN_FLOAT;
    c = 1 + aa / c;
    if (Math.abs(c) < MIN_FLOAT) c = MIN_FLOAT;
    d = 1 / d;
    const delta = d * c;
    h *= delta;

    if (Math.abs(delta - 1) < EPSILON) break;
  }
  return h;
}

/**
 * Regularized incomplete beta function I_x(a, b).
 * @param {number} a
 * @param {number} b
 * @param {number} x
 * @returns {number}
 */
export function regularizedIncompleteBeta(a, b, x) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;

  const logBeta = gammaln(a + b) - gammaln(a) - gammaln(b) + a * Math.log(x) + b * Math.log(1 - x);
  const front = Math.exp(logBeta);

  if (x < (a + 1) / (a + b + 2)) {
    return (front * betaContinuedFraction(a, b, x)) / a;
  }
  return 1 - (front * betaContinuedFraction(b, a, 1 - x)) / b;
}

/**
 * Two-tailed p-value for a Student's t statistic with (possibly
 * non-integer) degrees of freedom - exactly what Welch's t-test needs,
 * since the Welch-Satterthwaite df is rarely a whole number.
 * @param {number} t
 * @param {number} df
 * @returns {number}
 */
export function studentTTwoTailedPValue(t, df) {
  const absT = Math.abs(t);
  const x = df / (df + absT * absT);
  return regularizedIncompleteBeta(df / 2, 0.5, x);
}

/**
 * Student's t cumulative distribution function, P(T <= t).
 * @param {number} t
 * @param {number} df
 * @returns {number}
 */
export function studentTCdf(t, df) {
  const x = df / (df + t * t);
  const ib = regularizedIncompleteBeta(df / 2, 0.5, x);
  return t >= 0 ? 1 - 0.5 * ib : 0.5 * ib;
}

/**
 * Inverse Student's t CDF (quantile function): the t such that
 * P(T <= t) = p. Used to get the critical value for a confidence
 * interval (e.g. `studentTQuantile(0.975, df)` for a two-sided 95% CI).
 * There's no closed form for non-integer df, so this bisects on the CDF
 * - simple, robust, and precise enough for a confidence-interval half
 * width (checked against scipy's `t.ppf` to 4+ decimal places).
 * @param {number} p
 * @param {number} df
 * @returns {number}
 */
export function studentTQuantile(p, df) {
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;
  if (p === 0.5) return 0;

  let lower = -1000;
  let upper = 1000;
  for (let i = 0; i < 200; i++) {
    const mid = (lower + upper) / 2;
    if (studentTCdf(mid, df) < p) {
      lower = mid;
    } else {
      upper = mid;
    }
  }
  return (lower + upper) / 2;
}

/**
 * Standard normal cumulative distribution function, Phi(z), via the
 * error function (accurate to ~1e-7 - far tighter than a lookup table).
 * @param {number} z
 * @returns {number}
 */
export function standardNormalCdf(z) {
  return 0.5 * (1 + errorFunction(z / Math.SQRT2));
}

/**
 * Two-tailed p-value for a z statistic under the standard normal
 * distribution.
 * @param {number} z
 * @returns {number}
 */
export function normalTwoTailedPValue(z) {
  return 2 * (1 - standardNormalCdf(Math.abs(z)));
}

/**
 * Inverse standard normal CDF (probit): the z such that Phi(z) = p.
 * Bisects on `standardNormalCdf` rather than using
 * simple-statistics's `probit` (which is only accurate to about 3
 * decimal places, via a lower-precision inverse error function) - this
 * keeps quantile precision consistent with the rest of this module,
 * needed for a Fisher-z confidence interval on a correlation
 * coefficient (checked against scipy's `norm.ppf` to 4+ decimal places).
 * @param {number} p
 * @returns {number}
 */
export function standardNormalQuantile(p) {
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;
  if (p === 0.5) return 0;

  let lower = -40;
  let upper = 40;
  for (let i = 0; i < 200; i++) {
    const mid = (lower + upper) / 2;
    if (standardNormalCdf(mid) < p) {
      lower = mid;
    } else {
      upper = mid;
    }
  }
  return (lower + upper) / 2;
}
