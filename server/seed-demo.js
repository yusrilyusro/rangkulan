'use strict';
/* Data contoh: 5 anggota dengan profil lengkap (termasuk dua foto), untuk melihat kartu di Direktori Alumni.
   Otomatis dijalankan saat start bila SEED_DEMO=1; atau manual: npm run seed:demo. Aman dijalankan berulang. */
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const sharp = require('sharp');
const { q, q1, run, nowStr } = require('./db');
const storage = require('./storage');

const PASSWORD = 'awal12345';
const W = (kode, nama) => ({ kode, nama });
const LPG = { prov: W('18', 'Lampung'), kab: W('18.71', 'Kota Bandar Lampung') };
const BDG = { prov: W('32', 'Jawa Barat'), kab: W('32.73', 'Kota Bandung') };
const JKT = { prov: W('31', 'Daerah Khusus Ibukota Jakarta'), kab: W('31.74', 'Kota Administrasi Jakarta Selatan') };
const MTR = { prov: W('18', 'Lampung'), kab: W('18.72', 'Kota Metro') };
const DEMO = [
  { name: 'Ayu Lestari Putri', username: 'ayulestari', no: 'IKB-DEMO-01', angkatan: 4, color: ['#C4B975', '#8A7A2E'], g: 'Perempuan', kawin: 'Kawin', agama: 'Islam', lahir: ['Metro', '1996-03-14'], hp: '+6281274560101', sma: 'IPA', dom: LPG, ig: 'ayu.lestari', panggil: 'Ayu',
    edu: [{ kategori: 'Perguruan Tinggi', jenjang: 'Sarjana atau Setara', institusi: 'Universitas Lampung', jurusan: 'Pendidikan Dokter', mulai: '2014-08', selesai: '2018-07' }, { kategori: 'Perguruan Tinggi', jenjang: 'Profesi', institusi: 'Universitas Lampung', jurusan: 'Profesi Dokter', mulai: '2018-08', selesai: '2020-09' }],
    jobs: [{ jabatan: 'Dokter Umum', perusahaan: 'RSUD Dr. H. Abdul Moeloek', tipe: 'Penuh Waktu', mulai: '2021-02', masih: true, ...LPG }], sma_org: [{ nama: 'Palang Merah Remaja', posisi: 'Ketua', mulai: '2012-07', selesai: '2013-06' }], orgs: [{ nama: 'Ikatan Dokter Indonesia', posisi: 'Anggota', mulai: '2021-03', masih: true }],
    ach: [{ detail: 'Lulusan terbaik Profesi Dokter', tahun: '2020' }], hobi: ['Membaca', 'Traveling', 'Kegiatan Sosial'], mimpi: 'Dokter spesialis anak', motivasi: 'Asah ilmu, asih sesama, asuh generasi.' },
  { name: 'Bagas Pratama Wijaya', username: 'bagaspratama', no: 'IKB-DEMO-02', angkatan: 7, color: ['#8FA8DA', '#2E4A82'], g: 'Laki-Laki', kawin: 'Belum Kawin', agama: 'Islam', lahir: ['Bandar Lampung', '1998-11-02'], hp: '+6281379820202', sma: 'IPA', dom: JKT, ig: 'bagas.wijaya', panggil: 'Bagas', pengurus: 'Ketua Umum',
    edu: [{ kategori: 'Perguruan Tinggi', jenjang: 'Sarjana atau Setara', institusi: 'Institut Teknologi Sumatera (ITERA)', jurusan: 'Teknik Sipil', mulai: '2016-08', selesai: '2020-08' }],
    jobs: [{ jabatan: 'Site Engineer', perusahaan: 'PT Waskita Karya (Persero) Tbk', tipe: 'Penuh Waktu', mulai: '2021-01', masih: true, ...JKT }], sma_org: [{ nama: 'OSIS SMA Kebangsaan', posisi: 'Wakil Ketua', mulai: '2015-07', selesai: '2016-06' }], orgs: [],
    ach: [{ detail: 'Juara 2 Kompetisi Jembatan Nasional', tahun: '2019' }], hobi: ['Olahraga', 'Fotografi', 'Traveling'], mimpi: 'Membangun infrastruktur Sumatera', motivasi: 'Bangun bersama, tumbuh bersama.' },
  { name: 'Citra Maharani', username: 'citramaharani', no: 'IKB-DEMO-03', angkatan: 9, color: ['#D71920', '#8E0F14'], g: 'Perempuan', kawin: 'Belum Kawin', agama: 'Kristen Protestan', lahir: ['Bandar Lampung', '2000-07-21'], hp: '+6281542130303', sma: 'IPS', dom: BDG, ig: 'citra.mhrn', panggil: 'Citra',
    edu: [{ kategori: 'Ikatan Dinas', jenjang: 'Diploma', institusi: 'Politeknik Keuangan Negara STAN (PKN STAN)', jurusan: 'Akuntansi', mulai: '2018-09', selesai: '2021-08' }],
    jobs: [{ jabatan: 'Pelaksana Pemeriksaan Pajak', perusahaan: 'Direktorat Jenderal Pajak', tipe: 'Penuh Waktu', mulai: '2021-12', masih: true, ...BDG }], sma_org: [], orgs: [{ nama: 'Komunitas Literasi Keuangan', posisi: 'Relawan', mulai: '2022-01', masih: true }],
    ach: [], hobi: ['Menulis', 'Musik', 'Menonton Film'], mimpi: 'Menjadi konsultan pajak', motivasi: 'Jujur, cermat, dan berbagi.' },
  { name: 'Dimas Aryo Nugroho', username: 'dimasaryo', no: 'IKB-DEMO-04', angkatan: 2, color: ['#2E4A82', '#0D1F3C'], g: 'Laki-Laki', kawin: 'Kawin', agama: 'Islam', lahir: ['Way Kanan', '1993-01-30'], hp: '+6281915640404', sma: 'IPA', dom: BDG, ig: 'dimas.aryo', panggil: 'Dimas',
    edu: [{ kategori: 'Perguruan Tinggi', jenjang: 'Sarjana atau Setara', institusi: 'Universitas Indonesia', jurusan: 'Ilmu Komputer', mulai: '2011-08', selesai: '2015-07' }, { kategori: 'Perguruan Tinggi', jenjang: 'Magister', institusi: 'Institut Teknologi Bandung', jurusan: 'Informatika', mulai: '2016-08', selesai: '2018-08' }],
    jobs: [{ jabatan: 'Senior Software Engineer', perusahaan: 'Startup Teknologi Bandung', tipe: 'Penuh Waktu', mulai: '2019-02', masih: true, ...BDG }], sma_org: [{ nama: 'Klub Robotik', posisi: 'Anggota', mulai: '2009-07', selesai: '2010-06' }], orgs: [{ nama: 'Komunitas Developer Bandung', posisi: 'Pembicara', mulai: '2020-01', masih: true }],
    ach: [{ detail: 'Pembicara di konferensi teknologi nasional', tahun: '2022' }], hobi: ['Bermain Game', 'Membaca', 'Berbicara di Depan Umum'], mimpi: 'Membangun produk teknologi dari Lampung', motivasi: 'Terus belajar, terus berbagi.' },
  { name: 'Eka Safitri', username: 'ekasafitri', no: 'IKB-DEMO-05', angkatan: 11, color: ['#C4B975', '#132B52'], g: 'Perempuan', kawin: 'Belum Kawin', agama: 'Islam', lahir: ['Metro', '2003-05-09'], hp: '+6282185620505', sma: 'IPS', dom: MTR, ig: 'eka.safitri', panggil: 'Eka',
    edu: [{ kategori: 'Perguruan Tinggi', jenjang: 'Sarjana atau Setara', institusi: 'Universitas Gadjah Mada', jurusan: 'Psikologi', mulai: '2021-08', saat_ini: true }],
    jobs: [], sma_org: [{ nama: 'Paduan Suara Sekolah', posisi: 'Koordinator Sopran', mulai: '2019-07', selesai: '2020-06' }], orgs: [{ nama: 'BEM Fakultas Psikologi', posisi: 'Staf Kemahasiswaan', mulai: '2022-02', masih: true }],
    ach: [{ detail: 'Beasiswa Prestasi Akademik', tahun: '2022' }], hobi: ['Menyanyi', 'Fotografi', 'Kegiatan Sosial'], mimpi: 'Psikolog anak dan remaja', motivasi: 'Setiap orang layak didengar.' },
];

const initials = (n) => n.split(/\s+/).slice(0, 2).map((w) => w[0]).join('');
async function portrait(d) {
  const [c1, c2] = d.color; const ini = initials(d.name);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="600"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs><rect width="480" height="600" fill="url(#g)"/><circle cx="240" cy="230" r="82" fill="#fff" fill-opacity=".92"/><path d="M80 600c0-110 72-190 160-190s160 80 160 190z" fill="#fff" fill-opacity=".92"/><text x="240" y="262" font-family="sans-serif" font-size="78" font-weight="700" text-anchor="middle" fill="${c2}">${ini}</text></svg>`;
  return sharp(Buffer.from(svg)).webp({ quality: 82 }).toBuffer();
}
async function ceremony(d) {
  const [c1, c2] = d.color;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="800"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c2}"/><stop offset="1" stop-color="${c1}"/></linearGradient></defs><rect width="400" height="800" fill="url(#g)"/><circle cx="200" cy="170" r="58" fill="#fff" fill-opacity=".92"/><rect x="118" y="244" width="164" height="300" rx="46" fill="#fff" fill-opacity=".92"/><rect x="132" y="540" width="62" height="220" rx="24" fill="#fff" fill-opacity=".92"/><rect x="206" y="540" width="62" height="220" rx="24" fill="#fff" fill-opacity=".92"/><rect x="160" y="300" width="80" height="10" rx="5" fill="${c1}"/></svg>`;
  return sharp(Buffer.from(svg)).webp({ quality: 82 }).toBuffer();
}
async function putImg(buf) { const name = crypto.randomUUID() + '.webp'; await storage.put(name, buf); return name; }

async function seedDemo() {
  const hash = bcrypt.hashSync(PASSWORD, 10); let made = 0;
  for (const d of DEMO) {
    if (await q1('SELECT 1 FROM users WHERE username=?', d.username)) continue;
    const email = `${d.username}@contoh.id`;
    const id = (await run('INSERT INTO users(username,email,name,member_no,angkatan,password_hash,role,active,approval,must_change_password,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)', d.username, email, d.name, d.no, d.angkatan, hash, 'alumni', 1, 'Disetujui', 0, nowStr())).lastInsertRowid;
    const place = (x) => ({ prov: x.prov, kab: x.kab, kec: null, kel: null });
    const data = { identity: { nama_panggilan: d.panggil, jenis_kelamin: d.g, agama: d.agama, tempat_lahir: d.lahir[0], tanggal_lahir: d.lahir[1], whatsapp: d.hp, jurusan_sma: d.sma, status_kawin: d.kawin, sembunyikan_wa: false, sembunyikan_tiktok: false },
      education: d.edu.map((e) => ({ fakultas: '', institusi_lain: '', universitas: e.institusi, saat_ini: false, selesai: '', ...e })), jobs: d.jobs, orgs_sma_ada: d.sma_org.length ? 'ya' : 'tidak', orgs_sma: d.sma_org, orgs_ada: d.orgs.length ? 'ya' : 'tidak', orgs: d.orgs, achievements: d.ach,
      address: { ktp: null, domisili_list: [{ ...place(d.dom), kode_pos: '', alamat: '', mulai: '2020-01', selesai: '', saat_ini: true }] }, social: { email, linkedin: '', instagram: d.ig, tiktok: '' }, emergency: {},
      interests: { hobi: d.hobi, hobi_lain: '', karir_impian: d.mimpi, motivasi: d.motivasi } };
    await run('INSERT INTO user_profiles(user_id,data,photo,photo2,updated_at) VALUES(?,?,?,?,?)', id, JSON.stringify(data), await putImg(await portrait(d)), await putImg(await ceremony(d)), nowStr());
    if (d.pengurus) await run('INSERT OR IGNORE INTO org_members(code,name,member_no,period,position,division,sort_no,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)', 'DEMO-1', d.name, d.no, '2024-2027', d.pengurus, null, 1, 'Aktif', nowStr(), nowStr());
    made++;
  }
  return made;
}
/* hapus anggota demo (Nomor Anggota IKB-DEMO-*) dari database, mis. setelah pindah ke database produksi */
async function removeDemo() {
  const ids = (await q("SELECT id FROM users WHERE member_no LIKE 'IKB-DEMO-%'")).map((r) => r.id);
  for (const id of ids) { await run('DELETE FROM user_profiles WHERE user_id=?', id); await run('UPDATE master_alumni SET user_id=NULL WHERE user_id=?', id); await run('DELETE FROM users WHERE id=?', id); }
  await run("DELETE FROM org_members WHERE code='DEMO-1'");
  if (ids.length) console.log(`Anggota demo dihapus: ${ids.length}`);
}
module.exports = { seedDemo, removeDemo, PASSWORD };

if (require.main === module) { const { ready } = require('./db'); ready().then(seedDemo).then((n) => { console.log(`Anggota contoh dibuat: ${n} (kata sandi ${PASSWORD})`); process.exit(0); }).catch((e) => { console.error(e); process.exit(1); }); }
