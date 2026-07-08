/**
 * Preview & override UI (Data Profiling tab, step 8).
 *
 * Renders the post-upload preview table - first 5 rows plus a type badge
 * per column that the user can override. This is the DOM-touching exception
 * in /js/profile/: parse.js and detect.js stay pure, this file draws them.
 */

const TYPE_LABELS = {
  numeric: 'Number',
  categorical: 'Category',
  date: 'Date',
  'date-pending': 'Date (needs an answer)',
  identifier: 'Skipped',
};

const OVERRIDE_OPTIONS = [
  { value: 'numeric', label: 'Number' },
  { value: 'categorical', label: 'Category' },
  { value: 'date', label: 'Date' },
  { value: 'identifier', label: 'Skipped' },
];

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function formatColMeta(column) {
  const parts = [];
  if (column.missingPct > 0) parts.push(`${Math.round(column.missingPct * 100)}% missing`);
  if (column.uniqueCount !== null) parts.push(`${column.uniqueCount} unique`);
  if (column.dualType) parts.push('also usable as category');
  return parts.join(' · ');
}

/**
 * Renders the preview table (first 5 rows + type badges) into `container`.
 * @param {HTMLElement} container
 * @param {{rowCount: number, columns: Array, warnings: Array}} profile
 * @param {Object<string, string>[]} rows Full parsed row set (only the
 *   first 5 are displayed).
 * @param {{onOverride: (columnName: string, newType: string) => void}} handlers
 */
export function renderPreviewTable(container, profile, rows, handlers) {
  container.replaceChildren();

  const wrap = el('div', 'preview-table-wrap');
  const table = el('table', 'preview-table');
  table.setAttribute('aria-label', 'Data preview with detected column types');

  const thead = document.createElement('thead');
  const headRow = document.createElement('tr');
  for (const column of profile.columns) {
    const th = document.createElement('th');
    th.scope = 'col';

    const name = el('span', 'display', column.name);
    name.style.fontSize = '1rem';
    th.appendChild(name);

    const select = document.createElement('select');
    select.className = 'type-badge-select';
    select.setAttribute('aria-label', `Column type for ${column.name}`);
    for (const opt of OVERRIDE_OPTIONS) {
      const optionEl = el('option', null, opt.label);
      optionEl.value = opt.value;
      if (column.type === opt.value || (column.type === 'date-pending' && opt.value === 'date')) {
        optionEl.selected = true;
      }
      select.appendChild(optionEl);
    }
    select.addEventListener('change', (e) => {
      handlers.onOverride(column.name, e.target.value);
    });
    th.appendChild(select);

    const meta = formatColMeta(column);
    if (meta) th.appendChild(el('div', 'col-meta', meta));

    headRow.appendChild(th);
  }
  thead.appendChild(headRow);
  table.appendChild(thead);

  const tbody = document.createElement('tbody');
  const previewRows = rows.slice(0, 5);
  for (const row of previewRows) {
    const tr = document.createElement('tr');
    for (const column of profile.columns) {
      const td = document.createElement('td');
      td.textContent = row[column.name] ?? '';
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }
  table.appendChild(tbody);

  wrap.appendChild(table);
  container.appendChild(wrap);
}

/**
 * Renders the list of profile-level warnings (guardrails, disambiguation
 * needed, override failures, etc.) as caveat callouts.
 * @param {HTMLElement} container
 * @param {Array<{type: string, message: string}>} warnings
 */
export function renderWarnings(container, warnings) {
  container.replaceChildren();
  for (const warning of warnings) {
    const callout = el('div', 'callout');
    callout.appendChild(el('span', 'callout-title', 'Heads up'));
    callout.appendChild(el('p', null, warning.message));
    container.appendChild(callout);
  }
}

/**
 * Renders the "skip incomplete rows or fill with average" prompt.
 * Only call this when profiling detects missing values (Wizard Copy 0b).
 * @param {HTMLElement} container
 * @param {(choice: ('drop'|'mean')) => void} onChoice
 */
export function renderMissingDataPrompt(container, onChoice) {
  container.replaceChildren();
  const card = el('div', 'card stack');
  card.appendChild(el('p', 'lede', 'Some rows are missing values. Should we skip those rows, or fill the gaps with the column average?'));
  const row = el('div', 'choice-row');

  const dropBtn = el('button', 'btn btn-secondary', 'Skip incomplete rows');
  dropBtn.addEventListener('click', () => onChoice('drop'));
  const fillBtn = el('button', 'btn btn-primary', 'Fill with the average');
  fillBtn.addEventListener('click', () => onChoice('mean'));

  row.appendChild(dropBtn);
  row.appendChild(fillBtn);
  card.appendChild(row);
  container.appendChild(card);
}

/**
 * Renders the one-time date disambiguation prompt (Data Profiling step 5).
 * @param {HTMLElement} container
 * @param {string} example e.g. "03/04/2024"
 * @param {(order: ('MDY'|'DMY')) => void} onChoice
 */
export function renderDateDisambiguationPrompt(container, example, onChoice) {
  container.replaceChildren();
  const card = el('div', 'card stack');
  card.appendChild(el('p', 'lede', `Is ${example} March 4th or April 3rd?`));
  const row = el('div', 'choice-row');

  const [p1, p2] = example.split('/');
  const mdyBtn = el('button', 'btn btn-secondary', `${p1}/${p2} means month/day`);
  mdyBtn.addEventListener('click', () => onChoice('MDY'));
  const dmyBtn = el('button', 'btn btn-primary', `${p1}/${p2} means day/month`);
  dmyBtn.addEventListener('click', () => onChoice('DMY'));

  row.appendChild(mdyBtn);
  row.appendChild(dmyBtn);
  card.appendChild(row);
  container.appendChild(card);
}

export { TYPE_LABELS };
