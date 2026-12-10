'use strict';
/* Unggah flyer/poster (pengumuman dan agenda): hanya admin atau penulis terpilih; dikompres WebP (maks 1600 px, berkas maks 3 MB) lalu disimpan di tabel files. */
const express = require('express');
const multer = require('multer');
const crypto = require('crypto');
const { q1 } = require('./db');
const { HttpError } = require('./util');
const IMG = require('./images');
const storage = require('./storage');

const NAME_RE = /^[0-9a-f-]{36}\.webp$/;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: IMG.MAX_BYTES, files: 1 } });
/* nama berkas foto dari isian klien: undefined = tidak diubah, '' = hapus, uuid.webp = ganti (harus ada di penyimpanan) */
async function fotoBaru(v, lama) {
  if (v === undefined) return { nilai: lama || null, hapus: null };
  if (v === '' || v === null) return { nilai: null, hapus: lama || null };
  if (!NAME_RE.test(String(v)) || !(await storage.exists(String(v)))) throw new HttpError(400, 'Foto tidak valid, unggah ulang');
  return { nilai: String(v), hapus: lama && lama !== v ? lama : null };
}
const router = () => {
  const r = express.Router();
  r.post('/flyer', async (req, res, next) => {
    const u = req.user; const untuk = req.query.untuk === 'agenda' ? 'agenda' : 'pengumuman';
    const ok = u.role === 'admin' || !!(await q1(`SELECT 1 x FROM ${untuk === 'agenda' ? 'agenda_penulis' : 'pengumuman_penulis'} WHERE user_id=?`, u.id));
    if (!ok) return res.status(403).json({ error: 'Anda tidak berwenang mengunggah foto' }); next();
  }, (req, res, next) => upload.single('file')(req, res, (e) => (e ? next(new HttpError(400, e.code === 'LIMIT_FILE_SIZE' ? 'Ukuran foto maksimal 3 MB' : 'Unggah gagal')) : next())), async (req, res) => {
    if (!req.file) throw new HttpError(400, 'Foto tidak ditemukan'); const ext = IMG.sniff(req.file.buffer); if (!ext || ext === 'pdf') throw new HttpError(400, 'Format foto harus JPG, PNG, atau WEBP');
    const c = await IMG.compress(req.file.buffer, ext === 'gif' ? 'png' : ext, 1600); const name = crypto.randomUUID() + '.webp'; await storage.put(name, c.buffer);
    res.status(201).json({ file: name });
  });
  return r;
};
module.exports = { router, fotoBaru };
