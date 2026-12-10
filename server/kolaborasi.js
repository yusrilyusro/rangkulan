'use strict';
/* Ruang Kolaborasi: papan ajakan alumni dalam 7 jenis (kerja, bimbingan, kewirausahaan, beasiswa, proyek, galang dana, kerelawanan, konsultasi profesi, minat/hobi).
   Semua anggota boleh membuat; Galang Dana wajib disetujui admin dulu. Peminat ("Saya tertarik") diterima/ditolak pembuat; komentar, laporan, sembunyikan oleh admin. */
const crypto = require('crypto');
const express = require('express');
const multer = require('multer');
const { q, q1, run, tx, audit, nowStr, todayStr } = require('./db');
const { HttpError, bad, like } = require('./util');
const IMG = require('./images');
const storage = require('./storage');
const { OPT } = require('./profile');

/* kunci → label, dan kolom khusus: kuota (relawan/bimbingan), dana (galang dana), moderasi (perlu persetujuan admin) */
const JENIS = {
  kerja: { label: 'Koneksi dan Lowongan Kerja', ikon: 'briefcase', ket: 'Lowongan, rekomendasi, dan jejaring profesi antaralumni.', org: 'Perusahaan/instansi', tautanLabel: 'Tautan lamaran', batas: 'Batas lamaran' },
  bimbingan: { label: 'Bimbingan dan Pelatihan', ikon: 'users', ket: 'Bimbingan karier dan pelatihan dari alumni senior.', org: 'Bidang/lembaga', tautanLabel: 'Tautan informasi', batas: 'Dibuka hingga', kuota: true },
  usaha: { label: 'Jejaring Kewirausahaan', ikon: 'trend', ket: 'Promosi usaha alumni, cari mitra, dan jejaring bisnis.', org: 'Nama usaha', tautanLabel: 'Tautan usaha', batas: 'Berlaku hingga' },
  beasiswa: { label: 'Informasi Beasiswa', ikon: 'award', ket: 'Info beasiswa dalam dan luar negeri.', org: 'Penyelenggara', tautanLabel: 'Tautan pendaftaran', batas: 'Batas pendaftaran' },
  proyek: { label: 'Proyek Bersama', ikon: 'handshake', ket: 'Ide dan proyek lintas angkatan yang butuh rekan.', org: 'Nama proyek/kelompok', tautanLabel: 'Tautan informasi', batas: 'Batas bergabung', kuota: true },
  donasi: { label: 'Galang Dana dan Donasi', ikon: 'coins', ket: 'Penggalangan dana sosial yang diperiksa admin.', org: 'Penerima manfaat', tautanLabel: 'Tautan penggalangan', batas: 'Batas penggalangan', dana: true, moderasi: true },
  relawan: { label: 'Kerelawanan dan Bakti Sosial', ikon: 'heart', ket: 'Ajakan relawan dan kegiatan bakti sosial.', org: 'Penyelenggara', tautanLabel: 'Tautan informasi', batas: 'Batas pendaftaran', kuota: true },
  konsultasi: { label: 'Konsultasi dan Profesi', ikon: 'user', ket: 'Konsultasi singkat dan berbagi ilmu dari alumni sesuai profesinya.', org: 'Bidang profesi', tautanLabel: 'Tautan profil/informasi', batas: 'Dibuka hingga', kuota: true },
  hobi: { label: 'Minat dan Hobi', ikon: 'camera', ket: 'Komunitas, klub, dan kegiatan hobi antaralumni.', org: 'Nama komunitas', tautanLabel: 'Tautan grup/informasi', batas: 'Batas bergabung', kuota: true },
};
const STATUS = ['Terbuka', 'Berjalan', 'Selesai'];
const MAX_KOMENTAR = 500, MAX_MINAT = 300;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: IMG.MAX_BYTES, files: 1 } });
const txt = (v, max, nm, req) => { const s = String(v ?? '').replace(/[ \t]+/g, ' ').trim(); if (req && !s) throw bad(nm + ' wajib diisi'); if (s.length > max) throw bad(`${nm} maksimal ${max} karakter`); return s; };
const id0 = (v) => (/^\d{1,9}$/.test(String(v)) ? +v : 0);
const isAdmin = (u) => u.role === 'admin';

function clean(b, jenis) {
  const J = JENIS[jenis]; const d = {};
  d.judul = txt(b.judul, 120, 'Judul', true); d.deskripsi = txt(b.deskripsi, 3000, 'Deskripsi', true);
  d.organisasi = txt(b.organisasi, 100, J.org); d.lokasi = txt(b.lokasi, 100, 'Lokasi');
  d.kategori = txt(b.kategori, 60, 'Kategori'); if (d.kategori && !OPT.minat.includes(d.kategori)) throw bad('Kategori tidak valid');
  d.batas_waktu = String(b.batas_waktu || ''); if (d.batas_waktu && (!/^\d{4}-\d{2}-\d{2}$/.test(d.batas_waktu) || Number.isNaN(Date.parse(d.batas_waktu)))) throw bad(J.batas + ' tidak valid');
  d.tautan = txt(b.tautan, 300, J.tautanLabel); if (d.tautan && !/^https?:\/\/[^\s]+$/i.test(d.tautan)) throw bad(J.tautanLabel + ' harus diawali http:// atau https://');
  d.kontak = txt(b.kontak, 100, 'Kontak');
  const num = (v, max, nm) => { if (v === '' || v == null) return null; const n = Number(v); if (!Number.isInteger(n) || n < 1 || n > max) throw bad(nm + ' tidak valid'); return n; };
  d.kuota = J.kuota ? num(b.kuota, 10000, 'Kuota') : null;
  d.target_dana = J.dana ? num(b.target_dana, 1e12, 'Target dana') : null;
  d.info_dana = J.dana ? txt(b.info_dana, 300, 'Informasi penyaluran dana', true) : '';
  return d;
}

module.exports = function kolaborasiRouter({ ADMIN } = {}) {
  const r = express.Router();
  const FROM = 'FROM kolab_posts k JOIN users u ON u.id=k.dibuat_oleh';
  const cols = `k.id,k.jenis,k.judul,k.organisasi,k.lokasi,k.kategori,k.batas_waktu,k.kuota,k.target_dana,k.status,k.moderasi,k.disembunyikan,k.foto,k.dibuat_oleh,k.created_at,u.name AS pembuat,u.angkatan,
    (SELECT COUNT(*) FROM kolab_minat m WHERE m.post_id=k.id) AS peminat,(SELECT COUNT(*) FROM kolab_minat m WHERE m.post_id=k.id AND m.status='Diterima') AS diterima`;
  const kartu = (x, me) => ({ id: x.id, jenis: x.jenis, jenis_label: JENIS[x.jenis]?.label, judul: x.judul, organisasi: x.organisasi, lokasi: x.lokasi, kategori: x.kategori, batas_waktu: x.batas_waktu, kuota: x.kuota, target_dana: x.target_dana,
    status: x.status, moderasi: x.moderasi, disembunyikan: !!x.disembunyikan, foto: x.foto, pembuat: x.pembuat, angkatan: x.angkatan, peminat: Number(x.peminat), diterima: Number(x.diterima), created_at: x.created_at, milik: x.dibuat_oleh === me.id });
  const tampil = (me) => (isAdmin(me) ? ['1=1', []] : ["((k.moderasi='Disetujui' AND k.disembunyikan=0) OR k.dibuat_oleh=?)", [me.id]]);

  r.get('/kolaborasi/ref', (req, res) => res.json({ jenis: Object.entries(JENIS).map(([key, v]) => ({ key, ...v })), status: STATUS, kategori: OPT.minat.filter((x) => x !== 'Lainnya') }));

  /* jumlah ajakan terbuka per jenis (untuk kartu utama) */
  r.get('/kolaborasi/hitung', async (req, res) => {
    const [w, a] = tampil(req.user); const out = Object.fromEntries(Object.keys(JENIS).map((k) => [k, 0]));
    for (const x of await q(`SELECT k.jenis, COUNT(*) n ${FROM} WHERE ${w} AND k.disembunyikan=0 AND k.status='Terbuka' GROUP BY k.jenis`, ...a)) if (x.jenis in out) out[x.jenis] = Number(x.n);
    const adm = isAdmin(req.user) ? { menunggu: Number((await q1("SELECT COUNT(*) n FROM kolab_posts WHERE moderasi='Menunggu'")).n), laporan: Number((await q1('SELECT COUNT(*) n FROM kolab_laporan WHERE selesai=0')).n) } : {};
    const saya = Number((await q1('SELECT COUNT(*) n FROM kolab_posts WHERE dibuat_oleh=?', req.user.id)).n), ikut = Number((await q1('SELECT COUNT(*) n FROM kolab_minat WHERE user_id=?', req.user.id)).n);
    res.json({ jumlah: out, saya, ikut, ...adm });
  });

  /* daftar: tab=semua | saya (buatan sendiri) | ikut (yang saya minati) | menunggu (admin: galang dana menunggu) | disembunyikan (admin) */
  r.get('/kolaborasi', async (req, res) => {
    const me = req.user; const tab = ['saya', 'ikut', 'menunggu', 'disembunyikan'].includes(req.query.tab) ? req.query.tab : 'semua'; let [w, a] = tampil(me);
    if (tab === 'saya') { w = 'k.dibuat_oleh=?'; a = [me.id]; }
    else if (tab === 'ikut') { w = 'k.id IN (SELECT post_id FROM kolab_minat WHERE user_id=?) AND ' + w; a = [me.id, ...a]; }
    else if (tab === 'menunggu') { if (!isAdmin(me)) throw new HttpError(403, 'Hanya admin'); w = "k.moderasi='Menunggu'"; a = []; }
    else if (tab === 'disembunyikan') { if (!isAdmin(me)) throw new HttpError(403, 'Hanya admin'); w = 'k.disembunyikan=1'; a = []; }
    else w += ' AND k.disembunyikan=0';
    if (req.query.jenis) { if (!JENIS[req.query.jenis]) throw bad('Jenis tidak valid'); w += ' AND k.jenis=?'; a.push(req.query.jenis); }
    if (req.query.status) { if (!STATUS.includes(req.query.status)) throw bad('Status tidak valid'); w += ' AND k.status=?'; a.push(req.query.status); }
    if (req.query.kategori) { w += ' AND k.kategori=?'; a.push(String(req.query.kategori).slice(0, 60)); }
    if (/^\d{1,2}$/.test(req.query.angkatan || '')) { w += ' AND u.angkatan=?'; a.push(+req.query.angkatan); }
    const s = String(req.query.q || '').trim().slice(0, 80); if (s) { const l = like(s); w += " AND (k.judul LIKE ? ESCAPE '\\' OR k.organisasi LIKE ? ESCAPE '\\' OR k.lokasi LIKE ? ESCAPE '\\' OR k.deskripsi LIKE ? ESCAPE '\\')"; a.push(l, l, l, l); }
    const limit = Math.min(48, Math.max(1, parseInt(req.query.limit, 10) || 12)); const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const total = Number((await q1(`SELECT COUNT(*) n ${FROM} WHERE ${w}`, ...a)).n);
    const rows = await q(`SELECT ${cols} ${FROM} WHERE ${w} ORDER BY k.id DESC LIMIT ${limit} OFFSET ${(page - 1) * limit}`, ...a);
    const adm = isAdmin(me) ? { menunggu: Number((await q1("SELECT COUNT(*) n FROM kolab_posts WHERE moderasi='Menunggu'")).n), laporan: Number((await q1("SELECT COUNT(*) n FROM kolab_laporan WHERE selesai=0")).n) } : {};
    res.json({ rows: rows.map((x) => kartu(x, me)), total, page, pages: Math.max(1, Math.ceil(total / limit)), ...adm });
  });

  /* laporan penyalahgunaan (admin) — didaftarkan sebelum '/:id' */
  r.get('/kolaborasi-laporan', ADMIN, async (req, res) => {
    res.json({ rows: await q(`SELECT l.id,l.post_id,l.komentar_id,l.alasan,l.created_at,p.name AS pelapor,k.judul,k.disembunyikan,c.isi AS komentar FROM kolab_laporan l JOIN users p ON p.id=l.pelapor_id LEFT JOIN kolab_posts k ON k.id=l.post_id
      LEFT JOIN kolab_komentar c ON c.id=l.komentar_id WHERE l.selesai=0 ORDER BY l.id DESC LIMIT 100`) });
  });
  r.post('/kolaborasi-laporan/:id/selesai', ADMIN, async (req, res) => {
    const l = await q1('SELECT * FROM kolab_laporan WHERE id=?', id0(req.params.id)); if (!l) throw new HttpError(404, 'Laporan tidak ditemukan');
    await run('UPDATE kolab_laporan SET selesai=1 WHERE id=?', l.id); await audit(req.user, 'TUTUP', 'kolaborasi_laporan', l.id, { post: l.post_id }, req.ip); res.json({ ok: true });
  });

  const load = async (req) => {
    const x = await q1(`SELECT k.*,u.name AS pembuat,u.angkatan,u.member_no ${FROM} WHERE k.id=?`, id0(req.params.id));
    if (!x || (!isAdmin(req.user) && x.dibuat_oleh !== req.user.id && (x.moderasi !== 'Disetujui' || x.disembunyikan))) throw new HttpError(404, 'Ajakan tidak ditemukan');
    return x;
  };
  const kelola = (x, u) => isAdmin(u) || x.dibuat_oleh === u.id;

  r.get('/kolaborasi/:id', async (req, res) => {
    const x = await load(req), me = req.user, owner = kelola(x, me);
    const peminat = await q(`SELECT m.user_id,m.pesan,m.status,m.created_at,u.name,u.angkatan,p.photo FROM kolab_minat m JOIN users u ON u.id=m.user_id LEFT JOIN user_profiles p ON p.user_id=u.id WHERE m.post_id=? ORDER BY m.id`, x.id);
    const komentar = await q('SELECT c.id,c.isi,c.created_at,c.user_id,u.name,u.angkatan,p.photo FROM kolab_komentar c JOIN users u ON u.id=c.user_id LEFT JOIN user_profiles p ON p.user_id=u.id WHERE c.post_id=? ORDER BY c.id', x.id);
    const saya = peminat.find((m) => m.user_id === me.id);
    res.json({ ...kartu({ ...x, peminat: peminat.length, diterima: peminat.filter((m) => m.status === 'Diterima').length }, me), deskripsi: x.deskripsi, tautan: x.tautan, kontak: x.kontak, info_dana: x.info_dana, alasan_tolak: owner ? x.alasan_tolak : '',
      bisa_kelola: owner, admin: isAdmin(me), saya: saya ? { status: saya.status, pesan: saya.pesan } : null,
      /* pembuat/admin melihat semua peminat beserta pesan; anggota lain hanya yang sudah diterima */
      peminat_daftar: peminat.filter((m) => owner || m.status === 'Diterima').map((m) => ({ user_id: m.user_id, name: m.name, angkatan: m.angkatan, photo: m.photo, status: m.status, pesan: owner ? m.pesan : '' })),
      komentar: komentar.map((c) => ({ id: c.id, isi: c.isi, created_at: c.created_at, name: c.name, angkatan: c.angkatan, photo: c.photo, bisa_hapus: c.user_id === me.id || owner })) });
  });

  r.post('/kolaborasi', (req, res, next) => upload.single('foto')(req, res, (e) => (e ? next(e.code === 'LIMIT_FILE_SIZE' ? bad('Ukuran foto maksimal 3 MB') : bad('Unggah gagal')) : next())), async (req, res) => {
    const b = req.body || {}; const jenis = String(b.jenis || ''); if (!JENIS[jenis]) throw bad('Jenis ajakan tidak valid');
    const d = clean(b, jenis); let foto = null;
    if (req.file) { const ext = IMG.sniff(req.file.buffer); if (!ext || ext === 'pdf') throw bad('Format foto harus JPG, PNG, HEIC, atau WEBP'); const c = await IMG.compress(req.file.buffer, ext === 'gif' ? 'png' : ext, 1400); foto = crypto.randomUUID() + '.' + c.ext; await storage.put(foto, c.buffer); }
    const moderasi = JENIS[jenis].moderasi && !isAdmin(req.user) ? 'Menunggu' : 'Disetujui';
    let id; try {
      id = (await q1('INSERT INTO kolab_posts(jenis,judul,deskripsi,organisasi,lokasi,kategori,batas_waktu,tautan,kontak,kuota,target_dana,info_dana,foto,dibuat_oleh,status,moderasi,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        jenis, d.judul, d.deskripsi, d.organisasi, d.lokasi, d.kategori, d.batas_waktu || null, d.tautan, d.kontak, d.kuota, d.target_dana, d.info_dana, foto, req.user.id, 'Terbuka', moderasi, nowStr())).id;
    } catch (e) { if (foto) await storage.remove(foto); throw e; }
    await audit(req.user, 'BUAT', 'kolaborasi', id, { jenis, judul: d.judul }, req.ip); res.status(201).json({ id, moderasi });
  });

  r.put('/kolaborasi/:id', async (req, res) => {
    const x = await load(req); if (!kelola(x, req.user)) throw new HttpError(403, 'Hanya pembuat atau admin yang dapat mengubah');
    const d = clean(req.body || {}, x.jenis);
    /* galang dana yang sudah disetujui kembali menunggu bila pembuat (bukan admin) mengubah isi */
    const moderasi = JENIS[x.jenis].moderasi && !isAdmin(req.user) ? 'Menunggu' : x.moderasi;
    await run('UPDATE kolab_posts SET judul=?,deskripsi=?,organisasi=?,lokasi=?,kategori=?,batas_waktu=?,tautan=?,kontak=?,kuota=?,target_dana=?,info_dana=?,moderasi=?,alasan_tolak=? WHERE id=?', d.judul, d.deskripsi, d.organisasi, d.lokasi, d.kategori, d.batas_waktu || null, d.tautan, d.kontak, d.kuota, d.target_dana, d.info_dana, moderasi, moderasi === 'Menunggu' ? '' : x.alasan_tolak, x.id);
    await audit(req.user, 'UBAH', 'kolaborasi', x.id, { judul: d.judul }, req.ip); res.json({ id: x.id, moderasi });
  });
  r.post('/kolaborasi/:id/status', async (req, res) => {
    const x = await load(req); if (!kelola(x, req.user)) throw new HttpError(403, 'Hanya pembuat atau admin yang dapat mengubah status');
    const s = String(req.body?.status || ''); if (!STATUS.includes(s)) throw bad('Status tidak valid');
    await run('UPDATE kolab_posts SET status=? WHERE id=?', s, x.id); await audit(req.user, 'STATUS', 'kolaborasi', x.id, { status: s }, req.ip); res.json({ ok: true });
  });
  r.post('/kolaborasi/:id/sembunyikan', ADMIN, async (req, res) => {
    const x = await load(req); const v = req.body?.sembunyikan === false ? 0 : 1;
    await run('UPDATE kolab_posts SET disembunyikan=? WHERE id=?', v, x.id); await audit(req.user, v ? 'SEMBUNYIKAN' : 'TAMPILKAN', 'kolaborasi', x.id, { judul: x.judul }, req.ip); res.json({ ok: true });
  });
  const menunggu = async (req) => { const x = await load(req); if (x.moderasi !== 'Menunggu') throw bad('Ajakan ini tidak sedang menunggu persetujuan'); return x; };
  r.post('/kolaborasi/:id/approve', ADMIN, async (req, res) => {
    const x = await menunggu(req); await run("UPDATE kolab_posts SET moderasi='Disetujui', alasan_tolak='' WHERE id=?", x.id); await audit(req.user, 'SETUJUI', 'kolaborasi', x.id, { judul: x.judul }, req.ip); res.json({ ok: true });
  });
  r.post('/kolaborasi/:id/reject', ADMIN, async (req, res) => {
    const x = await menunggu(req); const alasan = txt(req.body?.alasan, 500, 'Alasan penolakan', true);
    await run("UPDATE kolab_posts SET moderasi='Ditolak', alasan_tolak=? WHERE id=?", alasan, x.id); await audit(req.user, 'TOLAK', 'kolaborasi', x.id, { judul: x.judul, alasan }, req.ip); res.json({ ok: true });
  });
  r.delete('/kolaborasi/:id', async (req, res) => {
    const x = await load(req); if (!kelola(x, req.user)) throw new HttpError(403, 'Hanya pembuat atau admin yang dapat menghapus');
    await tx(async () => { for (const t of ['kolab_laporan', 'kolab_komentar', 'kolab_minat']) await run(`DELETE FROM ${t} WHERE post_id=?`, x.id); await run('DELETE FROM kolab_posts WHERE id=?', x.id); });
    if (x.foto) await storage.remove(x.foto); await audit(req.user, 'HAPUS', 'kolaborasi', x.id, { judul: x.judul }, req.ip); res.json({ ok: true });
  });

  /* "Saya tertarik/Gabung" */
  r.post('/kolaborasi/:id/minat', async (req, res) => {
    const x = await load(req); if (x.moderasi !== 'Disetujui' || x.disembunyikan) throw bad('Ajakan ini belum dapat diikuti');
    if (x.dibuat_oleh === req.user.id) throw bad('Anda adalah pembuat ajakan ini'); if (x.status === 'Selesai') throw bad('Ajakan ini sudah selesai');
    if (x.batas_waktu && x.batas_waktu < todayStr()) throw bad('Batas waktu sudah lewat');
    if (await q1('SELECT 1 AS x FROM kolab_minat WHERE post_id=? AND user_id=?', x.id, req.user.id)) throw bad('Anda sudah menyatakan tertarik');
    await run('INSERT INTO kolab_minat(post_id,user_id,pesan,status,created_at) VALUES(?,?,?,?,?)', x.id, req.user.id, txt(req.body?.pesan, MAX_MINAT, 'Pesan'), 'Menunggu', nowStr());
    await audit(req.user, 'MINAT', 'kolaborasi', x.id, { judul: x.judul }, req.ip); res.status(201).json({ ok: true });
  });
  r.delete('/kolaborasi/:id/minat', async (req, res) => {
    const x = await load(req); const n = (await run('DELETE FROM kolab_minat WHERE post_id=? AND user_id=?', x.id, req.user.id)).changes; if (!n) throw new HttpError(404, 'Anda belum menyatakan tertarik'); res.json({ ok: true });
  });
  r.post('/kolaborasi/:id/minat/:uid/putusan', async (req, res) => {
    const x = await load(req); if (!kelola(x, req.user)) throw new HttpError(403, 'Hanya pembuat atau admin yang dapat memutuskan');
    const s = String(req.body?.status || ''); if (!['Diterima', 'Ditolak', 'Menunggu'].includes(s)) throw bad('Putusan tidak valid');
    if (s === 'Diterima' && x.kuota && Number((await q1("SELECT COUNT(*) n FROM kolab_minat WHERE post_id=? AND status='Diterima' AND user_id<>?", x.id, id0(req.params.uid))).n) >= x.kuota) throw bad('Kuota sudah penuh');
    const n = (await run('UPDATE kolab_minat SET status=? WHERE post_id=? AND user_id=?', s, x.id, id0(req.params.uid))).changes; if (!n) throw new HttpError(404, 'Peminat tidak ditemukan');
    await audit(req.user, 'PUTUSAN', 'kolaborasi', x.id, { user: id0(req.params.uid), status: s }, req.ip); res.json({ ok: true });
  });

  /* komentar */
  r.post('/kolaborasi/:id/komentar', async (req, res) => {
    const x = await load(req); if (x.moderasi !== 'Disetujui' || x.disembunyikan) throw bad('Ajakan ini belum dapat dikomentari');
    const id = (await q1('INSERT INTO kolab_komentar(post_id,user_id,isi,created_at) VALUES(?,?,?,?)', x.id, req.user.id, txt(req.body?.isi, MAX_KOMENTAR, 'Komentar', true), nowStr())).id; res.status(201).json({ id });
  });
  r.delete('/kolaborasi/:id/komentar/:cid', async (req, res) => {
    const x = await load(req); const c = await q1('SELECT * FROM kolab_komentar WHERE id=? AND post_id=?', id0(req.params.cid), x.id); if (!c) throw new HttpError(404, 'Komentar tidak ditemukan');
    if (c.user_id !== req.user.id && !kelola(x, req.user)) throw new HttpError(403, 'Tidak berhak menghapus komentar ini');
    await run('DELETE FROM kolab_komentar WHERE id=?', c.id); if (c.user_id !== req.user.id) await audit(req.user, 'HAPUS', 'kolaborasi_komentar', c.id, { post: x.id }, req.ip); res.json({ ok: true });
  });

  /* laporan penyalahgunaan: ajakan atau komentar */
  r.post('/kolaborasi/:id/lapor', async (req, res) => {
    const x = await load(req); const cid = req.body?.komentar_id ? id0(req.body.komentar_id) : null;
    if (cid && !(await q1('SELECT 1 AS x FROM kolab_komentar WHERE id=? AND post_id=?', cid, x.id))) throw new HttpError(404, 'Komentar tidak ditemukan');
    if (await q1('SELECT 1 AS x FROM kolab_laporan WHERE post_id=? AND pelapor_id=? AND selesai=0 AND COALESCE(komentar_id,0)=?', x.id, req.user.id, cid || 0)) throw bad('Anda sudah melaporkan ini');
    await run('INSERT INTO kolab_laporan(post_id,komentar_id,pelapor_id,alasan,selesai,created_at) VALUES(?,?,?,?,0,?)', x.id, cid, req.user.id, txt(req.body?.alasan, 300, 'Alasan laporan', true), nowStr());
    await audit(req.user, 'LAPOR', 'kolaborasi', x.id, { komentar: cid }, req.ip); res.status(201).json({ ok: true });
  });
  return r;
};
module.exports.JENIS = JENIS;
