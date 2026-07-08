/**
 * Tie-aware ranking, shared by every rank-based test: Mann-Whitney U
 * (mannwhitney.js), Spearman's rho (correlation.js), and Kruskal-Wallis
 * (Backlog #6). Ties get the average of the ranks they span - the
 * standard "fractional ranking" convention these tests are defined with.
 *
 * Pure functions only, no DOM, no state.
 */

/**
 * Assigns 1-indexed ranks to already-ascending-sorted values.
 * @param {number[]} sortedValues
 * @returns {{ranks: number[], tieSizes: number[]}} `ranks` is aligned to
 *   `sortedValues`' order; `tieSizes` lists the size of each tied block
 *   (including singletons), used by tie-correction variance formulas.
 */
export function rankSorted(sortedValues) {
  const ranks = new Array(sortedValues.length);
  const tieSizes = [];
  let i = 0;
  while (i < sortedValues.length) {
    let j = i;
    while (j + 1 < sortedValues.length && sortedValues[j + 1] === sortedValues[i]) {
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
 * Ranks values in their original (unsorted) order.
 * @param {number[]} values
 * @returns {number[]}
 */
export function rank(values) {
  const order = values
    .map((value, index) => ({ value, index }))
    .sort((a, b) => a.value - b.value);
  const { ranks: sortedRanks } = rankSorted(order.map((o) => o.value));
  const result = new Array(values.length);
  order.forEach((o, i) => {
    result[o.index] = sortedRanks[i];
  });
  return result;
}
