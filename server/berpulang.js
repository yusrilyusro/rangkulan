'use strict';
/* Direktori Alumni › tab Berpulang: daftar alumni yang telah berpulang (admin mengelola), kartu 4:5, doa 1 akun 1 hitungan. */
const crypto = require('crypto');
const express = require('express');
const multer = require('multer');
const { q, q1, run, nowStr, todayStr, audit } = require('./db');
const { HttpError, bad } = require('./util');
const storage = require('./storage');
const IMG = require('./images');
const REF = require('./ref');

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: IMG.MAX_BYTES, files: 1 } });
const rmFile = (f) => { if (f && /^[a-f0-9-]{36}\.(jpg|png|webp)$/.test(f)) storage.remove(f); };
const angkatanOf = (v) => { const n = Number(v); if (!Number.isInteger(n) || n < 1 || n > REF.ANGKATAN.length) throw bad('Angkatan tidak valid'); return n; };
const tanggalOf = (v) => { const x = String(v || '').trim(); if (!/^\d{4}-\d{2}-\d{2}$/.test(x) || new Date(x).toISOString().slice(0, 10) !== x) throw bad('Tanggal berpulang tidak valid'); if (x > todayStr() || +x.slice(0, 4) < 1990) throw bad('Tanggal berpulang tidak valid'); return x; };

module.exports = function berpulangRouter({ ADMIN }) {
  const r = express.Router();
  r.get('/berpulang', async (req, res) => {
    const rows = await q('SELECT b.id, b.nama, b.angkatan, b.tanggal, b.photo, (SELECT COUNT(*) FROM berpulang_doa d WHERE d.berpulang_id=b.id) n, EXISTS(SELECT 1 FROM berpulang_doa d WHERE d.berpulang_id=b.id AND d.user_id=?) saya FROM berpulang b ORDER BY b.tanggal DESC, b.id DESC', req.user.id);
    res.json({ rows: rows.map((x) => ({ ...x, n: Number(x.n), saya: !!x.saya })) });
  });
  /* admin: anggota aktif yang dapat ditandai berpulang (nama diambil dari database) */
  r.get('/berpulang/kandidat', ADMIN, async (req, res) => {
    res.json({ rows: await q("SELECT u.id, u.name, u.angkatan, u.member_no FROM users u WHERE u.active=1 AND u.username<>'admin' AND u.role<>'admin' AND NOT EXISTS(SELECT 1 FROM berpulang b WHERE b.user_id=u.id) ORDER BY LOWER(u.name), u.id") });
  });
  r.post('/berpulang', ADMIN, async (req, res) => {
    const b = req.body || {}; const u = await q1("SELECT * FROM users WHERE id=? AND username<>'admin'", Number(b.user_id)); if (!u) throw new HttpError(404, 'Anggota tidak ditemukan');
    if (u.role === 'admin') throw bad('Akun administrator tidak dapat ditandai berpulang'); if (await q1('SELECT 1 FROM berpulang WHERE user_id=?', u.id)) throw new HttpError(409, 'Anggota ini sudah ada di daftar Berpulang');
    const ang = angkatanOf(b.angkatan ?? u.angkatan), tgl = tanggalOf(b.tanggal);
    const ins = await run('INSERT INTO berpulang(user_id,nama,angkatan,tanggal,created_at) VALUES(?,?,?,?,?)', u.id, u.name, ang, tgl, nowStr());
    await run('UPDATE users SET active=0 WHERE id=?', u.id);
    await audit(req.user, 'BUAT', 'berpulang', u.username, { angkatan: ang, tanggal: tgl }, req.ip); res.status(201).json({ id: ins.lastInsertRowid });
  });
  r.put('/berpulang/:id', ADMIN, async (req, res) => {
    const x = await q1('SELECT * FROM berpulang WHERE id=?', Number(req.params.id)); if (!x) throw new HttpError(404, 'Data tidak ditemukan');
    const b = req.body || {}; await run('UPDATE berpulang SET angkatan=?, tanggal=? WHERE id=?', b.angkatan === undefined ? x.angkatan : angkatanOf(b.angkatan), b.tanggal === undefined ? x.tanggal : tanggalOf(b.tanggal), x.id);
    await audit(req.user, 'UBAH', 'berpulang', x.nama, null, req.ip); res.json({ ok: true });
  });
  r.post('/berpulang/:id/foto', ADMIN, (req, res, next) => upload.single('file')(req, res, (e) => (e ? next(e.code === 'LIMIT_FILE_SIZE' ? bad('Ukuran foto maksimal 3 MB') : bad('Unggah gagal')) : next())), async (req, res) => {
    const x = await q1('SELECT * FROM berpulang WHERE id=?', Number(req.params.id)); if (!x) throw new HttpError(404, 'Data tidak ditemukan');
    if (!req.file) throw bad('Foto tidak ditemukan'); const ext = IMG.sniff(req.file.buffer); if (!ext || ext === 'pdf') throw bad('Format foto harus JPG, PNG, HEIC, atau WEBP');
    const c = await IMG.compress(req.file.buffer, ext === 'gif' ? 'png' : ext, 1000); const name = crypto.randomUUID() + '.' + c.ext; await storage.put(name, c.buffer);
    await run('UPDATE berpulang SET photo=? WHERE id=?', name, x.id); rmFile(x.photo); res.status(201).json({ file: name });
  });
  /* hapus entri: akun yang dinonaktifkan karena entri ini diaktifkan kembali */
  r.delete('/berpulang/:id', ADMIN, async (req, res) => {
    const x = await q1('SELECT * FROM berpulang WHERE id=?', Number(req.params.id)); if (!x) throw new HttpError(404, 'Data tidak ditemukan');
    await run('DELETE FROM berpulang_doa WHERE berpulang_id=?', x.id); await run('DELETE FROM berpulang WHERE id=?', x.id); if (x.user_id) await run('UPDATE users SET active=1 WHERE id=?', x.user_id); rmFile(x.photo);
    await audit(req.user, 'HAPUS', 'berpulang', x.nama, null, req.ip); res.json({ ok: true });
  });
  /* doa: satu akun satu hitungan (klik lagi membatalkan) */
  r.post('/berpulang/:id/doa', async (req, res) => {
    const x = await q1('SELECT id FROM berpulang WHERE id=?', Number(req.params.id)); if (!x) throw new HttpError(404, 'Data tidak ditemukan');
    const ada = await q1('SELECT 1 FROM berpulang_doa WHERE berpulang_id=? AND user_id=?', x.id, req.user.id);
    if (ada) await run('DELETE FROM berpulang_doa WHERE berpulang_id=? AND user_id=?', x.id, req.user.id); else await run('INSERT INTO berpulang_doa(berpulang_id,user_id) VALUES(?,?)', x.id, req.user.id);
    res.json({ saya: !ada, n: Number((await q1('SELECT COUNT(*) n FROM berpulang_doa WHERE berpulang_id=?', x.id)).n) });
  });
  return r;
};
