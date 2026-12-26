'use strict';
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { ready, onInit, q, q1, run, tx, nextCode, nowStr, todayStr, addDays, getSettings, setSetting, audit, DATA_DIR } = require('./db');
const { HttpError, bad, str, need, oneOf, like } = require('./util');
const storage = require('./storage');
const { completeness, modeOf } = require('./profile');
const akses = require('./akses');
const mail = require('./mail');
const master = require('./master');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));
app.use(async (req, res, next) => { try { await ready(); next(); } catch (e) { console.error('Database belum siap:', e.message); res.status(503).json({ error: 'Database belum siap' }); } });

const secretFile = path.join(DATA_DIR, '.jwt_secret');
const SECRET = process.env.JWT_SECRET || (process.env.DATABASE_URL ? crypto.createHash('sha256').update('rk-jwt:' + process.env.DATABASE_URL).digest('hex') : null) || (fs.existsSync(secretFile) ? fs.readFileSync(secretFile, 'utf8') : (() => { const s = crypto.randomBytes(48).toString('hex'); fs.writeFileSync(secretFile, s, { mode: 0o600 }); return s; })());

app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin',
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob: https:; style-src 'self' 'unsafe-inline'; font-src 'self'; script-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'" });
  next();
});

/* ---------- auth ---------- */
const cookie = (req, n) => (req.headers.cookie || '').split(';').map((s) => s.trim().split('=')).find((p) => p[0] === n)?.[1];
const publicUser = (u) => ({ id: u.id, username: u.username, email: u.email || null, name: u.name, role: u.role, member_no: u.member_no || null, angkatan: u.angkatan || null, verif_angkatan: u.verif_angkatan || null, must_change_password: !!u.must_change_password });
async function auth(req, res, next) {
  try {
    const t = cookie(req, 'rk_token'); if (!t) throw 0;
    const { id } = jwt.verify(t, SECRET);
    const u = await q1('SELECT * FROM users WHERE id=? AND active=1', id); if (!u) throw 0;
    req.user = u; next();
  } catch { res.status(401).json({ error: 'Sesi berakhir, silakan masuk kembali' }); }
}
/* kewenangan: admin (semua hak), pengurus (+ pemantauan kelengkapan profil), alumni (anggota biasa) */
const KEWENANGAN = ['admin', 'pengurus', 'alumni'];
const roles = (...r) => (req, res, next) => (r.includes(req.user.role) ? next() : res.status(403).json({ error: 'Anda tidak memiliki izin untuk tindakan ini' }));
const ADMIN = roles('admin');
/* verifikator pendaftaran: admin (semua angkatan) atau anggota yang ditunjuk admin untuk satu angkatan */
const VERIF = (req, res, next) => (req.user.role === 'admin' || req.user.verif_angkatan ? next() : res.status(403).json({ error: 'Anda bukan verifikator pendaftaran' }));
const inScope = (req, u) => { if (req.user.role !== 'admin' && u.angkatan !== req.user.verif_angkatan) throw new HttpError(403, 'Pendaftar ini bukan dari angkatan yang Anda verifikasi'); };
const fails = new Map();
const api = express.Router();
const ip = (req) => req.ip;

function startSession(req, res, u) {
  const token = jwt.sign({ id: u.id }, SECRET, { expiresIn: '12h' });
  res.append('Set-Cookie', `rk_token=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200${req.secure ? '; Secure' : ''}`);
  return run('UPDATE users SET last_login=? WHERE id=?', nowStr(), u.id).catch(() => {}); // terakhir login (untuk admin)
}
const throttle = (key, max, ms) => { const f = fails.get(key); return !!(f && f.n >= max && Date.now() - f.t < ms); };
const strike = (key, ms) => { const f = fails.get(key); fails.set(key, { n: (f && Date.now() - f.t < ms ? f.n : 0) + 1, t: f && Date.now() - f.t < ms ? f.t : Date.now() }); };

api.use(require('./google')({ secret: SECRET, startSession }));
api.get('/ref', (req, res) => { res.set('Cache-Control', 'public, max-age=60'); res.json(REF); });
api.get('/auth/config', async (req, res) => res.json({ google: !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET), registration: (await getSettings()).open_registration === '1' }));

api.post('/auth/login', async (req, res) => {
  const login = str(req.body.username, 120).toLowerCase(); const key = ip(req) + '|' + login;
  if (throttle(key, 5, 15 * 60e3)) return res.status(429).json({ error: 'Terlalu banyak percobaan gagal. Coba lagi dalam 15 menit.' });
  // masuk dengan username atau email
  const u = await q1('SELECT * FROM users WHERE (username=? OR lower(email)=?) ORDER BY active DESC LIMIT 1', login, login);
  if (!u || !bcrypt.compareSync(String(req.body.password || ''), u.password_hash)) {
    strike(key, 15 * 60e3); await audit({ username: login }, 'LOGIN_GAGAL', 'user', login, null, ip(req));
    return res.status(401).json({ error: 'Username / email atau kata sandi salah' });
  }
  if (u.approval === 'Menunggu') return res.status(403).json({ error: 'Pendaftaran Anda masih menunggu persetujuan administrator.' });
  if (u.approval === 'Ditolak') return res.status(403).json({ error: 'Pendaftaran Anda tidak disetujui. Hubungi administrator.' });
  if (!u.active) return res.status(403).json({ error: 'Akun Anda dinonaktifkan. Hubungi administrator.' });
  fails.delete(key); await startSession(req, res, u);
  await audit(u, 'LOGIN', 'user', u.username, null, ip(req));
  res.json({ user: publicUser(u) });
});
api.post('/auth/logout', auth, async (req, res) => {
  await audit(req.user, 'LOGOUT', 'user', req.user.username, null, ip(req));
  res.append('Set-Cookie', 'rk_token=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'); res.json({ ok: true });
});

/* ---------- akun: pembuatan (dipakai pendaftaran mandiri, tambah oleh admin, dan impor) ---------- */
const usernameFrom = (name) => String(name).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/\s+/).filter(Boolean).slice(0, 3).join('').replace(/[^a-z0-9]/g, '');
const thisYear = () => +todayStr().slice(0, 4);
const REF = require('./ref');
async function angkatanOf(v) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > REF.ANGKATAN.length) throw bad('Pilih Angkatan dari daftar');
  return n;
}
/* Nomor Anggota diberikan admin (bebas, unik) */
async function memberNoOf(v, selfId = 0) {
  const no = str(v, 20).toUpperCase(); if (!no) return null;
  if (!/^[A-Z0-9][A-Z0-9./-]{0,19}$/.test(no)) throw bad('Nomor Anggota hanya boleh huruf, angka, titik, garis miring, atau strip');
  if (await q1('SELECT 1 FROM users WHERE member_no=? AND id<>?', no, selfId)) throw new HttpError(409, 'Nomor Anggota sudah dipakai');
  return no;
}
async function emailOf(v, selfId = 0) {
  const e = str(v, 120).toLowerCase(); if (!e) return null;
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw bad('Format email tidak valid');
  if (await q1('SELECT 1 FROM users WHERE lower(email)=? AND id<>?', e, selfId)) throw new HttpError(409, 'Email sudah terdaftar');
  return e;
}
async function uniqueUsername(name) {
  let u = usernameFrom(name); if (u.length < 3) u = 'alumni' + crypto.randomInt(1000, 9999); const base = u; let n = 2;
  while (await q1('SELECT 1 FROM users WHERE username=?', u)) u = base + n++;
  return u;
}
/* Nomor Anggota (opsional) diisi admin. */
async function createUser({ name, angkatan, email, password, role = 'alumni', approval = 'Disetujui', must = true, member_no = null, hash: given = null }) {
  const username = await uniqueUsername(name); const active = approval === 'Disetujui' ? 1 : 0;
  // tanpa kata sandi → akun khusus login Google (hash acak, tidak dapat dipakai login sandi)
  const hash = given || bcrypt.hashSync(password || crypto.randomBytes(24).toString('hex'), 10);
  const id = (await run('INSERT INTO users(username,email,name,member_no,angkatan,password_hash,role,active,approval,must_change_password,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)', username, email, name, member_no, angkatan, hash, role, active, approval, must ? 1 : 0, nowStr())).lastInsertRowid;
  return { id, username, member_no };
}

api.post('/auth/register', async (req, res) => {
  const s = await getSettings(); if (s.open_registration !== '1') throw new HttpError(403, 'Pendaftaran mandiri sedang ditutup. Hubungi administrator.');
  const key = 'reg|' + ip(req); if (throttle(key, 5, 60 * 60e3)) throw new HttpError(429, 'Terlalu banyak pendaftaran dari alamat ini. Coba lagi nanti.');
  const b = req.body || {}; const name = need(b.name, 'Nama lengkap', 100); if (name.length < 3) throw bad('Nama lengkap terlalu pendek');
  const pw = String(b.password || ''); if (pw.length < 8) throw bad('Kata sandi minimal 8 karakter');
  const email = await emailOf(need(b.email, 'Email', 120)); const angkatan = await angkatanOf(b.angkatan);
  const mm = await master.findMaster(email); if (mm && !mm.user_id) throw new HttpError(409, 'Email ini terdaftar di data alumni. Gunakan "Cek email" untuk menerima tautan aktivasi.');
  strike(key, 60 * 60e3);
  const u = await tx(() => createUser({ name, angkatan, email, password: pw, approval: 'Menunggu', must: false }));
  await audit({ username: u.username }, 'DAFTAR', 'user', u.username, { angkatan, email }, ip(req));
  res.status(201).json({ ok: true, message: 'Pendaftaran diterima. Administrator akan memeriksa data Anda; Anda dapat masuk setelah disetujui.' });
});

/* ---------- cek email, aktivasi akun, atur ulang sandi (tautan lewat email) ---------- */
const appUrl = (req) => (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
async function issueToken(purpose, email, { master_id = null, user_id = null } = {}) {
  const raw = crypto.randomBytes(32).toString('hex'); const exp = new Date(Date.now() + 24 * 3600e3).toISOString();
  await run('INSERT INTO email_tokens(token_hash,purpose,master_id,user_id,email,expires_at,created_at) VALUES(?,?,?,?,?,?,?)', sha(raw), purpose, master_id, user_id, email, exp, nowStr());
  return raw;
}
async function useToken(raw, purpose) {
  const t = await q1('SELECT * FROM email_tokens WHERE token_hash=?', sha(String(raw || '')));
  if (!t || t.purpose !== purpose || t.used_at || t.expires_at < new Date().toISOString()) throw bad('Tautan tidak valid atau sudah kedaluwarsa. Minta tautan baru dari halaman masuk.');
  return t;
}
api.post('/auth/cek-email', async (req, res) => {
  const key = 'cek|' + ip(req); if (throttle(key, 10, 15 * 60e3)) throw new HttpError(429, 'Terlalu banyak permintaan. Coba lagi dalam 15 menit.'); strike(key, 15 * 60e3);
  const email = str(req.body.email, 120).toLowerCase(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw bad('Format email tidak valid');
  const u = await q1('SELECT * FROM users WHERE lower(email)=?', email);
  if (u) {
    if (u.approval === 'Menunggu') return res.json({ status: 'menunggu', message: 'Pendaftaran dengan email ini sedang menunggu verifikasi. Anda akan menerima email setelah disetujui.' });
    if (u.approval === 'Disetujui' && u.active) return res.json({ status: 'sudah_ada', message: 'Email ini sudah terdaftar. Silakan masuk dengan kata sandi Anda.' });
    return res.json({ status: 'kirim', message: 'Jika email ini terdaftar, tautan telah dikirim. Periksa kotak masuk (dan folder spam) Anda.' });
  }
  const m = await master.findMaster(email);
  if (m && !m.user_id) { const t = await issueToken('aktivasi', email, { master_id: m.id }); const [sub, html] = mail.tpl.aktivasi(m.name, `${appUrl(req)}/aktivasi?token=${t}`); await mail.send(email, sub, html); return res.json({ status: 'kirim', message: 'Jika email ini terdaftar, tautan telah dikirim. Periksa kotak masuk (dan folder spam) Anda.' }); }
  res.json({ status: 'daftar' });
});
api.post('/auth/lupa', async (req, res) => {
  const key = 'lupa|' + ip(req); if (throttle(key, 10, 15 * 60e3)) throw new HttpError(429, 'Terlalu banyak permintaan. Coba lagi dalam 15 menit.'); strike(key, 15 * 60e3);
  const email = str(req.body.email, 120).toLowerCase(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw bad('Format email tidak valid');
  const u = await q1('SELECT * FROM users WHERE lower(email)=?', email);
  if (u && u.approval === 'Disetujui' && u.active) { const t = await issueToken('reset', email, { user_id: u.id }); const [sub, html] = mail.tpl.reset(u.name, `${appUrl(req)}/aktivasi?token=${t}`); await mail.send(email, sub, html); }
  res.json({ status: 'kirim', message: 'Jika email ini terdaftar, tautan atur ulang kata sandi telah dikirim. Periksa kotak masuk (dan folder spam) Anda.' });
});
api.get('/auth/aktivasi', async (req, res) => {
  const raw = String(req.query.token || ''); const t = await q1('SELECT * FROM email_tokens WHERE token_hash=?', sha(raw));
  if (!t || t.used_at || t.expires_at < new Date().toISOString()) throw bad('Tautan tidak valid atau sudah kedaluwarsa. Minta tautan baru dari halaman masuk.');
  const name = t.purpose === 'aktivasi' ? (await q1('SELECT name FROM master_alumni WHERE id=?', t.master_id))?.name : (await q1('SELECT name FROM users WHERE id=?', t.user_id))?.name;
  res.json({ purpose: t.purpose, name: name || '', email: t.email });
});
api.post('/auth/aktivasi', async (req, res) => {
  const key = 'akt|' + ip(req); if (throttle(key, 10, 15 * 60e3)) throw new HttpError(429, 'Terlalu banyak percobaan. Coba lagi nanti.'); strike(key, 15 * 60e3);
  const pw = String(req.body.password || ''); if (pw.length < 8) throw bad('Kata sandi minimal 8 karakter');
  const raw = req.body.token; let t = await q1('SELECT * FROM email_tokens WHERE token_hash=?', sha(String(raw || ''))); if (!t) throw bad('Tautan tidak valid atau sudah kedaluwarsa. Minta tautan baru dari halaman masuk.');
  const user = await tx(async () => {
    t = await useToken(raw, t.purpose);
    if (t.purpose === 'reset') { await run('UPDATE users SET password_hash=?, must_change_password=0 WHERE id=?', bcrypt.hashSync(pw, 10), t.user_id); await run('UPDATE email_tokens SET used_at=? WHERE id=?', nowStr(), t.id); return q1('SELECT * FROM users WHERE id=?', t.user_id); }
    const m = await q1('SELECT * FROM master_alumni WHERE id=?', t.master_id); if (!m || m.user_id) throw bad('Data alumni ini sudah diaktifkan. Silakan masuk.');
    if (await q1('SELECT 1 FROM users WHERE lower(email)=?', t.email)) throw new HttpError(409, 'Email sudah terdaftar. Silakan masuk.');
    const u = await createUser({ name: m.name, angkatan: m.angkatan, email: t.email, password: pw, must: false });
    await run('INSERT INTO user_profiles(user_id,data,updated_at) VALUES(?,?,?)', u.id, m.data || '{}', nowStr());
    await run('UPDATE master_alumni SET user_id=? WHERE id=?', u.id, m.id); await run('UPDATE email_tokens SET used_at=? WHERE id=?', nowStr(), t.id);
    return q1('SELECT * FROM users WHERE id=?', u.id);
  });
  if (!user || !user.active) throw new HttpError(403, 'Akun tidak aktif. Hubungi administrator.');
  await startSession(req, res, user); await audit(user, t.purpose === 'reset' ? 'RESET_SANDI' : 'AKTIVASI', 'user', user.username, null, ip(req)); res.json({ user: publicUser(user) });
});

/* halaman publik (tanpa login): hanya data agregat/branding */
api.get('/public/landing', async (req, res) => {
  const s = await getSettings(); res.set('Cache-Control', 'public, max-age=60');
  const r = await q1("SELECT COUNT(*) n, COUNT(DISTINCT angkatan) a FROM users WHERE active=1 AND username<>'admin'");
  res.json({ org: { name: s.org_name, full: s.org_full, school: s.school_name, city: s.org_city }, stats: { anggota: r.n, angkatan: r.a }, registration: s.open_registration === '1' });
});

api.use(auth);
api.use(async (req, res, next) => { try { await require('./opsi').sync(); } catch (_) { /* pakai pilihan bawaan */ } next(); });
api.use(akses.penjaga); // menu terkunci sampai syarat profilnya terpenuhi

api.get('/auth/me', auth, async (req, res) => {
  const s = await getSettings(); const g = await completeness(req.user);
  res.json({ user: publicUser(req.user), photo: g.photo, settings: s, akses: akses.status(req.user, s, g), progress: { pct: g.pct, kosong: g.kosong, complete: g.complete, bagian: g.bagian.map((b) => ({ key: b.key, label: b.label, kosong: b.missing.length })) } });
});
api.post('/auth/password', async (req, res) => {
  const { current, next } = req.body;
  if (!bcrypt.compareSync(String(current || ''), req.user.password_hash)) throw bad('Kata sandi saat ini salah');
  if (String(next || '').length < 8) throw bad('Kata sandi baru minimal 8 karakter');
  if (next === current) throw bad('Kata sandi baru harus berbeda');
  await run('UPDATE users SET password_hash=?, must_change_password=0 WHERE id=?', bcrypt.hashSync(next, 10), req.user.id);
  await audit(req.user, 'GANTI_PASSWORD', 'user', req.user.username, null, ip(req)); res.json({ ok: true });
});

/* ubah email akun: wajib kata sandi; tautan atur ulang sandi yang terlanjur dikirim ke email lama dibatalkan */
api.post('/auth/email', async (req, res) => {
  const key = 'email|' + req.user.id; if (throttle(key, 5, 15 * 60e3)) throw new HttpError(429, 'Terlalu banyak percobaan gagal. Coba lagi dalam 15 menit.');
  if (!bcrypt.compareSync(String(req.body?.current || ''), req.user.password_hash)) { strike(key, 15 * 60e3); throw bad('Kata sandi saat ini salah'); }
  const email = await emailOf(need(req.body.email, 'Email', 120), req.user.id), lama = req.user.email || null;
  if (email === String(lama || '').toLowerCase()) throw bad('Email baru sama dengan email saat ini');
  await tx(async () => {
    await run('UPDATE users SET email=? WHERE id=?', email, req.user.id); await run("DELETE FROM email_tokens WHERE user_id=? AND purpose='reset' AND used_at IS NULL", req.user.id);
    await audit(req.user, 'UBAH_EMAIL', 'user', req.user.username, { lama, baru: email }, ip(req));
  });
  res.json({ ok: true, email });
});

api.use(require('./profile')());
api.use(require('./alumni')({ ADMIN }));
api.use(require('./berpulang')({ ADMIN }));
const opsi = require('./opsi')({ ADMIN });
api.use(opsi);
api.use(require('./logo')({ ADMIN }));
api.use(require('./journey')({ ADMIN, STAFF: roles('admin', 'pengurus') }));
api.use(require('./struktur')({ ADMIN }));
api.use(require('./beranda')({ ADMIN }));
api.use(require('./flyer').router());
api.use(require('./agenda')({ ADMIN, SECRET }));
api.use(require('./galeri')({ ADMIN }));
api.use(require('./kolaborasi')({ ADMIN }));

/* ---------- berkas unggahan (foto profil): wajib login ---------- */
app.get('/uploads/:file', auth, async (req, res) => {
  if (!/^([a-f0-9-]{36}\.(jpg|png|webp)|logo-[a-z0-9-]{1,120}\.webp)$/.test(req.params.file)) return res.status(404).end();
  if (!(await storage.send(res, req.params.file))) res.status(404).end();
});

/* ---------- pengaturan ---------- */
const SETTING_KEYS = ['org_name', 'org_full', 'school_name', 'org_city', 'report_footer', 'open_registration', 'akses_menu', 'alumni_total'];
api.get('/settings', async (req, res) => res.json(await getSettings()));
api.put('/settings', ADMIN, async (req, res) => {
  const b = req.body || {}; const changed = {};
  for (const k of SETTING_KEYS) {
    if (b[k] === undefined) continue; let v = b[k];
    if (k === 'open_registration') v = v === true || v === '1' || v === 1 ? '1' : '0';
    else if (k === 'akses_menu') { // hanya menu yang dikirim yang berubah
      if (!v || typeof v !== 'object' || Array.isArray(v)) throw bad('Syarat akses menu tidak valid'); for (const [m, x] of Object.entries(v)) if (!Object.hasOwn(akses.BAWAAN, m) || !akses.SYARAT.includes(x)) throw bad('Syarat akses menu tidak valid');
      v = JSON.stringify({ ...akses.syarat(await getSettings()), ...v }); }
    else if (k === 'alumni_total') { v = String(v).replace(/\D/g, '').slice(0, 7); }
    else { v = str(v, 150); if (!v) throw bad('Isian tidak boleh kosong'); }
    await setSetting(k, v); changed[k] = v;
  }
  await audit(req.user, 'UBAH', 'pengaturan', 'aplikasi', changed, ip(req)); res.json(await getSettings());
});

/* ---------- pengguna (admin) ---------- */
const USER_COLS = "u.id,u.username,u.email,u.name,u.role,u.active,u.approval,u.member_no,u.angkatan,u.dir_label,u.created_at,u.mode_override,COALESCE(u.last_login,(SELECT MAX(a.created_at) FROM audit_logs a WHERE a.action='LOGIN' AND a.username=u.username)) last_login,(SELECT photo FROM user_profiles WHERE user_id=u.id) photo,(SELECT data FROM user_profiles WHERE user_id=u.id) pdata";
api.get('/users', ADMIN, async (req, res) => {
  let w = "WHERE u.username<>'admin'"; const a = [];
  if (req.query.q) { const l = like(req.query.q); w += " AND (u.name LIKE ? ESCAPE '\\' OR u.username LIKE ? ESCAPE '\\' OR u.email LIKE ? ESCAPE '\\' OR u.member_no LIKE ? ESCAPE '\\')"; a.push(l, l, l, l); }
  if (/^\d{1,2}$/.test(req.query.angkatan || '')) { w += ' AND u.angkatan=?'; a.push(Number(req.query.angkatan)); }
  if (req.query.approval) { w += ' AND u.approval=?'; a.push(req.query.approval); }
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20)); const p = Math.max(1, parseInt(req.query.page, 10) || 1);
  const total = (await q1(`SELECT COUNT(*) c FROM users u ${w}`, ...a)).c;
  const rows = await q(`SELECT ${USER_COLS} FROM users u ${w} ORDER BY (u.approval='Menunggu') DESC, u.angkatan, u.name LIMIT ${limit} OFFSET ${(p - 1) * limit}`, ...a);
  const pending = (await q1("SELECT COUNT(*) c FROM users WHERE approval='Menunggu'")).c;
  for (const r of rows) { r.mode = modeOf(r.mode_override, r.pdata); r.profil_terisi = !!(r.pdata && r.pdata.length > 40); delete r.pdata; }
  res.json({ rows, total, page: p, pages: Math.max(1, Math.ceil(total / limit)), limit, pending });
});
api.post('/users', ADMIN, async (req, res) => {
  const b = req.body || {}; const name = need(b.name, 'Nama', 100); const angkatan = await angkatanOf(b.angkatan); const email = await emailOf(b.email); const member_no = await memberNoOf(b.member_no);
  const role = b.role ? oneOf(b.role, KEWENANGAN, 'Kewenangan') : 'alumni'; const pw = String(b.password || '');
  if (!pw && !email) throw bad('Isi kata sandi awal, atau isi email agar alumni dapat masuk dengan Google');
  if (pw && pw.length < 8) throw bad('Kata sandi minimal 8 karakter');
  const u = await tx(() => createUser({ name, angkatan, email, password: pw, role, member_no }));
  await audit(req.user, 'BUAT', 'pengguna', u.username, { role, angkatan, email, member_no: u.member_no }, ip(req)); res.status(201).json(u);
});
/* impor massal (daftar alumni yang sudah ada): kata sandi awal sama untuk semua, wajib diganti saat login pertama */
api.post('/users/import', ADMIN, async (req, res) => {
  const rows = Array.isArray(req.body?.rows) ? req.body.rows : []; const pw = String(req.body?.password || '');
  if (!rows.length) throw bad('Tidak ada baris untuk diimpor'); if (rows.length > 500) throw bad('Maksimal 500 baris per impor');
  if (pw.length < 8) throw bad('Kata sandi awal minimal 8 karakter');
  const created = [], skipped = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i] || {};
    try {
      await tx(async () => { const u = await createUser({ name: need(r.name, 'Nama', 100), angkatan: await angkatanOf(r.angkatan), email: await emailOf(r.email), password: pw, member_no: await memberNoOf(r.member_no) }); created.push({ baris: i + 1, name: r.name, member_no: u.member_no, username: u.username }); });
    } catch (e) { skipped.push({ baris: i + 1, name: str(r.name, 100), alasan: e.message }); }
  }
  await audit(req.user, 'IMPOR', 'pengguna', 'massal', { dibuat: created.length, dilewati: skipped.length }, ip(req)); res.status(201).json({ created: created.length, skipped, rows: created });
});
/* hapus akun: tidak boleh akun sendiri atau admin terakhir; foto dan profil ikut dihapus, data master dilepas agar bisa diaktifkan ulang */
api.delete('/users/:id', ADMIN, async (req, res) => {
  const u = await q1('SELECT * FROM users WHERE id=?', req.params.id); if (!u) throw new HttpError(404, 'Pengguna tidak ditemukan');
  if (u.id === req.user.id) throw bad('Anda tidak dapat menghapus akun sendiri');
  if (u.role === 'admin' && (await q1("SELECT COUNT(*) n FROM users WHERE role='admin' AND active=1 AND id<>?", u.id)).n === 0) throw bad('Tidak dapat menghapus admin terakhir');
  const p = await q1('SELECT photo, photo2 FROM user_profiles WHERE user_id=?', u.id);
  await tx(async () => {
    await run('DELETE FROM user_profiles WHERE user_id=?', u.id); await run('DELETE FROM email_tokens WHERE user_id=?', u.id);
    await run('UPDATE master_alumni SET user_id=NULL WHERE user_id=?', u.id); await run('DELETE FROM users WHERE id=?', u.id);
  });
  for (const f of [p?.photo, p?.photo2]) if (f) await storage.remove(f);
  await audit(req.user, 'HAPUS', 'pengguna', u.username, { name: u.name, email: u.email }, ip(req)); res.json({ ok: true });
});
api.put('/users/:id', ADMIN, async (req, res) => {
  const u = await q1('SELECT * FROM users WHERE id=?', req.params.id); if (!u) throw new HttpError(404, 'Pengguna tidak ditemukan');
  const b = req.body || {}; const role = oneOf(b.role ?? u.role, KEWENANGAN, 'Kewenangan'); const active = b.active === undefined ? u.active : (b.active ? 1 : 0); const email = b.email === undefined ? u.email : await emailOf(b.email, u.id);
  if (u.id === req.user.id && (role !== 'admin' || !active)) throw bad('Anda tidak dapat menurunkan kewenangan atau menonaktifkan akun sendiri');
  const angkatan = b.angkatan === undefined ? u.angkatan : await angkatanOf(b.angkatan);
  const member_no = b.member_no === undefined ? u.member_no : await memberNoOf(b.member_no, u.id);
  let label = u.dir_label; if (b.dir_label !== undefined) { label = str(b.dir_label, 12) || null; if (label && !['Pengurus', 'Alumni', 'Almarhum'].includes(label)) throw bad('Label harus Pengurus, Alumni, atau Almarhum'); }
  let mo = u.mode_override || null; if (b.mode !== undefined) { mo = str(b.mode, 10) || null; if (mo && !['shadow', 'show'].includes(mo)) throw bad('Mode harus Shadow atau Show'); }
  await run('UPDATE users SET name=?, role=?, active=?, email=?, angkatan=?, member_no=?, dir_label=?, mode_override=? WHERE id=?', need(b.name ?? u.name, 'Nama', 100), role, active, email, angkatan, member_no, label, mo, u.id);
  if (b.password) { if (String(b.password).length < 8) throw bad('Kata sandi minimal 8 karakter'); await run('UPDATE users SET password_hash=?, must_change_password=1 WHERE id=?', bcrypt.hashSync(b.password, 10), u.id); }
  await audit(req.user, 'UBAH', 'pengguna', u.username, { role, active, email, angkatan, member_no, reset_password: !!b.password }, ip(req)); res.json({ id: u.id });
});
/* daftar pendaftar menunggu (verifikator hanya melihat angkatannya) */
api.get('/verifikasi', VERIF, async (req, res) => {
  const adm = req.user.role === 'admin';
  const rows = await q(`SELECT id,name,email,angkatan,created_at FROM users WHERE approval='Menunggu'${adm ? '' : ' AND angkatan=?'} ORDER BY created_at`, ...(adm ? [] : [req.user.verif_angkatan]));
  res.json({ rows, angkatan: adm ? null : req.user.verif_angkatan });
});
/* penunjukan verifikator oleh admin: 1 anggota = 1 angkatan */
api.get('/verifikator', ADMIN, async (req, res) => res.json({ rows: await q("SELECT id,name,username,email,member_no,angkatan,verif_angkatan FROM users WHERE verif_angkatan IS NOT NULL ORDER BY verif_angkatan, name") }));
api.put('/verifikator/:id', ADMIN, async (req, res) => {
  const u = await q1("SELECT * FROM users WHERE id=? AND username<>'admin'", req.params.id); if (!u) throw new HttpError(404, 'Anggota tidak ditemukan');
  if (u.approval !== 'Disetujui' || !u.active) throw bad('Hanya alumni aktif yang sudah disetujui yang dapat menjadi verifikator');
  const a = await angkatanOf(req.body?.angkatan); await run('UPDATE users SET verif_angkatan=? WHERE id=?', a, u.id);
  await audit(req.user, 'UBAH', 'verifikator', u.username, { angkatan: a }, ip(req)); res.json({ id: u.id, verif_angkatan: a });
});
api.delete('/verifikator/:id', ADMIN, async (req, res) => {
  const u = await q1('SELECT * FROM users WHERE id=?', req.params.id); if (!u) throw new HttpError(404, 'Anggota tidak ditemukan');
  await run('UPDATE users SET verif_angkatan=NULL WHERE id=?', u.id); await audit(req.user, 'HAPUS', 'verifikator', u.username, null, ip(req)); res.json({ ok: true });
});
/* persetujuan pendaftaran mandiri */
api.post('/users/:id/approve', VERIF, async (req, res) => {
  const u = await q1('SELECT * FROM users WHERE id=?', req.params.id); if (!u) throw new HttpError(404, 'Pengguna tidak ditemukan'); inScope(req, u);
  if (u.approval === 'Disetujui') throw bad('Pendaftaran ini sudah disetujui');
  await run("UPDATE users SET approval='Disetujui', active=1 WHERE id=?", u.id);
  await audit(req.user, 'SETUJUI', 'pengguna', u.username, null, ip(req));
  if (u.email) { const [sub, html] = mail.tpl.setuju(u.name, appUrl(req) + '/login'); await mail.send(u.email, sub, html); }
  res.json({ id: u.id, member_no: u.member_no });
});
api.post('/users/:id/reject', VERIF, async (req, res) => {
  const u = await q1('SELECT * FROM users WHERE id=?', req.params.id); if (!u) throw new HttpError(404, 'Pengguna tidak ditemukan'); inScope(req, u);
  if (u.approval !== 'Menunggu') throw bad('Hanya pendaftaran yang menunggu yang dapat ditolak');
  await run("UPDATE users SET approval='Ditolak', active=0 WHERE id=?", u.id);
  await audit(req.user, 'TOLAK', 'pengguna', u.username, null, ip(req));
  if (u.email) { const [sub, html] = mail.tpl.tolak(u.name); await mail.send(u.email, sub, html); }
  res.json({ id: u.id });
});

api.use('/master', master.router({ ADMIN, audit, ip, createUser, bcrypt }));
api.get('/audit', ADMIN, async (req, res) => {
  let w = 'WHERE 1=1'; const a = [];
  if (req.query.q) { const l = like(req.query.q); w += " AND (username LIKE ? ESCAPE '\\' OR entity_id LIKE ? ESCAPE '\\' OR detail LIKE ? ESCAPE '\\')"; a.push(l, l, l); }
  if (req.query.entity) { w += ' AND entity=?'; a.push(req.query.entity); }
  if (req.query.action) { w += ' AND action=?'; a.push(req.query.action); }
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20)); const p = Math.max(1, parseInt(req.query.page, 10) || 1);
  const total = (await q1(`SELECT COUNT(*) c FROM audit_logs ${w}`, ...a)).c;
  res.json({ rows: await q(`SELECT * FROM audit_logs ${w} ORDER BY id DESC LIMIT ${limit} OFFSET ${(p - 1) * limit}`, ...a), total, page: p, pages: Math.max(1, Math.ceil(total / limit)), limit,
    entities: (await q('SELECT DISTINCT entity FROM audit_logs WHERE entity IS NOT NULL ORDER BY 1')).map((r) => r.entity), actions: (await q('SELECT DISTINCT action FROM audit_logs ORDER BY 1')).map((r) => r.action) });
});

if (process.env.PURGE_DEMO === '1') onInit(() => require('./seed-demo').removeDemo().catch((e) => console.error('Hapus demo gagal:', e.message)));
if (process.env.SEED_DEMO === '1') onInit(() => require('./seed-demo').seedDemo().catch((e) => console.error('Seed demo gagal:', e.message)));
onInit(() => run('DELETE FROM idempotency WHERE created_at < ?', addDays(todayStr(), -7)));

app.get(['/login', '/aktivasi'], (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'index.html')));
app.use('/api', api);
app.use('/api', (req, res) => res.status(404).json({ error: 'Endpoint tidak ditemukan' }));
app.use(express.static(path.join(__dirname, '..', 'public'), { extensions: ['html'], maxAge: 0 }));
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Format data tidak valid' });
  if (/constraint|duplicate key/i.test(err.message || '')) { console.error(err); return res.status(409).json({ error: 'Operasi ditolak karena data duplikat atau melanggar aturan integritas' }); }
  console.error(err); res.status(500).json({ error: 'Terjadi kesalahan pada server' });
});

if (require.main === module) {
  const port = process.env.PORT || 3000;
  app.listen(port, () => console.log(`Rangkulan Ikasbangsa berjalan di http://localhost:${port}`));
}
module.exports = app;
