'use strict';
/* Data master alumni (dari Excel): dipakai untuk mencocokkan email saat pendaftaran dan mengisi profil awal. */
const fs = require('fs'); const path = require('path');
const express = require('express'); const multer = require('multer'); const ExcelJS = { Workbook: function () { return new (require('exceljs').Workbook)(); } };
const { q, q1, run, tx, nowStr } = require('./db');
const { HttpError, like } = require('./util');
const REF = require('./ref'); const { rapikan } = require('./nama'); const { OPT } = require('./profile');

let NAMES;
const wilayah = () => (NAMES ||= JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'wilayah.json'), 'utf8')));
const norm = (s) => String(s || '').trim().toLowerCase();
const findByName = (name, len, parent) => { const n = norm(name); if (!n) return null; const r = wilayah().find(([k, v]) => k.length === len && norm(v) === n && (!parent || k.startsWith(parent + '.') || k.startsWith(parent))); return r ? { kode: r[0], nama: r[1] } : null; };

const txt = (v) => { if (v && typeof v === 'object') { if (v instanceof Date) return v; v = v.text ?? v.result ?? (v.richText ? v.richText.map((t) => t.text).join('') : ''); } return typeof v === 'string' ? v.trim() : v == null ? '' : v; };
const pick = (v, list) => { const s = String(txt(v)); return list.find((x) => x.toLowerCase() === s.toLowerCase()) || ''; };
function dateOf(v) {
  v = txt(v); if (!v) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  const m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(String(v)); if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) : '';
}
function wa(v) { const d = String(txt(v)).replace(/\D/g, ''); if (!d) return ''; const n = d.startsWith('0') ? '62' + d.slice(1) : d; return /^628\d{7,12}$/.test(n) ? '+' + n : ''; }
const handle = (v, host) => String(txt(v)).replace(new RegExp(`^https?://(www\\.)?${host}/@?`, 'i'), '').replace(/^@/, '').replace(/\/.*$/, '').trim();

const ymOf = (v) => { v = txt(v); if (v instanceof Date) return v.toISOString().slice(0, 7); const m = /^(\d{1,2})\/(\d{4})$/.exec(String(v)); return m ? `${m[2]}-${m[1].padStart(2, '0')}` : /^\d{4}-\d{2}$/.test(String(v)) ? String(v) : ''; };
const many = (v, list) => [...new Set(String(txt(v)).split(/[,;]/).map((x) => pick(x.trim(), list)).filter(Boolean))];
const yn = (v) => { const s = String(txt(v)).toLowerCase(); return s === 'ya' ? 'ya' : s === 'tidak' ? 'tidak' : ''; };
function education(r) {
  const kategori = pick(r['PENDIDIKAN|Kategori (Ikatan Dinas/Perguruan Tinggi)'], REF.KATEGORI), inst = String(txt(r['PENDIDIKAN|Institusi'])); if (!kategori && !inst) return [];
  const daftar = kategori === 'Ikatan Dinas' ? REF.IKATAN_DINAS : REF.PTN; const hit = pick(inst, daftar);
  const institusi = hit || (inst ? REF.LAINNYA : ''), lain = !hit && inst ? inst.slice(0, 120) : '';
  return [{ kategori, jenjang: pick(r['PENDIDIKAN|Jenjang'], REF.JENJANG), institusi, institusi_lain: lain, universitas: lain || institusi, fakultas: '', jurusan: String(txt(r['PENDIDIKAN|Jurusan/Program Studi'])).slice(0, 100), mulai: ymOf(r['PENDIDIKAN|Mulai (MM/YYYY)']), selesai: ymOf(r['PENDIDIKAN|Selesai (MM/YYYY)']), saat_ini: false }];
}
function jobs(r) {
  const o = { kategori: pick(r['PEKERJAAN|Kategori Pekerjaan'], OPT.kategori_kerja), jabatan: String(txt(r['PEKERJAAN|Jabatan'])).slice(0, 100), perusahaan: String(txt(r['PEKERJAAN|Perusahaan/Instansi'])).slice(0, 150), tipe: pick(r['PEKERJAAN|Tipe Pekerjaan'], OPT.tipe_kerja), mulai: '', selesai: '', masih: false, prov: null, kab: null };
  return o.kategori || o.jabatan || o.perusahaan ? [o] : [];
}
function orgs(r, sec) { const ada = yn(r[sec + '|Aktif? (Ya/Tidak)'] ?? r[sec + '|Pernah Aktif? (Ya/Tidak)'] ?? r[sec + '|Aktif di Organisasi Lain? (Ya/Tidak)']); const nama = String(txt(r[sec + '|Nama Organisasi'])).slice(0, 150); return { ada: ada || (nama ? 'ya' : ''), list: ada === 'tidak' || !nama ? [] : [{ nama, posisi: String(txt(r[sec + '|Posisi'])).slice(0, 100), mulai: ymOf(r[sec + '|Mulai (MM/YYYY)']), selesai: ymOf(r[sec + '|Selesai (MM/YYYY)']), masih: false }] }; }

/* baris Excel (sudah dipetakan per judul kolom) -> { email, email2, name, angkatan, data } */
function toMaster(r) {
  const name = String(txt(r['Nama Lengkap (tanpa gelar)'])).replace(/\s+/g, ' ').trim(); if (!name) return null;
  const email = norm(txt(r.Email)), email2 = norm(txt(r['Email Lain']));
  const ok = (e) => (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) ? e : null);
  const a = txt(r.Angkatan); const ang = Number.isInteger(+a) && +a >= 1 && +a <= REF.ANGKATAN.length ? +a : REF.ANGKATAN.indexOf(String(a)) + 1 || REF.ANGKATAN.findIndex((x) => String(x).endsWith(String(a))) + 1 || null;
  const prov = findByName(txt(r['Domisili: Provinsi']), 2), kab = prov ? findByName(txt(r['Domisili: Kota/Kabupaten']), 5, prov.kode) : null;
  const identity = { gelar_depan: String(txt(r['Gelar Depan'])), gelar_belakang: String(txt(r['Gelar Belakang'])), nama_panggilan: String(txt(r['Nama Panggilan'])), jenis_kelamin: pick(r['Jenis Kelamin'], OPT.jenis_kelamin), agama: pick(r.Agama, OPT.agama), tempat_lahir: String(txt(r['Tempat Lahir'])), tanggal_lahir: dateOf(r['Tanggal Lahir (DD/MM/YYYY)']), whatsapp: wa(r['Nomor WhatsApp']), jurusan_sma: pick(r['Jurusan di SMA'], OPT.jurusan_sma), status_kawin: pick(r['Status Perkawinan'], OPT.status_kawin) };
  const data = { identity, social: { email: ok(email) || '', instagram: handle(r.Instagram, 'instagram\\.com'), linkedin: /^https?:\/\//.test(String(txt(r.LinkedIn))) ? String(txt(r.LinkedIn)) : '', tiktok: handle(r.TikTok, 'tiktok\\.com') } };
  const sma = orgs(r, 'ORGANISASI SMA KEBANGSAAN'), lain = orgs(r, 'ORGANISASI LAIN');
  Object.assign(data, { education: education(r), jobs: jobs(r), orgs_sma_ada: sma.ada, orgs_sma: sma.list, orgs_ada: lain.ada, orgs: lain.list, interests: { hobi: many(r['MINAT|Hobi (pisahkan dengan koma)'], OPT.hobi), hobi_lain: String(txt(r['MINAT|Hobi Lainnya'])).slice(0, 100), minat: many(r['MINAT|Minat (pisahkan dengan koma)'], OPT.minat), minat_lain: String(txt(r['MINAT|Minat Lainnya'])).slice(0, 100), karir_impian: String(txt(r['MINAT|Karir Impian'])).slice(0, 100), motivasi: String(txt(r['MINAT|Kalimat Motivasi'])).slice(0, 200) } });
  if (prov) data.address = { ktp: null, domisili_list: [{ prov, kab, kec: null, kel: null, kode_pos: '', alamat: String(txt(r['Domisili: Alamat Lengkap'])).slice(0, 300), mulai: '', selesai: '', saat_ini: true }] };
  return { email: ok(email), email2: ok(email2), name, angkatan: ang, data };
}

const findMaster = (email) => q1('SELECT * FROM master_alumni WHERE (lower(email)=? OR lower(email2)=?) ORDER BY (user_id IS NULL) DESC, id LIMIT 1', email, email);

/* filter daftar master: pencarian nama/email, angkatan, status akun (belum|sudah) */
function whereMaster(o) {
  let w = 'WHERE 1=1'; const a = [];
  if (o.q) { const l = like(String(o.q).slice(0, 100)); w += " AND (m.name LIKE ? ESCAPE '\\' OR m.email LIKE ? ESCAPE '\\' OR m.email2 LIKE ? ESCAPE '\\')"; a.push(l, l, l); }
  if (/^\d{1,2}$/.test(String(o.angkatan || ''))) { w += ' AND m.angkatan=?'; a.push(Number(o.angkatan)); }
  if (o.status === 'belum') w += ' AND m.user_id IS NULL'; else if (o.status === 'sudah') w += ' AND m.user_id IS NOT NULL';
  return [w, a];
}

function router({ ADMIN, audit, ip, createUser, bcrypt }) {
  const r = express.Router(); const up = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 1 } });
  r.get('/', ADMIN, async (req, res) => { const c = await q1('SELECT COUNT(*) total, COUNT(user_id) terklaim, COUNT(email) beremail FROM master_alumni'); res.json({ total: c.total, terklaim: c.terklaim, beremail: c.beremail }); });
  r.post('/rapikan-nama', ADMIN, async (req, res) => {
    const apply = req.body && req.body.apply === true, list = [];
    for (const tbl of ['users', 'master_alumni']) for (const x of await q(`SELECT id, name FROM ${tbl}`)) { const baru = rapikan(x.name); if (baru !== x.name) list.push({ tbl, id: x.id, lama: x.name, baru }); }
    if (apply && list.length) { await tx(async () => { for (const c of list) await run(`UPDATE ${c.tbl} SET name=? WHERE id=?`, c.baru, c.id); }); await audit(req.user, 'RAPIKAN_NAMA', 'master_alumni', String(list.length), {}, ip(req)); }
    res.json({ diubah: list.length, diterapkan: apply, daftar: list.slice(0, 300) });
  });
  r.get('/daftar', ADMIN, async (req, res) => {
    const [w, a] = whereMaster(req.query); const limit = 20, p = Math.max(1, parseInt(req.query.page, 10) || 1);
    const total = Number((await q1(`SELECT COUNT(*) c FROM master_alumni m ${w}`, ...a)).c);
    const rows = await q(`SELECT m.id, m.name, m.email, m.angkatan, m.user_id FROM master_alumni m ${w} ORDER BY m.angkatan, m.name LIMIT ${limit} OFFSET ${(p - 1) * limit}`, ...a);
    res.json({ rows, total, page: p, pages: Math.max(1, Math.ceil(total / limit)) });
  });
  /* buat akun pengguna dari data master yang belum punya akun: sandi awal sama, wajib diganti saat masuk pertama */
  r.post('/buat-akun', ADMIN, async (req, res) => {
    /* tanpa_sandi: akun hanya untuk tampil di direktori; tidak dapat login sandi, alumni masuk lewat Google (email sama) atau tautan atur sandi lewat email */
    const tanpa = req.body.tanpa_sandi === true; const pw = String(req.body.password || ''); if (!tanpa && pw.length < 8) throw new HttpError(400, 'Sandi awal minimal 8 karakter');
    const hash = tanpa ? null : bcrypt.hashSync(pw, 10); let dibuat = 0, tertaut = 0;
    await tx(async () => {
      /* seluruh master belum berakun, atau hanya yang dipilih: ids (dicentang) atau filter (hasil pencarian) */
      let sel = 'SELECT * FROM master_alumni WHERE user_id IS NULL', args = [];
      if (Array.isArray(req.body.ids)) { const ids = [...new Set(req.body.ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))]; if (!ids.length || ids.length > 1000) throw new HttpError(400, 'Pilih 1 sampai 1000 alumni'); sel += ` AND id IN (${ids.map(() => '?').join(',')})`; args = ids; }
      else if (req.body.filter && typeof req.body.filter === 'object') { const [w, a] = whereMaster({ ...req.body.filter, status: 'belum' }); sel = `SELECT m.* FROM master_alumni m ${w}`; args = a; }
      for (const m of await q(sel + ' ORDER BY id', ...args)) {
        const ada = m.email ? await q1('SELECT id FROM users WHERE lower(email)=?', m.email) : null;
        if (ada) { await run('UPDATE master_alumni SET user_id=? WHERE id=?', ada.id, m.id); tertaut++; continue; }
        const u = await createUser({ name: m.name, angkatan: m.angkatan, email: m.email, hash, must: !tanpa });
        await run('INSERT INTO user_profiles(user_id,data,updated_at) VALUES(?,?,?)', u.id, m.data || '{}', nowStr());
        await run('UPDATE master_alumni SET user_id=? WHERE id=?', u.id, m.id); dibuat++;
      }
    });
    await audit(req.user, 'BUAT_AKUN_MASSAL', 'master_alumni', String(dibuat), { tertaut, tanpa_sandi: tanpa || undefined }, ip(req)); res.json({ dibuat, tertaut });
  });
  r.post('/import', ADMIN, up.single('file'), async (req, res) => {
    if (!req.file) throw new HttpError(400, 'Pilih berkas Excel (.xlsx) terlebih dahulu');
    const wb = new ExcelJS.Workbook(); try { await wb.xlsx.load(req.file.buffer); } catch (_) { throw new HttpError(400, 'Berkas bukan Excel (.xlsx) yang valid'); }
    const ws = wb.getWorksheet('Data Alumni') || wb.worksheets.find((w) => w.name !== 'Petunjuk' && w.name !== 'Referensi'); if (!ws) throw new HttpError(400, 'Lembar "Data Alumni" tidak ditemukan');
    const heads = []; const sec1 = ws.getRow(1); ws.getRow(2).eachCell({ includeEmpty: false }, (c, i) => { const h = String(txt(c.value)).trim(); if (!h) return; heads.push([i, `${String(txt(sec1.getCell(i).value)).trim()}|${h}`]); if (!heads.some((x) => x[1] === h)) heads.push([i, h]); });
    if (!heads.some((h) => h[1] === 'Nama Lengkap (tanpa gelar)')) throw new HttpError(400, 'Kolom "Nama Lengkap (tanpa gelar)" tidak ditemukan pada baris judul (baris 2)');
    const rows = []; const seen = new Set(); let skip = 0;
    for (let i = 3; i <= ws.rowCount; i++) {
      const row = ws.getRow(i); const o = {}; for (const [c, h] of heads) o[h] = row.getCell(c).value;
      const m = toMaster(o); if (!m) { skip++; continue; }
      const key = m.email || m.email2; if (key && seen.has(key)) { skip++; continue; } if (key) seen.add(key); rows.push(m);
    }
    if (rows.length > 3000) throw new HttpError(400, 'Maksimal 3000 baris per impor');
    const tambah = req.body.mode === 'tambah'; let baru = 0; // tambah: data master yang ada dipertahankan, hanya baris baru yang ditambahkan
    await tx(async () => {
      if (!tambah) await run('DELETE FROM master_alumni WHERE user_id IS NULL');
      for (const m of rows) { if (tambah && ((m.email2 && await q1('SELECT 1 FROM master_alumni WHERE lower(email)=? OR lower(email2)=?', m.email2, m.email2)) || (!m.email && !m.email2 && await q1('SELECT 1 FROM master_alumni WHERE lower(name)=? AND COALESCE(angkatan,0)=?', m.name.toLowerCase(), m.angkatan || 0)) || (m.email && await q1('SELECT 1 FROM master_alumni WHERE lower(email)=? OR lower(email2)=?', m.email, m.email)))) { skip++; continue; } if (!tambah && m.email && await q1('SELECT 1 FROM master_alumni WHERE lower(email)=?', m.email)) { skip++; continue; } baru++; await run('INSERT INTO master_alumni(email,email2,name,angkatan,data,created_at) VALUES(?,?,?,?,?,?)', m.email, m.email2, m.name, m.angkatan, JSON.stringify(m.data), nowStr()); }
    });
    await audit(req.user, tambah ? 'TAMBAH_IMPOR' : 'IMPOR', 'master_alumni', String(baru), { dilewati: skip, mode: tambah ? 'tambah' : 'ganti' }, ip(req));
    const c = await q1('SELECT COUNT(*) total, COUNT(email) beremail FROM master_alumni'); res.json({ total: c.total, beremail: c.beremail, dilewati: skip, ditambah: baru });
  });
  return r;
}
module.exports = { router, findMaster };
