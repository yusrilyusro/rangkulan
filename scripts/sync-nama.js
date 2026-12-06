'use strict';
/* Samakan nama di users & master_alumni dengan nama di Excel form, dicocokkan lewat EMAIL.
   Pakai: node scripts/sync-nama.js <file.xlsx> [file2.xlsx ...] [--apply]   (tanpa --apply = dry-run) */
const ExcelJS = require('exceljs'); const { q, run, ready } = require('../server/db');
const files = process.argv.slice(2).filter((a) => !a.startsWith('--')), apply = process.argv.includes('--apply');
const t = (v) => { if (v && typeof v === 'object') v = v.text ?? v.result ?? ''; return v == null ? '' : String(v).trim(); };
const tc = (s) => s.replace(/\s+/g, ' ').trim().split(' ').map((w) => (w === w.toUpperCase() || w === w.toLowerCase() ? w.replace(/(^|[-'])([a-z])/gi, (m, a, b) => a + b.toUpperCase()).replace(/(?<=.)[A-Z]/g, (c, i, s2) => (/[-']/.test(s2[i - 1]) ? c : c.toLowerCase())) : w)).join(' ');
const fixEmail = (e) => { e = t(e).toLowerCase().replace(/\s+/g, '').replace(/^@/, '').replace(/\.cok$/, '.com'); return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) ? e : ''; };
(async () => {
  const want = new Map();
  for (const f of files) { const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(f); const ws = wb.worksheets[0];
    for (let i = 2; i <= ws.rowCount; i++) { const c = ws.getRow(i).values.slice(1); const e = fixEmail(c[5]), n = tc(t(c[1]).replace(/,.*$/, (m) => m)); if (e && n) want.set(e, n); } }
  await ready(); let ubah = 0, sama = 0; const tdkAda = new Set(want.keys());
  for (const [tbl, col] of [['users', 'email'], ['master_alumni', 'email'], ['master_alumni', 'email2']]) {
    for (const r of await q(`SELECT id, name, ${col} AS em FROM ${tbl} WHERE ${col} IS NOT NULL`)) {
      const e = String(r.em).toLowerCase(), n = want.get(e); if (!n) continue; tdkAda.delete(e);
      if (r.name === n) { sama++; continue; } ubah++; console.log(`${tbl}#${r.id}: "${r.name}" -> "${n}"`);
      if (apply) await run(`UPDATE ${tbl} SET name=? WHERE id=?`, n, r.id);
    }
  }
  console.log(apply ? 'APPLIED' : 'DRY-RUN', { diubah: ubah, sudahSama: sama, emailTidakDitemukanDiDB: tdkAda.size });
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
