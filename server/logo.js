'use strict';
/* Pengaturan admin: logo kampus/instansi (diunggah satu per satu, dikompres) dan penggabungan (merge) nama yang mirip.
   Logo disimpan di tabel `files` sebagai logo-<slug>.webp dan disajikan di /logos/<slug>.png (lihat index.js), jatuh ke berkas bawaan bila tidak ada. */
const fs = require('fs');
const path = require('path');
const express = require('express');
const multer = require('multer');
const { q, run, tx, audit, nowStr } = require('./db');
const { HttpError } = require('./util');
const { normData } = require('./profile');
const storage = require('./storage');
const IMG = require('./images');
const { sendDoc } = require('./export');
const REF = require('./ref');

const norm = (x) => String(x || '').replace(/\s+/g, ' ').trim();
const lc = (x) => norm(x).toLowerCase();
const slug = (n) => String(n || '').toLowerCase().replace(/\([^)]*\)/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const fname = (s) => `logo-${s}.webp`;
const JENIS = { kampus: 'Kampus', instansi: 'Perusahaan/Instansi', jurusan: 'Jurusan', org_sma: 'Organisasi SMA' };
const MAXLEN = { kampus: 120, instansi: 150, jurusan: 100, org_sma: 150 };
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: IMG.MAX_BYTES, files: 1 } });
const jenisOf = (v, allow) => { if (!allow.includes(v)) throw new HttpError(400, 'Jenis tidak dikenal'); return v; };

/* nama efektif kampus pada data mentah (sama dengan turunan `universitas` di profile.js) */
/* isi nama kampus pada satu entri pendidikan: dari daftar bila ada, selain itu "Lainnya" + ketikan */
function setKampus(e, nama) {
  const daftar = e.kategori === 'Ikatan Dinas' ? REF.IKATAN_DINAS : REF.PTN; const ada = daftar.find((x) => lc(x) === lc(nama));
  if (ada) { e.institusi = ada; e.institusi_lain = ''; } else { e.institusi = REF.LAINNYA; e.institusi_lain = nama; }
  e.universitas = ada || nama;
}
const kampusRaw = (e) => norm(e.institusi_lain || (e.institusi && e.institusi !== REF.LAINNYA ? e.institusi : ''));
function names(jenis, data) {
  const d = normData(data);
  if (jenis === 'kampus') return (d.education || []).map((e) => norm(e.universitas || kampusRaw(e)));
  if (jenis === 'jurusan') return (d.education || []).map((e) => norm(e.jurusan));
  if (jenis === 'org_sma') return d.orgs_sma.map((o) => norm(o?.nama));
  return (d.jobs || []).map((j) => norm(j.perusahaan));
}
async function tally(jenis) {
  const m = new Map();
  for (const r of await q('SELECT data FROM user_profiles')) for (const nm of new Set(names(jenis, r.data).filter(Boolean))) { const k = nm.toLowerCase(); const o = m.get(k) || { nama: nm, n: 0 }; o.n++; m.set(k, o); }
  return [...m.values()].sort((a, b) => b.n - a.n || a.nama.localeCompare(b.nama, 'id'));
}

/* kunci kemiripan: singkatan dibakukan, tanda baca dan spasi dibuang */
const simKey = (n) => lc(n).replace(/\([^)]*\)/g, '').replace(/\buniversitas\b/g, 'univ').replace(/\bpoliteknik\b/g, 'poltek').replace(/\binstitut\b/g, 'inst').replace(/\bpt\.?\s|\bcv\.?\s/g, '').replace(/[^a-z0-9]+/g, '');
function lev(a, b) {
  const p = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { let prev = p[0]; p[0] = i; for (let j = 1; j <= b.length; j++) { const t = p[j]; p[j] = Math.min(p[j] + 1, p[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = t; } }
  return p[b.length];
}
function groups(items) {
  const keys = items.map((x) => simKey(x.nama)), par = items.map((_, i) => i);
  const find = (i) => (par[i] === i ? i : (par[i] = find(par[i])));
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const a = keys[i], b = keys[j]; if (!a || !b || Math.abs(a.length - b.length) > 3) continue;
    if (a === b || (Math.min(a.length, b.length) >= 6 && 1 - lev(a, b) / Math.max(a.length, b.length) >= 0.88)) par[find(j)] = find(i);
  }
  const g = new Map(); items.forEach((x, i) => { const k = find(i); (g.get(k) || g.set(k, []).get(k)).push(x); });
  return [...g.values()].filter((l) => l.length > 1).map((l) => l.sort((a, b) => b.n - a.n));
}

/* {slug: versi} logo unggahan, untuk Dashboard */
const uploaded = async () => new Map((await q("SELECT name, length(b64) AS l FROM files WHERE name LIKE 'logo-%'")).map((x) => [x.name.slice(5, -5), x.l]));

/* pengguna duplikat: email sama, nomor anggota sama, atau nama mirip */
const namaKey = (n) => lc(n).replace(/\b(dr|drs|ir|prof|hj?|s|m|st|se|sh|kom|ked|pd|ak|mm|msi|mt|mh)\b\.?/g, ' ').replace(/[^a-z ]+/g, ' ').split(' ').filter(Boolean).sort().join('');
async function penggunaDuplikat() {
  const us = await q("SELECT u.id,u.username,u.name,u.email,u.member_no,u.angkatan,u.role,u.active,u.approval,u.created_at,COALESCE(u.last_login,(SELECT MAX(a.created_at) FROM audit_logs a WHERE a.action='LOGIN' AND a.username=u.username)) last_login,(SELECT LENGTH(p.data) FROM user_profiles p WHERE p.user_id=u.id) plen FROM users u WHERE u.username<>'admin' ORDER BY u.id");
  const par = us.map((_, i) => i), why = us.map(() => new Set()); const find = (i) => (par[i] === i ? i : (par[i] = find(par[i])));
  const join = (i, j, w) => { par[find(j)] = find(i); why[i].add(w); why[j].add(w); };
  const keys = us.map((u) => namaKey(u.name)), by = (f) => { const m = new Map(); us.forEach((u, i) => { const v = f(u); if (v) (m.get(v) || m.set(v, []).get(v)).push(i); }); return [...m.values()]; };
  by((u) => lc(u.email)).forEach((l) => l.slice(1).forEach((j) => join(l[0], j, 'Email sama')));
  by((u) => lc(u.member_no)).forEach((l) => l.slice(1).forEach((j) => join(l[0], j, 'Nomor anggota sama')));
  for (let i = 0; i < us.length; i++) for (let j = i + 1; j < us.length; j++) { const a = keys[i], b = keys[j]; if (a.length < 5 || b.length < 5 || Math.abs(a.length - b.length) > 3) continue; if (a === b || 1 - lev(a, b) / Math.max(a.length, b.length) >= 0.88) join(i, j, 'Nama mirip'); }
  const g = new Map(); us.forEach((u, i) => { const k = find(i); (g.get(k) || g.set(k, []).get(k)).push(i); });
  return [...g.values()].filter((l) => l.length > 1).map((l) => ({ alasan: [...new Set(l.flatMap((i) => [...why[i]]))], akun: l.map((i) => { const u = us[i]; return { id: u.id, username: u.username, name: u.name, email: u.email, member_no: u.member_no, angkatan: u.angkatan, role: u.role, active: u.active, approval: u.approval, created_at: u.created_at, last_login: u.last_login, profil_terisi: Number(u.plen || 0) > 40 }; }) }));
}

module.exports = function logoRouter({ ADMIN }) {
  const r = express.Router();

  /* ekspor: nama kampus dan nama perusahaan/instansi beserta jumlah alumni, terbanyak lebih dulu */
  r.get('/kampus-instansi/export', ADMIN, async (req, res) => {
    const [k, i] = [await tally('kampus'), await tally('instansi')]; const col = [{ key: 'no', label: 'No', type: 'num' }, { key: 'nama', label: 'Nama', type: 'text' }, { key: 'n', label: 'Jumlah alumni', type: 'num' }];
    const rows = (l) => l.map((x, j) => ({ no: j + 1, nama: x.nama, n: x.n }));
    await sendDoc(res, { title: 'Kampus dan Perusahaan/Instansi Alumni', summary: [{ label: 'Jumlah kampus', value: k.length, type: 'num' }, { label: 'Jumlah perusahaan/instansi', value: i.length, type: 'num' }],
      sections: [{ title: 'Kampus', columns: col, rows: rows(k) }, { title: 'Perusahaan / Instansi', columns: col, rows: rows(i) }] }, req.query.format || 'xlsx', 'kampus-instansi');
  });
  r.get('/logo-admin', ADMIN, async (req, res) => {
    const jenis = jenisOf(req.query.jenis, ['kampus', 'instansi']);
    const up = await uploaded();
    const bawaan = (s) => { try { return fs.existsSync(path.join(__dirname, '..', 'public', 'logos', s + '.png')); } catch (_) { return false; } };
    res.json({ rows: (await tally(jenis)).map((o) => { const s = slug(o.nama); return { ...o, slug: s, v: up.get(s) || 0, logo: !s ? '' : up.has(s) ? 'unggah' : bawaan(s) ? 'bawaan' : '' }; }) });
  });
  /* unduh semua logo (unggahan admin + bawaan) dalam satu ZIP, dikelompokkan menurut kampus/instansi */
  r.get('/logo-zip', ADMIN, async (req, res) => {
    const JSZip = require('jszip'), zip = new JSZip(), dir = path.join(__dirname, '..', 'public', 'logos'), pakai = new Set(), nama = new Set();
    const up = new Map((await q("SELECT name, b64 FROM files WHERE name LIKE 'logo-%'")).map((x) => [x.name.slice(5).replace(/\.[a-z]+$/, ''), x]));
    const safe = (n) => String(n).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100) || 'tanpa-nama';
    const add = (folder, base, s) => {
      let buf, ext; if (up.has(s)) { buf = Buffer.from(up.get(s).b64, 'base64'); ext = up.get(s).name.split('.').pop(); } else { const f = path.join(dir, s + '.png'); if (!fs.existsSync(f)) return ''; buf = fs.readFileSync(f); ext = 'png'; }
      let n = `${folder}/${safe(base)}.${ext}`, i = 2; while (nama.has(n.toLowerCase())) n = `${folder}/${safe(base)} (${i++}).${ext}`; nama.add(n.toLowerCase()); zip.file(n, buf); pakai.add(s); return up.has(s) ? 'unggahan' : 'bawaan';
    };
    const mau = ['kampus', 'instansi'].includes(req.query.jenis) ? [req.query.jenis] : ['kampus', 'instansi'];
    const nm = {}; for (const j of ['kampus', 'instansi']) nm[j] = await tally(j); const milik = (j) => new Set(nm[j].map((o) => slug(o.nama)).filter(Boolean));
    const csv = (v) => `"${String(v).replace(/"/g, '""')}"`;
    for (const j of mau) { const baris = [['nama', 'alumni', 'logo'].join(',')]; for (const o of nm[j]) { const s = slug(o.nama); const st = s ? add(j, o.nama, s) : ''; baris.push([csv(o.nama), o.n ?? '', st || 'belum ada'].join(',')); } zip.file(`daftar-${j}.csv`, '\ufeff' + baris.join('\n')); }
    /* logo bawaan (semuanya kampus/sekolah dinas) yang belum terpakai; logo unggahan milik instansi tidak ikut ke ZIP kampus */
    const bawaan = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.png')).map((f) => f.slice(0, -4)).filter((x) => x !== 'default-instansi') : [];
    if (mau.includes('kampus')) { const ins = milik('instansi'); for (const s of bawaan) if (!pakai.has(s) && !(mau.length === 1 && ins.has(s) && !milik('kampus').has(s))) add(mau.length === 1 ? 'kampus' : 'lainnya', s, s); }
    /* logo unggahan yang namanya tidak cocok dengan data saat ini (mis. nama berubah) ikut ZIP kampus selama bukan milik instansi */
    if (mau.length === 1 && mau[0] === 'kampus') { const ins = milik('instansi'), kmp = milik('kampus'); for (const s of up.keys()) if (!pakai.has(s) && !(ins.has(s) && !kmp.has(s))) add('kampus', s, s); }
    if (mau.length === 2) for (const s of up.keys()) if (!pakai.has(s)) add('lainnya', s, s);
    res.set({ 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="logo-${mau.length === 1 ? mau[0] : 'kampus-instansi'}.zip"` });
    res.send(await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
  });
  /* daftar foto profil dan foto seremoni yang sudah diunggah alumni (untuk unduh ZIP di sisi peramban) */
  r.get('/foto-daftar', ADMIN, async (req, res) => {
    const rows = await q("SELECT u.name, u.member_no, u.angkatan, p.photo, p.photo2 FROM users u JOIN user_profiles p ON p.user_id=u.id WHERE u.username<>'admin' AND (COALESCE(p.photo,'')<>'' OR COALESCE(p.photo2,'')<>'') ORDER BY u.angkatan, u.name");
    res.json({ rows: rows.map((x) => ({ nama: x.name, no: x.member_no || '', angkatan: x.angkatan || 0, profil: x.photo || '', seremoni: x.photo2 || '' })) });
  });
  r.post('/logo', ADMIN, (req, res, next) => upload.single('file')(req, res, (e) => (e ? next(e.code === 'LIMIT_FILE_SIZE' ? new HttpError(400, 'Ukuran logo maksimal 3 MB') : e) : next())), async (req, res) => {
    const nama = norm(req.body.nama), s = slug(nama); if (!s) throw new HttpError(400, 'Nama tidak valid');
    if (!req.file) throw new HttpError(400, 'Pilih berkas logo');
    const ext = IMG.sniff(req.file.buffer); if (!['jpg', 'png', 'webp', 'gif'].includes(ext)) throw new HttpError(400, 'Berkas harus gambar JPG, PNG, WebP, atau GIF');
    const out = await IMG.compress(req.file.buffer, ext, 256);
    await storage.put(fname(s), out.buffer); await audit(req.user, 'UBAH', 'logo', nama, { ukuran: out.buffer.length }, req.ip);
    res.json({ ok: true, slug: s });
  });
  r.delete('/logo', ADMIN, async (req, res) => {
    const nama = norm(req.query.nama), s = slug(nama); if (!s) throw new HttpError(400, 'Nama tidak valid');
    await storage.remove(fname(s)); await audit(req.user, 'HAPUS', 'logo', nama, {}, req.ip); res.json({ ok: true });
  });


  /* rincian: jurusan yang diisi alumni pada sebuah kampus, atau bagian pada sebuah instansi */
  const subs = (jenis, induk, data) => {
    const d = normData(data), t = lc(induk);
    return jenis === 'kampus' ? (d.education || []).filter((e) => lc(e.universitas || kampusRaw(e)) === t).map((e) => norm(e.jurusan)) : (d.jobs || []).filter((j) => lc(j.perusahaan) === t).map((j) => norm(j.bagian));
  };
  r.get('/merge-rincian', ADMIN, async (req, res) => {
    const jenis = jenisOf(req.query.jenis, ['kampus', 'instansi']); const induk = norm(req.query.nama); if (!induk) throw new HttpError(400, 'Nama wajib diisi');
    const m = new Map(); let kosong = 0;
    for (const x of await q('SELECT data FROM user_profiles')) for (const v of subs(jenis, induk, x.data)) { if (!v) { kosong++; continue; } const k = v.toLowerCase(); const o = m.get(k) || { nama: v, n: 0 }; o.n++; m.set(k, o); }
    res.json({ rows: [...m.values()].sort((a, b) => b.n - a.n || a.nama.localeCompare(b.nama, 'id')), kosong });
  });
  r.post('/merge-sub', ADMIN, async (req, res) => {
    const jenis = jenisOf(req.body.jenis, ['kampus', 'instansi']); const induk = lc(req.body.induk), dari = lc(req.body.dari), ke = norm(req.body.ke);
    const max = jenis === 'kampus' ? 100 : 150; if (!induk || !dari) throw new HttpError(400, 'Data tidak lengkap'); if (!ke || ke.length > max) throw new HttpError(400, `Nama wajib diisi (maksimal ${max} karakter)`);
    let profil = 0, entri = 0;
    await tx(async () => {
      for (const row of await q('SELECT user_id, data FROM user_profiles')) {
        let d; try { d = JSON.parse(row.data || '{}'); } catch (_) { continue; } let ch = 0;
        if (jenis === 'kampus') for (const e of d.education || []) { if (lc(e.universitas || kampusRaw(e)) === induk && lc(e.jurusan) === dari && norm(e.jurusan) !== ke) { e.jurusan = ke; ch++; } }
        else for (const j of d.jobs || []) { if (lc(j.perusahaan) === induk && lc(j.bagian) === dari && norm(j.bagian) !== ke) { j.bagian = ke; ch++; } }
        if (ch) { await run('UPDATE user_profiles SET data=?, updated_at=? WHERE user_id=?', JSON.stringify(d), nowStr(), row.user_id); profil++; entri += ch; }
      }
      await audit(req.user, 'MERGE', jenis === 'kampus' ? 'jurusan' : 'bagian', ke, { induk: req.body.induk, dari: req.body.dari, profil, entri }, req.ip);
    });
    res.json({ ok: true, profil, entri });
  });

  /* hapus nama: nilainya dikosongkan di semua profil yang memakainya (entri pendidikan/pekerjaan tetap ada). jenis: kampus|jurusan|instansi|bagian; induk untuk bagian (wajib) dan jurusan pada kampus tertentu */
  r.post('/merge-hapus', ADMIN, async (req, res) => {
    const jenis = jenisOf(req.body.jenis, ['kampus', 'jurusan', 'instansi', 'bagian', 'org_sma']); const nama = lc(req.body.nama), induk = lc(req.body.induk);
    if (!nama) throw new HttpError(400, 'Nama wajib diisi'); if (jenis === 'bagian' && !induk) throw new HttpError(400, 'Instansi wajib diisi');
    let profil = 0, entri = 0;
    await tx(async () => {
      for (const row of await q('SELECT user_id, data FROM user_profiles')) {
        let d; try { d = JSON.parse(row.data || '{}'); } catch (_) { continue; } let ch = 0;
        for (const e of d.education || []) {
          if (jenis === 'kampus' && lc(e.universitas || kampusRaw(e)) === nama) { e.institusi = ''; e.institusi_lain = ''; e.universitas = ''; ch++; }
          else if (jenis === 'jurusan' && lc(e.jurusan) === nama && (!induk || lc(e.universitas || kampusRaw(e)) === induk)) { e.jurusan = ''; ch++; }
        }
        if (jenis === 'org_sma') for (const o of d.orgs_sma || []) if (lc(o?.nama) === nama) { o.nama = ''; ch++; }
        for (const j of d.jobs || []) {
          if (jenis === 'instansi' && lc(j.perusahaan) === nama) { j.perusahaan = ''; ch++; }
          else if (jenis === 'bagian' && lc(j.perusahaan) === induk && lc(j.bagian) === nama) { j.bagian = ''; ch++; }
        }
        if (ch) { await run('UPDATE user_profiles SET data=?, updated_at=? WHERE user_id=?', JSON.stringify(d), nowStr(), row.user_id); profil++; entri += ch; }
      }
      if (jenis === 'kampus' || jenis === 'instansi') await storage.remove(fname(slug(nama)));
      if (jenis === 'jurusan' && !induk) await run('DELETE FROM rumpun_peta WHERE jurusan=?', nama);
      if (jenis === 'instansi') await run('DELETE FROM sektor_peta WHERE instansi=?', nama);
      await audit(req.user, 'HAPUS', jenis, req.body.nama, { induk: req.body.induk || undefined, profil, entri }, req.ip);
    });
    res.json({ ok: true, profil, entri });
  });

  r.get('/merge-admin', ADMIN, async (req, res) => {
    if (req.query.jenis === 'pengguna') return res.json({ rows: [], saran: [], pengguna: await penggunaDuplikat() });
    const jenis = jenisOf(req.query.jenis, Object.keys(JENIS)); const rows = await tally(jenis);
    res.json({ rows, saran: groups(rows) });
  });
  r.post('/merge', ADMIN, async (req, res) => {
    const jenis = jenisOf(req.body.jenis, Object.keys(JENIS)); const tujuan = norm(req.body.tujuan);
    const sumber = [...new Set((Array.isArray(req.body.sumber) ? req.body.sumber : []).map(norm).filter(Boolean))];
    if (!tujuan || tujuan.length > MAXLEN[jenis]) throw new HttpError(400, `Nama tujuan wajib diisi (maksimal ${MAXLEN[jenis]} karakter)`);
    if (!sumber.length || sumber.length > 50) throw new HttpError(400, 'Pilih nama yang akan digabung');
    const bagian = jenis === 'instansi' ? norm(req.body.bagian) : ''; if (bagian.length > 150) throw new HttpError(400, 'Bagian maksimal 150 karakter');
    const kampus = jenis === 'jurusan' ? norm(req.body.kampus) : ''; if (kampus.length > 120) throw new HttpError(400, 'Nama kampus maksimal 120 karakter');
    const set = new Set(sumber.map(lc)); const target = lc(tujuan); let profil = 0, entri = 0;
    await tx(async () => {
      for (const row of await q('SELECT user_id, data FROM user_profiles')) {
        let d; try { d = JSON.parse(row.data || '{}'); } catch (_) { continue; } let ch = 0;
        if (jenis === 'instansi') for (const j of d.jobs || []) { const v = lc(j.perusahaan); if (!v || !set.has(v)) continue; const baru = norm(j.perusahaan) !== tujuan || (bagian && norm(j.bagian) !== bagian); if (baru) { j.perusahaan = tujuan; if (bagian) j.bagian = bagian; ch++; } }
        else if (jenis === 'org_sma') { for (const o of d.orgs_sma || []) if (set.has(lc(o?.nama)) && norm(o.nama) !== tujuan) { o.nama = tujuan; ch++; } }
        else for (const e of d.education || []) {
          if (jenis === 'jurusan') { const v = lc(e.jurusan); if (!v || !set.has(v)) continue; const baru = norm(e.jurusan) !== tujuan || (kampus && lc(kampusRaw(e)) !== lc(kampus)); if (baru) { e.jurusan = tujuan; if (kampus) setKampus(e, kampus); ch++; } continue; }
          const v = lc(kampusRaw(e)); if (!v || !set.has(v) || kampusRaw(e) === tujuan) continue;
          setKampus(e, tujuan); ch++;
        }
        if (ch) { await run('UPDATE user_profiles SET data=?, updated_at=? WHERE user_id=?', JSON.stringify(d), nowStr(), row.user_id); profil++; entri += ch; }
      }
      /* logo dan pengelompokan: nama tujuan mewarisi dari sumber bila belum punya */
      if (jenis === 'kampus' || jenis === 'instansi') {
        const ts = slug(tujuan);
        for (const s of sumber.map(slug).filter((x) => x && x !== ts)) {
          if (ts && !(await storage.exists(fname(ts))) && (await storage.exists(fname(s)))) await run('INSERT INTO files(name,mime,b64) SELECT ?, mime, b64 FROM files WHERE name=?', fname(ts), fname(s));
          await storage.remove(fname(s));
        }
      }
      const peta = jenis === 'jurusan' ? ['rumpun_peta', 'jurusan'] : jenis === 'instansi' ? ['sektor_peta', 'instansi'] : null;
      if (peta) for (const s of sumber.map(lc).filter((x) => x !== target)) {
        if (!(await q(`SELECT 1 FROM ${peta[0]} WHERE ${peta[1]}=?`, target)).length) await run(`UPDATE ${peta[0]} SET ${peta[1]}=? WHERE ${peta[1]}=?`, target, s);
        else await run(`DELETE FROM ${peta[0]} WHERE ${peta[1]}=?`, s);
      }
      await audit(req.user, 'MERGE', jenis, tujuan, { sumber, bagian: bagian || undefined, kampus: kampus || undefined, profil, entri }, req.ip);
    });
    res.json({ ok: true, profil, entri });
  });
  return r;
};
module.exports.uploaded = uploaded; module.exports.slug = slug;
