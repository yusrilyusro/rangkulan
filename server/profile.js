'use strict';
/* Profil alumni: identitas, riwayat pendidikan lanjutan, pekerjaan, organisasi, pencapaian, alamat (dropdown wilayah berantai),
   media sosial, kontak darurat, minat, dan satu foto profil. Satu akun = satu alumni. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const multer = require('multer');
const { q, q1, run, cq, cached, nowStr, todayStr, audit } = require('./db');
const { HttpError, bad, str } = require('./util');
const storage = require('./storage');
const { sendDoc } = require('./export');
const IMG = require('./images');
const REF = require('./ref');

const OPT = {
  jenis_kelamin: ['Laki-Laki', 'Perempuan'],
  golongan_darah: ['A', 'B', 'AB', 'O'],
  sektor_industri: ['Pemerintahan', 'Perbankan dan Jasa Keuangan', 'Telekomunikasi dan IT', 'Energi dan Pertambangan', 'Kesehatan', 'Pendidikan', 'Transportasi dan Logistik', 'Retail dan FMCG', 'Manufaktur dan Industri', 'Konstruksi dan Properti', 'Media dan Kreatif', 'Pertanian, Perkebunan, dan Perikanan', 'Makanan dan Minuman', 'Hiburan dan Akomodasi', 'Industri Hijau dan Keberlanjutan', 'Lainnya'],
  agama: ['Islam', 'Kristen Protestan', 'Katolik', 'Hindu', 'Buddha', 'Konghucu'],
  jurusan_sma: ['IPA', 'IPS'],
  status_kawin: REF.STATUS_KAWIN,
  jenjang: REF.JENJANG,
  kategori: REF.KATEGORI,
  ikatan_dinas: REF.IKATAN_DINAS,
  ptn: REF.PTN,
  angkatan: REF.ANGKATAN,
  kategori_kerja: ['Wirausaha', 'Karyawan Swasta', 'ASN', 'BUMN', 'TNI/POLRI', 'Profesi'],
  minat: ['Teknologi Informasi', 'Data dan Analitik', 'Desain dan Kreatif', 'Komunikasi dan Media', 'Hukum', 'Kesehatan', 'Pendidikan dan Pengajaran', 'Transportasi dan Logistik', 'Teknik dan Konstruksi', 'Perencanaan dan Tata Kota', 'Pertanian dan Perikanan', 'Lingkungan', 'Energi dan Pertambangan', 'Bisnis dan Kewirausahaan', 'Keuangan dan Akuntansi', 'Pemasaran dan Penjualan', 'Pemerintahan dan Kebijakan Publik', 'Hubungan Internasional', 'Politik', 'Manajemen Proyek', 'Kepemimpinan dan Organisasi', 'Kegiatan Sosial dan Kemasyarakatan', 'Keagamaan', 'Olahraga dan Kebugaran', 'Seni dan Budaya', 'Pariwisata dan Perhotelan', 'Pertahanan dan Keamanan', 'Lainnya'],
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
  return !w.prov && !pos ? null : { ...w, kode_pos: pos };
}

/* Domisili berupa daftar riwayat (mulai/selesai bulan-tahun, satu yang "saat ini"). Data lama (satu domisili) dibaca sebagai satu entri saat ini. */
const domList = (a) => { a = a || {}; if (Array.isArray(a.domisili_list)) return a.domisili_list; const o = a.same_as_ktp ? a.ktp : a.domisili; return o ? [{ ...o, saat_ini: true, mulai: '', selesai: '' }] : []; };
const currentDom = (a) => { const l = domList(a); return l.find((x) => x.saat_ini) || l[l.length - 1] || null; };
const NEGARA = Object.fromEntries(require('./data/negara.json').map((c) => [c.k, c]));
/* lokasi di luar Indonesia; negara boleh menyusul saat draf (dihitung sebagai isian kosong) */
const luarNegeri = (e, who) => { const k = str(e.negara, 2).toUpperCase(); if (k && !NEGARA[k]) throw bad(`Negara ${who} tidak valid`); return { luar_negeri: true, negara: k, kota_ln: str(e.kota_ln, 60) }; };
/* formulir hanya meminta alamat sampai kecamatan; kelurahan dan kode pos lama dipertahankan selama kecamatannya sama */
const keepDetail = (now, old) => { if (now && old && now.kec && old.kec?.kode === now.kec.kode && !now.kel && !now.kode_pos) { now.kel = old.kel || null; now.kode_pos = old.kode_pos || ''; } };
function domisili(v) { // hanya satu domisili terkini (yang bertanda saat_ini pada data lama, atau yang terakhir)
  const l = list(v, 5, 'alamat domisili').filter((e) => e && typeof e === 'object'); const e = l.find((x) => x.saat_ini) || l[l.length - 1]; if (!e) return [];
  if (e.luar_negeri) return [{ prov: null, kab: null, kec: null, kel: null, kode_pos: '', ...luarNegeri(e, 'domisili'), saat_ini: true }];
  const ad = address(e, 'domisili'); return ad ? [{ prov: null, kab: null, kec: null, kel: null, kode_pos: '', ...ad, saat_ini: true }] : [];
}

/* ---------- validator isian ---------- */
/* nilai lama ("&", Manufaktur, Lainnya / Belum diisi) disesuaikan ke daftar baru; BUMN bukan sektor sehingga dikosongkan agar dipilih ulang */
const sektorBaru = (v) => { const t = String(v || '').replace(/ & /g, ' dan ').replace(/^Manufaktur$/, 'Manufaktur dan Industri').replace(/^Pertanian dan Perikanan$/, 'Pertanian, Perkebunan, dan Perikanan').replace(/^Lainnya \/ Belum diisi$/, 'Lainnya'); return OPT.sektor_industri.includes(t) ? t : ''; };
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
function facebook(v) {
  const s = str(v, 250); if (/facebook\.com\/(profile\.php|share|people|groups)\b/i.test(s)) { const u = /^https?:\/\//i.test(s) ? s.replace(/^http:/i, 'https:') : 'https://' + s; if (/^https:\/\/([a-z]+\.)?facebook\.com\/\S+$/i.test(u)) return u; }
  return handle(s.replace(/^(https?:\/\/)?(?:m|web|www|id-id)\.(?=facebook\.com)/i, '$1'), 'Facebook', 'facebook.com', 50);
}
/* Media sosial (semua opsional): disimpan per platform; "Lainnya" menyebut nama platform + akun/tautan. Formulir mengirim daftar `akun`. */
const SOSMED = [['instagram', 'Instagram'], ['tiktok', 'TikTok'], ['facebook', 'Facebook'], ['twitter', 'Twitter'], ['threads', 'Threads'], ['linkedin', 'LinkedIn'], ['lainnya', 'Lainnya']];
function sosmed(so) {
  const src = { ...so }; let lain = Array.isArray(so.lainnya) ? so.lainnya : [];
  if (Array.isArray(so.akun)) {
    SOSMED.forEach(([k]) => { delete src[k]; }); lain = [];
    for (const a of list(so.akun, 10, 'media sosial')) {
      const k = str(a?.platform, 20), v = str(a?.akun, 250); if (!k && !v) continue; const l = SOSMED.find((x) => x[0] === k); if (!l) throw bad('Pilih jenis media sosial');
      if (k === 'lainnya') { lain.push(a); continue; } if (src[k]) throw bad(`${l[1]} diisi dua kali`); src[k] = v;
    }
  }
  return { instagram: handle(src.instagram, 'Instagram', 'instagram.com', 30), tiktok: handle(src.tiktok, 'TikTok', 'tiktok.com', 24), facebook: facebook(src.facebook), twitter: handle(src.twitter, 'Twitter', '(?:twitter|x).com', 15), threads: handle(src.threads, 'Threads', 'threads.(?:net|com)', 30), linkedin: linkedin(src.linkedin),
    lainnya: lain.map((a) => ({ nama: str(a?.nama, 30), akun: str(a?.akun, 200) })).filter((a) => a.nama || a.akun).map((a) => { if (!a.nama || !a.akun) throw bad('Media sosial lainnya: isi nama dan akunnya'); return a; }) };
}
const birthDate = (v) => { const x = str(v, 10); if (!x) return ''; if (!/^\d{4}-\d{2}-\d{2}$/.test(x) || isNaN(Date.parse(x)) || new Date(x).toISOString().slice(0, 10) !== x) throw bad('Tanggal lahir tidak valid'); if (x > todayStr() || +x.slice(0, 4) < 1930) throw bad('Tanggal lahir tidak valid'); return x; };
/* periode cukup tahun (YYYY); data lama YYYY-MM tetap diterima */
const ym = (v, label, future = false) => { const x = str(v, 20); if (!x) return ''; if (!/^\d{4}(-(0[1-9]|1[0-2]))?$/.test(x) || +x.slice(0, 4) < 1960) throw bad(`${label} tidak valid`); if (!future && x > todayStr().slice(0, 7)) throw bad(`${label} tidak boleh di masa depan`); if (future && +x.slice(0, 4) > +todayStr().slice(0, 4) + 10) throw bad(`${label} tidak valid`); return x; };
const period = (e, n, what, flag, future = false) => {
  const on = !!e[flag]; const mulai = ym(e.mulai, `Tahun mulai ${what} #${n}`); const selesai = on ? '' : ym(e.selesai, `Tahun selesai ${what} #${n}`, future);
  const c = Math.min(mulai.length, selesai.length); if (mulai && selesai && selesai.slice(0, c) < mulai.slice(0, c)) throw bad(`Tahun selesai ${what} #${n} tidak boleh sebelum tahun mulai`);
  return { mulai, [flag]: on, selesai };
};
const list = (v, max, label) => { const l = Array.isArray(v) ? v : []; if (l.length > max) throw bad(`Maksimal ${max} ${label}`); return l; };

/* Pendidikan setelah SMA: institusi dari daftar gabungan atau "Lainnya" (diketik). Kategori (Ikatan Dinas / Perguruan Tinggi) tidak lagi diisi alumni, melainkan disimpulkan dari institusinya. */
function education(v) {
  return list(v, 5, 'riwayat pendidikan').map((e, i) => {
    if (!e || typeof e !== 'object') return null; const n = i + 1;
    const institusi = optEnum(e.institusi, [...REF.IKATAN_DINAS, ...REF.PTN], `Institusi pendidikan #${n}`); const lama = optEnum(e.kategori, REF.KATEGORI, `Kategori pendidikan #${n}`);
    const kategori = !institusi || institusi === REF.LAINNYA ? lama : REF.IKATAN_DINAS.includes(institusi) ? 'Ikatan Dinas' : 'Perguruan Tinggi';
    const lain = institusi === REF.LAINNYA ? str(e.institusi_lain, 120) : '';
    const o = { kategori, jenjang: optEnum(e.jenjang, REF.JENJANG, `Jenjang pendidikan #${n}`), institusi, institusi_lain: lain, universitas: lain || (institusi === REF.LAINNYA ? '' : institusi), fakultas: str(e.fakultas, 100), jurusan: str(e.jurusan, 100), ...period(e, n, 'pendidikan', 'saat_ini', true) };
    return o.jenjang || o.institusi || o.jurusan || o.mulai ? o : null;
  }).filter(Boolean);
}
function jobs(v) {
  return list(v, 5, 'riwayat pekerjaan').map((e, i) => {
    if (!e || typeof e !== 'object') return null; const n = i + 1; const c = e.luar_negeri ? { prov: null, kab: null, ...luarNegeri(e, `pekerjaan #${n}`) } : chain(e, `pekerjaan #${n}`, 2);
    const o = { kategori: optEnum(e.kategori, OPT.kategori_kerja, `Kategori pekerjaan #${n}`), jabatan: str(e.jabatan, 100), perusahaan: str(e.perusahaan, 150), bagian: str(e.bagian, 150), sektor: optEnum(sektorBaru(e.sektor), OPT.sektor_industri, `Sektor industri pekerjaan #${n}`), tipe: optEnum(e.tipe, OPT.tipe_kerja, `Tipe pekerjaan #${n}`), ...period(e, n, 'pekerjaan', 'masih'), remote: !!e.remote, prov: c.prov, kab: c.kab, ...(c.luar_negeri ? { luar_negeri: true, negara: c.negara, kota_ln: c.kota_ln } : {}) };
    return o.kategori || o.jabatan || o.perusahaan || o.bagian || o.sektor || o.tipe || o.mulai || o.prov || o.luar_negeri ? o : null;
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
function kontribusi(v) {
  const now = +todayStr().slice(0, 4);
  return list(v, 5, 'kontribusi sosial').map((e, i) => {
    if (!e || typeof e !== 'object') return null; const deskripsi = str(e.deskripsi, 150), keterangan = str(e.keterangan, 500), tahun = str(e.tahun, 4);
    if (tahun && (!/^\d{4}$/.test(tahun) || +tahun < 1970 || +tahun > now)) throw bad(`Tahun kontribusi sosial #${i + 1} tidak valid`);
    return deskripsi || keterangan || tahun ? { deskripsi, keterangan, tahun } : null;
  }).filter(Boolean);
}
function orgs(v, label = 'organisasi lain', what = 'organisasi') {
  return list(v, 5, label).map((e, i) => {
    if (!e || typeof e !== 'object') return null; const n = i + 1;
    const o = { nama: str(e.nama, 150), posisi: str(e.posisi, 100), ...period(e, n, what, 'masih') };
    return o.nama || o.posisi || o.mulai ? o : null;
  }).filter(Boolean);
}

/* ---------- bentuk data & kelengkapan ---------- */
function normData(raw) {
  let d = {}; try { d = raw ? JSON.parse(raw) : {}; } catch (_) { d = {}; }
  const it = d.interests || {};
  return { identity: d.identity || {}, education: Array.isArray(d.education) ? d.education : [],
    edu_ada: d.edu_ada || (Array.isArray(d.education) && d.education.length ? 'ya' : ''), jobs_ada: d.jobs_ada || (Array.isArray(d.jobs) && d.jobs.length ? 'ya' : ''),
    jobs: Array.isArray(d.jobs) ? d.jobs.map((j) => (j && j.sektor ? { ...j, sektor: sektorBaru(j.sektor) } : j)) : [], orgs_ada: d.orgs_ada || (Array.isArray(d.orgs) && d.orgs.length ? 'ya' : ''), orgs: Array.isArray(d.orgs) ? d.orgs : [],
    orgs_sma_ada: d.orgs_sma_ada || (Array.isArray(d.orgs_sma) && d.orgs_sma.length ? 'ya' : ''), orgs_sma: Array.isArray(d.orgs_sma) ? d.orgs_sma : [],
    achievements: Array.isArray(d.achievements) ? d.achievements : [], kontribusi_ada: d.kontribusi_ada || (Array.isArray(d.kontribusi) && d.kontribusi.length ? 'ya' : ''), kontribusi: Array.isArray(d.kontribusi) ? d.kontribusi : [], address: d.address || {}, social: d.social || {}, emergency: d.emergency || {},
    interests: { ...it, hobi: Array.isArray(it.hobi) ? it.hobi : [], minat: Array.isArray(it.minat) ? it.minat : [] } };
}
/* halaman pada formulir profil, berurutan */
const BAGIAN = [['identitas', 'Identitas'], ['foto', 'Foto'], ['alamat', 'Alamat'], ['pendidikan', 'Pendidikan Lanjut'], ['pekerjaan', 'Pekerjaan'], ['pencapaian', 'Pencapaian dan Penghargaan'], ['organisasi', 'Organisasi dan Kontribusi'], ['minat', 'Minat'], ['darurat', 'Kontak Darurat'], ['sosmed', 'Media Sosial dan Privasi']];
/* daftar pemeriksaan isian wajib: [label, terisi?, bagian]. Tidak wajib: foto seremoni, pencapaian, lokasi kerja, media sosial, karier impian, kalimat motivasi. */
function checks(d, name, hasPhoto, hasPhoto2, angkatan) {
  const c = []; let bag = ''; const need = (ok, l) => c.push([l, !!(Array.isArray(ok) ? ok.length : ok), bag]);
  const i = d.identity;
  bag = 'identitas';
  need(name, 'Nama lengkap'); need(i.nama_panggilan, 'Nama panggilan'); need(d.social.email, 'Email'); need(i.whatsapp, 'Nomor WhatsApp'); need(angkatan, 'Angkatan'); need(i.jurusan_sma, 'Jurusan di SMA'); need(i.jenis_kelamin, 'Jenis kelamin'); need(i.tempat_lahir, 'Tempat lahir'); need(i.tanggal_lahir, 'Tanggal lahir'); need(i.agama, 'Agama'); need(i.golongan_darah, 'Golongan darah'); need(i.status_kawin, 'Status perkawinan');
  bag = 'foto'; need(hasPhoto, 'Foto profil');
  bag = 'alamat';
  const doms = domList(d.address); need(doms.length, 'Domisili: isi alamat');
  doms.forEach((x) => { const y = (l) => `Domisili: ${l}`; if (x.luar_negeri) { need(x.negara, y('Negara')); need(x.kota_ln, y('Kota')); return; } need(x.prov, y('Provinsi')); need(x.kab, y('Kota/Kabupaten')); need(x.kec, y('Kecamatan')); });
  const kt = d.address?.ktp || {}; need(kt.prov, 'Alamat asal: Provinsi'); need(kt.kab, 'Alamat asal: Kota/Kabupaten'); need(kt.kec, 'Alamat asal: Kecamatan');
  bag = 'pendidikan';
  need(d.edu_ada, 'Pendidikan lanjut: pilih Ya atau Tidak');
  if (d.edu_ada === 'ya') { need(d.education.length, 'Pendidikan lanjut: isi minimal satu'); d.education.forEach((e, k) => { const x = (l) => `Pendidikan lanjut ${k + 1}: ${l}`; need(e.jenjang, x('Jenjang')); need(e.institusi, x('Institusi')); if (e.institusi === REF.LAINNYA) need(e.institusi_lain, x('Nama institusi')); need(e.fakultas, x('Fakultas')); need(e.jurusan, x('Jurusan')); need(e.mulai, x('Tahun mulai')); if (!e.saat_ini) need(e.selesai, x('Tahun selesai')); }); }
  bag = 'pekerjaan';
  need(d.jobs_ada, 'Pekerjaan: pilih Ya atau Tidak');
  if (d.jobs_ada === 'ya') { need(d.jobs.length, 'Pekerjaan: isi minimal satu'); d.jobs.forEach((j, k) => { const x = (l) => `Pekerjaan ${k + 1}: ${l}`; need(j.perusahaan, x('Perusahaan/instansi')); need(j.jabatan, x('Posisi')); need(j.bagian, x('Bagian')); need(j.sektor, x('Sektor industri')); need(j.tipe, x('Tipe')); need(j.mulai, x('Tahun mulai')); if (!j.masih) need(j.selesai, x('Tahun selesai')); if (j.luar_negeri) { need(j.negara, x('Negara')); need(j.kota_ln, x('Kota')); } }); }
  bag = 'pencapaian';
  d.achievements.forEach((a, k) => { const x = (l) => `Pencapaian ${k + 1}: ${l}`; need(a.detail, x('Detail')); need(a.tahun, x('Tahun')); });
  bag = 'organisasi';
  need(d.orgs_sma_ada, 'Riwayat organisasi SMA Kebangsaan: pilih Ya atau Tidak');
  if (d.orgs_sma_ada === 'ya') { need(d.orgs_sma.length, 'Riwayat organisasi SMA Kebangsaan: isi minimal satu'); d.orgs_sma.forEach((o, k) => { const x = (l) => `Organisasi SMA Kebangsaan ${k + 1}: ${l}`; need(o.nama, x('Nama organisasi')); need(o.posisi, x('Posisi')); need(o.mulai, x('Tahun mulai')); need(o.selesai, x('Tahun selesai')); }); }
  need(d.orgs_ada, 'Organisasi lain: pilih Ya atau Tidak');
  if (d.orgs_ada === 'ya') { need(d.orgs.length, 'Organisasi lain: isi minimal satu'); d.orgs.forEach((o, k) => { const x = (l) => `Organisasi lain ${k + 1}: ${l}`; need(o.nama, x('Nama organisasi')); need(o.posisi, x('Posisi')); need(o.mulai, x('Tahun mulai')); if (!o.masih) need(o.selesai, x('Tahun selesai')); }); }
  need(d.kontribusi_ada, 'Kontribusi sosial: pilih Ya atau Tidak');
  if (d.kontribusi_ada === 'ya') { need(d.kontribusi.length, 'Kontribusi sosial: isi minimal satu'); d.kontribusi.forEach((o, k) => { const x = (l) => `Kontribusi sosial ${k + 1}: ${l}`; need(o.deskripsi, x('Deskripsi singkat')); need(o.keterangan, x('Keterangan')); need(o.tahun, x('Tahun')); }); }
  bag = 'minat';
  need(d.interests.hobi, 'Hobi'); if (d.interests.hobi.includes('Lainnya')) need(d.interests.hobi_lain, 'Hobi lainnya'); need(d.interests.minat, 'Minat'); if (d.interests.minat.includes('Lainnya')) need(d.interests.minat_lain, 'Minat lainnya');
  bag = 'darurat';
  need(d.emergency.nama, 'Kontak darurat: Nama'); need(d.emergency.hubungan, 'Kontak darurat: Hubungan'); need(d.emergency.whatsapp, 'Kontak darurat: Nomor WhatsApp');
  return c;
}
const missing = (...a) => checks(...a).filter(([, ok]) => !ok).map(([l]) => l);
const progress = (d, name, hasPhoto, hasPhoto2, angkatan) => { const c = checks(d, name, hasPhoto, hasPhoto2, angkatan); const miss = c.filter(([, ok]) => !ok).map(([l]) => l);
  const bagian = BAGIAN.map(([key, label]) => { const x = c.filter((y) => y[2] === key); return { key, label, total: x.length, missing: x.filter((y) => !y[1]).map((y) => y[0]) }; });
  return { total: c.length, kosong: miss.length, missing: miss, bagian, pct: miss.length ? Math.min(99, Math.round(((c.length - miss.length) / c.length) * 100)) : 100 }; };

function clean(b) {
  const id = b.identity || {}, ad = b.address || {}, so = b.social || {}, em = b.emergency || {}, it = b.interests || {};
  const smaAda = optEnum(b.orgs_sma_ada, ['ya', 'tidak'], 'Organisasi SMA Kebangsaan') || (Array.isArray(b.orgs_sma) && b.orgs_sma.length ? 'ya' : '');
  const ang = b.angkatan === undefined || b.angkatan === '' || b.angkatan === null ? null : Number(b.angkatan); if (ang !== null && (!Number.isInteger(ang) || ang < 1 || ang > REF.ANGKATAN.length)) throw bad('Angkatan tidak valid');
  const eduAda = optEnum(b.edu_ada, ['ya', 'tidak'], 'Pendidikan lanjut') || (Array.isArray(b.education) && b.education.length ? 'ya' : '');
  const jobsAda = optEnum(b.jobs_ada, ['ya', 'tidak'], 'Pekerjaan') || (Array.isArray(b.jobs) && b.jobs.length ? 'ya' : '');
  const kontAda = optEnum(b.kontribusi_ada, ['ya', 'tidak'], 'Kontribusi sosial') || (Array.isArray(b.kontribusi) && b.kontribusi.length ? 'ya' : '');
  const orgsAda = optEnum(b.orgs_ada, ['ya', 'tidak'], 'Organisasi lain') || (Array.isArray(b.orgs) && b.orgs.length ? 'ya' : '');
  const full = str(b.full_name, 100); if (full && full.length < 2) throw bad('Nama lengkap terlalu pendek');
  if (full) { const ch = full.match(/[-.'’]/); if (ch) throw bad(`Nama lengkap memuat karakter "${ch[0]}" yang tidak diperbolehkan. Hapus tanda hubung (-), titik (.), dan apostrof (').`);
    const w = full.split(' ').find((x) => !/^\p{Lu}/u.test(x)); if (w) throw bad(`Nama lengkap: kata "${w}" harus diawali huruf kapital (mis. Muhammad Arif Febrianto).`); }
  const hobi = Array.isArray(it.hobi) ? [...new Set(it.hobi.map((x) => str(x, 60)))] : []; for (const h of hobi) if (!OPT.hobi.includes(h)) throw bad('Pilihan hobi tidak valid');
  const minat = Array.isArray(it.minat) ? [...new Set(it.minat.map((x) => str(x, 60)))] : []; for (const m of minat) if (!OPT.minat.includes(m)) throw bad('Pilihan minat tidak valid');
  const email = str(so.email, 120); if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw bad('Format email tidak valid');
  const ktp = address(ad.ktp, 'alamat asal');
  const dom = domisili(Array.isArray(ad.domisili_list) ? ad.domisili_list : ad.domisili && typeof ad.domisili === 'object' ? [{ ...ad.domisili, saat_ini: true }] : []);
  return { full_name: full, email, angkatan: ang, data: {
    identity: { gelar_depan: str(id.gelar_depan, 30), gelar_belakang: str(id.gelar_belakang, 50), nama_panggilan: str(id.nama_panggilan, 50), jenis_kelamin: optEnum(id.jenis_kelamin, OPT.jenis_kelamin, 'Jenis kelamin'), agama: optEnum(id.agama, OPT.agama, 'Agama'), golongan_darah: optEnum(id.golongan_darah, OPT.golongan_darah, 'Golongan darah'), tempat_lahir: str(id.tempat_lahir, 100), tanggal_lahir: birthDate(id.tanggal_lahir), whatsapp: phone(id.whatsapp, 'Nomor WhatsApp'), jurusan_sma: optEnum(id.jurusan_sma, OPT.jurusan_sma, 'Jurusan di SMA'), status_kawin: optEnum(id.status_kawin, OPT.status_kawin, 'Status perkawinan'), sembunyikan_wa: !!id.sembunyikan_wa, sembunyikan_tiktok: !!id.sembunyikan_tiktok },
    edu_ada: eduAda, education: eduAda === 'tidak' ? [] : education(b.education), jobs_ada: jobsAda, jobs: jobsAda === 'tidak' ? [] : jobs(b.jobs),
    orgs_sma_ada: smaAda, orgs_sma: smaAda === 'tidak' ? [] : orgs(b.orgs_sma, 'organisasi SMA Kebangsaan', 'organisasi SMA Kebangsaan'),
    orgs_ada: orgsAda, orgs: orgsAda === 'tidak' ? [] : orgs(b.orgs), achievements: achievements(b.achievements), kontribusi_ada: kontAda, kontribusi: kontAda === 'tidak' ? [] : kontribusi(b.kontribusi),
    address: { ktp, domisili_list: dom },
    social: { email, ...sosmed(so) },
    emergency: { nama: str(em.nama, 100), hubungan: optEnum(em.hubungan, OPT.hubungan, 'Hubungan kontak darurat'), whatsapp: phone(em.whatsapp, 'Nomor WhatsApp kontak darurat') },
    interests: { hobi, hobi_lain: hobi.includes('Lainnya') ? str(it.hobi_lain, 100) : '', minat, minat_lain: minat.includes('Lainnya') ? str(it.minat_lain, 100) : '', karir_impian: str(it.karir_impian, 100), motivasi: str(it.motivasi, 200) },
  } };
}

/* ---------- tampilan ---------- */
const view = async (user) => {
  const row = await q1('SELECT * FROM user_profiles WHERE user_id=?', user.id); const d = normData(row?.data);
  return { account: { id: user.id, username: user.username, name: user.name, role: user.role, member_no: user.member_no || null, angkatan: user.angkatan || null, email: user.email || null },
    profile: row ? JSON.parse(row.data) : null, photo: row?.photo || null, photo2: row?.photo2 || null, updated_at: row?.updated_at || null, options: OPT, sosmed: SOSMED, progress: progress(d, user.name, !!row?.photo, !!row?.photo2, user.angkatan) };
};
/* kelengkapan untuk kunci profil, banner di Homepage, dan pemantauan admin */
async function completeness(user) {
  const row = await q1('SELECT data, photo, photo2 FROM user_profiles WHERE user_id=?', user.id);
  const p = progress(normData(row?.data), user.name, !!row?.photo, !!row?.photo2, user.angkatan);
  return { complete: p.kosong === 0, photo: row?.photo || null, ...p, contoh: p.missing.slice(0, 4) };
}
async function progressRows() {
  const us = await cq("SELECT u.id,u.username,u.name,u.role,u.member_no,u.angkatan,p.data,p.photo,p.photo2,p.updated_at FROM users u LEFT JOIN user_profiles p ON p.user_id=u.id WHERE u.active=1 AND u.username<>'admin' ORDER BY u.name");
  return us.map((u) => {
    const started = !!(u.data && Object.keys(JSON.parse(u.data)).length); const p = progress(normData(u.data), u.name, !!u.photo, !!u.photo2, u.angkatan);
    return { id: u.id, name: u.name, username: u.username, member_no: u.member_no || '', angkatan: u.angkatan || '', status: !p.kosong ? 'Lengkap' : (started || u.photo || u.photo2 ? 'Belum lengkap' : 'Belum mulai'),
      pct: p.pct, kosong: p.kosong, missing: p.missing, updated_at: u.updated_at || null };
  });
}
const ORDER = { 'Belum mulai': 0, 'Belum lengkap': 1, Lengkap: 2 };
const byAngkatan = (rows, a) => (/^\d{1,2}$/.test(a || '') ? rows.filter((x) => String(x.angkatan) === a) : rows);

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
    if (req.query.level === 'kab') { res.set('Cache-Control', 'private, max-age=3600'); return res.json([...wil().names].filter(([k]) => k.length === 5 && (!/^\d{2}$/.test(req.query.prov || '') || k.startsWith(req.query.prov + '.'))).map(([kode, nama]) => ({ kode, nama })).sort((x, y) => x.nama.localeCompare(y.nama, 'id'))); } // semua kota/kabupaten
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
  /* saran perusahaan/instansi dan bagian, serta daftar organisasi SMA, dari isian anggota lain (instansi rahasia tidak disebut untuk non-admin). Beda huruf besar/kecil dan spasi digabung; ejaan yang paling sering dipakai yang tampil. */
  r.get('/profile/opsi-kerja', async (req, res) => {
    const adm = req.user.role === 'admin';
    return res.json(await cached('opsi-kerja:' + adm, 300000, async () => {
    const P = new Map(), B = new Map(), S = new Map();
    const add = (m, v) => { const t = String(v || '').replace(/\s+/g, ' ').trim(), k = t.toLowerCase(); if (!t || k === 'lainnya' || (!adm && SHADOW_RE.test(t))) return; const e = m.get(k) || new Map(); e.set(t, (e.get(t) || 0) + 1); m.set(k, e); };
    for (const x of await q('SELECT data FROM user_profiles')) { const d = normData(x.data); d.jobs.forEach((j) => { add(P, j?.perusahaan); add(B, j?.bagian); }); d.orgs_sma.forEach((o) => add(S, o?.nama)); }
    const so = (m) => [...m.values()].map((e) => [...e].sort((a, b) => b[1] - a[1])[0][0]).sort((a, b) => a.localeCompare(b, 'id'));
    return { perusahaan: so(P), bagian: so(B), org_sma: so(S) };
    }));
  });
  r.get('/profile', async (req, res) => res.json(await view(req.tg)));
  r.put('/profile', async (req, res) => {
    const { full_name, email, angkatan, data } = clean(req.body || {}); const t = nowStr();
    const cur = await q1('SELECT data, photo, photo2 FROM user_profiles WHERE user_id=?', req.tg.id);
    { const old = normData(cur?.data).address; keepDetail(data.address.ktp, old.ktp); keepDetail(data.address.domisili_list[0], currentDom(old)); }
    const miss = missing(data, full_name || req.tg.name, !!cur?.photo, !!cur?.photo2, angkatan || req.tg.angkatan);
    if (!req.body?.draft && miss.length) throw bad(`Lengkapi isian wajib: ${miss.slice(0, 8).join(', ')}${miss.length > 8 ? ` dan ${miss.length - 8} isian lainnya` : ''}`);
    if (email && email.toLowerCase() !== String(req.tg.email || '').toLowerCase()) {
      if (await q1('SELECT 1 FROM users WHERE lower(email)=? AND id<>?', email.toLowerCase(), req.tg.id)) throw new HttpError(409, 'Email sudah dipakai anggota lain');
      await run('UPDATE users SET email=? WHERE id=?', email, req.tg.id);
    }
    await run('INSERT INTO user_profiles(user_id,data,updated_at) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at', req.tg.id, JSON.stringify(data), t);
    if (angkatan && angkatan !== req.tg.angkatan) await run('UPDATE users SET angkatan=? WHERE id=?', angkatan, req.tg.id);
    if (full_name && full_name !== req.tg.name) await run('UPDATE users SET name=? WHERE id=?', full_name, req.tg.id);
    await audit(req.user, 'UBAH', 'profil', req.tg.username, req.tg.id !== req.user.id ? { oleh_admin: true } : null, req.ip);
    res.json(await view(await q1('SELECT * FROM users WHERE id=?', req.tg.id)));
  });
  r.post('/profile/photo', (req, res, next) => upload.single('file')(req, res, (e) => (e ? next(e.code === 'LIMIT_FILE_SIZE' ? bad('Ukuran foto maksimal 3 MB') : bad('Unggah gagal')) : next())), async (req, res) => {
    if (!req.file) throw bad('Foto tidak ditemukan'); const ext = IMG.sniff(req.file.buffer); if (!ext || ext === 'pdf') throw bad('Format foto harus JPG, PNG, HEIC, atau WEBP');
    const c = await IMG.compress(req.file.buffer, ext === 'gif' ? 'png' : ext, 1000); const name = crypto.randomUUID() + '.' + c.ext; await storage.put(name, c.buffer);
    const col = req.query.kind === 'seremoni' ? 'photo2' : 'photo';
    const old = (await q1(`SELECT ${col} f FROM user_profiles WHERE user_id=?`, req.tg.id))?.f;
    await run(`INSERT INTO user_profiles(user_id,data,${col},updated_at) VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET ${col}=excluded.${col}, updated_at=excluded.updated_at`, req.tg.id, '{}', name, nowStr());
    rmFile(old); await audit(req.user, 'UNGGAH', col === 'photo2' ? 'foto seremoni' : 'foto profil', req.tg.username, null, req.ip); res.status(201).json({ file: name, progress: (await view(req.tg)).progress });
  });
  r.delete('/profile/photo', async (req, res) => {
    const col = req.query.kind === 'seremoni' ? 'photo2' : 'photo';
    const old = (await q1(`SELECT ${col} f FROM user_profiles WHERE user_id=?`, req.tg.id))?.f; await run(`UPDATE user_profiles SET ${col}=NULL, updated_at=? WHERE user_id=?`, nowStr(), req.tg.id); rmFile(old); res.json({ ok: true, progress: (await view(req.tg)).progress });
  });
  return r;
};
/* Mode shadow: pendidikan/pekerjaan menyebut STIN, BIN, atau "intelijen" → bagi non-admin, di Dashboard, Direktori, dan Galeri hanya nama lengkap, foto profil, dan kota domisili yang tampil; profilnya tidak dapat dibuka. Admin dapat menimpa lewat users.mode_override ('shadow' | 'show'). */
const SHADOW_RE = /\b(STIN|BIN)\b|intelijen/i;
const shadowAuto = (d) => [...(d.education || []).flatMap((e) => [e.universitas, e.institusi, e.institusi_lain, e.fakultas, e.jurusan]), ...(d.jobs || []).flatMap((j) => [j.perusahaan, j.jabatan, j.bagian])].some((t) => SHADOW_RE.test(String(t || '')));
const modeOf = (override, data) => (override === 'shadow' || override === 'show' ? override : shadowAuto(normData(data)) ? 'shadow' : 'show');
module.exports.modeOf = modeOf;
/* domisili yang boleh tampil untuk anggota shadow: hanya di Indonesia (penempatan luar negeri tetap dirahasiakan) */
const domShadow = (data) => { const a = currentDom(normData(data).address); return a && !a.luar_negeri ? a : null; };
module.exports.domShadow = domShadow;
module.exports.progress = progress;
module.exports.OPT = OPT;
module.exports.progressRows = progressRows;
module.exports.currentDom = currentDom;
module.exports.wilNama = (kode) => wil().names.get(kode);
module.exports.normData = normData;
module.exports.completeness = completeness;
module.exports.progressRows = progressRows;
