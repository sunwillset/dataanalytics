/**
 * Exercises the profiling module against the Test Plan tab's sample-data
 * rows and their acceptance criteria (the four rows that are about
 * profiling: clean-sales, cursed-dates, messy, tiny).
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import Papa from 'papaparse';
import { parseCsv } from '../js/profile/parse.js';
import { buildProfile, isMissingValue } from '../js/profile/detect.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const sampleDataDir = path.join(here, '..', 'sample-data');

function loadCsv(name) {
  const text = readFileSync(path.join(sampleDataDir, name), 'utf8');
  return parseCsv(text, Papa);
}

describe('sample-data/clean-sales.csv', () => {
  const { fields, rows, warnings: parseWarnings } = loadCsv('clean-sales.csv');
  const profile = buildProfile(fields, rows);

  test('profiles with zero warnings', () => {
    assert.deepEqual(parseWarnings, []);
    assert.deepEqual(profile.warnings, []);
  });

  test('all types detected correctly', () => {
    const byName = Object.fromEntries(profile.columns.map((c) => [c.name, c.type]));
    assert.equal(byName.order_date, 'date');
    assert.equal(byName.location, 'categorical');
    assert.equal(byName.product, 'categorical');
    assert.equal(byName.channel, 'categorical');
    assert.equal(byName.units, 'numeric');
    assert.equal(byName.revenue, 'numeric');
  });

  test('every wizard branch is enabled', () => {
    const types = profile.columns.map((c) => c.type);
    const numericCount = types.filter((t) => t === 'numeric').length;
    assert.ok(types.includes('date'), 'Time branch needs a date column');
    assert.ok(types.includes('categorical'), 'Groups branch needs a categorical column');
    assert.ok(numericCount >= 2, 'Relationships branch needs 2+ numeric columns');
    assert.ok(types.includes('categorical') && numericCount >= 1, 'Contributors branch needs categorical+numeric');
  });
});

describe('sample-data/cursed-dates.csv', () => {
  const { fields, rows } = loadCsv('cursed-dates.csv');
  const profile = buildProfile(fields, rows);

  test('the column with a >12 value auto-disambiguates without prompting', () => {
    const col = profile.columns.find((c) => c.name === 'disambiguating_date');
    assert.equal(col.type, 'date');
  });

  test('the fully-ambiguous column triggers exactly one user prompt', () => {
    assert.ok(profile.needsDateDisambiguation, 'expected a pending disambiguation');
    assert.deepEqual(profile.needsDateDisambiguation.columns, ['fully_ambiguous_date']);
    const col = profile.columns.find((c) => c.name === 'fully_ambiguous_date');
    assert.equal(col.type, 'date-pending');
  });

  test('answering the prompt resolves the ambiguous column and leaves the auto-resolved one untouched', () => {
    const resolved = buildProfile(fields, rows, { dateOrder: 'MDY' });
    assert.equal(resolved.needsDateDisambiguation, undefined);
    const ambiguousCol = resolved.columns.find((c) => c.name === 'fully_ambiguous_date');
    assert.equal(ambiguousCol.type, 'date');
    const disambiguatingCol = resolved.columns.find((c) => c.name === 'disambiguating_date');
    assert.equal(disambiguatingCol.type, 'date');
  });

  test('the Excel-serial order_date column parses', () => {
    const col = profile.columns.find((c) => c.name === 'order_date');
    assert.equal(col.type, 'date');
  });
});

describe('sample-data/messy.csv', () => {
  const { fields, rows, warnings: parseWarnings } = loadCsv('messy.csv');
  const profile = buildProfile(fields, rows);

  test('missing values are normalized and counted', () => {
    const totalMissing = profile.columns.reduce((sum, c) => sum + Math.round(c.missingPct * rows.length), 0);
    assert.ok(totalMissing > 0, 'expected at least some missing values across the file');

    const rawTokensPresent = new Set();
    for (const row of rows) {
      for (const value of Object.values(row)) {
        if (isMissingValue(value)) rawTokensPresent.add(value.toLowerCase());
      }
    }
    assert.ok(rawTokensPresent.size >= 3, 'expected multiple distinct missing-value tokens in the file');
  });

  test('the identifier (email) column is excluded from numeric/categorical pickers', () => {
    const emailCol = profile.columns.find((c) => c.name === 'email');
    assert.equal(emailCol.type, 'identifier');
  });

  test('the duplicate "amount" header is renamed', () => {
    assert.ok(fields.includes('amount'));
    assert.ok(fields.includes('amount_2'));
    assert.ok(parseWarnings.some((w) => w.type === 'duplicate-header'));
  });

  test('"(500)" reads as -500', () => {
    const amountCol = profile.columns.find((c) => c.name === 'amount');
    assert.equal(amountCol.type, 'numeric');
    assert.equal(amountCol.stats.min, -500);
  });

  test('whitespace-padded values are trimmed', () => {
    assert.equal(rows[2].name, 'Casey Nolan');
    assert.equal(rows[4].status, 'active');
  });

  test('percentages keep their stated scale', () => {
    const discountCol = profile.columns.find((c) => c.name === 'discount_pct');
    assert.equal(discountCol.type, 'numeric');
    assert.equal(discountCol.unitHint, '%');
  });
});

describe('sample-data/tiny.csv', () => {
  const { fields, rows } = loadCsv('tiny.csv');
  const profile = buildProfile(fields, rows);

  test('profiles an 8-row, 2-group file without error (Summarize branch still works)', () => {
    assert.equal(profile.rowCount, 8);
    const groupCol = profile.columns.find((c) => c.name === 'group');
    const valueCol = profile.columns.find((c) => c.name === 'value');
    assert.equal(groupCol.type, 'categorical');
    assert.equal(groupCol.uniqueCount, 2);
    assert.equal(valueCol.type, 'numeric');
  });
});
