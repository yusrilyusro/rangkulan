'use strict';
/* Isian Field: admin menambah pilihan pada isian profil (dropdown/centang). Pilihan bawaan tetap; tambahan disimpan di tabel opsi_tambahan
   dan digabung ke OPT (profile.js) sehingga langsung berlaku di formulir profil, validasi, dan Dashboard. */
const express = require('express');
const { q, q1, run, audit, nowStr } = require('./db');
const { HttpError } = require('./util');
const { OPT } = require('./profile');

const FIELD = {
  agama: ['Agama', 100], status_kawin: ['Status perkawinan', 100], jurusan_sma: ['Jurusan SMA', 100],
  jenjang: ['Jenjang pendidikan lanjut', 100], ptn: ['Perguruan tinggi (daftar pilihan)', 120], ikatan_dinas: ['Sekolah ikatan dinas (daftar pilihan)', 120],
  kategori_kerja: ['Kategori pekerjaan', 100], tipe_kerja: ['Tipe pekerjaan', 100], hubungan: ['Hubungan kontak darurat', 100],
  hobi: ['Hobi', 60], minat: ['Minat', 60],
};
const BASE = Object.fromEntries(Object.keys(FIELD).map((k) => [k, OPT[k].slice()]));
const ADDED = {}; let last = 0;

/* gabungkan tambahan ke OPT di tempat (referensi array tetap sama); dipanggil tiap permintaan API, maksimal sekali per 5 detik */
async function sync(force) {
  if (!force && Date.now() - last < 5000) return; last = Date.now();
  const rows = await q('SELECT kunci, nilai FROM opsi_tambahan ORDER BY id');
  for (const k of Object.keys(FIELD)) { OPT[k].length = 0; OPT[k].push(...BASE[k]); ADDED[k] = []; }
  for (const r of rows) if (FIELD[r.kunci] && !OPT[r.kunci].some((x) => x.toLowerCase() === r.nilai.toLowerCase())) { OPT[r.kunci].push(r.nilai); ADDED[r.kunci].push(r.nilai); }
}
const key = (v) => { if (!FIELD[v]) throw new HttpError(400, 'Isian tidak dikenal'); return v; };

module.exports = function opsiRouter({ ADMIN }) {
  const r = express.Router();
  r.get('/opsi-admin', ADMIN, async (req, res) => {
    await sync(true);
    res.json({ fields: Object.entries(FIELD).map(([k, [label, max]]) => ({ kunci: k, label, max, bawaan: BASE[k], tambahan: ADDED[k] || [] })) });
  });
  r.post('/opsi', ADMIN, async (req, res) => {
    const k = key(req.body.kunci); const v = String(req.body.nilai || '').replace(/\s+/g, ' ').trim();
    if (!v || v.length > FIELD[k][1]) throw new HttpError(400, `Pilihan wajib diisi (maksimal ${FIELD[k][1]} karakter)`);
    await sync(true);
    if (OPT[k].some((x) => x.toLowerCase() === v.toLowerCase())) throw new HttpError(409, 'Pilihan itu sudah ada');
    if ((ADDED[k] || []).length >= 200) throw new HttpError(400, 'Terlalu banyak pilihan tambahan');
    await run('INSERT INTO opsi_tambahan(kunci,nilai,created_at) VALUES(?,?,?)', k, v, nowStr()); await sync(true);
    await audit(req.user, 'BUAT', 'isian', `${k}: ${v}`, null, req.ip); res.json({ ok: true });
  });
  r.delete('/opsi', ADMIN, async (req, res) => {
    const k = key(req.query.kunci); const v = String(req.query.nilai || '').trim();
    if (!(await q1('SELECT 1 AS x FROM opsi_tambahan WHERE kunci=? AND nilai=?', k, v))) throw new HttpError(404, 'Hanya pilihan tambahan yang dapat dihapus');
    const like = '%' + JSON.stringify(v).replace(/[\\%_]/g, '\\$&') + '%';
    const n = Number((await q1('SELECT COUNT(*) AS n FROM user_profiles WHERE data LIKE ?', like))?.n || 0);
    if (n) throw new HttpError(409, `Pilihan ini sedang dipakai ${n} profil; ganti dulu lewat Merge & Edit atau minta alumni mengubahnya`);
    await run('DELETE FROM opsi_tambahan WHERE kunci=? AND nilai=?', k, v); await sync(true);
    await audit(req.user, 'HAPUS', 'isian', `${k}: ${v}`, null, req.ip); res.json({ ok: true });
  });
  return r;
};
module.exports.sync = sync;
