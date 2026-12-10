'use strict';
/* Struktur Kepengurusan Ikasbangsa per periode. Semua anggota boleh melihat; tambah/ubah/hapus khusus administrator. */
const express = require('express');
const crypto = require('crypto');
const multer = require('multer');
const IMG = require('./images');
const storage = require('./storage');
const { progressRows } = require('./profile');
const journey = require('./journey');
const { q, q1, run, nextCode, nowStr, audit, setSetting } = require('./db');
const { HttpError, bad, str, need, oneOf } = require('./util');

const POSITIONS = ['Ketua Umum', 'Wakil Ketua Umum', 'Sekretaris Umum', 'Wakil Sekretaris', 'Bendahara Umum', 'Wakil Bendahara', 'Ketua Bidang', 'Wakil Ketua Bidang', 'Anggota Bidang', 'Dewan Pembina', 'Dewan Penasihat', 'Dewan Pengawas'];
const PJ_JABATAN = ['Ketua Angkatan', 'Koordinator Penanggung Jawab'];
const LOGO_KEY = 'angkatan_logo';
const logos = async () => { try { return JSON.parse((await q1('SELECT value FROM settings WHERE key=?', LOGO_KEY))?.value || '{}') || {}; } catch (_) { return {}; } };
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: IMG.MAX_BYTES, files: 1 } });
const PERIOD_RE = /^\d{4}\s?[-–]\s?\d{4}$/;
const NO_RE = /^[A-Z0-9][A-Z0-9./-]{0,19}$/;

async function body(b, cur) {
  let name = str(b.name, 100); const member_no = str(b.member_no, 20).toUpperCase() || null; let linked = null;
  if (member_no) {
    if (!NO_RE.test(member_no)) throw bad('Format Nomor Anggota tidak valid');
    linked = await q1('SELECT name FROM users WHERE member_no=?', member_no); if (!linked) throw bad('Nomor Anggota tidak ditemukan');
    name = name || linked.name;
  }
  const period = need(b.period, 'Periode', 20).replace(/\s/g, '').replace('–', '-'); if (!PERIOD_RE.test(period)) throw bad('Periode harus berformat tahun-tahun, mis. 2024-2027');
  const sort_no = Number.isFinite(Number(b.sort_no)) && b.sort_no !== '' && b.sort_no != null ? Math.max(0, Math.min(9999, Math.trunc(Number(b.sort_no)))) : (cur?.sort_no ?? 0);
  return { name: need(name, 'Nama', 100), member_no, period, position: need(b.position, 'Jabatan', 80), division: str(b.division, 80) || null, sort_no, status: b.status ? oneOf(b.status, ['Aktif', 'Nonaktif'], 'Status') : (cur?.status || 'Aktif') };
}

module.exports = function strukturRouter({ ADMIN }) {
  const r = express.Router();
  r.get('/struktur', async (req, res) => {
    const periods = (await q('SELECT DISTINCT period FROM org_members ORDER BY period DESC')).map((x) => x.period);
    const per = String(req.query.period || periods[0] || '');
    const rows = per ? await q(`SELECT o.*, (SELECT p.photo FROM users u JOIN user_profiles p ON p.user_id=u.id WHERE u.member_no=o.member_no OR (o.member_no IS NULL AND lower(u.name)=lower(o.name)) LIMIT 1) photo,
        (SELECT u.angkatan FROM users u WHERE u.member_no=o.member_no) angkatan
      FROM org_members o WHERE o.period=? ORDER BY o.sort_no, o.id`, per) : [];
    res.json({ periods, period: per, rows, positions: POSITIONS });
  });
  r.post('/struktur', ADMIN, async (req, res) => {
    const b = await body(req.body || {}); const t = nowStr();
    const id = (await run('INSERT INTO org_members(code,name,member_no,period,position,division,sort_no,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)', await nextCode('STR'), b.name, b.member_no, b.period, b.position, b.division, b.sort_no, b.status, t, t)).lastInsertRowid;
    await audit(req.user, 'BUAT', 'struktur', id, { nama: b.name, periode: b.period, jabatan: b.position }, req.ip); res.status(201).json({ id });
  });
  r.put('/struktur/:id', ADMIN, async (req, res) => {
    const cur = await q1('SELECT * FROM org_members WHERE id=?', req.params.id); if (!cur) throw new HttpError(404, 'Data kepengurusan tidak ditemukan');
    const b = await body(req.body || {}, cur);
    await run('UPDATE org_members SET name=?, member_no=?, period=?, position=?, division=?, sort_no=?, status=?, updated_at=? WHERE id=?', b.name, b.member_no, b.period, b.position, b.division, b.sort_no, b.status, nowStr(), cur.id);
    await audit(req.user, 'UBAH', 'struktur', cur.id, { nama: b.name, periode: b.period, jabatan: b.position }, req.ip); res.json({ id: cur.id });
  });
  r.delete('/struktur/:id', ADMIN, async (req, res) => {
    const cur = await q1('SELECT * FROM org_members WHERE id=?', req.params.id); if (!cur) throw new HttpError(404, 'Data kepengurusan tidak ditemukan');
    await run('DELETE FROM org_members WHERE id=?', cur.id); await audit(req.user, 'HAPUS', 'struktur', cur.id, { nama: cur.name, periode: cur.period }, req.ip); res.json({ ok: true });
  });
  /* Angkatan: jumlah alumni + Ketua Angkatan / Koordinator Penanggung Jawab (diisi admin) */
  r.get('/angkatan', async (req, res) => {
    const REF = require('./ref');
    const cnt = Object.fromEntries((await q("SELECT angkatan, COUNT(*) n FROM users WHERE active=1 AND username<>'admin' AND angkatan IS NOT NULL GROUP BY angkatan")).map((x) => [x.angkatan, Number(x.n)]));
    const pj = await q(`SELECT a.id, a.angkatan, a.jabatan, u.member_no, u.name, (SELECT p.photo FROM user_profiles p WHERE p.user_id=u.id) photo FROM angkatan_pj a JOIN users u ON u.id=a.user_id ORDER BY a.angkatan, a.jabatan, a.id`);
    const tot = await journey.totals(), lg = await logos(), lk = {}; for (const x of await progressRows()) if (x.status === 'Lengkap') lk[x.angkatan] = (lk[x.angkatan] || 0) + 1;
    res.json({ jabatan: PJ_JABATAN, rows: REF.ANGKATAN.map((nama, i) => { const t = tot[i + 1] == null ? null : Number(tot[i + 1]), l = lk[i + 1] || 0; return { angkatan: i + 1, nama, jumlah: t, lengkap: l, persen: t ? Math.min(100, Math.round((l / t) * 100)) : 0, logo: lg[i + 1] || null, pj: pj.filter((x) => x.angkatan === i + 1) }; }) });
  });
  r.post('/angkatan/:n/logo', ADMIN, (req, res, next) => upload.single('file')(req, res, (e) => (e ? next(bad('Ukuran logo terlalu besar')) : next())), async (req, res) => {
    const n = Math.trunc(Number(req.params.n)); if (!(n >= 1 && n <= require('./ref').ANGKATAN.length)) throw bad('Angkatan tidak valid');
    if (!req.file) throw bad('Logo tidak ditemukan'); const ext = IMG.sniff(req.file.buffer); if (!['jpg', 'png', 'webp'].includes(ext)) throw bad('Format logo harus PNG, JPG, atau WEBP');
    const c = await IMG.compress(req.file.buffer, ext, 400); const name = crypto.randomUUID() + '.' + c.ext; await storage.put(name, c.buffer);
    const lg = await logos(); const old = lg[n]; lg[n] = name; await setSetting(LOGO_KEY, JSON.stringify(lg)); if (old) await storage.remove(old);
    await audit(req.user, 'UNGGAH', 'logo angkatan', n, null, req.ip); res.status(201).json({ file: name });
  });
  r.post('/angkatan/pj', ADMIN, async (req, res) => {
    const b = req.body || {}; const angkatan = Math.trunc(Number(b.angkatan)); const REF = require('./ref');
    if (!(angkatan >= 1 && angkatan <= REF.ANGKATAN.length)) throw bad('Angkatan tidak valid');
    const jabatan = oneOf(b.jabatan, PJ_JABATAN, 'Jabatan'); const no = need(b.member_no, 'Nomor Anggota', 20).toUpperCase();
    const u = await q1('SELECT id, name FROM users WHERE member_no=?', no); if (!u) throw bad('Nomor Anggota tidak ditemukan');
    if (await q1('SELECT id FROM angkatan_pj WHERE angkatan=? AND user_id=? AND jabatan=?', angkatan, u.id, jabatan)) throw new HttpError(409, 'Data sudah ada');
    const id = (await run('INSERT INTO angkatan_pj(angkatan,user_id,jabatan,created_at) VALUES(?,?,?,?)', angkatan, u.id, jabatan, nowStr())).lastInsertRowid;
    await audit(req.user, 'BUAT', 'angkatan_pj', id, { angkatan, nama: u.name, jabatan }, req.ip); res.status(201).json({ id });
  });
  r.delete('/angkatan/pj/:id', ADMIN, async (req, res) => {
    const cur = await q1('SELECT * FROM angkatan_pj WHERE id=?', req.params.id); if (!cur) throw new HttpError(404, 'Data tidak ditemukan');
    await run('DELETE FROM angkatan_pj WHERE id=?', cur.id); await audit(req.user, 'HAPUS', 'angkatan_pj', cur.id, { angkatan: cur.angkatan, jabatan: cur.jabatan }, req.ip); res.json({ ok: true });
  });
  return r;
};
module.exports.POSITIONS = POSITIONS;
