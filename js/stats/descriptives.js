/**
 * Descriptive statistics and outlier flagging (Decision Tree tab,
 * "Summarize" branch; Assumption Checks tab, "Outliers" row).
 *
 * Pure functions only, per architecture: every function here takes plain
 * numbers/arrays and returns plain data, with no DOM access and no state
 * kept between calls. Callers are expected to pass already-cleaned,
 * non-missing numeric values - missing-data handling (drop vs. mean-fill)
 * happens upstream, once, per the wizard's "Missing data prompt" (Wizard
 * Copy tab, screen 0b), and its choice is logged for the Methodology doc.
 */

/**
 * Arithmetic mean.
 * @param {number[]} values
 * @returns {number}
 */
export function mean(values) {
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

/**
 * Median (50th percentile) via linear interpolation between order
 * statistics - the same convention as numpy's default `percentile` method
 * and R's `quantile(type = 7)`.
 * @param {number[]} values
 * @returns {number}
 */
export function median(values) {
  return quantile(values, 0.5);
}

/**
 * Sample variance (Bessel-corrected, divides by n-1). Used rather than
 * population variance because analyses in this tool treat the uploaded
 * rows as a sample, not the full population of interest.
 * @param {number[]} values
 * @returns {number}
 */
export function sampleVariance(values) {
  if (values.length < 2) return 0;
  const m = mean(values);
  const sumSquaredDeviations = values.reduce((sum, v) => sum + (v - m) ** 2, 0);
  return sumSquaredDeviations / (values.length - 1);
}

/**
 * Sample standard deviation (square root of sampleVariance).
 * Reference: numpy.std(x, ddof=1).
 * @param {number[]} values
 * @returns {number}
 */
export function sampleStdDev(values) {
  return Math.sqrt(sampleVariance(values));
}

/**
 * Quantile via linear interpolation between order statistics (numpy's
 * default `method='linear'`, R's `quantile(type = 7)`, Excel's
 * PERCENTILE.INC). `p` is a proportion in [0, 1] (0.25 = the 25th
 * percentile).
 * @param {number[]} values
 * @param {number} p
 * @returns {number}
 */
export function quantile(values, p) {
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  if (n === 0) return NaN;
  if (n === 1) return sorted[0];

  const h = (n - 1) * p;
  const lowerIndex = Math.floor(h);
  const upperIndex = Math.ceil(h);
  if (lowerIndex === upperIndex) return sorted[lowerIndex];
  return sorted[lowerIndex] + (h - lowerIndex) * (sorted[upperIndex] - sorted[lowerIndex]);
}

/**
 * Interquartile range (Q3 - Q1).
 * @param {number[]} values
 * @returns {number}
 */
export function iqr(values) {
  return quantile(values, 0.75) - quantile(values, 0.25);
}

/**
 * IQR-rule outlier bounds: anything outside [Q1 - 1.5*IQR, Q3 + 1.5*IQR]
 * is flagged (Assumption Checks tab: "IQR rule (1.5x)").
 * @param {number[]} values
 * @returns {{lower: number, upper: number}}
 */
export function iqrOutlierBounds(values) {
  const q1 = quantile(values, 0.25);
  const q3 = quantile(values, 0.75);
  const range = q3 - q1;
  return { lower: q1 - 1.5 * range, upper: q3 + 1.5 * range };
}

/**
 * Flags values outside the IQR-rule bounds. Never removes anything -
 * per the Assumption Checks tab, outliers are flagged and retained, with
 * the flag surfaced to the user and noted in the Methodology doc.
 * @param {number[]} values
 * @returns {{value: number, index: number}[]} The flagged values, with
 *   their position in the input array.
 */
export function flagOutliersIqr(values) {
  const { lower, upper } = iqrOutlierBounds(values);
  return values
    .map((value, index) => ({ value, index }))
    .filter(({ value }) => value < lower || value > upper);
}

/**
 * Flags values whose z-score magnitude exceeds `threshold` (default 3),
 * the alternative outlier rule named in the Assumption Checks tab.
 * Population std dev is used here (ddof=0) since z-scores are defined
 * relative to the observed distribution itself.
 * @param {number[]} values
 * @param {number} [threshold]
 * @returns {{value: number, index: number, zScore: number}[]}
 */
export function flagOutliersZScore(values, threshold = 3) {
  const m = mean(values);
  const populationStdDev = Math.sqrt(
    values.reduce((sum, v) => sum + (v - m) ** 2, 0) / values.length,
  );
  if (populationStdDev === 0) return [];
  return values
    .map((value, index) => ({ value, index, zScore: (value - m) / populationStdDev }))
    .filter(({ zScore }) => Math.abs(zScore) > threshold);
}

/**
 * Full descriptive summary for one numeric column (Decision Tree tab,
 * "Summarize" branch: "mean, median, std dev, min/max, IQR outlier
 * flags").
 * @param {number[]} values
 * @returns {{
 *   n: number, mean: number, median: number, stdDev: number,
 *   min: number, max: number, q1: number, q3: number, iqr: number,
 *   outliers: {value: number, index: number}[],
 * }}
 */
export function describeNumeric(values) {
  const q1 = quantile(values, 0.25);
  const q3 = quantile(values, 0.75);
  return {
    n: values.length,
    mean: mean(values),
    median: median(values),
    stdDev: sampleStdDev(values),
    min: Math.min(...values),
    max: Math.max(...values),
    q1,
    q3,
    iqr: q3 - q1,
    outliers: flagOutliersIqr(values),
  };
}

/**
 * Frequency table for a categorical column (Decision Tree tab,
 * "Summarize" branch: "Categorical: frequency table"). Sorted by count,
 * descending.
 * @param {string[]} values
 * @returns {{value: string, count: number, pct: number}[]}
 */
export function frequencyTable(values) {
  const counts = new Map();
  for (const v of values) {
    counts.set(v, (counts.get(v) || 0) + 1);
  }
  return [...counts.entries()]
    .map(([value, count]) => ({ value, count, pct: count / values.length }))
    .sort((a, b) => b.count - a.count);
}
