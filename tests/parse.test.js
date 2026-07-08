import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import Papa from 'papaparse';
import { parseCsv } from '../js/profile/parse.js';

describe('parseCsv', () => {
  test('parses header:true rows with trimmed values', () => {
    const csv = 'name, age \n Alex , 30\nJordan,29\n';
    const { fields, rows } = parseCsv(csv, Papa);
    assert.deepEqual(fields, ['name', 'age']);
    assert.deepEqual(rows, [
      { name: 'Alex', age: '30' },
      { name: 'Jordan', age: '29' },
    ]);
  });

  test('renames duplicate headers with _2, _3 suffixes', () => {
    const csv = 'amount,amount,amount\n1,2,3\n';
    const { fields, warnings } = parseCsv(csv, Papa);
    assert.deepEqual(fields, ['amount', 'amount_2', 'amount_3']);
    assert.ok(warnings.some((w) => w.type === 'duplicate-header'));
  });

  test('strips a leading BOM character', () => {
    const csv = '﻿name,age\nAlex,30\n';
    const { fields, rows } = parseCsv(csv, Papa);
    assert.deepEqual(fields, ['name', 'age']);
    assert.equal(rows[0].name, 'Alex');
  });

  test('handles quoted fields with embedded commas and newlines', () => {
    const csv = 'name,note\n"Kim, A.","Line one\nLine two"\n';
    const { rows } = parseCsv(csv, Papa);
    assert.equal(rows[0].name, 'Kim, A.');
    assert.equal(rows[0].note, 'Line one\nLine two');
  });

  test('skips fully blank lines (skipEmptyLines: greedy)', () => {
    const csv = 'a,b\n1,2\n\n   \n3,4\n';
    const { rows } = parseCsv(csv, Papa);
    assert.equal(rows.length, 2);
  });

  test('drops a trailing blank header column with no data', () => {
    const csv = 'a,b,\n1,2,\n3,4,\n';
    const { fields, warnings } = parseCsv(csv, Papa);
    assert.deepEqual(fields, ['a', 'b']);
    assert.ok(warnings.some((w) => w.type === 'dropped-blank-column'));
  });

  test('keeps a blank-header column that actually has data, flagged', () => {
    const csv = 'a,,c\n1,2,3\n';
    const { fields, rows, warnings } = parseCsv(csv, Papa);
    assert.ok(fields.includes('column'));
    assert.equal(rows[0].column, '2');
    assert.ok(warnings.some((w) => w.type === 'unnamed-column'));
  });

  test('does not dynamically type values - everything stays a string', () => {
    const csv = 'n\n007\n3.10\n';
    const { rows } = parseCsv(csv, Papa);
    assert.equal(rows[0].n, '007');
    assert.equal(rows[1].n, '3.10');
  });
});
