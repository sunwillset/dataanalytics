import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  isMissingValue,
  normalizeMissingInColumn,
  parseNumericToken,
  detectNumericColumn,
  parseUnambiguousDateToken,
  parseSlashNumericParts,
  resolveColumnDateOrder,
  detectDateColumn,
  detectCategoricalColumn,
  isDualTypeNumeric,
  checkFileSizeGuardrail,
  buildProfile,
} from '../js/profile/detect.js';

describe('missing-value normalization (step 2)', () => {
  test('recognizes every documented missing token, case-insensitively', () => {
    for (const token of ['', 'NA', 'N/A', 'na', 'null', 'NULL', 'None', '-', '--', '#N/A']) {
      assert.equal(isMissingValue(token), true, `expected "${token}" to be missing`);
    }
  });

  test('does not treat ordinary values as missing', () => {
    for (const token of ['0', 'no', 'nah', '1200', 'Downtown']) {
      assert.equal(isMissingValue(token), false, `expected "${token}" to NOT be missing`);
    }
  });

  test('counts missing % per column', () => {
    const { values, missingCount, missingPct } = normalizeMissingInColumn(['1', 'NA', '2', '']);
    assert.deepEqual(values, ['1', null, '2', null]);
    assert.equal(missingCount, 2);
    assert.equal(missingPct, 0.5);
  });
});

describe('numeric detection (step 3)', () => {
  test('parses currency, commas, percent, and parens-negative', () => {
    assert.deepEqual(parseNumericToken('$1,200'), { value: 1200, unit: '$' });
    assert.deepEqual(parseNumericToken('1200'), { value: 1200, unit: null });
    assert.deepEqual(parseNumericToken('(500)'), { value: -500, unit: null });
    assert.deepEqual(parseNumericToken('15%'), { value: 15, unit: '%' });
    assert.equal(parseNumericToken('abc'), null);
  });

  test('a mixed $1,200 / 1200 column is classified numeric', () => {
    const { isNumeric, cleaned, unitHint } = detectNumericColumn(['$1,200', '1200', '$980']);
    assert.equal(isNumeric, true);
    assert.deepEqual(cleaned, [1200, 1200, 980]);
    assert.equal(unitHint, '$');
  });

  test('percent values keep their stated scale (15% -> 15, not 0.15)', () => {
    const { cleaned } = detectNumericColumn(['15%', '20%', '5%']);
    assert.deepEqual(cleaned, [15, 20, 5]);
  });

  test('requires >=90% parse rate to classify as numeric', () => {
    const mostlyNumbers = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'abc'];
    assert.equal(detectNumericColumn(mostlyNumbers).isNumeric, true); // 90%
    const tooFewNumbers = ['1', '2', '3', '4', '5', '6', '7', '8', 'abc', 'def'];
    assert.equal(detectNumericColumn(tooFewNumbers).isNumeric, false); // 80%
  });

  test('a bare year-like column ("2024") is numeric, not date', () => {
    assert.equal(detectNumericColumn(['2024', '2023', '2022']).isNumeric, true);
  });
});

describe('date detection (step 4)', () => {
  test('parses ISO 8601 dates', () => {
    assert.deepEqual(parseUnambiguousDateToken('2024-03-04'), new Date(Date.UTC(2024, 2, 4)));
  });

  test('parses YYYY/MM/DD as unambiguous', () => {
    assert.deepEqual(parseUnambiguousDateToken('2024/03/04'), new Date(Date.UTC(2024, 2, 4)));
  });

  test('parses month-name forms ("Jan 5 2024", "5-Jan-24")', () => {
    assert.deepEqual(parseUnambiguousDateToken('Jan 5 2024'), new Date(Date.UTC(2024, 0, 5)));
    assert.deepEqual(parseUnambiguousDateToken('Jan 5, 2024'), new Date(Date.UTC(2024, 0, 5)));
    assert.deepEqual(parseUnambiguousDateToken('5-Jan-24'), new Date(Date.UTC(2024, 0, 5)));
    assert.deepEqual(parseUnambiguousDateToken('5 Jan 2024'), new Date(Date.UTC(2024, 0, 5)));
  });

  test('rejects a value that is not a recognizable date', () => {
    assert.equal(parseUnambiguousDateToken('not a date'), null);
  });

  test('a column where every value has a part >12 disambiguates itself (DMY)', () => {
    const parts = ['25/12/2024', '13/01/2024', '20/06/2024'].map(parseSlashNumericParts);
    assert.equal(resolveColumnDateOrder(parts), 'DMY');
  });

  test('a column where a part >12 appears in position 2 disambiguates as MDY', () => {
    const parts = ['03/25/2024', '01/13/2024'].map(parseSlashNumericParts);
    assert.equal(resolveColumnDateOrder(parts), 'MDY');
  });

  test('a fully-ambiguous column (every value <=12/<=12) cannot resolve itself', () => {
    const parts = ['03/04/2024', '01/02/2024', '05/06/2024'].map(parseSlashNumericParts);
    assert.equal(resolveColumnDateOrder(parts), 'AMBIGUOUS');
  });

  test('detectDateColumn: one disambiguating value resolves the whole column, no prompt needed', () => {
    const values = ['03/04/2024', '25/12/2024', '01/02/2024'];
    const result = detectDateColumn('order_date', values);
    assert.equal(result.isDate, true);
    assert.equal(result.ambiguous, false);
    assert.equal(result.orderUsed, 'DMY');
    assert.deepEqual(result.parsed[0], new Date(Date.UTC(2024, 3, 3))); // 03/04 -> April 3rd (DMY)
  });

  test('detectDateColumn: fully-ambiguous column is flagged, not silently guessed', () => {
    const values = ['03/04/2024', '01/02/2024', '05/06/2024'];
    const result = detectDateColumn('order_date', values);
    assert.equal(result.isDate, true);
    assert.equal(result.ambiguous, true);
    assert.equal(result.exampleAmbiguous, '03/04/2024');
    assert.deepEqual(result.parsed, [null, null, null]);
  });

  test('detectDateColumn: applies a supplied dateOrder to a fully-ambiguous column', () => {
    const values = ['03/04/2024', '01/02/2024'];
    const result = detectDateColumn('order_date', values, { dateOrder: 'MDY' });
    assert.equal(result.ambiguous, false);
    assert.deepEqual(result.parsed[0], new Date(Date.UTC(2024, 2, 4))); // MDY -> March 4th
  });

  test('detectDateColumn: Excel serials parse only when the header hints "date"', () => {
    const serials = ['45292', '45293', '45294'];
    const withHint = detectDateColumn('order_date', serials);
    assert.equal(withHint.isDate, true);
    assert.equal(withHint.viaSerial, true);
    assert.deepEqual(withHint.parsed[0], new Date(Date.UTC(2024, 0, 1)));

    const withoutHint = detectDateColumn('quantity', serials);
    assert.equal(withoutHint.isDate, false);
  });

  test('timestamps truncate to date for grouping', () => {
    const result = parseUnambiguousDateToken('2024-03-04T13:45:00');
    assert.deepEqual(result, new Date(Date.UTC(2024, 2, 4)));
  });
});

describe('categorical / identifier detection (step 6)', () => {
  test('boolean-ish yes/no column is always categorical', () => {
    const { values } = normalizeMissingInColumn(['yes', 'no', 'yes', 'no']);
    assert.equal(detectCategoricalColumn(values, 4).type, 'categorical');
  });

  test('low-cardinality text is categorical', () => {
    const { values } = normalizeMissingInColumn(['Downtown', 'Uptown', 'Downtown', 'Suburb']);
    assert.equal(detectCategoricalColumn(values, 4).type, 'categorical');
  });

  test('high-cardinality text (emails) is classified as identifier', () => {
    const emails = Array.from({ length: 200 }, (_, i) => `user${i}@example.com`);
    const { values } = normalizeMissingInColumn(emails);
    assert.equal(detectCategoricalColumn(values, 200).type, 'identifier');
  });

  test('a 1-5 rating column dual-types as numeric + categorical', () => {
    const ratings = ['1', '2', '3', '4', '5', '3', '2', '1', '4', '5'];
    const { cleaned } = detectNumericColumn(ratings);
    assert.equal(isDualTypeNumeric(cleaned), true);
  });

  test('a continuous numeric column (revenue) does not dual-type', () => {
    const revenue = Array.from({ length: 30 }, (_, i) => String(100 + i * 3.37));
    const { cleaned } = detectNumericColumn(revenue);
    assert.equal(isDualTypeNumeric(cleaned), false);
  });
});

describe('guardrails (step 9)', () => {
  test('file size >5MB is hard-capped', () => {
    assert.equal(checkFileSizeGuardrail(6 * 1024 * 1024).ok, false);
    assert.equal(checkFileSizeGuardrail(1 * 1024 * 1024).ok, true);
  });

  test('an empty file is handled without throwing', () => {
    const profile = buildProfile([], []);
    assert.equal(profile.rowCount, 0);
    assert.ok(profile.warnings.some((w) => w.type === 'no-data-rows'));
  });

  test('a header-only file (0 data rows) is handled without throwing', () => {
    const profile = buildProfile(['a', 'b'], []);
    assert.equal(profile.rowCount, 0);
    assert.ok(profile.warnings.some((w) => w.type === 'no-data-rows'));
  });

  test('a single-column file profiles without throwing', () => {
    const profile = buildProfile(['a'], [{ a: '1' }, { a: '2' }]);
    assert.equal(profile.columns.length, 1);
  });

  test('a file where every row is identical profiles without throwing', () => {
    const profile = buildProfile(['a', 'b'], [
      { a: '1', b: 'x' }, { a: '1', b: 'x' }, { a: '1', b: 'x' },
    ]);
    assert.equal(profile.columns.length, 2);
  });

  test('0 usable numeric columns warns and still profiles', () => {
    const profile = buildProfile(['name', 'city'], [
      { name: 'Alex', city: 'Downtown' },
      { name: 'Jordan', city: 'Uptown' },
    ]);
    assert.ok(profile.warnings.some((w) => w.type === 'no-numeric-columns'));
  });

  test('an all-identifier file warns that it looks like a list, not data', () => {
    const emails = Array.from({ length: 60 }, (_, i) => ({ email: `user${i}@example.com` }));
    const profile = buildProfile(['email'], emails);
    assert.ok(profile.warnings.some((w) => w.type === 'all-identifier-file'));
  });

  test('>50,000 rows warns about browser performance', () => {
    const rows = Array.from({ length: 50001 }, (_, i) => ({ a: String(i) }));
    const profile = buildProfile(['a'], rows);
    assert.ok(profile.warnings.some((w) => w.type === 'row-count'));
  });
});

describe('preview & override re-validation (step 8)', () => {
  test('forcing a numeric override on unparseable text fails gracefully', () => {
    const profile = buildProfile(['note'], [{ note: 'abc' }, { note: 'n/a?' }], {
      overrides: { note: 'numeric' },
    });
    const warning = profile.warnings.find((w) => w.type === 'override-parse-failure');
    assert.ok(warning);
    assert.match(warning.message, /abc/);
  });

  test('overriding a column to "Skipped" reclassifies it as identifier', () => {
    const profile = buildProfile(['revenue'], [{ revenue: '100' }, { revenue: '200' }], {
      overrides: { revenue: 'identifier' },
    });
    assert.equal(profile.columns[0].type, 'identifier');
  });
});
