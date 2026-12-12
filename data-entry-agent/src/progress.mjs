// Progress tracking: one JSON file per job remembers which rows are done / failed,
// so a stopped run resumes where it left off and never enters a row twice.
import fs from 'node:fs/promises';
import path from 'node:path';

export class Progress {
  constructor(file) {
    this.file = file;
    this.data = { rows: {} };
  }

  async load() {
    try { this.data = JSON.parse(await fs.readFile(this.file, 'utf8')); } catch { /* first run */ }
    this.data.rows ??= {};
    return this;
  }

  status(key) { return this.data.rows[key]?.status ?? 'pending'; }

  async mark(key, status, extra = {}) {
    const prev = this.data.rows[key] ?? { attempts: 0 };
    this.data.rows[key] = { ...prev, ...extra, status, updatedAt: new Date().toISOString() };
    await this.save();
  }

  async save() {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    const tmp = this.file + '.tmp';
    await fs.writeFile(tmp, JSON.stringify(this.data, null, 2));
    await fs.rename(tmp, this.file);
  }

  summary(keys) {
    const s = { total: keys.length, done: 0, failed: 0, pending: 0 };
    for (const k of keys) s[this.status(k)] = (s[this.status(k)] ?? 0) + 1;
    return s;
  }

  /** Write a CSV report: every input column + Status, Attempts, Error, UpdatedAt. */
  async writeReport(file, rows, keyOf) {
    const headers = [...new Set(rows.flatMap(r => Object.keys(r)))];
    const cols = [...headers, 'Entry Status', 'Attempts', 'Error', 'Result', 'Updated At'];
    const esc = v => { const s = String(v ?? ''); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const lines = [cols.map(esc).join(',')];
    for (const r of rows) {
      const p = this.data.rows[keyOf(r)] ?? {};
      lines.push([...headers.map(h => r[h]), p.status ?? 'pending', p.attempts ?? 0, p.error ?? '', p.result ?? '', p.updatedAt ?? ''].map(esc).join(','));
    }
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, '﻿' + lines.join('\n') + '\n'); // BOM so Excel opens Hindi text correctly
  }
}
