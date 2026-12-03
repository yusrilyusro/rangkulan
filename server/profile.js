'use strict';
/* Profil alumni: identitas, riwayat pendidikan lanjutan, pekerjaan, organisasi, pencapaian, alamat (dropdown wilayah berantai),
   media sosial, kontak darurat, minat, dan satu foto profil. Satu akun = satu alumni. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const multer = require('multer');
const { q, q1, run, nowStr, todayStr, audit } = require('./db');
const { HttpError, bad, str } = require('./util');
const storage = require('./storage');
const { sendDoc } = require('./export');
const IMG = require('./images');

const OPT = {
  jenis_kelamin: ['Laki-Laki', 'Perempuan'],
  agama: ['Islam', 'Kristen Protestan', 'Katolik', 'Hindu', 'Buddha', 'Konghucu'],
  jurusan_sma: ['IPA', 'IPS', 'Bahasa', 'Lainnya'],
  jenjang: ['D3', 'D4', 'S1', 'S2', 'S3'],
  universitas: ['Universitas Lampung', 'Institut Teknologi Sumatera', 'Universitas Islam Negeri Raden Intan Lampung', 'Politeknik Negeri Lampung', 'IIB Darmajaya', 'Universitas Teknokrat Indonesia', 'Universitas Malahayati', 'Universitas Bandar Lampung', 'Politeknik Kesehatan Tanjung Karang', 'Universitas Saburai', 'Institut Pertanian Bogor', 'Universitas Indonesia', 'Institut Teknologi Bandung', 'Universitas Gadjah Mada', 'Universitas Diponegoro', 'Universitas Brawijaya', 'Institut Teknologi Sepuluh Nopember', 'Universitas Sriwijaya'],
  tipe_kerja: ['Penuh Waktu', 'Paruh Waktu', 'Lepas (Freelance)', 'Kontrak', 'Wirausaha', 'Magang'],
  hubungan: ['Ayah', 'Ibu', 'Suami/Istri', 'Saudara Kandung', 'Teman'],
  hobi: ['Membaca', 'Menulis', 'Memasak', 'Fotografi', 'Videografi', 'Desain Grafis', 'Musik', 'Menyanyi', 'Olahraga', 'Traveling', 'Berkebun', 'Menonton Film', 'Bermain Game', 'Berbicara di Depan Umum', 'Kegiatan Sosial', 'Kerajinan Tangan', 'Lainnya'],
};

/* ---------- wilayah (Kepmendagri No 300.2.2-2138/2025, lisensi MIT) ---------- */
let W;
function wil() {
  if (W) return W;
  const rows = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'wilayah.json'), 'utf8')); const names = new Map(rows); const kids = new Map();
  const parent = (k) => (k.length === 2 ? '' : k.length === 5 ? k.slice(0, 2) : k.length === 8 ? k.slice(0, 5) : k.slice(0, 8));
  for (const [k, n] of rows) { const p = parent(k); if (!kids.has(p)) kids.set(p, []); kids.get(p).push([k, n]); }
  for (const arr of kids.values()) arr.sort((a, b) => a[1].localeCompare(b[1], 'id'));
  return (W = { names, kids });
}
const LEVEL_LEN = { prov: 2, kab: 5, kec: 8, kel: 13 };
function place(sel, level, parentCode, label) {
  if (!sel || !sel.kode) return null;
  const code = String(sel.kode); const w = wil();
  if (code.length !== LEVEL_LEN[level] || !w.names.has(code)) throw bad(`${label} tidak valid`);
  if (parentCode && !code.startsWith(parentCode + '.')) throw bad(`${label} tidak sesuai dengan pilihan wilayah sebelumnya`);
  return { kode: code, nama: w.names.get(code) };
}
/* provinsi → kota/kabupaten → (kecamatan → kelurahan) berantai; setiap tingkat harus turunan tingkat di atasnya */
function chain(a, who, depth = 4) {
  const prov = place(a.prov, 'prov', null, `Provinsi (${who})`);
  const kab = place(a.kab, 'kab', null, `Kota/Kabupaten (${who})`);
  if (kab && (!prov || !kab.kode.startsWith(prov.kode + '.'))) throw bad(`Kota/Kabupaten (${who}) tidak sesuai dengan provinsi`);
  const kec = depth > 2 ? place(a.kec, 'kec', kab?.kode, `Kecamatan (${who})`) : null; if (kec && !kab) throw bad(`Pilih Kota/Kabupaten (${who}) terlebih dahulu`);
  const kel = depth > 3 ? place(a.kel, 'kel', kec?.kode, `Kelurahan (${who})`) : null; if (kel && !kec) throw bad(`Pilih Kecamatan (${who}) terlebih dahulu`);
  return { prov, kab, kec, kel };
}
function address(a, who) {
  if (!a || typeof a !== 'object') return null;
  const w = chain(a, who);
  const pos = str(a.kode_pos, 5); if (pos && !/^\d{5}$/.test(pos)) throw bad(`Kode pos (${who}) harus 5 digit angka`);
  const alamat = str(a.alamat, 300);
  return !w.prov && !pos && !alamat ? null : { ...w, kode_pos: pos, alamat };
}

/* ---------- validator isian ---------- */
const optEnum = (v, list, label) => { const s = str(v, 120); if (!s) return ''; if (!list.includes(s)) throw bad(`${label} tidak valid`); return s; };
function phone(v, label) {
  const raw = str(v, 30); if (!raw) return ''; let d = raw.replace(/[\s\-().]/g, '');
  if (d.startsWith('+')) d = d.slice(1); if (d.startsWith('0')) d = '62' + d.slice(1);
  if (!/^628\d{7,12}$/.test(d)) throw bad(`${label} harus nomor WhatsApp Indonesia yang valid (mis. 0812xxxxxxx)`);
  return '+' + d;
}
function handle(v, label, host, max) {
  let s = str(v, 200); if (!s) return '';
  const m = s.match(new RegExp(`^(?:https?://)?(?:www\\.)?${host.replace('.', '\\.')}/@?([A-Za-z0-9._]+)/?(?:\\?.*)?$`, 'i')); if (m) s = m[1];
  s = s.replace(/^@/, ''); if (!new RegExp(`^[A-Za-z0-9._]{1,${max}}$`).test(s)) throw bad(`${label}: tulis username (mis. @namaanda) atau tautan profil`);
  return s;
}
function linkedin(v) {
  let s = str(v, 250); if (!s) return ''; if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  if (!/^https:\/\/([a-z]{2,3}\.)?linkedin\.com\/\S+$/i.test(s)) throw bad('LinkedIn harus berupa tautan profil (mis. https://www.linkedin.com/in/namaanda)');
  return s;
}
const birthDate = (v) => { const x = str(v, 10); if (!x) return ''; if (!/^\d{4}-\d{2}-\d{2}$/.test(x) || isNaN(Date.parse(x)) || new Date(x).toISOString().slice(0, 10) !== x) throw bad('Tanggal lahir tidak valid'); if (x > todayStr() || +x.slice(0, 4) < 1930) throw bad('Tanggal lahir tidak valid'); return x; };
const ym = (v, label, future = false) => { const x = str(v, 7); if (!x) return ''; if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(x) || +x.slice(0, 4) < 1960) throw bad(`${label} tidak valid`); if (!future && x > todayStr().slice(0, 7)) throw bad(`${label} tidak boleh di masa depan`); if (future && +x.slice(0, 4) > +todayStr().slice(0, 4) + 10) throw bad(`${label} tidak valid`); return x; };
const period = (e, n, what, flag, future = false) => {
  const on = !!e[flag]; const mulai = ym(e.mulai, `Tanggal mulai ${what} #${n}`); const selesai = on ? '' : ym(e.selesai, `Tanggal selesai ${what} #${n}`, future);
  if (mulai && selesai && selesai < mulai) throw bad(`Tanggal selesai ${what} #${n} tidak boleh sebelum tanggal mulai`);
  return { mulai, [flag]: on, selesai };
};
const list = (v, max, label) => { const l = Array.isArray(v) ? v : []; if (l.length > max) throw bad(`Maksimal ${max} ${label}`); return l; };

/* Pendidikan lanjutan setelah SMA (D3–S3): kampus bebas diketik (ada saran), fakultas dan jurusan teks. */
function education(v) {
  return list(v, 5, 'riwayat pendidikan').map((e, i) => {
    if (!e || typeof e !== 'object') return null; const n = i + 1;
    const o = { jenjang: optEnum(e.jenjang, OPT.jenjang, `Jenjang pendidikan #${n}`), universitas: str(e.universitas, 120), fakultas: str(e.fakultas, 100), jurusan: str(e.jurusan, 100), ...period(e, n, 'pendidikan', 'saat_ini', true) };
    return o.jenjang || o.universitas || o.jurusan || o.mulai ? o : null;
  }).filter(Boolean);
}
function jobs(v) {
  return list(v, 6, 'riwayat pekerjaan').map((e, i) => {
    if (!e || typeof e !== 'object') return null; const n = i + 1; const c = chain(e, `pekerjaan #${n}`, 2);
    const o = { jabatan: str(e.jabatan, 100), perusahaan: str(e.perusahaan, 150), tipe: optEnum(e.tipe, OPT.tipe_kerja, `Tipe pekerjaan #${n}`), ...period(e, n, 'pekerjaan', 'masih'), prov: c.prov, kab: c.kab };
    return o.jabatan || o.perusahaan || o.tipe || o.mulai || o.prov ? o : null;
  }).filter(Boolean);
}
function achievements(v) {
  const now = +todayStr().slice(0, 4);
  return list(v, 5, 'pencapaian dan penghargaan').map((e, i) => {
    if (!e || typeof e !== 'object') return null; const detail = str(e.detail, 200); const tahun = str(e.tahun, 4);
    if (tahun && (!/^\d{4}$/.test(tahun) || +tahun < 1970 || +tahun > now)) throw bad(`Tahun pencapaian #${i + 1} tidak valid`);
    return detail || tahun ? { detail, tahun } : null;
  }).filter(Boolean);
}
function orgs(v) {
  return list(v, 6, 'organisasi lain').map((e, i) => {
    if (!e || typeof e !== 'object') return null; const n = i + 1;
    const o = { nama: str(e.nama, 150), posisi: str(e.posisi, 100), ...period(e, n, 'organisasi', 'masih') };
    return o.nama || o.posisi || o.mulai ? o : null;
  }).filter(Boolean);
}

/* ---------- bentuk data & kelengkapan ---------- */
function normData(raw) {
  let d = {}; try { d = raw ? JSON.parse(raw) : {}; } catch (_) { d = {}; }
  const it = d.interests || {};
  return { identity: d.identity || {}, edu_ada: d.edu_ada || (Array.isArray(d.education) && d.education.length ? 'ya' : ''), education: Array.isArray(d.education) ? d.education : [],
    jobs: Array.isArray(d.jobs) ? d.jobs : [], orgs_ada: d.orgs_ada || (Array.isArray(d.orgs) && d.orgs.length ? 'ya' : ''), orgs: Array.isArray(d.orgs) ? d.orgs : [],
    achievements: Array.isArray(d.achievements) ? d.achievements : [], address: d.address || {}, social: d.social || {}, emergency: d.emergency || {},
    interests: { ...it, hobi: Array.isArray(it.hobi) ? it.hobi : [] } };
}
/* daftar pemeriksaan isian wajib: [label, terisi?]. Tidak wajib: pekerjaan, organisasi (bila "Tidak"), pencapaian, alamat asal, LinkedIn, TikTok, kontak darurat. */
function checks(d, name, hasPhoto) {
  const c = []; const need = (ok, l) => c.push([l, !!(Array.isArray(ok) ? ok.length : ok)]);
  const i = d.identity;
  need(hasPhoto, 'Foto profil'); need(name, 'Nama lengkap'); need(i.jenis_kelamin, 'Jenis kelamin'); need(i.whatsapp, 'Nomor WhatsApp'); need(i.tempat_lahir, 'Tempat lahir'); need(i.tanggal_lahir, 'Tanggal lahir'); need(i.jurusan_sma, 'Jurusan di SMA');
  need(d.edu_ada, 'Pendidikan lanjutan: pilih Ya atau Tidak');
  if (d.edu_ada === 'ya') {
    need(d.education.length, 'Pendidikan lanjutan: isi minimal satu riwayat');
    d.education.forEach((e, k) => { const x = (l) => `Pendidikan ${k + 1}: ${l}`; need(e.jenjang, x('Jenjang')); need(e.universitas, x('Kampus')); need(e.jurusan, x('Jurusan')); need(e.mulai, x('Tanggal mulai')); if (!e.saat_ini) need(e.selesai, x('Tanggal selesai')); });
  }
  const dom = d.address.same_as_ktp ? d.address.ktp : d.address.domisili;
  need(dom && dom.prov, 'Domisili: Provinsi'); need(dom && dom.kab, 'Domisili: Kota/Kabupaten');
  need(d.social.email, 'Email'); need(d.social.instagram, 'Instagram');
  need(d.interests.hobi, 'Hobi'); if (d.interests.hobi.includes('Lainnya')) need(d.interests.hobi_lain, 'Hobi lainnya'); need(d.interests.motivasi, 'Kalimat motivasi');
  if (d.orgs_ada === 'ya') { d.orgs.forEach((o, k) => { const x = (l) => `Organisasi lain ${k + 1}: ${l}`; need(o.nama, x('Nama organisasi')); need(o.posisi, x('Posisi')); }); }
  return c;
}
const missing = (...a) => checks(...a).filter(([, ok]) => !ok).map(([l]) => l);
const progress = (d, name, hasPhoto) => { const c = checks(d, name, hasPhoto); const miss = c.filter(([, ok]) => !ok).map(([l]) => l); return { total: c.length, kosong: miss.length, missing: miss, pct: Math.round(((c.length - miss.length) / c.length) * 100) }; };

function clean(b) {
  const id = b.identity || {}, ad = b.address || {}, so = b.social || {}, em = b.emergency || {}, it = b.interests || {};
  const eduAda = optEnum(b.edu_ada, ['ya', 'tidak'], 'Pendidikan lanjutan') || (Array.isArray(b.education) && b.education.length ? 'ya' : '');
  const orgsAda = optEnum(b.orgs_ada, ['ya', 'tidak'], 'Organisasi lain') || (Array.isArray(b.orgs) && b.orgs.length ? 'ya' : '');
  const full = str(b.full_name, 100); if (full && full.length < 2) throw bad('Nama lengkap terlalu pendek');
  const hobi = Array.isArray(it.hobi) ? [...new Set(it.hobi.map((x) => str(x, 60)))] : []; for (const h of hobi) if (!OPT.hobi.includes(h)) throw bad('Pilihan hobi tidak valid');
  const email = str(so.email, 120); if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw bad('Format email tidak valid');
  const ktp = address(ad.ktp, 'alamat asal'); const same = !!ad.same_as_ktp;
  const dom = same ? (ktp ? { ...ktp } : null) : address(ad.domisili, 'domisili');
  return { full_name: full, email, data: {
    identity: { nama_panggilan: str(id.nama_panggilan, 50), jenis_kelamin: optEnum(id.jenis_kelamin, OPT.jenis_kelamin, 'Jenis kelamin'), agama: optEnum(id.agama, OPT.agama, 'Agama'), tempat_lahir: str(id.tempat_lahir, 100), tanggal_lahir: birthDate(id.tanggal_lahir), whatsapp: phone(id.whatsapp, 'Nomor WhatsApp'), jurusan_sma: optEnum(id.jurusan_sma, OPT.jurusan_sma, 'Jurusan di SMA'), sembunyikan_kontak: !!id.sembunyikan_kontak },
    edu_ada: eduAda, education: eduAda === 'tidak' ? [] : education(b.education), jobs: jobs(b.jobs),
    orgs_ada: orgsAda, orgs: orgsAda === 'tidak' ? [] : orgs(b.orgs), achievements: achievements(b.achievements),
    address: { ktp, same_as_ktp: same, domisili: dom },
    social: { email, linkedin: linkedin(so.linkedin), instagram: handle(so.instagram, 'Instagram', 'instagram.com', 30), tiktok: handle(so.tiktok, 'TikTok', 'tiktok.com', 24) },
    emergency: { nama: str(em.nama, 100), hubungan: optEnum(em.hubungan, OPT.hubungan, 'Hubungan kontak darurat'), whatsapp: phone(em.whatsapp, 'Nomor WhatsApp kontak darurat') },
    interests: { hobi, hobi_lain: hobi.includes('Lainnya') ? str(it.hobi_lain, 100) : '', karir_impian: str(it.karir_impian, 100), motivasi: str(it.motivasi, 200) },
  } };
}

/* ---------- tampilan ---------- */
const view = async (user) => {
  const row = await q1('SELECT * FROM user_profiles WHERE user_id=?', user.id); const d = normData(row?.data);
  return { account: { id: user.id, username: user.username, name: user.name, role: user.role, member_no: user.member_no || null, angkatan: user.angkatan || null, email: user.email || null },
    profile: row ? JSON.parse(row.data) : null, photo: row?.photo || null, updated_at: row?.updated_at || null, options: OPT, progress: progress(d, user.name, !!row?.photo) };
};
/* kelengkapan untuk kunci profil, banner di Homepage, dan pemantauan admin */
async function completeness(user) {
  const row = await q1('SELECT data, photo FROM user_profiles WHERE user_id=?', user.id);
  const p = progress(normData(row?.data), user.name, !!row?.photo);
  return { complete: p.kosong === 0, ...p, contoh: p.missing.slice(0, 4) };
}
async function progressRows() {
  const us = await q("SELECT u.id,u.username,u.name,u.role,u.member_no,u.angkatan,p.data,p.photo,p.updated_at FROM users u LEFT JOIN user_profiles p ON p.user_id=u.id WHERE u.active=1 AND u.username<>'admin' ORDER BY u.name");
  return us.map((u) => {
    const started = !!(u.data && Object.keys(JSON.parse(u.data)).length); const p = progress(normData(u.data), u.name, !!u.photo);
    return { id: u.id, name: u.name, username: u.username, member_no: u.member_no || '', angkatan: u.angkatan || '', status: !p.kosong ? 'Lengkap' : (started || u.photo ? 'Belum lengkap' : 'Belum mulai'),
      pct: p.pct, kosong: p.kosong, missing: p.missing, updated_at: u.updated_at || null };
  });
}
const ORDER = { 'Belum mulai': 0, 'Belum lengkap': 1, Lengkap: 2 };
const byAngkatan = (rows, a) => (/^\d{4}$/.test(a || '') ? rows.filter((x) => String(x.angkatan) === a) : rows);

/* ---------- foto ---------- */
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: IMG.MAX_BYTES, files: 1 } });
const rmFile = (f) => { if (f && /^[a-f0-9-]{36}\.(jpg|png|webp)$/.test(f)) storage.remove(f); };

module.exports = function profileRouter() {
  const r = express.Router();
  const staff = (req, res, next) => (['admin', 'pengurus'].includes(req.user.role) ? next() : next(new HttpError(403, 'Hanya untuk administrator atau pengurus')));
  r.get('/profile-progress', staff, async (req, res) => {
    const rows = byAngkatan(await progressRows(), req.query.angkatan).sort((a, b) => ORDER[a.status] - ORDER[b.status] || b.kosong - a.kosong || a.name.localeCompare(b.name, 'id'));
    const n = (s) => rows.filter((x) => x.status === s).length;
    res.json({ rows, summary: { total: rows.length, lengkap: n('Lengkap'), belum_lengkap: n('Belum lengkap'), belum_mulai: n('Belum mulai') } });
  });
  r.get('/profile-progress/export', staff, async (req, res) => {
    const rows = byAngkatan(await progressRows(), req.query.angkatan).sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.name.localeCompare(b.name, 'id')); const n = (s) => rows.filter((x) => x.status === s).length;
    const col = (key, label, type = 'text') => ({ key, label, type });
    await sendDoc(res, { title: 'Pemantauan Kelengkapan Profil', summary: [{ label: 'Total anggota', value: rows.length, type: 'num' }, { label: 'Lengkap', value: n('Lengkap'), type: 'num' }, { label: 'Belum lengkap', value: n('Belum lengkap'), type: 'num' }, { label: 'Belum mulai', value: n('Belum mulai'), type: 'num' }],
      sections: [{ title: 'Daftar anggota', columns: [col('name', 'Nama'), col('member_no', 'Nomor Anggota'), col('angkatan', 'Angkatan'), col('status', 'Status'), col('pct', 'Kelengkapan (%)', 'num'), col('kosong', 'Isian wajib kosong', 'num'), col('updated_at', 'Terakhir diubah', 'datetime'), col('belum', 'Yang belum diisi')],
        rows: rows.map((x) => ({ ...x, belum: x.missing.join('; ') })) }] }, req.query.format || 'xlsx', 'kelengkapan-profil');
  });
  r.get('/wilayah', async (req, res) => {
    const parent = String(req.query.parent || ''); if (!/^[0-9.]{0,13}$/.test(parent)) throw bad('Parameter tidak valid');
    const w = wil(); if (parent && !w.names.has(parent)) throw new HttpError(404, 'Wilayah tidak ditemukan');
    res.set('Cache-Control', 'private, max-age=3600'); res.json((w.kids.get(parent) || []).map(([kode, nama]) => ({ kode, nama })));
  });
  /* admin dapat membuka/mengubah profil anggota lain lewat ?uid=ID; selain itu selalu profil sendiri */
  r.use(async (req, res, next) => {
    if (!/^\/profile(\/|$)/.test(req.path)) return next();
    const id = Number(req.query.uid); req.tg = req.user;
    if (req.user.role === 'admin' && id && id !== req.user.id) { const u = await q1('SELECT * FROM users WHERE id=?', id); if (!u) throw new HttpError(404, 'Anggota tidak ditemukan'); req.tg = u; }
    next();
  });
  r.get('/profile', async (req, res) => res.json(await view(req.tg)));
  r.put('/profile', async (req, res) => {
    const { full_name, email, data } = clean(req.body || {}); const t = nowStr();
    const cur = await q1('SELECT photo FROM user_profiles WHERE user_id=?', req.tg.id);
    const miss = missing(data, full_name || req.tg.name, !!cur?.photo);
    if (!req.body?.draft && miss.length) throw bad(`Lengkapi isian wajib: ${miss.slice(0, 8).join(', ')}${miss.length > 8 ? ` dan ${miss.length - 8} isian lainnya` : ''}`);
    if (email && email.toLowerCase() !== String(req.tg.email || '').toLowerCase()) {
      if (await q1('SELECT 1 FROM users WHERE lower(email)=? AND id<>?', email.toLowerCase(), req.tg.id)) throw new HttpError(409, 'Email sudah dipakai anggota lain');
      await run('UPDATE users SET email=? WHERE id=?', email, req.tg.id);
    }
    await run('INSERT INTO user_profiles(user_id,data,updated_at) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at', req.tg.id, JSON.stringify(data), t);
    if (full_name && full_name !== req.tg.name) await run('UPDATE users SET name=? WHERE id=?', full_name, req.tg.id);
    await audit(req.user, 'UBAH', 'profil', req.tg.username, req.tg.id !== req.user.id ? { oleh_admin: true } : null, req.ip);
    res.json(await view(await q1('SELECT * FROM users WHERE id=?', req.tg.id)));
  });
  r.post('/profile/photo', (req, res, next) => upload.single('file')(req, res, (e) => (e ? next(e.code === 'LIMIT_FILE_SIZE' ? bad('Ukuran foto maksimal 5 MB') : bad('Unggah gagal')) : next())), async (req, res) => {
    if (!req.file) throw bad('Foto tidak ditemukan'); const ext = IMG.sniff(req.file.buffer); if (!ext || ext === 'pdf') throw bad('Format foto harus JPG, PNG, HEIC, atau WEBP');
    const c = await IMG.compress(req.file.buffer, ext === 'gif' ? 'png' : ext, 1000); const name = crypto.randomUUID() + '.' + c.ext; await storage.put(name, c.buffer);
    const old = (await q1('SELECT photo f FROM user_profiles WHERE user_id=?', req.tg.id))?.f;
    await run('INSERT INTO user_profiles(user_id,data,photo,updated_at) VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET photo=excluded.photo, updated_at=excluded.updated_at', req.tg.id, '{}', name, nowStr());
    rmFile(old); await audit(req.user, 'UNGGAH', 'foto profil', req.tg.username, null, req.ip); res.status(201).json({ file: name });
  });
  r.delete('/profile/photo', async (req, res) => {
    const old = (await q1('SELECT photo f FROM user_profiles WHERE user_id=?', req.tg.id))?.f; await run('UPDATE user_profiles SET photo=NULL, updated_at=? WHERE user_id=?', nowStr(), req.tg.id); rmFile(old); res.json({ ok: true });
  });
  return r;
};
module.exports.OPT = OPT;
module.exports.normData = normData;
module.exports.completeness = completeness;
module.exports.progressRows = progressRows;
