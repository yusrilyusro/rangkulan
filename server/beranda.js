'use strict';
/* Homepage: pengumuman (admin + penulis terpilih), kegiatan Ikasbangsa (bintang emas), dan tombol Rayakan ulang tahun. */
const express = require('express');
const { q, q1, run, audit, nowStr, todayStr } = require('./db');
const { HttpError } = require('./util');
const { normData } = require('./profile');
const { fotoBaru } = require('./flyer');
const storage = require('./storage');
const JENIS = ['reuni', 'rapat', 'olahraga'];

module.exports = function berandaRouter({ ADMIN } = {}) {
  const r = express.Router();
  const isAdmin = (u) => u.role === 'admin';
  const boleh = async (u) => isAdmin(u) || !!(await q1('SELECT 1 x FROM pengumuman_penulis WHERE user_id=?', u.id));
  const POST = async (req, res, next) => ((await boleh(req.user)) ? next() : res.status(403).json({ error: 'Anda tidak berwenang membuat pengumuman' }));
  const txt = (v, max, nm, req) => { const s = String(v ?? '').trim(); if (req && !s) throw new HttpError(400, nm + ' wajib diisi'); if (s.length > max) throw new HttpError(400, `${nm} maksimal ${max} karakter`); return s; };

  /* pengumuman */
  r.get('/pengumuman', async (req, res) => {
    if (!(await q1("SELECT 1 x FROM counters WHERE name='seed_pengumuman'"))) {
      await run("INSERT OR IGNORE INTO counters(name,val) VALUES('seed_pengumuman',1)");
      if (!(await q1('SELECT 1 x FROM pengumuman LIMIT 1'))) await run('INSERT INTO pengumuman(judul,isi,sematkan,author_name,created_at) VALUES(?,?,?,?,?)', 'Reuni Akbar Coming Soon', 'Reuni Akbar Ikasbangsa segera hadir! Pantau terus Homepage ini untuk tanggal, tempat, dan cara pendaftarannya. Siapkan diri untuk berkumpul kembali dalam satu rangkulan.', 1, 'Admin Ikasbangsa', nowStr());
    }
    const rows = await q('SELECT id,judul,isi,sematkan,foto,author_id,author_name,created_at FROM pengumuman ORDER BY sematkan DESC, id DESC LIMIT 30');
    const b = await boleh(req.user);
    res.json({ boleh: b, rows: rows.map((x) => ({ ...x, sematkan: !!x.sematkan, milikku: isAdmin(req.user) || x.author_id === req.user.id })) });
  });
  const body = (b) => ({ judul: txt(b.judul, 120, 'Judul', true), isi: txt(b.isi, 3000, 'Isi', true), sematkan: b.sematkan ? 1 : 0 });
  r.post('/pengumuman', POST, async (req, res) => {
    const d = body(req.body || {}); const f = await fotoBaru(req.body.foto, null);
    const x = await q1('INSERT INTO pengumuman(judul,isi,sematkan,foto,author_id,author_name,created_at) VALUES(?,?,?,?,?,?,?)', d.judul, d.isi, d.sematkan, f.nilai, req.user.id, req.user.name, nowStr());
    await audit(req.user, 'BUAT', 'pengumuman', d.judul, null, req.ip); res.status(201).json({ id: x?.id });
  });
  const own = async (req) => { const x = await q1('SELECT id,judul,foto,author_id FROM pengumuman WHERE id=?', Number(req.params.id)); if (!x) throw new HttpError(404, 'Pengumuman tidak ditemukan'); if (!isAdmin(req.user) && x.author_id !== req.user.id) throw new HttpError(403, 'Hanya pembuat atau admin yang dapat mengubahnya'); return x; };
  r.put('/pengumuman/:id', POST, async (req, res) => {
    const x = await own(req); const d = body(req.body || {}); const f = await fotoBaru(req.body.foto, x.foto);
    await run('UPDATE pengumuman SET judul=?,isi=?,sematkan=?,foto=? WHERE id=?', d.judul, d.isi, d.sematkan, f.nilai, x.id); if (f.hapus) await storage.remove(f.hapus); await audit(req.user, 'UBAH', 'pengumuman', d.judul, null, req.ip); res.json({ ok: true });
  });
  r.delete('/pengumuman/:id', POST, async (req, res) => { const x = await own(req); await run('DELETE FROM pengumuman WHERE id=?', x.id); if (x.foto) await storage.remove(x.foto); await audit(req.user, 'HAPUS', 'pengumuman', x.judul, null, req.ip); res.json({ ok: true }); });

  /* otorisasi penulis pengumuman (admin) */
  r.get('/pengumuman-penulis', ADMIN, async (req, res) => res.json({ rows: await q('SELECT u.id,u.name,u.username,u.member_no,u.angkatan FROM pengumuman_penulis w JOIN users u ON u.id=w.user_id ORDER BY u.name') }));
  r.put('/pengumuman-penulis/:id', ADMIN, async (req, res) => {
    const u = await q1('SELECT id,name FROM users WHERE id=?', Number(req.params.id)); if (!u) throw new HttpError(404, 'Anggota tidak ditemukan');
    await run('INSERT OR IGNORE INTO pengumuman_penulis(user_id) VALUES(?)', u.id); await audit(req.user, 'UBAH', 'penulis_pengumuman', u.name, { izin: true }, req.ip); res.json({ ok: true });
  });
  r.delete('/pengumuman-penulis/:id', ADMIN, async (req, res) => { await run('DELETE FROM pengumuman_penulis WHERE user_id=?', Number(req.params.id)); await audit(req.user, 'UBAH', 'penulis_pengumuman', req.params.id, { izin: false }, req.ip); res.json({ ok: true }); });

  /* kegiatan Ikasbangsa */
  r.get('/kegiatan', async (req, res) => {
    const m = /^\d{4}-\d{2}$/.test(req.query.bulan || '') ? req.query.bulan : null;
    res.json({ rows: await (m ? q("SELECT * FROM kegiatan WHERE substr(tanggal,1,7)=? ORDER BY tanggal,jam", m) : q('SELECT * FROM kegiatan ORDER BY tanggal DESC, jam LIMIT 200')) });
  });
  const kb = (b) => { const tanggal = String(b.tanggal || ''); if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) throw new HttpError(400, 'Tanggal tidak valid'); const jam = String(b.jam || '').trim(); if (jam && !/^\d{2}:\d{2}$/.test(jam)) throw new HttpError(400, 'Jam tidak valid'); const jenis = JENIS.includes(b.jenis) ? b.jenis : 'reuni'; return { jenis, judul: txt(b.judul, 120, 'Judul', true), tanggal, jam, tempat: txt(b.tempat, 120, 'Tempat'), keterangan: txt(b.keterangan, 1000, 'Keterangan') }; };
  r.post('/kegiatan', ADMIN, async (req, res) => { const d = kb(req.body || {}); const x = await q1('INSERT INTO kegiatan(judul,tanggal,jam,tempat,keterangan,jenis) VALUES(?,?,?,?,?,?)', d.judul, d.tanggal, d.jam, d.tempat, d.keterangan, d.jenis); await audit(req.user, 'BUAT', 'kegiatan', d.judul, null, req.ip); res.status(201).json({ id: x?.id }); });
  r.put('/kegiatan/:id', ADMIN, async (req, res) => { const d = kb(req.body || {}); await run('UPDATE kegiatan SET judul=?,tanggal=?,jam=?,tempat=?,keterangan=?,jenis=? WHERE id=?', d.judul, d.tanggal, d.jam, d.tempat, d.keterangan, d.jenis, Number(req.params.id)); await audit(req.user, 'UBAH', 'kegiatan', d.judul, null, req.ip); res.json({ ok: true }); });
  r.delete('/kegiatan/:id', ADMIN, async (req, res) => { await run('DELETE FROM kegiatan WHERE id=?', Number(req.params.id)); await audit(req.user, 'HAPUS', 'kegiatan', req.params.id, null, req.ip); res.json({ ok: true }); });

  /* Rayakan: satu ucapan per orang per ulang tahun per tahun; hanya jumlahnya yang terlihat */
  r.post('/rayakan', async (req, res) => {
    const id = Number(req.body?.id); if (!id) throw new HttpError(400, 'Anggota tidak valid');
    if (id === req.user.id) throw new HttpError(400, 'Anda tidak dapat merayakan ulang tahun sendiri');
    if (!(await q1('SELECT 1 x FROM users WHERE id=? AND active=1', id))) throw new HttpError(404, 'Anggota tidak ditemukan');
    const pf = await q1('SELECT data FROM user_profiles WHERE user_id=?', id); const tl = pf ? normData(pf.data).identity.tanggal_lahir : '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tl || '') || tl.slice(5) !== todayStr().slice(5)) throw new HttpError(400, 'Ucapan hanya dapat diberikan pada hari ulang tahunnya');
    await run('INSERT OR IGNORE INTO perayaan(user_id,tahun,dari_id) VALUES(?,?,?)', id, Number(todayStr().slice(0, 4)), req.user.id);
    res.json({ jumlah: Number((await q1('SELECT COUNT(*) c FROM perayaan WHERE user_id=? AND tahun=?', id, Number(todayStr().slice(0, 4)))).c) });
  });
  return r;
};
