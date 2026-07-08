/**
 * Mann-Whitney U test (Decision Tree tab, "Groups" and "Time" branches:
 * the non-parametric fallback for a two-group comparison when the
 * normality assumption fails - Assumption Checks tab: "Swap to
 * non-parametric equivalent ... t-test -> Mann-Whitney").
 *
 * Uses the normal approximation with a tie correction and a continuity
 * correction, the standard textbook method (matches
 * `scipy.stats.mannwhitneyu(..., method='asymptotic', use_continuity=True)`).
 */
import { normalTwoTailedPValue } from './distributions.js';

/**
 * Assigns 1-indexed ranks to a combined, sorted sample, averaging ranks
 * within tied blocks.
 * @param {{value: number}[]} sortedItems
 * @returns {{ranks: number[], tieSizes: number[]}}
 */
function rankWithTies(sortedItems) {
  const ranks = new Array(sortedItems.length);
  const tieSizes = [];
  let i = 0;
  while (i < sortedItems.length) {
    let j = i;
    while (j + 1 < sortedItems.length && sortedItems[j + 1].value === sortedItems[i].value) {
      j += 1;
    }
    const averageRank = (i + 1 + (j + 1)) / 2;
    for (let k = i; k <= j; k++) ranks[k] = averageRank;
    tieSizes.push(j - i + 1);
    i = j + 1;
  }
  return { ranks, tieSizes };
}

/**
 * Runs the Mann-Whitney U test comparing two independent groups.
 * @param {number[]} groupA
 * @param {number[]} groupB
 * @returns {{
 *   U: number, u1: number, u2: number, z: number, pValue: number,
 *   rankBiserialR: number, n1: number, n2: number,
 * }}
 */
export function mannWhitneyUTest(groupA, groupB) {
  const n1 = groupA.length;
  const n2 = groupB.length;
  const N = n1 + n2;

  const tagged = [
    ...groupA.map((value) => ({ value, group: 'A' })),
    ...groupB.map((value) => ({ value, group: 'B' })),
  ].sort((a, b) => a.value - b.value);

  const { ranks, tieSizes } = rankWithTies(tagged);

  let rankSumA = 0;
  tagged.forEach((item, i) => {
    if (item.group === 'A') rankSumA += ranks[i];
  });

  const u1 = rankSumA - (n1 * (n1 + 1)) / 2;
  const u2 = n1 * n2 - u1;
  const meanU = (n1 * n2) / 2;

  const tieCorrection = tieSizes.reduce((sum, t) => sum + (t ** 3 - t), 0);
  const varianceU = (n1 * n2 / 12) * (N + 1 - tieCorrection / (N * (N - 1)));
  const sigmaU = Math.sqrt(varianceU);

  let z;
  let pValue;
  if (sigmaU === 0) {
    z = 0;
    pValue = 1;
  } else {
    const diff = u1 - meanU;
    const continuity = diff > 0 ? -0.5 : diff < 0 ? 0.5 : 0;
    z = (diff + continuity) / sigmaU;
    pValue = normalTwoTailedPValue(z);
  }

  // Rank-biserial correlation (Kerby, 2014 "simple difference formula"):
  // the share of favorable minus unfavorable pairs, out of all pairs.
  const rankBiserialR = (2 * u1) / (n1 * n2) - 1;

  return { U: u1, u1, u2, z, pValue, rankBiserialR, n1, n2 };
}
