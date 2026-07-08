/**
 * Upload -> profile -> preview orchestration for this phase of the build.
 * This is a thin entry point, not the wizard (Backlog #10) - it exists so
 * the profiling module has a working surface to exercise end-to-end.
 */
import { parseCsv } from './profile/parse.js';
import { buildProfile, checkFileSizeGuardrail, isMissingValue } from './profile/detect.js';
import { renderPreviewTable, renderWarnings, renderMissingDataPrompt, renderDateDisambiguationPrompt } from './profile/preview.js';

const dropzone = document.getElementById('dropzone');
const fileInput = document.getElementById('file-input');
const missingDataStep = document.getElementById('missing-data-step');
const disambiguationStep = document.getElementById('disambiguation-step');
const warningsEl = document.getElementById('warnings');
const previewSection = document.getElementById('preview-section');
const previewTableEl = document.getElementById('preview-table');
const summaryEl = document.getElementById('profile-summary');

/** @type {{fields: string[], rows: Object<string,string>[]}|null} */
let parsedData = null;
let missingDataChoice = null;
let dateOrder = null;
let overrides = {};

function applyMissingDataChoice(fields, rows, choice) {
  if (choice !== 'drop') return rows;
  return rows.filter((row) => fields.every((f) => !isMissingValue(row[f] ?? '')));
}

function hasAnyMissingValue(fields, rows) {
  return rows.some((row) => fields.some((f) => isMissingValue(row[f] ?? '')));
}

function runProfilingPipeline() {
  if (!parsedData) return;
  const { fields } = parsedData;
  const effectiveRows = applyMissingDataChoice(fields, parsedData.rows, missingDataChoice ?? 'drop');
  const profile = buildProfile(fields, effectiveRows, { dateOrder, overrides });

  if (profile.needsDateDisambiguation && dateOrder === null) {
    disambiguationStep.classList.remove('hidden');
    previewSection.classList.add('hidden');
    renderDateDisambiguationPrompt(disambiguationStep, profile.needsDateDisambiguation.example, (order) => {
      dateOrder = order;
      disambiguationStep.classList.add('hidden');
      runProfilingPipeline();
    });
    return;
  }

  disambiguationStep.classList.add('hidden');
  previewSection.classList.remove('hidden');
  renderWarnings(warningsEl, profile.warnings);
  renderPreviewTable(previewTableEl, profile, effectiveRows, {
    onOverride: (columnName, newType) => {
      overrides = { ...overrides, [columnName]: newType };
      runProfilingPipeline();
    },
  });
  summaryEl.textContent = `${profile.rowCount.toLocaleString()} rows · ${profile.columns.length} columns`;
}

function startPipeline(fields, rows) {
  parsedData = { fields, rows };
  missingDataChoice = null;
  dateOrder = null;
  overrides = {};

  if (hasAnyMissingValue(fields, rows)) {
    missingDataStep.classList.remove('hidden');
    previewSection.classList.add('hidden');
    renderMissingDataPrompt(missingDataStep, (choice) => {
      missingDataChoice = choice;
      missingDataStep.classList.add('hidden');
      runProfilingPipeline();
    });
  } else {
    runProfilingPipeline();
  }
}

function handleFile(file) {
  const sizeCheck = checkFileSizeGuardrail(file.size);
  if (!sizeCheck.ok) {
    renderWarnings(warningsEl, [{ type: 'file-too-large', message: sizeCheck.message }]);
    previewSection.classList.add('hidden');
    missingDataStep.classList.add('hidden');
    disambiguationStep.classList.add('hidden');
    return;
  }

  const reader = new FileReader();
  reader.onload = () => {
    const { fields, rows, warnings } = parseCsv(String(reader.result), window.Papa);
    if (warnings.length > 0) {
      renderWarnings(warningsEl, warnings);
    }
    startPipeline(fields, rows);
  };
  reader.readAsText(file);
}

dropzone.addEventListener('click', () => fileInput.click());
dropzone.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    fileInput.click();
  }
});
dropzone.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropzone.classList.add('is-dragover');
});
dropzone.addEventListener('dragleave', () => dropzone.classList.remove('is-dragover'));
dropzone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropzone.classList.remove('is-dragover');
  const file = e.dataTransfer.files[0];
  if (file) handleFile(file);
});
fileInput.addEventListener('change', () => {
  const file = fileInput.files[0];
  if (file) handleFile(file);
});
