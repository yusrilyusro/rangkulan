'use strict';
process.env.TZ = 'Asia/Jakarta';
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { AsyncLocalStorage } = require('async_hooks');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

/* ---------- koneksi Postgres ----------
   Produksi : DATABASE_URL (Neon / Vercel Postgres) lewat driver "pg".
   Lokal/uji: PGlite (Postgres sungguhan di dalam proses, tersimpan di DATA_DIR/pgdata). */
const PROD = !!process.env.DATABASE_URL;
let base, pglite = null;
if (PROD) {
  const pg = require('pg');
  pg.types.setTypeParser(20, Number); pg.types.setTypeParser(1700, Number);
  base = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: Number(process.env.PG_POOL_MAX || 5),
    ssl: /sslmode=disable|localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL) ? false : { rejectUnauthorized: false } });
} else {
  const { PGlite } = require('@electric-sql/pglite');
  pglite = new PGlite(process.env.PGLITE_DIR === 'memory' ? undefined : (process.env.PGLITE_DIR || path.join(DATA_DIR, 'pgdata')), { parsers: { 20: Number, 1700: Number } });
  base = pglite;
}
const als = new AsyncLocalStorage();
let chain = Promise.resolve(); // PGlite: satu koneksi → transaksi diserialkan

/* terjemahan dialek ringan: ? → $n, LIKE → ILIKE, INSERT OR IGNORE */
function translate(sql) {
  let out = '', n = 0, inq = false;
  for (const ch of sql) { if (ch === "'") inq = !inq; out += !inq && ch === '?' ? '$' + ++n : ch; }
  out = out.replace(/\bLIKE\b/g, 'ILIKE');
  if (/^\s*INSERT OR IGNORE/i.test(out)) out = out.replace(/INSERT OR IGNORE/i, 'INSERT') + ' ON CONFLICT DO NOTHING';
  return out;
}
const NOID = new Set(['counters', 'settings', 'idempotency', 'user_profiles', 'files', 'rumpun_kustom', 'rumpun_peta', 'sektor_kustom', 'sektor_peta', 'pengumuman_penulis', 'perayaan', 'agenda_penulis', 'agenda_rsvp', 'agenda_transport', 'agenda_pic', 'agenda_presensi', 'berpulang_doa', 'galeri_hadir']);
async function exec(sql, a = []) {
  const st = als.getStore();
  let t = translate(sql);
  const ins = /^\s*INSERT\s+INTO\s+(\w+)/i.exec(t);
  if (ins && !/\bRETURNING\b/i.test(t) && !NOID.has(ins[1].toLowerCase())) t += ' RETURNING id';
  const args = a.map((v) => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v));
  if (st) return st.client.query(t, args);
  if (pglite) await chain;
  return base.query(t, args);
}
/* cache hasil baca per instance. Tiap penulisan mengosongkannya SESUDAH tersimpan (dalam transaksi: sesudah COMMIT), lalu menaikkan
   nomor versi di database; instance lain memeriksa nomor itu paling sering tiap 3 detik, jadi data basi paling lama ±3 detik. */
const CACHE = new Map();
const CQ_TTL = Number(process.env.CACHE_TTL_MS) || 120000; // egress: pemuatan seluruh profil mahal
const CEK_VERSI = 3000; let versi = -1, cekPada = 0, cekP = null;
/* tabel yang isinya tidak pernah di-cache: penulisannya (mis. setiap login) tidak perlu mengosongkan cache */
const TAK_DICACHE = /^\s*(INSERT (OR IGNORE )?INTO|UPDATE|DELETE FROM)\s+(audit_logs|email_tokens|idempotency|files|counters)\b|^\s*UPDATE users SET last_login=\? WHERE/i;
const mengubah = (sql) => !/^\s*SELECT\b/i.test(sql) && !TAK_DICACHE.test(sql);
async function kosongkan() {
  CACHE.clear();
  try {
    const v = (await exec("INSERT INTO counters(name,val) VALUES('versi_data',1) ON CONFLICT(name) DO UPDATE SET val=counters.val+1 RETURNING val")).rows[0].val;
    if (v !== versi + 1) CACHE.clear(); // instance lain juga menulis
    versi = Math.max(versi, v);
  } catch (e) { console.error('Versi cache gagal dinaikkan:', e.message); } // data sudah tersimpan: jangan gagalkan permintaannya
}
const segarkan = () => {
  if (Date.now() - cekPada < CEK_VERSI) return cekP;
  cekPada = Date.now();
  return (cekP = exec("SELECT val FROM counters WHERE name='versi_data'").then((r) => { const v = r.rows[0]?.val ?? 0; if (v > versi) { CACHE.clear(); versi = v; } })
    .catch((e) => { cekPada = 0; throw e; }));
};
/* permintaan bersamaan untuk kunci yang sama berbagi satu pemuatan */
async function cached(key, ttl, fn) {
  if (als.getStore()) return fn(); // di dalam transaksi: baca langsung, jangan simpan data yang belum di-COMMIT
  await segarkan();
  const c = CACHE.get(key); if (c && Date.now() - c.t < ttl) return c.v;
  const e = { v: fn(), t: Date.now() }; CACHE.set(key, e);
  try { return await e.v; } catch (err) { if (CACHE.get(key) === e) CACHE.delete(key); throw err; }
}
async function tulis(sql, a) {
  const st = als.getStore(), ubah = mengubah(sql);
  if (st) { st.ubah ||= ubah; return exec(sql, a); }
  const r = await exec(sql, a); if (ubah) await kosongkan(); return r;
}
const q = async (sql, ...a) => (await tulis(sql, a)).rows;
const q1 = async (sql, ...a) => (await tulis(sql, a)).rows[0];
const cq = async (sql, ...a) => [...(await cached(sql + JSON.stringify(a), CQ_TTL, () => q(sql, ...a)))];
const run = async (sql, ...a) => { const r = await tulis(sql, a); return { changes: r.affectedRows ?? r.rowCount ?? 0, lastInsertRowid: r.rows?.[0]?.id }; };

/* transaksi: semua penulisan diserialkan lewat advisory lock */
async function tx(fn) {
  if (als.getStore()) return fn(); // sudah di dalam transaksi
  let release = () => {}, client, prev;
  if (pglite) { prev = chain; chain = new Promise((r) => { release = r; }); await prev; client = pglite; }
  else client = await base.connect();
  const st = { client, ubah: false }; let r;
  try {
    await client.query('BEGIN'); await client.query('SELECT pg_advisory_xact_lock(7315)');
    r = await als.run(st, fn); await client.query('COMMIT');
  } catch (e) { try { await client.query('ROLLBACK'); } catch (_) {} throw e; }
  finally { if (pglite) release(); else client.release(); }
  if (st.ubah) await kosongkan();
  return r;
}

const ddl = (s) => s.replace(/\bid INTEGER PRIMARY KEY/g, 'id SERIAL PRIMARY KEY');
const SCHEMA = ddl(`
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT,
  password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'alumni',
  active INTEGER NOT NULL DEFAULT 1, must_change_password INTEGER NOT NULL DEFAULT 0,
  member_no TEXT, angkatan INTEGER, dir_label TEXT,
  approval TEXT NOT NULL DEFAULT 'Disetujui',
  created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS counters(name TEXT PRIMARY KEY, val INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS rumpun_kustom(nama TEXT PRIMARY KEY, ikon TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS rumpun_peta(jurusan TEXT PRIMARY KEY, rumpun TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sektor_kustom(nama TEXT PRIMARY KEY, ikon TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sektor_peta(instansi TEXT PRIMARY KEY, sektor TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS pengumuman(id SERIAL PRIMARY KEY, judul TEXT NOT NULL, isi TEXT NOT NULL DEFAULT '', sematkan INTEGER NOT NULL DEFAULT 0, author_id INTEGER, author_name TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS pengumuman_penulis(user_id INTEGER PRIMARY KEY);
CREATE TABLE IF NOT EXISTS kegiatan(id SERIAL PRIMARY KEY, judul TEXT NOT NULL, tanggal TEXT NOT NULL, jam TEXT NOT NULL DEFAULT '', tempat TEXT NOT NULL DEFAULT '', keterangan TEXT NOT NULL DEFAULT '');
ALTER TABLE kegiatan ADD COLUMN IF NOT EXISTS jenis TEXT NOT NULL DEFAULT 'reuni';
CREATE TABLE IF NOT EXISTS agenda(id SERIAL PRIMARY KEY, judul TEXT NOT NULL, tanggal TEXT NOT NULL, jam TEXT NOT NULL DEFAULT '', jam_selesai TEXT NOT NULL DEFAULT '', tempat TEXT NOT NULL DEFAULT '', tautan TEXT NOT NULL DEFAULT '', deskripsi TEXT NOT NULL DEFAULT '', angkatan INTEGER, kuota INTEGER, author_id INTEGER, author_name TEXT, created_at TEXT NOT NULL);
ALTER TABLE agenda ADD COLUMN IF NOT EXISTS jenis TEXT NOT NULL DEFAULT 'reuni';
ALTER TABLE agenda ADD COLUMN IF NOT EXISTS foto TEXT;
ALTER TABLE pengumuman ADD COLUMN IF NOT EXISTS foto TEXT;
CREATE TABLE IF NOT EXISTS agenda_transport(agenda_id INTEGER NOT NULL, user_id INTEGER NOT NULL, moda TEXT NOT NULL, kendaraan TEXT, tumpangan INTEGER, kapasitas INTEGER, updated_at TEXT NOT NULL, PRIMARY KEY(agenda_id,user_id));
ALTER TABLE agenda_transport ADD COLUMN IF NOT EXISTS teman_id INTEGER;
ALTER TABLE agenda_transport ADD COLUMN IF NOT EXISTS teman_lain TEXT;
ALTER TABLE agenda_transport ADD COLUMN IF NOT EXISTS kota_kode TEXT;
ALTER TABLE agenda_transport ADD COLUMN IF NOT EXISTS kota_nama TEXT;
ALTER TABLE agenda_transport ADD COLUMN IF NOT EXISTS kec_kode TEXT;
ALTER TABLE agenda_transport ADD COLUMN IF NOT EXISTS kec_nama TEXT;
ALTER TABLE agenda_transport ADD COLUMN IF NOT EXISTS titik_kumpul TEXT;
CREATE TABLE IF NOT EXISTS agenda_pic(agenda_id INTEGER NOT NULL, user_id INTEGER NOT NULL, PRIMARY KEY(agenda_id,user_id));
CREATE TABLE IF NOT EXISTS agenda_presensi(agenda_id INTEGER NOT NULL, user_id INTEGER NOT NULL, scan_at TEXT NOT NULL, PRIMARY KEY(agenda_id,user_id));
CREATE TABLE IF NOT EXISTS agenda_penulis(user_id INTEGER PRIMARY KEY);
CREATE TABLE IF NOT EXISTS berpulang(id SERIAL PRIMARY KEY, user_id INTEGER UNIQUE, nama TEXT NOT NULL, angkatan INTEGER, tanggal TEXT NOT NULL, photo TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS berpulang_doa(berpulang_id INTEGER NOT NULL, user_id INTEGER NOT NULL, PRIMARY KEY(berpulang_id,user_id));
CREATE TABLE IF NOT EXISTS agenda_rsvp(agenda_id INTEGER NOT NULL, user_id INTEGER NOT NULL, status TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY(agenda_id,user_id));
CREATE TABLE IF NOT EXISTS perayaan(user_id INTEGER NOT NULL, tahun INTEGER NOT NULL, dari_id INTEGER NOT NULL, PRIMARY KEY(user_id,tahun,dari_id));
CREATE TABLE IF NOT EXISTS files(name TEXT PRIMARY KEY, mime TEXT NOT NULL, b64 TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS user_profiles(
  user_id INTEGER PRIMARY KEY REFERENCES users(id), data TEXT NOT NULL DEFAULT '{}', photo TEXT, photo2 TEXT, updated_at TEXT NOT NULL);
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS photo2 TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS verif_angkatan INTEGER;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS mode_override TEXT;
CREATE TABLE IF NOT EXISTS org_members(
  id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL, name TEXT NOT NULL, member_no TEXT,
  period TEXT NOT NULL, position TEXT NOT NULL, division TEXT, sort_no INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Aktif' CHECK(status IN ('Aktif','Nonaktif')),
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS audit_logs(
  id INTEGER PRIMARY KEY, user_id INTEGER, username TEXT, action TEXT NOT NULL,
  entity TEXT, entity_id TEXT, detail TEXT, ip TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS idempotency(key TEXT PRIMARY KEY, status INTEGER, body TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS master_alumni(
  id INTEGER PRIMARY KEY, email TEXT, email2 TEXT, name TEXT NOT NULL, angkatan INTEGER, data TEXT NOT NULL DEFAULT '{}', user_id INTEGER, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS email_tokens(
  id INTEGER PRIMARY KEY, token_hash TEXT UNIQUE NOT NULL, purpose TEXT NOT NULL, master_id INTEGER, user_id INTEGER, email TEXT NOT NULL, expires_at TEXT NOT NULL, used_at TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS opsi_tambahan(id INTEGER PRIMARY KEY, kunci TEXT NOT NULL, nilai TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE(kunci,nilai));
CREATE INDEX IF NOT EXISTS ix_master_email ON master_alumni(lower(email));
CREATE INDEX IF NOT EXISTS ix_master_email2 ON master_alumni(lower(email2));
CREATE UNIQUE INDEX IF NOT EXISTS ux_users_email ON users(lower(email)) WHERE email IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS ux_users_member_no ON users(member_no) WHERE member_no IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_users_angkatan ON users(angkatan);
CREATE INDEX IF NOT EXISTS ix_org_period ON org_members(period);
CREATE TABLE IF NOT EXISTS angkatan_pj(id SERIAL PRIMARY KEY, angkatan INTEGER NOT NULL, user_id INTEGER NOT NULL, jabatan TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE(angkatan,user_id,jabatan));
CREATE INDEX IF NOT EXISTS ix_angkatan_pj ON angkatan_pj(angkatan);
CREATE TABLE IF NOT EXISTS galeri(id SERIAL PRIMARY KEY, nama_aktivitas TEXT NOT NULL, tanggal TEXT NOT NULL, prov_kode TEXT NOT NULL DEFAULT '', prov_nama TEXT NOT NULL DEFAULT '', kab_kode TEXT NOT NULL DEFAULT '', kab_nama TEXT NOT NULL DEFAULT '', tempat TEXT NOT NULL, file TEXT NOT NULL, thumb TEXT NOT NULL, dibuat_oleh INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'Menunggu', alasan_tolak TEXT NOT NULL DEFAULT '', diverifikasi_oleh INTEGER, diverifikasi_pada TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS galeri_hadir(galeri_id INTEGER NOT NULL, user_id INTEGER NOT NULL, PRIMARY KEY(galeri_id,user_id));
CREATE TABLE IF NOT EXISTS kolab_posts(id SERIAL PRIMARY KEY, jenis TEXT NOT NULL, judul TEXT NOT NULL, deskripsi TEXT NOT NULL, organisasi TEXT NOT NULL DEFAULT '', lokasi TEXT NOT NULL DEFAULT '', kategori TEXT NOT NULL DEFAULT '', batas_waktu TEXT, tautan TEXT NOT NULL DEFAULT '', kontak TEXT NOT NULL DEFAULT '', kuota INTEGER, target_dana BIGINT, info_dana TEXT NOT NULL DEFAULT '', foto TEXT, dibuat_oleh INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'Terbuka', moderasi TEXT NOT NULL DEFAULT 'Disetujui', alasan_tolak TEXT NOT NULL DEFAULT '', disembunyikan INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_kolab_posts ON kolab_posts(jenis, status);
CREATE TABLE IF NOT EXISTS kolab_minat(id SERIAL PRIMARY KEY, post_id INTEGER NOT NULL, user_id INTEGER NOT NULL, pesan TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'Menunggu', created_at TEXT NOT NULL, UNIQUE(post_id,user_id));
CREATE TABLE IF NOT EXISTS kolab_komentar(id SERIAL PRIMARY KEY, post_id INTEGER NOT NULL, user_id INTEGER NOT NULL, isi TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_kolab_komentar ON kolab_komentar(post_id);
CREATE TABLE IF NOT EXISTS kolab_laporan(id SERIAL PRIMARY KEY, post_id INTEGER NOT NULL, komentar_id INTEGER, pelapor_id INTEGER NOT NULL, alasan TEXT NOT NULL, selesai INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_galeri_status ON galeri(status, tanggal);
CREATE INDEX IF NOT EXISTS ix_audit_date ON audit_logs(created_at);
`);
const inits = [];
const onInit = (fn) => inits.push(fn);
let readyP;
/* skema dijalankan sekali per versi (sidik isi skema dicatat di counters), bukan tiap cold start: ALTER TABLE mengunci tabel dan pernah deadlock dengan pembaca */
const GUARD = `DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='users_kewenangan_check' AND conrelid='users'::regclass) THEN
    ALTER TABLE users ADD CONSTRAINT users_kewenangan_check CHECK (role IN ('admin','pengurus','alumni'));
  END IF;
EXCEPTION WHEN duplicate_object THEN NULL; END $$`;
const PERNYATAAN = SCHEMA.split(';').map((x) => x.trim()).filter(Boolean);
const SKEMA_ID = 'skema:' + crypto.createHash('sha256').update(SCHEMA + GUARD).digest('hex').slice(0, 16);
async function skemaTerpasang() {
  try { return (await base.query('SELECT 1 FROM counters WHERE name=$1', [SKEMA_ID])).rows.length > 0; }
  catch (e) { if (e.code === '42P01') return false; throw e; } // database baru: tabel counters belum ada
}
const ready = () => readyP || (readyP = (async () => {
  if (!pglite && !(await skemaTerpasang())) { // hanya pada start pertama setelah skema berubah
    const c = await base.connect();
    /* satu transaksi per pernyataan: DDL tidak pernah memegang kunci dua tabel sekaligus, jadi tidak bisa deadlock dengan pembaca.
       Kunci tingkat transaksi (aman untuk pooler Supabase mode transaksi) mencegah dua instance menjalankan DDL bersamaan. */
    try {
      for (const st of [...PERNYATAAN, GUARD, `INSERT INTO counters(name,val) VALUES('${SKEMA_ID}',1) ON CONFLICT DO NOTHING`]) await c.query(`BEGIN; SET LOCAL lock_timeout = '15s'; SELECT pg_advisory_xact_lock(7317); ${st}; COMMIT`);
    } catch (e) { try { await c.query('ROLLBACK'); } catch (_) {} throw e; } finally { c.release(); }
  }
  if (pglite) for (const st of [...PERNYATAAN, GUARD]) await base.query(st);
  for (const f of inits) await f();
})().catch((e) => { readyP = null; throw e; })); // gagal → coba lagi pada permintaan berikutnya (mis. dua instance start bersamaan)

/* ---------- time helpers (Asia/Jakarta) ---------- */
const fmtParts = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
  .formatToParts(d).reduce((a, x) => (a[x.type] = x.value, a), {});
const nowStr = () => { const p = fmtParts(new Date()); return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`; };
const todayStr = () => nowStr().slice(0, 10);
const addDays = (ymd, n) => { const d = new Date(ymd + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

/* nomor berurutan per periode: nextCode('IKB', 2015) → IKB-2015-0001 */
async function nextCode(prefix, period = '') {
  const name = prefix + period;
  const v = (await q1('INSERT INTO counters(name,val) VALUES(?,1) ON CONFLICT(name) DO UPDATE SET val=counters.val+1 RETURNING val', name)).val;
  return `${prefix}-${period ? period + '-' : ''}${String(v).padStart(4, '0')}`;
}

/* ---------- settings ---------- */
const DEFAULT_SETTINGS = {
  org_name: 'Ikasbangsa', org_full: 'Ikatan Keluarga Alumni SMA Kebangsaan', school_name: 'SMA Kebangsaan', org_city: 'Lampung, Indonesia',
  report_footer: 'Ikatan Alumni SMA Kebangsaan (Ikasbangsa)',
  open_registration: '1',        // 1 = alumni boleh mendaftar sendiri (menunggu persetujuan admin)
  alumni_total: '',              // jumlah alumni keseluruhan (diisi admin)
  akses_menu: '',                // JSON syarat tiap menu (lihat akses.js); kosong = bawaan
};
async function getSettings() {
  const rows = await cached('settings', 10000, () => q('SELECT key,value FROM settings'));
  const s = { ...DEFAULT_SETTINGS };
  for (const r of rows) s[r.key] = r.value;
  return s;
}
async function setSetting(k, v) { await run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', k, String(v)); }

/* ---------- audit ---------- */
async function audit(user, action, entity, entityId, detail, ip) {
  await run('INSERT INTO audit_logs(user_id,username,action,entity,entity_id,detail,ip,created_at) VALUES(?,?,?,?,?,?,?,?)',
    user?.id ?? null, user?.username ?? null, action, entity ?? null, entityId != null ? String(entityId) : null,
    detail == null ? null : (typeof detail === 'string' ? detail : JSON.stringify(detail)), ip ?? null, nowStr());
}

/* ---------- seed: satu akun admin awal ---------- */
async function seed() {
  if ((await q1('SELECT COUNT(*) c FROM users')).c) return;
  const pw = process.env.ADMIN_PASSWORD || 'admin123';
  await run('INSERT OR IGNORE INTO users(username,name,password_hash,role,must_change_password,created_at) VALUES(?,?,?,?,?,?)',
    'admin', 'Administrator', bcrypt.hashSync(pw, 10), 'admin', process.env.ADMIN_PASSWORD ? 0 : 1, nowStr());
  console.log('Akun admin awal dibuat: admin /', process.env.ADMIN_PASSWORD ? '(dari ADMIN_PASSWORD)' : 'admin123 (wajib diganti saat login pertama)');
}
onInit(seed);

module.exports = { ready, onInit, q, cq, cached, q1, run, tx, nextCode, nowStr, todayStr, addDays, getSettings, setSetting, audit, DATA_DIR, UPLOAD_DIR };
