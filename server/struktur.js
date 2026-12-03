'use strict';
/* Struktur Kepengurusan Ikasbangsa per periode. Semua anggota boleh melihat; tambah/ubah/hapus khusus administrator. */
const express = require('express');
const { q, q1, run, nextCode, nowStr, audit } = require('./db');
const { HttpError, bad, str, need, oneOf } = require('./util');

const POSITIONS = ['Ketua Umum', 'Wakil Ketua Umum', 'Sekretaris Umum', 'Wakil Sekretaris', 'Bendahara Umum', 'Wakil Bendahara', 'Ketua Bidang', 'Wakil Ketua Bidang', 'Anggota Bidang', 'Dewan Pembina', 'Dewan Penasihat', 'Dewan Pengawas'];
const PERIOD_RE = /^\d{4}\s?[-–]\s?\d{4}$/;
const NO_RE = /^IKB-\d{4}-\d{4}$/;

async function body(b, cur) {
  let name = str(b.name, 100); const member_no = str(b.member_no, 20).toUpperCase() || null; let linked = null;
  if (member_no) {
    if (!NO_RE.test(member_no)) throw bad('Format Nomor Anggota tidak valid (contoh: IKB-2015-0001)');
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
  return r;
};
module.exports.POSITIONS = POSITIONS;
