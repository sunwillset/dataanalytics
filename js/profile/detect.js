/**
 * Type detection and profile-object assembly (Data Profiling tab, steps 2-9).
 *
 * Pure functions only: everything here operates on strings, numbers and
 * plain objects. No DOM, no File/Blob APIs, no state kept between calls.
 */

const SAMPLE_CAP = 1000;
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
const MAX_COMFORTABLE_ROWS = 50000;

const MISSING_TOKENS = new Set(['', 'na', 'n/a', 'null', 'none', '-', '--', '#n/a']);

const MONTH_NAMES = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

const DATE_HEADER_HINTS = ['date', 'day', 'month', 'time', 'created', 'order'];

/** Excel serial date range accepted (1970-01-01 .. 2099-12-31), per spec. */
const EXCEL_SERIAL_MIN = 25569;
const EXCEL_SERIAL_MAX = 73050;

// ---------------------------------------------------------------------------
// Step 2: missing-value normalization
// ---------------------------------------------------------------------------

/**
 * Whether a trimmed raw cell value should be treated as missing.
 * Case-insensitive; whitespace-only cells are already '' after parse.js trims.
 * @param {string} raw
 * @returns {boolean}
 */
export function isMissingValue(raw) {
  if (raw == null) return true;
  return MISSING_TOKENS.has(raw.trim().toLowerCase());
}

/**
 * Normalizes one column's raw values, computing missing counts.
 * @param {string[]} rawValues
 * @returns {{values: (string|null)[], missingCount: number, missingPct: number}}
 */
export function normalizeMissingInColumn(rawValues) {
  let missingCount = 0;
  const values = rawValues.map((raw) => {
    if (isMissingValue(raw)) {
      missingCount += 1;
      return null;
    }
    return raw;
  });
  const missingPct = rawValues.length === 0 ? 0 : missingCount / rawValues.length;
  return { values, missingCount, missingPct };
}

// ---------------------------------------------------------------------------
// Step 3: numeric detection
// ---------------------------------------------------------------------------

/**
 * Attempts to parse one cell as a number, per the Data Profiling tab rules:
 * strips a leading currency symbol, thousands commas, a trailing %, and
 * unwraps parentheses as a negative sign. Percent values keep their stated
 * scale (15% -> 15, not 0.15).
 * @param {string} raw
 * @returns {{value: number, unit: ('$'|'%'|null)}|null}
 */
export function parseNumericToken(raw) {
  if (typeof raw !== 'string') return null;
  let s = raw.trim();
  if (s === '') return null;

  let negative = false;
  const parenMatch = /^\((.*)\)$/.exec(s);
  if (parenMatch) {
    negative = true;
    s = parenMatch[1].trim();
  }

  let unit = null;
  const currencyMatch = /^[$€£]\s*(.*)$/.exec(s);
  if (currencyMatch) {
    unit = '$';
    s = currencyMatch[1].trim();
  }

  const percentMatch = /^(.*)%$/.exec(s);
  if (percentMatch) {
    unit = unit ?? '%';
    s = percentMatch[1].trim();
  }

  s = s.replace(/,/g, '');

  if (s === '' || Number.isNaN(Number(s)) || !/^[+-]?\d*\.?\d+$/.test(s)) {
    return null;
  }

  let value = Number(s);
  if (negative) value = -Math.abs(value);
  return { value, unit };
}

/**
 * Classifies a column as numeric if >=90% of a (capped) sample parses.
 * @param {(string|null)[]} values Missing already normalized to null.
 * @returns {{isNumeric: boolean, cleaned: (number|null)[], unitHint: (string|null), parseRate: number}}
 */
export function detectNumericColumn(values) {
  const nonMissing = values.filter((v) => v !== null);
  const sample = nonMissing.slice(0, SAMPLE_CAP);

  const unitCounts = new Map();
  let successCount = 0;
  for (const raw of sample) {
    const parsed = parseNumericToken(raw);
    if (parsed) {
      successCount += 1;
      if (parsed.unit) unitCounts.set(parsed.unit, (unitCounts.get(parsed.unit) || 0) + 1);
    }
  }

  const parseRate = sample.length === 0 ? 0 : successCount / sample.length;
  const isNumeric = sample.length > 0 && parseRate >= 0.9;

  let unitHint = null;
  if (unitCounts.size > 0) {
    unitHint = [...unitCounts.entries()].sort((a, b) => b[1] - a[1])[0][0];
  }

  const cleaned = isNumeric
    ? values.map((raw) => {
      if (raw === null) return null;
      const parsed = parseNumericToken(raw);
      return parsed ? parsed.value : null;
    })
    : values.map(() => null);

  return { isNumeric, cleaned, unitHint, parseRate };
}

// ---------------------------------------------------------------------------
// Step 4 & 5: date detection and disambiguation
// ---------------------------------------------------------------------------

function excelSerialToDate(serial) {
  // Excel's epoch is 1899-12-30 (accounts for its fictitious 1900 leap day).
  const epoch = Date.UTC(1899, 11, 30);
  return new Date(epoch + serial * 86400000);
}

function isValidYmd(year, month, day) {
  if (month < 1 || month > 12) return false;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return day >= 1 && day <= daysInMonth;
}

function normalizeTwoDigitYear(year) {
  if (year >= 100) return year;
  return year <= 68 ? 2000 + year : 1900 + year;
}

/**
 * Tries to parse one cell as an unambiguous date (ISO, YYYY/MM/DD, or a
 * form that names the month). Returns null if the value doesn't match any
 * unambiguous pattern.
 * @param {string} raw
 * @returns {Date|null}
 */
export function parseUnambiguousDateToken(raw) {
  const s = raw.trim();

  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/.exec(s);
  if (iso) {
    const [, y, m, d] = iso.map(Number);
    if (isValidYmd(y, m, d)) return new Date(Date.UTC(y, m - 1, d));
    return null;
  }

  const ymdSlash = /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(s);
  if (ymdSlash) {
    const [, y, m, d] = ymdSlash.map(Number);
    if (isValidYmd(y, m, d)) return new Date(Date.UTC(y, m - 1, d));
    return null;
  }

  const monthFirst = /^([A-Za-z]{3,9})\.?[\s,-]+(\d{1,2})(?:st|nd|rd|th)?,?[\s,-]+(\d{2,4})$/.exec(s);
  if (monthFirst) {
    const month = MONTH_NAMES[monthFirst[1].toLowerCase()];
    const day = Number(monthFirst[2]);
    const year = normalizeTwoDigitYear(Number(monthFirst[3]));
    if (month && isValidYmd(year, month, day)) return new Date(Date.UTC(year, month - 1, day));
    return null;
  }

  const dayFirst = /^(\d{1,2})[\s,-]+([A-Za-z]{3,9})\.?[\s,-]+(\d{2,4})$/.exec(s);
  if (dayFirst) {
    const day = Number(dayFirst[1]);
    const month = MONTH_NAMES[dayFirst[2].toLowerCase()];
    const year = normalizeTwoDigitYear(Number(dayFirst[3]));
    if (month && isValidYmd(year, month, day)) return new Date(Date.UTC(year, month - 1, day));
    return null;
  }

  return null;
}

/**
 * Matches the ambiguous NN/NN/YYYY shape (both parts 1-12, so either could
 * be month or day) as well as the disambiguating NN/NN/YYYY shape where one
 * part is >12 and therefore must be the day.
 * @param {string} raw
 * @returns {{p1: number, p2: number, year: number}|null}
 */
export function parseSlashNumericParts(raw) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(raw.trim());
  if (!m) return null;
  const p1 = Number(m[1]);
  const p2 = Number(m[2]);
  const year = normalizeTwoDigitYear(Number(m[3]));
  if (p1 < 1 || p1 > 31 || p2 < 1 || p2 > 31) return null;
  return { p1, p2, year };
}

function headerHintsDate(headerName) {
  const lower = headerName.toLowerCase();
  return DATE_HEADER_HINTS.some((hint) => lower.includes(hint));
}

/**
 * Determines the ambiguous-date order ('MDY'|'DMY') for a column, per the
 * "one clarifying prompt max" rule: if any value in the column has a part
 * greater than 12, that value disambiguates the whole column. Returns
 * order: 'AMBIGUOUS' if every candidate value has both parts <=12.
 * @param {{p1: number, p2: number}[]} candidateParts
 * @returns {'MDY'|'DMY'|'AMBIGUOUS'}
 */
export function resolveColumnDateOrder(candidateParts) {
  for (const { p1, p2 } of candidateParts) {
    if (p1 > 12) return 'DMY';
    if (p2 > 12) return 'MDY';
  }
  return 'AMBIGUOUS';
}

/**
 * Full date detection for one column.
 * @param {string} headerName
 * @param {(string|null)[]} values Missing already normalized to null.
 * @param {{dateOrder?: ('MDY'|'DMY')}} [options] User's disambiguation
 *   answer, applied when the column is fully ambiguous on its own.
 * @returns {{
 *   isDate: boolean,
 *   parsed: (Date|null)[],
 *   consistency: number,
 *   ambiguous: boolean,
 *   exampleAmbiguous: (string|null),
 *   orderUsed: (string|null),
 *   viaSerial: boolean,
 * }}
 */
export function detectDateColumn(headerName, values, options = {}) {
  const nonMissing = values.filter((v) => v !== null);
  const sample = nonMissing.slice(0, SAMPLE_CAP);
  if (sample.length === 0) {
    return { isDate: false, parsed: values.map(() => null), consistency: 0, ambiguous: false, exampleAmbiguous: null, orderUsed: null, viaSerial: false };
  }

  const slashCandidates = [];
  for (const raw of sample) {
    const parts = parseSlashNumericParts(raw);
    if (parts) slashCandidates.push(parts);
  }
  const columnOrder = slashCandidates.length > 0 ? resolveColumnDateOrder(slashCandidates) : null;
  const effectiveOrder = columnOrder && columnOrder !== 'AMBIGUOUS' ? columnOrder : options.dateOrder ?? null;
  const stillAmbiguous = columnOrder === 'AMBIGUOUS' && !options.dateOrder;

  let exampleAmbiguous = null;
  // Returns {matched, date}: `matched` means the value structurally looks
  // like a date (used to decide whether the column IS a date column even
  // before ambiguity is resolved); `date` is the actual resolved value, or
  // null while an ambiguous slash-date is still awaiting the user's answer.
  const parseOne = (raw) => {
    const unambiguous = parseUnambiguousDateToken(raw);
    if (unambiguous) return { matched: true, date: unambiguous };

    const slashParts = parseSlashNumericParts(raw);
    if (slashParts) {
      if (stillAmbiguous) {
        exampleAmbiguous = exampleAmbiguous ?? raw;
        return { matched: true, date: null };
      }
      const order = effectiveOrder ?? 'MDY';
      const month = order === 'MDY' ? slashParts.p1 : slashParts.p2;
      const day = order === 'MDY' ? slashParts.p2 : slashParts.p1;
      if (isValidYmd(slashParts.year, month, day)) {
        return { matched: true, date: new Date(Date.UTC(slashParts.year, month - 1, day)) };
      }
      return { matched: false, date: null };
    }
    return { matched: false, date: null };
  };

  let successCount = 0;
  for (const raw of sample) {
    if (parseOne(raw).matched) successCount += 1;
  }

  const consistency = sample.length === 0 ? 0 : successCount / sample.length;
  let isDate = consistency >= 0.9;

  let viaSerial = false;
  let parsed;

  if (isDate) {
    parsed = values.map((raw) => (raw === null ? null : parseOne(raw).date));
  } else {
    // Excel serial fallback: only when the header hints at a date, since a
    // bare integer column is otherwise legitimately numeric.
    if (headerHintsDate(headerName)) {
      let serialSuccess = 0;
      for (const raw of sample) {
        const n = Number(raw);
        if (Number.isFinite(n) && Number.isInteger(n) && n >= EXCEL_SERIAL_MIN && n <= EXCEL_SERIAL_MAX) {
          serialSuccess += 1;
        }
      }
      if (sample.length > 0 && serialSuccess / sample.length >= 0.9) {
        isDate = true;
        viaSerial = true;
        parsed = values.map((raw) => {
          if (raw === null) return null;
          const n = Number(raw);
          return Number.isFinite(n) && n >= EXCEL_SERIAL_MIN && n <= EXCEL_SERIAL_MAX
            ? excelSerialToDate(n)
            : null;
        });
      }
    }
  }

  if (!isDate) {
    parsed = values.map(() => null);
  }

  return {
    isDate,
    parsed,
    consistency: isDate ? consistency : 0,
    ambiguous: isDate ? stillAmbiguous : false,
    exampleAmbiguous: isDate ? exampleAmbiguous : null,
    orderUsed: isDate && !viaSerial ? (effectiveOrder ?? (stillAmbiguous ? null : 'MDY')) : null,
    viaSerial,
  };
}

// ---------------------------------------------------------------------------
// Step 6: categorical / identifier detection
// ---------------------------------------------------------------------------

const BOOLEAN_TOKENS = new Set(['yes', 'no', 'true', 'false', 'y', 'n']);

/**
 * Classifies a non-numeric, non-date column as categorical or identifier.
 * @param {(string|null)[]} values
 * @param {number} rowCount
 * @returns {{type: ('categorical'|'identifier'), uniqueCount: number}}
 */
export function detectCategoricalColumn(values, rowCount) {
  const nonMissing = values.filter((v) => v !== null);
  const uniqueValues = new Set(nonMissing.map((v) => v.toLowerCase()));
  const uniqueCount = uniqueValues.size;

  const isBooleanIsh = uniqueCount > 0 && uniqueCount <= 2 && [...uniqueValues].every((v) => BOOLEAN_TOKENS.has(v));
  if (isBooleanIsh) {
    return { type: 'categorical', uniqueCount };
  }

  const threshold = Math.max(20, 0.05 * rowCount);
  if (uniqueCount <= threshold) {
    return { type: 'categorical', uniqueCount };
  }

  return { type: 'identifier', uniqueCount };
}

/**
 * Numeric columns with <=10 unique integer values (ratings, counts) are
 * dual-typed: offered in both the numeric and categorical pickers.
 * @param {(number|null)[]} cleaned
 * @returns {boolean}
 */
export function isDualTypeNumeric(cleaned) {
  const nonMissing = cleaned.filter((v) => v !== null);
  if (nonMissing.length === 0) return false;
  const allIntegers = nonMissing.every((v) => Number.isInteger(v));
  if (!allIntegers) return false;
  const uniqueCount = new Set(nonMissing).size;
  return uniqueCount <= 10;
}

// ---------------------------------------------------------------------------
// Step 9: guardrails
// ---------------------------------------------------------------------------

/**
 * Hard file-size cap, checked before parsing.
 * @param {number} sizeBytes
 * @returns {{ok: boolean, message: (string|null)}}
 */
export function checkFileSizeGuardrail(sizeBytes) {
  if (sizeBytes > MAX_FILE_SIZE_BYTES) {
    return {
      ok: false,
      message: 'This file is larger than 5 MB. Split it into smaller files or trim unused columns, then try again.',
    };
  }
  return { ok: true, message: null };
}

// ---------------------------------------------------------------------------
// Step 7 & 8: profile object assembly
// ---------------------------------------------------------------------------

function sampleNonMissing(values, n = 5) {
  const out = [];
  for (const v of values) {
    if (v !== null) out.push(v);
    if (out.length >= n) break;
  }
  return out;
}

function numericStats(cleaned) {
  const nonMissing = cleaned.filter((v) => v !== null);
  if (nonMissing.length === 0) return null;
  const min = Math.min(...nonMissing);
  const max = Math.max(...nonMissing);
  const mean = nonMissing.reduce((sum, v) => sum + v, 0) / nonMissing.length;
  return { min, max, mean };
}

/**
 * Builds the profile object that drives the wizard, per Data Profiling tab
 * step 7. Runs numeric detection before date detection so a bare year
 * column ('2024') stays numeric.
 *
 * If any column is a fully-ambiguous date candidate (every sampled value
 * has both slash-date parts <=12) and no `dateOrder` override is supplied,
 * that column is left as type 'date-pending' and the returned profile
 * carries `needsDateDisambiguation` describing the one clarifying question
 * to ask. Re-call this function with `{ dateOrder }` once the user answers;
 * the answer is applied to every column still ambiguous after this file's
 * own data has been used to auto-resolve what it can.
 *
 * @param {string[]} fields
 * @param {Object<string, string>[]} rows
 * @param {{dateOrder?: ('MDY'|'DMY'), overrides?: Object<string, string>}} [options]
 * @returns {Object} The profile object.
 */
export function buildProfile(fields, rows, options = {}) {
  const rowCount = rows.length;
  const warnings = [];
  const overrides = options.overrides ?? {};

  if (rowCount === 0) {
    warnings.push({
      type: 'no-data-rows',
      message: fields.length === 0
        ? 'This file appears to be empty.'
        : 'This file has headers but no data rows.',
    });
  }
  if (rowCount > MAX_COMFORTABLE_ROWS) {
    warnings.push({
      type: 'row-count',
      message: `This file has ${rowCount.toLocaleString()} rows, which may be slow in a browser. Consider working with a sample.`,
    });
  }

  const columns = [];
  const ambiguousDateColumns = [];
  let ambiguousExample = null;

  for (const name of fields) {
    const rawValues = rows.map((row) => row[name] ?? '');
    const { values, missingPct } = normalizeMissingInColumn(rawValues);

    const forcedType = overrides[name];
    let type;
    let dualType = false;
    let unitHint = null;
    let stats = null;
    let uniqueCount = null;
    let dateMeta = null;

    const runDateDetection = () => {
      const dateResult = detectDateColumn(name, values, { dateOrder: options.dateOrder });
      if (dateResult.isDate) {
        dateMeta = dateResult;
        if (dateResult.ambiguous) {
          ambiguousDateColumns.push(name);
          ambiguousExample = ambiguousExample ?? dateResult.exampleAmbiguous;
        }
      }
      return dateResult.isDate;
    };

    const runNumericAsColumnType = (numericResult) => {
      unitHint = numericResult.unitHint;
      stats = numericStats(numericResult.cleaned);
      dualType = isDualTypeNumeric(numericResult.cleaned);
      uniqueCount = new Set(numericResult.cleaned.filter((v) => v !== null)).size;
    };

    if (forcedType === 'numeric') {
      const cleaned = values.map((raw) => (raw === null ? null : parseNumericToken(raw)?.value ?? null));
      const failedExamples = values.filter((raw, i) => raw !== null && cleaned[i] === null).slice(0, 5);
      type = 'numeric';
      stats = numericStats(cleaned);
      unitHint = values.map((raw) => (raw === null ? null : parseNumericToken(raw)?.unit)).find((u) => u) ?? null;
      uniqueCount = new Set(cleaned.filter((v) => v !== null)).size;
      if (failedExamples.length > 0) {
        warnings.push({
          type: 'override-parse-failure',
          message: `We couldn't read these values in "${name}" as numbers: ${failedExamples.map((v) => `'${v}'`).join(', ')}. Change this column's type, or clean the file and re-upload.`,
        });
      }
    } else if (forcedType === 'date') {
      type = runDateDetection() ? 'date' : null;
      if (!type) {
        warnings.push({
          type: 'override-parse-failure',
          message: `We couldn't read "${name}" as dates. Change this column's type, or clean the file and re-upload.`,
        });
      }
    } else if (forcedType === 'categorical' || forcedType === 'identifier') {
      type = forcedType;
      uniqueCount = new Set(values.filter((v) => v !== null).map((v) => v.toLowerCase())).size;
    } else {
      // No override: numeric detection runs first so a bare year column
      // stays numeric; a header hint can still reclassify it as an
      // Excel-serial date column.
      const numericResult = detectNumericColumn(values);
      if (numericResult.isNumeric) {
        if (headerHintsDate(name) && runDateDetection()) {
          type = 'date';
        } else {
          type = 'numeric';
          runNumericAsColumnType(numericResult);
        }
      } else if (runDateDetection()) {
        type = 'date';
      }
    }

    if (!type) {
      const catResult = detectCategoricalColumn(values, rowCount);
      type = catResult.type;
      uniqueCount = catResult.uniqueCount;
    }

    if (type === 'date' && dateMeta?.ambiguous) {
      type = 'date-pending';
    }

    columns.push({
      name,
      type,
      dualType,
      missingPct,
      uniqueCount,
      sample: sampleNonMissing(values, 5),
      unitHint,
      stats,
    });
  }

  if (ambiguousDateColumns.length > 0) {
    warnings.push({
      type: 'needs-date-disambiguation',
      message: 'One or more date columns are ambiguous and need a clarifying answer before they can be used.',
    });
  }

  const numericColumnCount = columns.filter((c) => c.type === 'numeric').length;
  if (numericColumnCount === 0 && rowCount > 0) {
    warnings.push({
      type: 'no-numeric-columns',
      message: "We couldn't find any measurable (numeric) columns, so only the overview summary is available.",
    });
  }

  const nonIdentifierColumns = columns.filter((c) => c.type !== 'identifier');
  if (columns.length > 0 && nonIdentifierColumns.length === 0) {
    warnings.push({
      type: 'all-identifier-file',
      message: 'This looks like a list rather than measurable data - every column looks like an ID, name, or other unique label.',
    });
  }

  const profile = { rowCount, columns, warnings };

  if (ambiguousDateColumns.length > 0) {
    profile.needsDateDisambiguation = {
      example: ambiguousExample,
      columns: ambiguousDateColumns,
    };
  }

  return profile;
}
