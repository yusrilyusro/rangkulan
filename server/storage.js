'use strict';
/* Penyimpanan berkas unggahan (foto profil): di tabel `files` pada database (Supabase/Postgres), sehingga permanen di Vercel.
   Foto sudah dikompres (WebP, maks. 1000 px) sebelum disimpan. Basis data profil menyimpan nama berkas (uuid.ext). */
const { q1, run } = require('./db');

const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', pdf: 'application/pdf' };
const mime = (name) => MIME[name.split('.').pop()] || 'application/octet-stream';

async function put(name, buffer) {
  await run('INSERT INTO files(name,mime,b64) VALUES(?,?,?) ON CONFLICT(name) DO UPDATE SET mime=excluded.mime, b64=excluded.b64', name, mime(name), Buffer.from(buffer).toString('base64'));
}
async function remove(name) { try { await run('DELETE FROM files WHERE name=?', name); } catch (_) { /* abaikan */ } }
async function exists(name) { return !!(await q1('SELECT 1 AS x FROM files WHERE name=?', name)); }
/* mengalirkan berkas ke respons; false bila tidak ada */
async function send(res, name) {
  const r = await q1('SELECT mime, b64 FROM files WHERE name=?', name); if (!r) return false;
  /* nama uuid tidak pernah dipakai ulang → boleh disimpan lama di peramban; logo-*.webp bisa ditimpa */
  res.set({ 'Cache-Control': name.startsWith('logo-') ? 'private, max-age=3600' : 'private, max-age=2592000, immutable', 'Content-Disposition': 'inline', 'Content-Type': r.mime });
  res.end(Buffer.from(r.b64, 'base64')); return true;
}
module.exports = { put, remove, send, exists, BLOB: false };
