'use strict';
/* Galeri momen kegiatan: anggota mengunggah satu foto + data aktivitas + alumni yang hadir; admin menyetujui/menolak. Hanya yang Disetujui tampil di galeri bersama. */
const crypto = require('crypto');
const express = require('express');
const multer = require('multer');
const { q, q1, run, tx, audit, nowStr, todayStr } = require('./db');
const { HttpError, bad, like } = require('./util');
const IMG = require('./images');
const storage = require('./storage');
const { wilNama, modeOf, domShadow } = require('./profile');

const MAX_HADIR = 100;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: IMG.MAX_BYTES, files: 1 } });
const MEMB = "u.active=1 AND u.approval='Disetujui' AND u.angkatan IS NOT NULL";
const txt = (v, max, nm, req) => { const s = String(v ?? '').replace(/\s+/g, ' ').trim(); if (req && !s) throw bad(nm + ' wajib diisi'); if (s.length > max) throw bad(`${nm} maksimal ${max} karakter`); return s; };
const key = (u) => u.member_no || 'ID' + u.id;

module.exports = function galeriRouter({ ADMIN } = {}) {
  const r = express.Router();
  const isAdmin = (u) => u.role === 'admin';
  const COLS = 'g.id,g.nama_aktivitas,g.tanggal,g.prov_nama,g.kab_nama,g.tempat,g.thumb,g.status,g.dibuat_oleh,g.created_at,u.name AS pengunggah,(SELECT COUNT(*) FROM galeri_hadir h WHERE h.galeri_id=g.id) AS jumlah_hadir';
  const kartu = (x, me) => ({ id: x.id, nama_aktivitas: x.nama_aktivitas, tanggal: x.tanggal, provinsi: x.prov_nama, kota: x.kab_nama, tempat: x.tempat, thumb: x.thumb, status: x.status, pengunggah: x.pengunggah, jumlah_hadir: Number(x.jumlah_hadir), milikku: x.dibuat_oleh === me.id, bisa_hapus: isAdmin(me) || x.dibuat_oleh === me.id });

  /* anggota shadow (dilihat non-admin): nama, foto, dan kota domisili saja; tanpa key berarti profilnya tidak dapat dibuka */
  const shadow = (me, u) => !isAdmin(me) && modeOf(u.mode_override, u.data) === 'shadow';
  const samar = (u) => ({ name: u.name, photo: u.photo || null, angkatan: null, kota: domShadow(u.data)?.kab?.nama || '' });

  /* pemilih alumni: hanya id, nama, angkatan, foto. Anggota shadow tidak ikut saringan angkatan bagi non-admin. */
  r.get('/galeri/alumni', async (req, res) => {
    const a = []; let w = `WHERE ${MEMB}`;
    const s = String(req.query.q || '').trim().slice(0, 60); if (s) { w += " AND u.name LIKE ? ESCAPE '\\'"; a.push(like(s)); }
    const ang = /^\d{1,2}$/.test(req.query.angkatan || ''); if (ang) { w += ' AND u.angkatan=?'; a.push(Number(req.query.angkatan)); }
    const rows = await q(`SELECT u.id,u.name,u.angkatan,u.mode_override,p.photo,p.data FROM users u LEFT JOIN user_profiles p ON p.user_id=u.id ${w} ORDER BY LOWER(u.name), u.id LIMIT ${ang ? 1000 : 24}`, ...a);
    res.json({ rows: rows.filter((u) => !ang || !shadow(req.user, u)).slice(0, 24).map((u) => (shadow(req.user, u) ? { id: u.id, ...samar(u) } : { id: u.id, name: u.name, angkatan: u.angkatan, photo: u.photo })) });
  });

  /* daftar: tab=semua (disetujui) | saya (milik sendiri, semua status) | menunggu (admin); filter q (nama/tempat/kota) dan dari/sampai (tanggal aktivitas) */
  r.get('/galeri', async (req, res) => {
    const tab = ['saya', 'menunggu'].includes(req.query.tab) ? req.query.tab : 'semua'; const a = []; let w;
    if (tab === 'saya') { w = 'WHERE g.dibuat_oleh=?'; a.push(req.user.id); }
    else if (tab === 'menunggu') { if (!isAdmin(req.user)) throw new HttpError(403, 'Hanya admin yang dapat melihat antrean verifikasi'); w = "WHERE g.status='Menunggu'"; }
    else if (req.query.publik === '1') w = "WHERE g.status='Disetujui'";
    else if (isAdmin(req.user)) w = "WHERE g.status IN ('Disetujui','Menunggu')"; /* admin melihat antrean verifikasi di galeri utama */
    else { w = "WHERE (g.status='Disetujui' OR g.dibuat_oleh=?)"; a.push(req.user.id); } /* anggota melihat unggahan sendiri (semua status) */
    const s = String(req.query.q || '').trim().slice(0, 80); if (s) { const l = like(s); w += " AND (g.nama_aktivitas LIKE ? ESCAPE '\\' OR g.tempat LIKE ? ESCAPE '\\' OR g.kab_nama LIKE ? ESCAPE '\\' OR g.prov_nama LIKE ? ESCAPE '\\')"; a.push(l, l, l, l); }
    for (const [k, op] of [['dari', '>='], ['sampai', '<=']]) { const v = String(req.query[k] || ''); if (v) { if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw bad('Tanggal filter tidak valid'); w += ` AND g.tanggal ${op} ?`; a.push(v); } }
    const limit = Math.min(48, Math.max(1, parseInt(req.query.limit, 10) || 12)); const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const total = Number((await q1(`SELECT COUNT(*) n FROM galeri g ${w}`, ...a)).n);
    const rows = await q(`SELECT ${COLS} FROM galeri g JOIN users u ON u.id=g.dibuat_oleh ${w} ORDER BY g.tanggal DESC, g.id DESC LIMIT ${limit} OFFSET ${(page - 1) * limit}`, ...a);
    const pending = isAdmin(req.user) ? Number((await q1("SELECT COUNT(*) n FROM galeri WHERE status='Menunggu'")).n) : 0;
    res.json({ rows: rows.map((x) => kartu(x, req.user)), total, page, pages: Math.max(1, Math.ceil(total / limit)), limit, menunggu: pending });
  });

  const load = async (req) => {
    const x = await q1(`SELECT g.*,u.name AS pengunggah FROM galeri g JOIN users u ON u.id=g.dibuat_oleh WHERE g.id=?`, (Number.isInteger(+req.params.id) ? +req.params.id : 0));
    if (!x || (x.status !== 'Disetujui' && x.dibuat_oleh !== req.user.id && !isAdmin(req.user))) throw new HttpError(404, 'Momen tidak ditemukan');
    return x;
  };
  r.get('/galeri/:id', async (req, res) => {
    const x = await load(req);
    const hadir = await q('SELECT u.id,u.name,u.angkatan,u.member_no,u.mode_override,p.photo,p.data FROM galeri_hadir h JOIN users u ON u.id=h.user_id LEFT JOIN user_profiles p ON p.user_id=u.id WHERE h.galeri_id=? ORDER BY LOWER(u.name)', x.id);
    res.json({ id: x.id, nama_aktivitas: x.nama_aktivitas, tanggal: x.tanggal, provinsi: x.prov_nama, kota: x.kab_nama, tempat: x.tempat, file: x.file, status: x.status, alasan_tolak: x.dibuat_oleh === req.user.id || isAdmin(req.user) ? x.alasan_tolak : '', pengunggah: x.pengunggah, milikku: x.dibuat_oleh === req.user.id, bisa_hapus: isAdmin(req.user) || x.dibuat_oleh === req.user.id, hadir: hadir.map((h) => (shadow(req.user, h) ? { id: null, key: null, ...samar(h) } : { id: h.id, key: key(h), name: h.name, angkatan: h.angkatan, photo: h.photo || null })) });
  });

  /* wilayah: provinsi + kota/kab opsional, harus turunan provinsi */
  const wilayah = (b) => {
    const pk = String(b.prov_kode || '').trim(), kk = String(b.kab_kode || '').trim();
    const pn = pk ? wilNama(pk) : ''; if (!pk || !/^\d{2}$/.test(pk) || !pn) throw bad('Provinsi wajib dipilih');
    const kn = kk ? wilNama(kk) : ''; if (!kk || !/^\d{2}\.\d{2}$/.test(kk) || !kn || !kk.startsWith(pk + '.')) throw bad('Kota/Kabupaten wajib dipilih dan harus sesuai provinsi');
    return { prov_kode: pk, prov_nama: pn, kab_kode: kk, kab_nama: kn };
  };
  const clean = (b) => {
    const tanggal = String(b.tanggal || ''); if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal) || Number.isNaN(Date.parse(tanggal))) throw bad('Tanggal aktivitas tidak valid');
    if (tanggal > todayStr()) throw bad('Tanggal aktivitas tidak boleh di masa depan');
    let ids; try { ids = JSON.parse(b.hadir || '[]'); } catch (_) { throw bad('Daftar alumni hadir tidak valid'); }
    if (!Array.isArray(ids)) throw bad('Daftar alumni hadir tidak valid'); ids = [...new Set(ids.map(Number))];
    if (ids.some((n) => !Number.isInteger(n) || n < 1)) throw bad('Daftar alumni hadir tidak valid'); if (ids.length > MAX_HADIR) throw bad(`Alumni yang hadir maksimal ${MAX_HADIR} orang`);
    return { nama_aktivitas: txt(b.nama_aktivitas, 120, 'Nama aktivitas', true), tanggal, ...wilayah(b), tempat: txt(b.tempat, 150, 'Tempat aktivitas', true), ids };
  };
  r.post('/galeri', (req, res, next) => upload.single('foto')(req, res, (e) => (e ? next(e.code === 'LIMIT_FILE_SIZE' ? bad('Ukuran foto maksimal 3 MB') : bad('Unggah gagal')) : next())), async (req, res) => {
    const d = clean(req.body || {});
    if (!req.file) throw bad('Foto wajib diunggah'); const ext = IMG.sniff(req.file.buffer); if (!ext || ext === 'pdf') throw bad('Format foto harus JPG, PNG, HEIC, atau WEBP');
    if (d.ids.length) { const n = Number((await q1(`SELECT COUNT(*) n FROM users u WHERE ${MEMB} AND u.id IN (${d.ids.map(() => '?').join(',')})`, ...d.ids)).n); if (n !== d.ids.length) throw bad('Ada alumni yang dipilih tidak ditemukan'); }
    const src = ext === 'gif' ? 'png' : ext; const big = await IMG.compress(req.file.buffer, src, 1600), small = await IMG.compress(req.file.buffer, src, 800);
    const file = crypto.randomUUID() + '.' + big.ext, thumb = crypto.randomUUID() + '.' + small.ext;
    await storage.put(file, big.buffer); await storage.put(thumb, small.buffer);
    let id; try {
      id = await tx(async () => {
        const g = await q1('INSERT INTO galeri(nama_aktivitas,tanggal,prov_kode,prov_nama,kab_kode,kab_nama,tempat,file,thumb,dibuat_oleh,status,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', d.nama_aktivitas, d.tanggal, d.prov_kode, d.prov_nama, d.kab_kode, d.kab_nama, d.tempat, file, thumb, req.user.id, 'Menunggu', nowStr());
        for (const u of d.ids) await run('INSERT INTO galeri_hadir(galeri_id,user_id) VALUES(?,?)', g.id, u);
        return g.id;
      });
    } catch (e) { await storage.remove(file); await storage.remove(thumb); throw e; }
    await audit(req.user, 'BUAT', 'galeri', id, { nama: d.nama_aktivitas }, req.ip); res.status(201).json({ id, status: 'Menunggu' });
  });

  const pending = async (req) => { const x = await q1('SELECT id,nama_aktivitas,status FROM galeri WHERE id=?', (Number.isInteger(+req.params.id) ? +req.params.id : 0)); if (!x) throw new HttpError(404, 'Momen tidak ditemukan'); if (x.status !== 'Menunggu') throw new HttpError(409, 'Momen ini sudah diverifikasi'); return x; };
  r.post('/galeri/:id/approve', ADMIN, async (req, res) => {
    const x = await pending(req); await run("UPDATE galeri SET status='Disetujui', alasan_tolak='', diverifikasi_oleh=?, diverifikasi_pada=? WHERE id=?", req.user.id, nowStr(), x.id);
    await audit(req.user, 'SETUJUI', 'galeri', x.id, { nama: x.nama_aktivitas }, req.ip); res.json({ ok: true });
  });
  r.post('/galeri/:id/reject', ADMIN, async (req, res) => {
    const x = await pending(req); const alasan = txt(req.body?.alasan, 500, 'Alasan penolakan', true);
    await run("UPDATE galeri SET status='Ditolak', alasan_tolak=?, diverifikasi_oleh=?, diverifikasi_pada=? WHERE id=?", alasan, req.user.id, nowStr(), x.id);
    await audit(req.user, 'TOLAK', 'galeri', x.id, { nama: x.nama_aktivitas, alasan }, req.ip); res.json({ ok: true });
  });
  r.delete('/galeri/:id', async (req, res) => {
    const x = await q1('SELECT id,nama_aktivitas,file,thumb,dibuat_oleh FROM galeri WHERE id=?', (Number.isInteger(+req.params.id) ? +req.params.id : 0)); if (!x) throw new HttpError(404, 'Momen tidak ditemukan');
    if (!isAdmin(req.user) && x.dibuat_oleh !== req.user.id) throw new HttpError(403, 'Hanya pengunggah atau admin yang dapat menghapus momen');
    await tx(async () => { await run('DELETE FROM galeri_hadir WHERE galeri_id=?', x.id); await run('DELETE FROM galeri WHERE id=?', x.id); });
    await storage.remove(x.file); await storage.remove(x.thumb); await audit(req.user, 'HAPUS', 'galeri', x.id, { nama: x.nama_aktivitas }, req.ip); res.json({ ok: true });
  });
  return r;
};
