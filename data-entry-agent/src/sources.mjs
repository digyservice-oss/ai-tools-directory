// Data sources: CSV file, Excel file (.xlsx) or a Google Sheet.
// Every source returns an array of plain objects: { "Column header": "cell text", ... }
import fs from 'node:fs/promises';
import path from 'node:path';
import ExcelJS from 'exceljs';

/** Minimal RFC 4180 CSV parser (quotes, commas and new lines inside quotes). */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  text = text.replace(/^﻿/, ''); // strip Excel BOM
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else inQuotes = false;
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return toObjects(rows);
}

function toObjects(rows) {
  const nonEmpty = rows.filter(r => r.some(v => String(v ?? '').trim() !== ''));
  if (!nonEmpty.length) return [];
  const headers = nonEmpty[0].map(h => String(h ?? '').trim());
  return nonEmpty.slice(1).map(r => {
    const o = {};
    headers.forEach((h, i) => { if (h) o[h] = String(r[i] ?? '').trim(); });
    return o;
  });
}

function cellText(cell) {
  const v = cell.value;
  if (v == null) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object') {
    if ('result' in v) return v.result instanceof Date ? v.result.toISOString().slice(0, 10) : String(v.result ?? '');
    if ('text' in v) return String(v.text);           // hyperlink
    if ('richText' in v) return v.richText.map(t => t.text).join('');
  }
  return String(v);
}

async function readExcel(file, sheetName) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const ws = sheetName ? wb.getWorksheet(sheetName) : wb.worksheets[0];
  if (!ws) throw new Error(`Sheet "${sheetName}" not found in ${file}`);
  const rows = [];
  ws.eachRow({ includeEmpty: false }, r => {
    const vals = [];
    for (let c = 1; c <= ws.columnCount; c++) vals.push(cellText(r.getCell(c)));
    rows.push(vals);
  });
  return toObjects(rows);
}

/** Turn any Google Sheet link into its CSV export link. Sheet must be shared "Anyone with the link can view". */
export function googleSheetCsvUrl(url, gid) {
  if (/\/export\?|output=csv|tqx=out:csv/.test(url)) return url;
  const m = url.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (!m) throw new Error(`Not a Google Sheet link: ${url}`);
  const g = gid ?? (url.match(/[#&?]gid=(\d+)/) || [])[1] ?? '0';
  return `https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv&gid=${g}`;
}

async function readGoogleSheet(url, gid) {
  const csvUrl = googleSheetCsvUrl(url, gid);
  const res = await fetch(csvUrl, { redirect: 'follow' });
  const body = await res.text();
  if (!res.ok || /^\s*<(!doctype|html)/i.test(body)) {
    throw new Error(`Could not read the Google Sheet (HTTP ${res.status}). Share it as "Anyone with the link can view", or download it as CSV/Excel.`);
  }
  return parseCsv(body);
}

export async function loadRows(source, baseDir) {
  if (!source?.type) throw new Error('config.source.type is required (csv | excel | gsheet)');
  const p = source.path ? path.resolve(baseDir, source.path) : null;
  let rows;
  switch (source.type) {
    case 'csv': rows = parseCsv(await fs.readFile(p, 'utf8')); break;
    case 'excel': case 'xlsx': rows = await readExcel(p, source.sheet); break;
    case 'gsheet': case 'google-sheet': rows = await readGoogleSheet(source.url, source.gid); break;
    default: throw new Error(`Unknown source.type "${source.type}"`);
  }
  if (source.filter) {
    // e.g. "filter": { "Status": "Pending" } -> only rows whose Status column equals Pending
    rows = rows.filter(r => Object.entries(source.filter).every(([k, v]) => String(r[k] ?? '') === String(v)));
  }
  return rows;
}
