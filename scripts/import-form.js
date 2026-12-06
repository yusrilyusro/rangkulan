'use strict';
/* Impor jawaban Google Form (xlsx) ke master_alumni, tanpa duplikat (kunci: email/email2).
   Pakai: node scripts/import-form.js <file.xlsx> [--upto-name "Tiara Febiola"] [--apply]
   Tanpa --apply = dry-run. DATABASE_URL dibaca dari env (jangan ditulis ke repo). */
const ExcelJS = require('exceljs');
const { q1, run, tx, nowStr, ready } = require('../server/db');
const REF = require('../server/ref');

const file = process.argv[2], apply = process.argv.includes('--apply');
const ui = process.argv.indexOf('--upto-name'), upto = ui > 0 ? process.argv[ui + 1].trim().toLowerCase() : '';
const t = (v) => { if (v && typeof v === 'object') v = v.text ?? v.result ?? (v.richText ? v.richText.map((x) => x.text).join('') : ''); return v == null ? '' : String(v).trim(); };
const nz = (v) => (['none', '-', 'null'].includes(t(v).toLowerCase()) ? '' : t(v));
const hadir = (v) => { const s = t(v).toLowerCase(); return s === 'ya' ? 'ya' : s === 'tidak' ? 'tidak' : 'menunggu'; };
const wa = (v) => { const d = t(v).replace(/\D/g, ''); const n = d.startsWith('0') ? '62' + d.slice(1) : d; return /^628\d{7,12}$/.test(n) ? '+' + n : ''; };

function toRow(c) {
  const email = t(c[5]).toLowerCase(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return null;
  const a = Math.round(parseFloat(t(c[3]))); const jk = t(c[18]);
  const data = {
    identity: { nama_panggilan: nz(c[2]), jenis_kelamin: ['Laki-Laki', 'Perempuan'].includes(jk) ? jk : '', whatsapp: wa(c[4]) },
    social: { email }, education: nz(c[8]) ? [{ kategori: '', jenjang: '', institusi: REF.LAINNYA, institusi_lain: nz(c[8]).slice(0, 120), universitas: nz(c[8]).slice(0, 120), fakultas: '', jurusan: '', mulai: '', selesai: '', saat_ini: false }] : [],
    jobs: nz(c[10]) || nz(c[11]) ? [{ kategori: '', jabatan: nz(c[11]).slice(0, 100), perusahaan: nz(c[10]).slice(0, 150) }] : [],
    interests: { minat_lain: nz(c[12]).slice(0, 100) },
    reuni: { kehadiran: hadir(c[17]), jawaban: t(c[17]).slice(0, 200), pengurus: hadir(c[14]) },
  };
  return { email, name: t(c[1]).replace(/\s+/g, ' '), angkatan: a >= 1 && a <= REF.ANGKATAN.length ? a : null, data };
}

(async () => {
  const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(file); const ws = wb.worksheets[0];
  const uniq = new Map(); let n = 0;
  for (let i = 2; i <= ws.rowCount; i++) {
    const c = ws.getRow(i).values.slice(1); if (!t(c[1])) continue; n++;
    const r = toRow(c); if (!r) console.log("SKIP email tidak valid:", t(c[1]), t(c[5])); else { if (uniq.has(r.email)) console.log("GANDA (pakai terakhir):", r.name); uniq.set(r.email, r); }
    if (upto && t(c[1]).toLowerCase() === upto) break;
  }
  await ready(); const st = { baru: 0, update: 0 }, cnt = { ya: 0, tidak: 0, menunggu: 0 };
  for (const r of uniq.values()) {
    cnt[r.data.reuni.kehadiran]++;
    const ex = await q1('SELECT id, data FROM master_alumni WHERE lower(email)=? OR lower(email2)=? LIMIT 1', r.email, r.email);
    if (ex) { st.update++; if (apply) { const d = JSON.parse(ex.data || '{}'); d.reuni = r.data.reuni; await run('UPDATE master_alumni SET data=? WHERE id=?', JSON.stringify(d), ex.id); } }
    else { st.baru++; if (apply) await run('INSERT INTO master_alumni(email,name,angkatan,data,created_at) VALUES(?,?,?,?,?)', r.email, r.name, r.angkatan, JSON.stringify(r.data), nowStr()); }
  }
  console.log(apply ? 'APPLIED' : 'DRY-RUN', { baris: n, unik: uniq.size, ...st, kehadiran: cnt });
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
