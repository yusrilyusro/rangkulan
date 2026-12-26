'use strict';
/* Tes integrasi: server nyata + PGlite di memori. Jalankan: npm test */
process.env.PGLITE_DIR = 'memory';
process.env.ADMIN_PASSWORD = 'admin-pass-123';
process.env.DATA_DIR = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'rk-test-'));
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../server/index.js');

let server, base;
before(async () => { server = app.listen(0); await new Promise((r) => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}/api`; });
after(() => server.close());

/* klien kecil dengan cookie sesi */
function client() {
  let cookie = '';
  const call = async (method, url, body) => {
    const r = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  return { cookie: () => cookie, get: (u) => call('GET', u), post: (u, b) => call('POST', u, b ?? {}), put: (u, b) => call('PUT', u, b), del: (u) => call('DELETE', u) };
}
const login = async (username, password) => { const c = client(); const r = await c.post('/auth/login', { username, password }); assert.equal(r.status, 200, JSON.stringify(r.body)); return c; };
const MENU = ['home', 'dashboard', 'agenda', 'kolaborasi', 'alumni', 'galeri', 'struktur', 'kelengkapan', 'verifikasi']; const TERBUKA = Object.fromEntries(MENU.map((m) => [m, 'buka']));
const BAWAAN = { ...Object.fromEntries(MENU.map((m) => [m, 'penuh'])), home: 'dasar', agenda: 'dasar', struktur: 'dasar' };
let admin;
const ensureAdmin = async () => (admin ||= await login('admin', 'admin-pass-123'));
const COMPLETE = (over = {}) => ({ full_name: 'Alumni Contoh', angkatan: 5, identity: { nama_panggilan: 'Alumni', agama: 'Islam', golongan_darah: 'O', jenis_kelamin: 'Laki-Laki', whatsapp: '081234567890', tempat_lahir: 'Metro', tanggal_lahir: '1995-05-17', jurusan_sma: 'IPA', status_kawin: 'Belum Kawin' }, orgs_sma_ada: 'tidak', orgs_ada: 'tidak', edu_ada: 'tidak', jobs_ada: 'tidak', kontribusi_ada: 'tidak', emergency: { nama: 'Ibu', hubungan: 'Ayah', whatsapp: '081234567891' },
  address: { ktp: { prov: { kode: '18' }, kab: { kode: '18.71' }, kec: { kode: '18.71.01' }, kel: { kode: '18.71.01.1003' }, kode_pos: '35111', alamat: 'Jl. Contoh No. 1' }, domisili_list: [{ prov: { kode: '18' }, kab: { kode: '18.71' }, kec: { kode: '18.71.01' }, kel: { kode: '18.71.01.1003' }, kode_pos: '35111', alamat: 'Jl. Contoh No. 1', mulai: '2020-01', saat_ini: true }] }, social: { email: 'a@example.com', instagram: '@alumni' }, interests: { hobi: ['Membaca'], minat: ['Teknologi Informasi'], karir_impian: 'Peneliti', motivasi: 'Semangat' }, ...over });

test('login: admin awal berhasil, sandi salah ditolak', async () => {
  const c = client(); assert.equal((await c.post('/auth/login', { username: 'admin', password: 'salah' })).status, 401);
  const r = await c.post('/auth/login', { username: 'admin', password: 'admin-pass-123' }); assert.equal(r.status, 200); assert.equal(r.body.user.role, 'admin');
  await c.put('/settings', { akses_menu: TERBUKA }); // bawaan produksi: terkunci; tes lain mengandaikan terbuka
});

test('endpoint terlindungi menolak tamu (401)', async () => {
  const c = client(); for (const u of ['/auth/me', '/alumni', '/struktur', '/users', '/profile']) assert.equal((await c.get(u)).status, 401, u);
});

test('admin menambah anggota: Nomor Anggota IKB-<angkatan>-<urut> berurutan per angkatan', async () => {
  const a = await ensureAdmin();
  const r1 = await a.post('/users', { name: 'Ani Wulandari', angkatan: 3, member_no: 'ikb-0001', email: 'ani@example.com', password: 'sandi-awal-1' });
  const r2 = await a.post('/users', { name: 'Bima Sakti', angkatan: 3, member_no: 'IKB-0002', password: 'sandi-awal-1' });
  const r3 = await a.post('/users', { name: 'Cici Paramita', angkatan: 5, member_no: 'IKB-0003', password: 'sandi-awal-1' });
  assert.equal(r1.body.member_no, 'IKB-0001', 'Nomor Anggota diisi admin (huruf besar otomatis)'); assert.equal(r2.body.member_no, 'IKB-0002'); assert.equal(r3.body.member_no, 'IKB-0003');
  assert.equal((await a.post('/users', { name: 'Dobel Email', angkatan: 3, email: 'ANI@example.com', password: 'sandi-awal-1' })).status, 409, 'email duplikat (tanpa peka huruf) ditolak');
  assert.equal((await a.post('/users', { name: 'Dobel Nomor', angkatan: 3, member_no: 'IKB-0001', password: 'sandi-awal-1' })).status, 409, 'Nomor Anggota duplikat ditolak');
  assert.equal((await a.post('/users', { name: 'Tanpa Nomor', angkatan: 3, password: 'sandi-awal-1' })).body.member_no, null, 'Nomor Anggota boleh kosong');
  for (const bad of [2014, 12, 0, 'XI']) assert.equal((await a.post('/users', { name: 'Angkatan Salah', angkatan: bad, password: 'sandi-awal-1' })).status, 400, 'angkatan di luar daftar ditolak: ' + bad);
  const ref = (await client().get('/ref')).body; assert.equal(ref.ANGKATAN.length, 11); assert.equal(ref.ANGKATAN[0], 'Pratama Yaksa Yudha I'); assert.equal(ref.ANGKATAN[10], 'Garuda Daneswara XI'); assert.ok(ref.PTN.includes('Universitas Lampung') && ref.PTN.at(-1) === 'Lainnya' && ref.IKATAN_DINAS.at(-1) === 'Lainnya');
});

test('login dengan username atau email (Nomor Anggota tidak dipakai)', async () => {
  for (const id of ['aniwulandari', 'ani@example.com']) await login(id, 'sandi-awal-1');
  assert.equal((await client().post('/auth/login', { username: 'IKB-0001', password: 'sandi-awal-1' })).status, 401, 'Nomor Anggota tidak lagi dipakai untuk masuk');
});

test('pendaftaran mandiri: menunggu → tidak bisa login → disetujui → bernomor', async () => {
  const a = await ensureAdmin(); const c = client();
  const reg = await c.post('/auth/register', { name: 'Dodi Pratama', email: 'dodi@example.com', password: 'rahasia-dodi', angkatan: 9 }); assert.equal(reg.status, 201);
  const pend = await c.post('/auth/login', { username: 'dodi@example.com', password: 'rahasia-dodi' }); assert.equal(pend.status, 403); assert.match(pend.body.error, /menunggu/i);
  const row = (await a.get('/users?approval=Menunggu')).body.rows.find((u) => u.email === 'dodi@example.com'); assert.ok(row); assert.equal(row.member_no, null);
  const ok = await a.post(`/users/${row.id}/approve`); assert.equal(ok.status, 200); assert.equal(ok.body.member_no, null, 'persetujuan tidak membuat nomor otomatis');
  assert.equal((await c.post('/auth/login', { username: 'dodi@example.com', password: 'rahasia-dodi' })).status, 200);
  assert.equal((await a.put('/users/' + row.id, { member_no: 'IKB-0004' })).status, 200);
  assert.equal((await c.post('/auth/login', { username: 'IKB-0004', password: 'rahasia-dodi' })).status, 401, 'Nomor Anggota bukan identitas login'); assert.equal((await c.post('/auth/login', { username: 'dodi@example.com', password: 'rahasia-dodi' })).status, 200);
});

test('pendaftaran ditolak admin tidak dapat masuk', async () => {
  const a = await ensureAdmin(); const c = client();
  await c.post('/auth/register', { name: 'Eka Ditolak', email: 'eka@example.com', password: 'rahasia-eka', angkatan: 7 });
  const row = (await a.get('/users?approval=Menunggu')).body.rows.find((u) => u.email === 'eka@example.com');
  assert.equal((await a.post(`/users/${row.id}/reject`)).status, 200);
  assert.equal((await c.post('/auth/login', { username: 'eka@example.com', password: 'rahasia-eka' })).status, 403);
  assert.equal((await a.post(`/users/${row.id}/reject`)).status, 400, 'tidak bisa menolak dua kali');
});

test('pendaftaran: validasi dan penutupan pendaftaran mandiri', async () => {
  const a = await ensureAdmin(); const c = client();
  assert.equal((await c.post('/auth/register', { name: 'Fani', email: 'fani@example.com', password: 'pendek', angkatan: 8 })).status, 400);
  assert.equal((await c.post('/auth/register', { name: 'Fani Lestari', email: 'bukan-email', password: 'rahasia-fani', angkatan: 8 })).status, 400);
  await a.put('/settings', { open_registration: false });
  assert.equal((await c.post('/auth/register', { name: 'Fani Lestari', email: 'fani@example.com', password: 'rahasia-fani', angkatan: 8 })).status, 403);
  await a.put('/settings', { open_registration: true });
});

test('impor massal: melewati baris bermasalah dan melaporkan alasannya', async () => {
  const a = await ensureAdmin();
  const r = await a.post('/users/import', { password: 'sandi-impor-1', rows: [{ name: 'Gani Impor', angkatan: 4, member_no: 'IKB-0100' }, { name: 'Hana Impor', angkatan: 99 }, { name: '', angkatan: 4 }, { name: 'Gani Impor', angkatan: 4 }] });
  assert.equal(r.status, 201); assert.equal(r.body.created, 2, 'nama sama boleh (username dibuat unik)'); assert.equal(r.body.skipped.length, 2);
  assert.equal((await a.post('/users/import', { password: 'pendek', rows: [{ name: 'X Y', angkatan: 4 }] })).status, 400);
});

test('kewenangan alumni: tidak bisa mengelola pengguna, struktur, atau pemantauan', async () => {
  const al = await login('ani@example.com', 'sandi-awal-1');
  for (const [m, u, b] of [['get', '/users'], ['post', '/users', { name: 'X Y', angkatan: 4, password: 'sandi-awal-1' }], ['put', '/settings', { org_name: 'Hack' }], ['get', '/audit'], ['get', '/profile-progress'], ['post', '/struktur', { name: 'X', period: '2024-2027', position: 'Ketua Umum' }]])
    assert.equal((await al[m](u, b)).status, 403, `${m} ${u}`);
});

test('profil: draf boleh tidak lengkap; simpan penuh menolak isian wajib kosong', async () => {
  const al = await login('ani@example.com', 'sandi-awal-1');
  assert.equal((await al.put('/profile', { draft: true, identity: { jenis_kelamin: 'Perempuan' } })).status, 200);
  const r = await al.put('/profile', { draft: false, identity: { jenis_kelamin: 'Perempuan' } }); assert.equal(r.status, 400); assert.match(r.body.error, /Nama panggilan/);
  const me = (await al.get('/profile')).body; assert.ok(me.progress.pct < 100); assert.ok(me.progress.missing.includes('Foto profil') && !me.progress.missing.some((m) => /seremoni/i.test(m)) && me.progress.missing.includes('Angkatan') === false);
});

test('profil: hanya satu domisili terkini tersimpan (data lama dengan riwayat dipangkas)', async () => {
  const al = await login('bimasakti', 'sandi-awal-1'); const put = (dl) => al.put('/profile', { draft: true, address: { domisili_list: dl } });
  const lama = { prov: { kode: '18' }, kab: { kode: '18.71' }, mulai: '2015-08' }, kini = { prov: { kode: '18' }, kab: { kode: '18.71' }, kec: { kode: '18.71.01' }, saat_ini: true };
  assert.equal((await put([lama, kini])).status, 200);
  const g = (await al.get('/profile')).body.profile.address.domisili_list; assert.equal(g.length, 1); assert.equal(g[0].saat_ini, true); assert.equal(g[0].kec.kode, '18.71.01'); assert.equal(g[0].mulai, undefined, 'tanpa durasi');
  assert.equal((await put([{ ...lama, kab: { kode: '99.99' } }])).status, 400, 'wilayah tidak valid');
  assert.equal((await put([lama])).status, 200); assert.equal((await al.get('/profile')).body.profile.address.domisili_list.length, 1);
  assert.equal((await put([])).status, 200);
});

test('profil: validasi format (WhatsApp, tanggal lahir, wilayah, Instagram)', async () => {
  const al = await login('bimasakti', 'sandi-awal-1'); const put = (over) => al.put('/profile', { draft: true, ...over });
  assert.equal((await put({ identity: { whatsapp: '12345' } })).status, 400);
  assert.equal((await put({ identity: { tanggal_lahir: '2999-01-01' } })).status, 400);
  assert.equal((await put({ identity: { tanggal_lahir: '1995-02-31' } })).status, 400);
  assert.equal((await put({ address: { domisili_list: [{ prov: { kode: '18' }, kab: { kode: '32.01' }, saat_ini: true }] } })).status, 400, 'kota harus anak dari provinsi');
  assert.equal((await put({ social: { instagram: 'ada spasi!' } })).status, 400);
  const ok = await put({ identity: { whatsapp: '0812-3456-7890' }, social: { instagram: 'https://instagram.com/bima.s' } });
  assert.equal(ok.status, 200); assert.equal(ok.body.profile.identity.whatsapp, '+6281234567890'); assert.equal(ok.body.profile.social.instagram, 'bima.s');
});

test('profil tanpa foto tidak bisa 100%; direktori menyembunyikan kontak sesuai pilihan privasi', async () => {
  const cici = await login('ciciparamita', 'sandi-awal-1'); assert.equal((await cici.post('/auth/email', { email: 'cici@example.com', current: 'sandi-awal-1' })).status, 200);
  const r = await cici.put('/profile', { draft: true, ...COMPLETE({ identity: { ...COMPLETE().identity, sembunyikan_wa: true, sembunyikan_tiktok: true }, social: { email: 'a@example.com', instagram: '@alumni', tiktok: '@cici' } }) }); assert.equal(r.status, 200);
  const viewer = await login('ani@example.com', 'sandi-awal-1'); const a = await ensureAdmin();
  const hidden = (await viewer.get('/alumni/IKB-0003')).body; assert.equal(hidden.kontak_disembunyikan, true); assert.equal(hidden.kontak.whatsapp, ''); assert.equal(hidden.kontak.tiktok, ''); assert.equal(hidden.kontak.email, 'cici@example.com', 'email akun selalu tampil, bukan email dari isian profil'); assert.equal(hidden.kontak.instagram, 'alumni', 'Instagram selalu tampil');
  { const ak = (await a.get('/alumni/IKB-0003')).body.kontak; assert.equal(ak.whatsapp, '+6281234567890', 'admin tetap melihat WhatsApp'); assert.equal(ak.tiktok, 'cici'); }
  await cici.put('/profile', { draft: true, ...COMPLETE({ social: { email: 'a@example.com', instagram: '@alumni', tiktok: '@cici' } }) });
  { const k = (await viewer.get('/alumni/IKB-0003')).body.kontak; assert.equal(k.whatsapp, '+6281234567890'); assert.equal(k.tiktok, 'cici'); }
});

test('direktori: cari, filter angkatan, nomor tidak valid → 404', async () => {
  const v = await login('ani@example.com', 'sandi-awal-1');
  const all = (await v.get('/alumni?limit=60')).body; assert.ok(all.total >= 5);
  const k = (await v.get('/alumni?angkatan=3')).body; assert.ok(k.rows.length >= 2 && k.rows.every((r) => r.angkatan === 3));
  assert.equal((await v.get('/alumni?q=zzzz-tidak-ada')).body.total, 0);
  assert.equal((await v.get('/alumni/NGAWUR')).status, 404); assert.equal((await v.get('/alumni/IKB-2099-0001')).status, 404);
  assert.ok(!JSON.stringify(all.rows).includes('password'), 'tidak membocorkan data sensitif');
});

test('ulang tahun: hanya bulan-tanggal, tanpa tahun lahir', async () => {
  const v = await login('ani@example.com', 'sandi-awal-1'); const r = (await v.get('/ulang-tahun?bulan=5')).body;
  const cici = r.rows.find((x) => x.member_no === 'IKB-0003'); assert.ok(cici); assert.equal(cici.tanggal, '17'); assert.ok(!JSON.stringify(r).includes('1995'));
});

test('struktur: admin CRUD, alumni hanya membaca; status Pengurus mengikuti struktur', async () => {
  const a = await ensureAdmin(); const v = await login('ani@example.com', 'sandi-awal-1');
  assert.equal((await a.post('/struktur', { period: '2024', position: 'Ketua Umum', member_no: 'IKB-0001' })).status, 400, 'format periode');
  assert.equal((await a.post('/struktur', { period: '2024-2027', position: 'Ketua Umum', member_no: 'IKB-9999' })).status, 400, 'nomor anggota tak dikenal');
  const c = await a.post('/struktur', { period: '2024-2027', position: 'Ketua Umum', member_no: 'IKB-0001' }); assert.equal(c.status, 201);
  const s = (await v.get('/struktur')).body; assert.equal(s.period, '2024-2027'); assert.equal(s.rows[0].name, 'Ani Wulandari');
  assert.equal((await v.get('/alumni/IKB-0001')).body.status, 'Pengurus');
  assert.equal((await a.put('/users/' + (await a.get('/users?q=Ani')).body.rows[0].id, { dir_label: 'Almarhum' })).status, 200);
  assert.equal((await v.get('/alumni/IKB-0001')).body.status, 'Almarhum', 'label manual admin menimpa otomatis');
  assert.equal((await a.del('/struktur/' + c.body.id)).status, 200);
});

test('angkatan: daftar 11 angkatan; admin menetapkan Ketua/Koordinator, alumni hanya membaca', async () => {
  const a = await ensureAdmin(); const v = await login('ani@example.com', 'sandi-awal-1');
  const d = (await v.get('/angkatan')).body; assert.equal(d.rows.length, 11); assert.deepEqual(d.jabatan, ['Ketua Angkatan', 'Koordinator Penanggung Jawab']);
  assert.equal((await v.post('/angkatan/pj', { angkatan: 3, member_no: 'IKB-0002', jabatan: 'Ketua Angkatan' })).status, 403);
  assert.equal((await a.post('/angkatan/pj', { angkatan: 12, member_no: 'IKB-0002', jabatan: 'Ketua Angkatan' })).status, 400, 'angkatan di luar 1-11');
  assert.equal((await a.post('/angkatan/pj', { angkatan: 3, member_no: 'IKB-9999', jabatan: 'Ketua Angkatan' })).status, 400, 'nomor tak dikenal');
  assert.equal((await a.post('/angkatan/pj', { angkatan: 3, member_no: 'IKB-0002', jabatan: 'Bendahara' })).status, 400, 'jabatan tak dikenal');
  const c = await a.post('/angkatan/pj', { angkatan: 3, member_no: 'IKB-0002', jabatan: 'Ketua Angkatan' }); assert.equal(c.status, 201);
  assert.equal((await a.post('/angkatan/pj', { angkatan: 3, member_no: 'IKB-0002', jabatan: 'Ketua Angkatan' })).status, 409);
  const r3 = (await v.get('/angkatan')).body.rows[2]; assert.equal(r3.pj[0].name, 'Bima Sakti'); assert.ok('persen' in r3);
  assert.equal((await a.del('/angkatan/pj/' + c.body.id)).status, 200);
  assert.equal((await v.get('/angkatan')).body.rows[2].pj.length, 0);
});

test('angkatan: persen = profil 100% / total manual; logo hanya admin', async () => {
  const a = await ensureAdmin(); const v = await login('ani@example.com', 'sandi-awal-1');
  assert.equal((await a.put('/kelengkapan-total', { totals: { 3: 4 } })).status, 200);
  const r = (await v.get('/angkatan')).body.rows; assert.equal(r[2].jumlah, 4); assert.equal(r[2].persen, 0); assert.equal(r[0].jumlah, null); assert.equal(r[0].persen, 0);
  assert.equal((await v.post('/angkatan/3/logo', {})).status, 403);
  assert.equal((await a.post('/angkatan/99/logo', {})).status, 400);
});

test('ganti kata sandi: wajib sandi lama, minimal 8 karakter, harus berbeda', async () => {
  const c = await login('ciciparamita', 'sandi-awal-1');
  assert.equal((await c.post('/auth/password', { current: 'salah', next: 'baru-12345' })).status, 400);
  assert.equal((await c.post('/auth/password', { current: 'sandi-awal-1', next: 'pendek' })).status, 400);
  assert.equal((await c.post('/auth/password', { current: 'sandi-awal-1', next: 'sandi-awal-1' })).status, 400);
  assert.equal((await c.post('/auth/password', { current: 'sandi-awal-1', next: 'sandi-baru-1' })).status, 200);
  await login('ciciparamita', 'sandi-baru-1');
});

test('akses menu: syarat dasar dan 100% per menu, setelan admin, data terkunci tidak dikirim', async () => {
  const a = await ensureAdmin(); assert.deepEqual(require('../server/akses').BAWAAN, BAWAAN); await a.put('/settings', { akses_menu: BAWAAN });
  const url = { home: '/pengumuman', agenda: '/agenda', struktur: '/struktur', dashboard: '/dashboard-stat', alumni: '/alumni', galeri: '/galeri', kolaborasi: '/kolaborasi' };
  const al = await login('bimasakti', 'sandi-awal-1'); const cek = async (c = al) => { const o = {}; for (const [m, u] of Object.entries(url)) o[m] = (await c.get(u)).status; return o; }; const semua = (v) => Object.fromEntries(Object.keys(url).map((m) => [m, v]));
  try {
    assert.deepEqual(await cek(), semua(403)); const r = await al.get('/alumni'); assert.deepEqual([r.body.locked, r.body.syarat, r.body.rows], [true, 'penuh', undefined]); assert.equal((await al.get('/agenda')).body.syarat, 'dasar');
    for (const u of ['/profile', '/profile/opsi-kerja', '/wilayah', '/negara', '/auth/me', '/settings']) assert.equal((await al.get(u)).status, 200, u + ' tetap terbuka'); assert.deepEqual(await cek(a), semua(200), 'admin bebas');
    for (const u of ['/ulang-tahun?bulan=1', '/kegiatan?bulan=2026-01', '/agenda-notif', '/angkatan', '/peta', '/kampus-data', '/alumni-ringkasan', '/berpulang', '/kolaborasi/hitung', '/galeri/alumni', '/ALUMNI', '/alumni/', '/tidak-ada']) assert.equal((await al.get(u)).status, 403, u);
    assert.equal((await al.put('/agenda/1/rsvp', { status: 'hadir' })).body.locked, true, 'RSVP ikut terkunci');
    // Identitas + Alamat tanpa foto belum cukup; dengan foto, menu dasar terbuka
    const { identity, address, social } = COMPLETE(); assert.equal((await al.put('/profile', { draft: true, angkatan: 5, identity, address, social })).status, 200); assert.equal((await al.post('/auth/email', { email: 'bima.uji@example.com', current: 'sandi-awal-1' })).status, 200); assert.equal((await al.get('/agenda')).status, 403, 'foto belum ada');
    const { run } = require('../server/db'); await run("UPDATE user_profiles SET photo='uji.jpg' WHERE user_id=(SELECT id FROM users WHERE username='bimasakti')");
    assert.deepEqual(await cek(), { ...semua(403), home: 200, agenda: 200, struktur: 200 }); assert.notEqual((await al.put('/agenda/999999/rsvp', { status: 'hadir' })).status, 403);
    const me = (await al.get('/auth/me')).body; assert.equal(me.user.email, 'bima.uji@example.com'); assert.deepEqual([me.akses.home, me.akses.galeri], [{ syarat: 'dasar', ok: true }, { syarat: 'penuh', ok: false }]); assert.equal(me.progress.bagian.find((b) => b.key === 'foto').kosong, 0);
    // setelan admin per menu; menu lain tidak ikut berubah
    assert.equal((await a.put('/settings', { akses_menu: { galeri: 'buka', agenda: 'penuh' } })).status, 200); assert.deepEqual(await cek(), { ...semua(403), home: 200, struktur: 200, galeri: 200 });
    for (const x of [{ galeri: 'bebas' }, { asing: 'buka' }, { constructor: 'buka' }, 'buka', null]) assert.equal((await a.put('/settings', { akses_menu: x })).status, 400, JSON.stringify(x)); assert.equal((await al.put('/settings', { akses_menu: TERBUKA })).status, 403);
  } finally { await a.put('/settings', { akses_menu: TERBUKA }); }
});

test('akun dinonaktifkan tidak dapat masuk; admin tidak dapat menurunkan diri sendiri', async () => {
  const a = await ensureAdmin(); const u = (await a.get('/users?q=Bima')).body.rows[0];
  assert.equal((await a.put('/users/' + u.id, { active: false })).status, 200);
  assert.equal((await client().post('/auth/login', { username: 'bimasakti', password: 'sandi-awal-1' })).status, 403);
  const me = (await a.get('/auth/me')).body.user; assert.equal((await a.put('/users/' + me.id, { role: 'alumni' })).status, 400);
});

test('pemantauan kelengkapan & ekspor tersedia untuk admin', async () => {
  const a = await ensureAdmin(); const p = (await a.get('/profile-progress')).body;
  assert.ok(p.summary.total >= 5); assert.equal(p.summary.total, p.summary.lengkap + p.summary.belum_lengkap + p.summary.belum_mulai);
  const x = await fetch(base + '/profile-progress/export?format=csv', { headers: { Cookie: (await (async () => { const r = await fetch(base + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: 'admin-pass-123' }) }); return r.headers.get('set-cookie').split(';')[0]; })()) } });
  assert.equal(x.status, 200); assert.match(await x.text(), /Pemantauan Kelengkapan Profil/);
});

test('jejak audit mencatat tindakan penting', async () => {
  const a = await ensureAdmin(); const d = (await a.get('/audit?limit=100')).body; const acts = new Set(d.rows.map((r) => r.action));
  for (const k of ['LOGIN', 'LOGIN_GAGAL', 'BUAT', 'DAFTAR', 'SETUJUI', 'TOLAK', 'IMPOR']) assert.ok(acts.has(k), 'audit ' + k);
  assert.ok(!JSON.stringify(d.rows).includes('sandi-awal-1'), 'kata sandi tidak pernah masuk log');
});

test('profil baru: jurusan SMA hanya IPA/IPS, status perkawinan, angkatan bernama', async () => {
  const al = await login('ciciparamita', 'sandi-baru-1'); const put = (over) => al.put('/profile', { draft: true, ...over });
  assert.equal((await put({ identity: { jurusan_sma: 'Bahasa' } })).status, 400);
  assert.equal((await put({ identity: { status_kawin: 'Menikah' } })).status, 400);
  for (const s of ['Belum Kawin', 'Kawin', 'Cerai Hidup', 'Cerai Mati']) assert.equal((await put({ identity: { status_kawin: s } })).status, 200, s);
  assert.equal((await put({ angkatan: 12 })).status, 400);
  const r = await put({ angkatan: 6 }); assert.equal(r.status, 200); assert.equal(r.body.account.angkatan, 6);
});

test('pendidikan: kategori disimpulkan dari institusi; periode cukup tahun; "Lainnya" wajib diketik; tanpa pertanyaan Ya/Tidak', async () => {
  const al = await login('ciciparamita', 'sandi-baru-1'); const put = (education) => al.put('/profile', { draft: true, education });
  const ok = { kategori: 'Perguruan Tinggi', jenjang: 'Sarjana atau Setara', institusi: 'Universitas Lampung', jurusan: 'Teknik', mulai: '2013-08', selesai: '2017-07' };
  assert.equal((await put([ok])).status, 200);
  const th = await put([{ jenjang: 'Diploma', institusi: 'Universitas Lampung', fakultas: 'Teknik', jurusan: 'Sipil', mulai: '2013', selesai: '2013-07' }]); assert.equal(th.status, 200, JSON.stringify(th.body)); assert.equal(th.body.profile.education[0].kategori, 'Perguruan Tinggi'); assert.equal(th.body.profile.education[0].mulai, '2013');
  assert.equal((await put([{ ...ok, institusi: 'Kampus Karangan' }])).status, 400, 'institusi di luar daftar harus lewat Lainnya'); assert.equal((await put([{ ...ok, mulai: '2018', selesai: '2017' }])).status, 400, 'selesai sebelum mulai');
  assert.equal((await put([{ ...ok, jenjang: 'S1' }])).status, 400, 'jenjang lama ditolak');
  assert.equal((await put([{ ...ok, mulai: '2013-08-01' }])).status, 400, 'periode hanya tahun (atau tahun-bulan data lama)');
  const lain = await put([{ ...ok, institusi: 'Lainnya', institusi_lain: 'Kampus Swasta X' }]); assert.equal(lain.status, 200); assert.equal(lain.body.profile.education[0].universitas, 'Kampus Swasta X');
  const dinas = await put([{ jenjang: 'Diploma', institusi: 'Politeknik Keuangan Negara STAN (PKN STAN)', jurusan: 'Akuntansi', mulai: '2013', saat_ini: true }]); assert.equal(dinas.status, 200); assert.equal(dinas.body.profile.education[0].kategori, 'Ikatan Dinas');
  const me = (await al.get('/profile')).body; assert.ok(!me.progress.missing.some((m) => /Pendidikan lanjutan/.test(m)), 'tidak ada pertanyaan Ya/Tidak pendidikan');
  await put([{ ...ok, institusi: 'Lainnya', institusi_lain: '' }]); assert.ok((await al.get('/profile')).body.progress.missing.includes('Pendidikan lanjut 1: Nama institusi'));
});

test('organisasi SMA Kebangsaan dan organisasi lain: wajib jawab Ya/Tidak; "Ya" wajib minimal satu entri', async () => {
  const al = await login('ciciparamita', 'sandi-baru-1'); const miss = async () => (await al.get('/profile')).body.progress.missing;
  await al.put('/profile', { draft: true, orgs_sma_ada: '', orgs_ada: '' }); let m = await miss();
  assert.ok(m.some((x) => /organisasi SMA Kebangsaan: pilih/i.test(x)) && m.some((x) => /Organisasi lain: pilih/.test(x)));
  await al.put('/profile', { draft: true, orgs_sma_ada: 'ya', orgs_sma: [], orgs_ada: 'ya', orgs: [] }); m = await miss();
  assert.ok(m.some((x) => /SMA Kebangsaan: isi minimal/.test(x)) && m.some((x) => /Organisasi lain: isi minimal/.test(x)));
  const r = await al.put('/profile', { draft: true, orgs_sma_ada: 'ya', orgs_sma: [{ nama: 'OSIS', posisi: 'Ketua', mulai: '2011-07', selesai: '2012-06' }], orgs_ada: 'tidak', orgs: [{ nama: 'x' }] });
  assert.equal(r.body.profile.orgs_sma[0].nama, 'OSIS'); assert.deepEqual(r.body.profile.orgs, [], '"Tidak" mengosongkan daftar'); assert.equal((await al.put('/profile', { draft: true, orgs_sma_ada: 'ya', orgs_sma: [{ nama: 'OSIS', mulai: '2011-13' }] })).status, 400);
  const d = (await login('ani@example.com', 'sandi-awal-1')).get; assert.deepEqual((await (await login('ani@example.com', 'sandi-awal-1')).get('/alumni/IKB-0003')).body.organisasi_sma, [{ t: 'Ketua · OSIS', y: '2011 - 2012' }]); void d;
});

test('profil: field baru (remote, luar negeri, sosmed), progres per bagian, dan detail alamat lama dipertahankan', async () => {
  const al = await login('ciciparamita', 'sandi-baru-1'); const put = (over) => al.put('/profile', { draft: true, ...over });
  const kerja = { jabatan: 'Analis', perusahaan: 'PT  Contoh Maju', bagian: 'Data', sektor: 'Pendidikan', tipe: 'Kontrak', mulai: '2020', masih: true, remote: true };
  let r = await put({ jobs: [{ ...kerja, luar_negeri: true, negara: 'DE', kota_ln: 'Berlin' }] }); assert.equal(r.status, 200, JSON.stringify(r.body)); const j = r.body.profile.jobs[0]; assert.equal(j.remote, true); assert.equal(j.negara, 'DE'); assert.equal(j.kategori, ''); assert.ok(!r.body.progress.missing.some((m) => /^Pekerjaan 1/.test(m)), 'kategori tidak lagi wajib');
  assert.equal((await put({ jobs: [{ ...kerja, luar_negeri: true, negara: 'XX' }] })).status, 400); r = await put({ jobs: [{ ...kerja, luar_negeri: true, negara: '' }] }); assert.ok(r.body.progress.missing.includes('Pekerjaan 1: Negara'));
  const sos = (akun) => put({ social: { email: 'a@example.com', akun } });
  r = await sos([{ platform: 'facebook', akun: 'https://m.facebook.com/cici.p' }, { platform: 'twitter', akun: 'https://x.com/cici_p' }, { platform: 'threads', akun: 'https://www.threads.net/@cici' }, { platform: 'lainnya', nama: 'YouTube', akun: '@cicitube' }]); assert.equal(r.status, 200, JSON.stringify(r.body));
  const s = r.body.profile.social; assert.deepEqual([s.facebook, s.twitter, s.threads, s.instagram, s.lainnya], ['cici.p', 'cici_p', 'cici', '', [{ nama: 'YouTube', akun: '@cicitube' }]]);
  r = await sos([{ platform: 'facebook', akun: 'facebook.com/profile.php?id=1000123' }]); assert.equal(r.body.profile.social.facebook, 'https://facebook.com/profile.php?id=1000123');
  assert.equal((await sos([{ platform: 'tiktok', akun: 'a1' }, { platform: 'tiktok', akun: 'a2' }])).status, 400, 'platform ganda'); assert.equal((await sos([{ platform: 'friendster', akun: 'x' }])).status, 400); assert.equal((await sos([{ platform: 'lainnya', akun: 'x' }])).status, 400);
  const penuh = COMPLETE().address, kec = { prov: { kode: '18' }, kab: { kode: '18.71' }, kec: { kode: '18.71.01' } }; await put({ address: penuh });
  r = await put({ address: { ktp: kec, domisili_list: [{ ...kec, saat_ini: true }] } }); assert.equal(r.body.profile.address.ktp.kel.kode, '18.71.01.1003', 'kelurahan lama tidak hilang'); assert.equal(r.body.profile.address.domisili_list[0].kode_pos, '35111');
  r = await put({ address: { ktp: { ...kec, kec: { kode: '18.71.02' } }, domisili_list: [] } }); assert.equal(r.body.profile.address.ktp.kel, null, 'kecamatan berganti: kelurahan lama dibuang');
  assert.deepEqual(r.body.progress.bagian.map((b) => b.key), ['identitas', 'foto', 'alamat', 'pendidikan', 'pekerjaan', 'pencapaian', 'organisasi', 'minat', 'darurat', 'sosmed']); assert.equal(r.body.progress.bagian[9].total, 0, 'media sosial opsional');
});

test('kelengkapan 100% butuh foto profil; foto seremoni opsional', async () => {
  const sharp = require('sharp'); const png = await sharp({ create: { width: 64, height: 96, channels: 3, background: '#335' } }).png().toBuffer();
  const al = await login('ciciparamita', 'sandi-baru-1'); const up = async (kind) => { const fd = new FormData(); fd.append('file', new Blob([png], { type: 'image/png' }), 'f.png'); const r = await fetch(`${base}/profile/photo?kind=${kind}`, { method: 'POST', headers: { Cookie: al.cookie() }, body: fd }); return r.status; };
  await al.put('/profile', { draft: true, ...COMPLETE({ angkatan: 6, orgs_sma_ada: 'tidak' }) });
  assert.deepEqual((await al.get('/profile')).body.progress.missing, ['Foto profil']); assert.equal(await up('photo'), 201); let p = (await al.get('/profile')).body; assert.equal(p.progress.pct, 100); assert.ok(p.photo && !p.photo2);
  assert.equal(await up('seremoni'), 201); p = (await al.get('/profile')).body; assert.equal(p.progress.pct, 100); assert.ok(p.photo2);
  assert.equal((await al.put('/profile', { draft: false, ...COMPLETE({ angkatan: 6 }) })).status, 200, 'simpan penuh berhasil saat lengkap');
  const det = (await (await login('ani@example.com', 'sandi-awal-1')).get('/alumni/IKB-0003')).body; assert.ok(det.foto_seremoni); assert.equal(det.status_kawin, 'Belum Kawin');
  const x = await fetch(`${base}/profile/photo?kind=seremoni`, { method: 'DELETE', headers: { Cookie: al.cookie() } }); assert.equal(x.status, 200); assert.equal((await al.get('/profile')).body.photo2, null);
});

test('verifikator: admin menunjuk anggota untuk satu angkatan; hanya angkatan itu yang bisa disetujui/ditolak', async () => {
  const a = await ensureAdmin(); const v = await login('ciciparamita', 'sandi-baru-1'); const pub = client();
  assert.equal((await v.get('/verifikasi')).status, 403, 'belum jadi verifikator');
  await pub.post('/auth/register', { name: 'Pendaftar Enam', email: 'enam@example.com', password: 'rahasia-enam', angkatan: 6 });
  await pub.post('/auth/register', { name: 'Pendaftar Tujuh', email: 'tujuh@example.com', password: 'rahasia-tujuh', angkatan: 7 });
  const pend = (await a.get('/users?approval=Menunggu')).body.rows; const p6 = pend.find((x) => x.email === 'enam@example.com'), p7 = pend.find((x) => x.email === 'tujuh@example.com');
  const cici = (await a.get('/users?q=Cici')).body.rows[0];
  assert.equal((await v.put('/verifikator/' + cici.id, { angkatan: 6 })).status, 403, 'hanya admin yang menunjuk');
  assert.equal((await a.put('/verifikator/' + cici.id, { angkatan: 99 })).status, 400);
  assert.equal((await a.put('/verifikator/' + cici.id, { angkatan: 6 })).status, 200);
  assert.equal((await a.get('/verifikator')).body.rows[0].verif_angkatan, 6);
  assert.equal((await v.get('/auth/me')).body.user.verif_angkatan, 6);
  const list = (await v.get('/verifikasi')).body; assert.ok(list.rows.every((x) => x.angkatan === 6) && list.rows.some((x) => x.id === p6.id) && !list.rows.some((x) => x.id === p7.id));
  assert.equal((await v.post(`/users/${p7.id}/approve`)).status, 403, 'angkatan lain ditolak');
  assert.equal((await v.post(`/users/${p7.id}/reject`)).status, 403);
  assert.equal((await v.post(`/users/${p6.id}/approve`)).status, 200); assert.equal((await pub.post('/auth/login', { username: 'enam@example.com', password: 'rahasia-enam' })).status, 200);
  assert.equal((await v.get('/users')).status, 403, 'tidak mendapat akses admin lain');
  assert.equal((await a.del('/verifikator/' + cici.id)).status, 200); assert.equal((await v.post(`/users/${p7.id}/approve`)).status, 403, 'hak dicabut');
  assert.equal((await a.post(`/users/${p7.id}/approve`)).status, 200, 'admin tetap bisa semua angkatan');
});

test('cek email: data master → aktivasi tanpa verifikasi, reset sandi, pendaftar baru masuk verifikasi', async () => {
  const ExcelJS = require('exceljs'); const { outbox } = require('../server/mail'); const adm = await ensureAdmin();
  const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('Data Alumni');
  const H = ['Angkatan', 'Gelar Depan', 'Nama Lengkap (tanpa gelar)', 'Gelar Belakang', 'Jenis Kelamin', 'Nomor WhatsApp', 'Domisili: Provinsi', 'Domisili: Kota/Kabupaten', 'Email', 'Kategori Pekerjaan', 'Jabatan', 'Jenjang', 'Institusi', 'Hobi (pisahkan dengan koma)', 'Minat (pisahkan dengan koma)'];
  ws.addRow([...H.slice(0, 9).map(() => 'IDENTITAS'), 'PEKERJAAN', 'PEKERJAAN', 'PENDIDIKAN', 'PENDIDIKAN', 'MINAT', 'MINAT']); ws.addRow(H);
  ws.addRow(['Dhevandra IV', 'Dr.', 'Sari Master', 'S.Kom', 'Perempuan', '081234567801', 'Lampung', 'Kota Bandar Lampung', 'Sari.Master@Contoh.id', 'ASN', 'Analis', 'Magister', 'Universitas Brawijaya', 'Olahraga, Menari', 'Hukum, Teknologi Informasi']); ws.addRow(['Lokeswara VII', '', 'Tanpa Email', '', 'Laki-Laki', '', '', '', '']);
  const buf = Buffer.from(await wb.xlsx.writeBuffer()); const fd = new FormData(); fd.append('file', new Blob([buf]), 'm.xlsx');
  const imp = await fetch(base + '/master/import', { method: 'POST', body: fd, headers: { cookie: adm.cookie() } }); const ij = await imp.json(); assert.equal(imp.status, 200, JSON.stringify(ij)); assert.equal(ij.total, 2); assert.equal(ij.beremail, 1);
  const c = client(); const token = (m) => /token=([0-9a-f]{64})/.exec(m.html)[1];
  outbox.length = 0; assert.equal((await c.post('/auth/cek-email', { email: 'sari.master@contoh.id' })).body.status, 'kirim'); assert.equal(outbox.length, 1); assert.equal(outbox[0].to, 'sari.master@contoh.id');
  const t = token(outbox[0]); assert.equal((await c.get('/auth/aktivasi?token=' + t)).body.name, 'Sari Master');
  assert.equal((await c.post('/auth/aktivasi', { token: t, password: 'pendek' })).status, 400);
  const act = await c.post('/auth/aktivasi', { token: t, password: 'sandi-baru-123' }); assert.equal(act.status, 200, JSON.stringify(act.body)); assert.equal(act.body.user.angkatan, 4);
  const pr = (await c.get('/profile')).body.profile; assert.equal(pr.identity.gelar_depan, 'Dr.'); assert.equal(pr.identity.whatsapp, '+6281234567801'); assert.equal(pr.address.domisili_list[0].kab.nama, 'Kota Bandar Lampung'); assert.equal(pr.jobs[0].kategori, 'ASN'); assert.equal(pr.education[0].jenjang, 'Magister'); assert.equal(pr.education[0].institusi, 'Universitas Brawijaya'); assert.deepEqual(pr.interests.hobi, ['Olahraga']); assert.deepEqual(pr.interests.minat, ['Hukum', 'Teknologi Informasi']);
  assert.equal((await c.put('/profile', { draft: true, jobs: [{ kategori: 'Pengangguran' }] })).status, 400); assert.equal((await c.put('/profile', { draft: true, interests: { minat: ['Ngawur'] } })).status, 400); assert.equal((await c.put('/profile', { draft: true, jobs: [{ kategori: 'BUMN', jabatan: 'Staf' }], interests: { hobi: ['Musik'], minat: ['Hukum', 'Lainnya'], minat_lain: 'Mediasi' } })).status, 200);
  assert.equal((await c.post('/auth/aktivasi', { token: t, password: 'sandi-baru-123' })).status, 400, 'tautan sekali pakai');
  assert.equal((await client().post('/auth/login', { username: 'sari.master@contoh.id', password: 'sandi-baru-123' })).status, 200);
  // akun sudah ada → tautan atur ulang sandi
  outbox.length = 0; assert.equal((await client().post('/auth/cek-email', { email: 'sari.master@contoh.id' })).body.status, 'sudah_ada'); assert.equal(outbox.length, 0, 'cek-email tidak kirim email'); assert.equal((await client().post('/auth/lupa', { email: 'sari.master@contoh.id' })).body.status, 'kirim'); const rt = token(outbox[0]); assert.match(outbox[0].subject, /kata sandi/i);
  assert.equal((await client().post('/auth/aktivasi', { token: rt, password: 'sandi-reset-456' })).status, 200);
  assert.equal((await client().post('/auth/login', { username: 'sari.master@contoh.id', password: 'sandi-reset-456' })).status, 200);
  // email belum ada → form daftar; pendaftaran baru butuh verifikasi, lalu email setuju
  assert.equal((await client().post('/auth/cek-email', { email: 'orangbaru@contoh.id' })).body.status, 'daftar');
  const reg = await client().post('/auth/register', { name: 'Orang Baru', email: 'orangbaru@contoh.id', angkatan: 6, password: 'sandi-orang-1' }); assert.equal(reg.status, 201, JSON.stringify(reg.body));
  assert.equal((await client().post('/auth/login', { username: 'orangbaru@contoh.id', password: 'sandi-orang-1' })).status, 403);
  const nu = (await adm.get('/users?q=orangbaru')).body.rows[0]; outbox.length = 0; assert.equal((await adm.post(`/users/${nu.id}/approve`)).status, 200); assert.equal(outbox[0].to, 'orangbaru@contoh.id'); assert.match(outbox[0].subject, /disetujui/i);
  assert.equal((await client().post('/auth/login', { username: 'orangbaru@contoh.id', password: 'sandi-orang-1' })).status, 200);
});

test('buat akun massal dari data master: sandi awal sama, wajib ganti, tampil di direktori, idempoten', async () => {
  const ExcelJS = require('exceljs'); const adm = await ensureAdmin();
  const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('Data Alumni'); ws.addRow(['IDENTITAS']); ws.addRow(['Angkatan', 'Nama Lengkap (tanpa gelar)', 'Email']);
  ws.addRow(['Cakra Buana V', 'Massal Satu', 'massal1@contoh.id']); ws.addRow(['Lokeswara VII', 'Massal Dua', '']);
  const fd = new FormData(); fd.append('file', new Blob([Buffer.from(await wb.xlsx.writeBuffer())]), 'm.xlsx'); assert.equal((await fetch(base + '/master/import', { method: 'POST', body: fd, headers: { cookie: adm.cookie() } })).status, 200);
  assert.equal((await adm.post('/master/buat-akun', { password: 'pendek' })).status, 400);
  const r = await adm.post('/master/buat-akun', { password: 'sandi-massal-1' }); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.dibuat, 2);
  assert.equal((await adm.post('/master/buat-akun', { password: 'sandi-massal-1' })).body.dibuat, 0, 'idempoten');
  const c = client(); const lg = await c.post('/auth/login', { username: 'massal1@contoh.id', password: 'sandi-massal-1' }); assert.equal(lg.status, 200); assert.equal(lg.body.user.must_change_password, true);
  assert.ok((await adm.get('/alumni?q=Massal')).body.rows.length >= 2, 'tampil di direktori'); assert.ok((await adm.get('/profile-progress')).body.rows.some((x) => x.name === 'Massal Dua'));
});

test('admin menghapus akun: bukan diri sendiri / admin terakhir, profil ikut terhapus, nama tidak bisa login lagi', async () => {
  const a = await ensureAdmin(); const me = (await a.get('/auth/me')).body.user;
  const u = (await a.post('/users', { name: 'Akun Hapus', angkatan: 2, email: 'hapus@contoh.id', password: 'sandi-hapus-1' })).body;
  assert.equal((await a.del('/users/' + me.id)).status, 400, 'tidak boleh hapus diri sendiri');
  assert.equal((await a.del('/users/' + u.id)).status, 200);
  assert.equal((await client().post('/auth/login', { username: 'hapus@contoh.id', password: 'sandi-hapus-1' })).status, 401);
  assert.equal((await a.del('/users/' + u.id)).status, 404);
  const biasa = await login('aniwulandari', 'sandi-awal-1'); assert.equal((await biasa.del('/users/' + me.id)).status, 403, 'hanya admin');
});

test('alumni yang menyembunyikan WA sendiri tidak melihat WA orang lain', async () => {
  const a = await ensureAdmin();
  const mk = async (n, e, hide) => { const u = (await a.post('/users', { name: n, angkatan: 3, email: e, password: 'sandi-priv-1' })).body; const c = await login(e, 'sandi-priv-1'); await c.put('/profile', { draft: true, identity: { whatsapp: '081234567890', sembunyikan_wa: hide }, social: { email: e, instagram: 'abc' } }).catch(() => {}); return { u, c }; };
  const x = await mk('Privasi X', 'px@contoh.id', false), y = await mk('Privasi Y', 'py@contoh.id', true);
  const dx = (await y.c.get('/alumni/ID' + x.u.id)).body; assert.equal(dx.kontak.whatsapp, '');
  const dy = (await x.c.get('/alumni/ID' + y.u.id)).body; assert.equal(dy.kontak.whatsapp, '');
  assert.equal((await a.get('/alumni/ID' + x.u.id)).body.kontak.whatsapp, '+6281234567890');
});

test('homepage: otorisasi penulis pengumuman, kegiatan, dan Rayakan (satu kali, tanpa diri sendiri)', async () => {
  const a = await ensureAdmin();
  const mk = async (n, e) => { const u = (await a.post('/users', { name: n, angkatan: 4, email: e, password: 'sandi-hm-1234' })).body; return { u, c: await login(e, 'sandi-hm-1234') }; };
  const p = await mk('Penulis Hm', 'phm@contoh.id'), q2 = await mk('Biasa Hm', 'qhm@contoh.id');
  assert.equal((await p.c.post('/pengumuman', { judul: 'Lowongan', isi: 'Dibuka' })).status, 403);
  assert.equal((await a.put('/pengumuman-penulis/' + p.u.id, {})).status, 200);
  assert.equal((await q2.c.put('/pengumuman-penulis/' + q2.u.id, {})).status, 403, 'hanya admin');
  const n = await p.c.post('/pengumuman', { judul: 'Lowongan', isi: 'Dibuka', sematkan: true }); assert.equal(n.status, 201);
  assert.equal((await q2.c.del('/pengumuman/' + n.body.id)).status, 403);
  const l = (await q2.c.get('/pengumuman')).body; assert.equal(l.boleh, false); assert.equal(l.rows[0].judul, 'Lowongan');
  assert.equal((await p.c.del('/pengumuman/' + n.body.id)).status, 200);
  assert.equal((await q2.c.post('/kegiatan', { judul: 'X', tanggal: '2026-12-20' })).status, 403);
  assert.equal((await a.post('/kegiatan', { judul: 'Halal bihalal', tanggal: '2026-12-20', jam: '09:00' })).status, 201);
  assert.equal((await q2.c.get('/kegiatan?bulan=2026-12')).body.rows.length, 1);
  assert.equal((await q2.c.post('/rayakan', { id: q2.u.id })).status, 400, 'tidak boleh diri sendiri');
  assert.equal((await q2.c.post('/rayakan', { id: p.u.id })).status, 400, 'bukan hari H');
  const hi = new Date().toISOString().slice(0, 10); await p.c.put('/profile', { draft: true, identity: { tanggal_lahir: '1995' + hi.slice(4) } });
  assert.equal((await q2.c.post('/rayakan', { id: p.u.id })).body.jumlah, 1);
  assert.equal((await q2.c.post('/rayakan', { id: p.u.id })).body.jumlah, 1, 'tidak dobel');
});

test('sektor industri + ringkasan hobi/minat: admin kelola sektor', async () => {
  const a = await ensureAdmin();
  const d = await a.get('/pekerjaan-data'); assert.equal(d.status, 200); assert.ok(Array.isArray(d.body.sektor));
  const s = await a.get('/alumni-ringkasan'); assert.deepEqual(s.body.sections.map((x) => x.key), ['gender', 'agama', 'darah', 'hobi', 'minat']);
  assert.equal((await a.post('/sektor', { nama: 'Pertahanan Siber', ikon: 'Lainnya' })).status, 200);
  assert.equal((await a.post('/sektor', { nama: 'Pertahanan Siber', ikon: 'Lainnya' })).status, 409);
  assert.equal((await a.put('/sektor-instansi', { jurusan: 'PT Contoh Abadi', rumpun: 'Pertahanan Siber' })).status, 200);
  const adm = await a.get('/sektor-admin'); assert.ok(adm.body.rumpun.some((r) => r.nama === 'Pertahanan Siber' && r.kustom));
  assert.equal((await a.put('/sektor-instansi', { jurusan: 'PT Contoh Abadi', rumpun: 'Tidak Ada' })).status, 400);
  assert.equal((await a.del('/sektor?nama=Pertahanan%20Siber')).status, 200);
});

test('mode shadow: STIN/BIN/intelijen hanya tampil nama dan domisili untuk non-admin; admin bisa menimpa', async () => {
  const a = await ensureAdmin(); await a.put('/settings', { akses_menu: TERBUKA });
  await a.post('/users', { name: 'Xena Agen', angkatan: 4, member_no: 'IKB-0101', password: 'sandi-awal-1' });
  await a.post('/users', { name: 'Vera Lihat', angkatan: 4, member_no: 'IKB-0102', password: 'sandi-awal-1' });
  const x = await login('xenaagen', 'sandi-awal-1');
  const pr = await x.put('/profile', { draft: true, ...COMPLETE({ angkatan: 4, social: { email: 'xena@example.com', instagram: '@xena' }, edu_ada: 'ya', jobs_ada: 'ya',
    education: [{ kategori: 'Ikatan Dinas', jenjang: 'Diploma', institusi: 'Sekolah Tinggi Intelijen Negara (STIN)', fakultas: 'Intelijen', jurusan: 'Intelijen Negara', mulai: '2013-08', selesai: '2017-07' }],
    jobs: [{ kategori: 'ASN', jabatan: 'Analis', perusahaan: 'Badan Intelijen Negara (BIN)', bagian: 'Direktorat', sektor: 'Pemerintahan', tipe: 'Penuh Waktu', mulai: '2017-08', masih: true }] }) });
  assert.equal(pr.status, 200, JSON.stringify(pr.body));
  const v = await login('veralihat', 'sandi-awal-1');
  const { run } = require('../server/db'); await run("UPDATE user_profiles SET photo='xena.jpg', photo2='xena2.jpg' WHERE user_id=(SELECT id FROM users WHERE member_no='IKB-0101')");
  const cari = async (c, qs) => (await c.get('/alumni?limit=60&' + qs)).body.rows; const s = (await cari(v, 'q=Alumni%20Contoh')).find((r) => r.photo === 'xena.jpg'); assert.ok(s, 'foto dan nama tampil');
  assert.deepEqual([s.name, s.kota, s.key, s.member_no, s.angkatan, s.pekerjaan, s.panggilan, s.status], ['Alumni Contoh', 'Kota Bandar Lampung', null, null, null, '', '', 'Alumni']); assert.ok(!('shadow' in s) && !('id' in s));
  assert.equal((await cari(v, 'q=IKB-0101')).length, 0, 'tidak ditemukan lewat nomor anggota'); assert.ok(!(await cari(v, 'angkatan=4')).some((r) => r.photo === 'xena.jpg'), 'angkatan tidak terungkap lewat saringan'); assert.ok((await cari(v, 'kab=18.71')).some((r) => r.photo === 'xena.jpg'));
  assert.ok((await cari(a, 'q=IKB-0101')).some((r) => r.key === 'IKB-0101' && r.angkatan === 4), 'admin melihat lengkap');
  const uid = (await a.get('/users?q=Xena')).body.rows[0].id; for (const k of ['IKB-0101', 'ID' + uid]) { const t = await v.get('/alumni/' + k); assert.equal(t.status, 403, 'profil tidak dapat dibuka'); assert.deepEqual(Object.keys(t.body), ['error']); }
  // galeri: pemilih dan daftar hadir
  const pk = (await v.get('/galeri/alumni?q=Alumni%20Contoh')).body.rows.find((r) => r.id === uid); assert.deepEqual(pk, { id: uid, name: 'Alumni Contoh', photo: 'xena.jpg', angkatan: null, kota: 'Kota Bandar Lampung' });
  assert.ok(!(await v.get('/galeri/alumni?angkatan=4')).body.rows.some((r) => r.id === uid)); assert.ok((await a.get('/galeri/alumni?angkatan=4')).body.rows.some((r) => r.id === uid && r.angkatan === 4));
  const g = (await run("INSERT INTO galeri(nama_aktivitas,tanggal,prov_kode,prov_nama,kab_kode,kab_nama,tempat,file,thumb,status,dibuat_oleh,created_at) VALUES('Uji Shadow','2025-01-01','18','Lampung','18.71','Kota Bandar Lampung','Aula','a.jpg','a.jpg','Disetujui',?,'2025-01-01')", uid)).lastInsertRowid; await run('INSERT INTO galeri_hadir(galeri_id,user_id) VALUES(?,?)', g, uid);
  assert.deepEqual((await v.get('/galeri/' + g)).body.hadir, [{ id: null, key: null, name: 'Alumni Contoh', photo: 'xena.jpg', angkatan: null, kota: 'Kota Bandar Lampung' }]); assert.equal((await a.get('/galeri/' + g)).body.hadir[0].key, 'IKB-0101'); await run('DELETE FROM galeri_hadir WHERE galeri_id=?', g); await run('DELETE FROM galeri WHERE id=?', g);
  const kd = (await v.get('/kampus-data')).body.kampus; assert.deepEqual(kd.map((k) => [k.nama, k.n, k.rahasia]), [['Sekolah Tinggi Intelijen Negara (STIN)', 1, true]], 'kartu STIN tampil untuk non-admin, kampus lain anggota shadow tidak dihitung');
  const pd = (await v.get('/pekerjaan-data')).body.instansi; assert.deepEqual(pd.map((k) => [k.nama, k.n, k.rahasia]), [['Badan Intelijen Negara (BIN)', 1, true]]);
  assert.equal((await v.get('/jurusan-detail?nama=' + encodeURIComponent('Intelijen Negara'))).status, 403, 'jurusan intelijen tidak bisa dibuka non-admin');
  assert.equal((await v.get('/jurusan-detail?nama=' + encodeURIComponent('Agen'))).status, 403);
  const jd = await a.get('/jurusan-detail?nama=' + encodeURIComponent('Intelijen Negara')); assert.equal(jd.status, 200); assert.equal(jd.body.rows[0].key, 'IKB-0101', 'admin melihat nama alumni jurusan');
  const rd = (await v.get('/rumpun-detail?nama=' + encodeURIComponent('Hukum dan Pemerintahan'))).body.rows; assert.ok(rd.some((r) => r.jurusan === 'Intelijen Negara' && r.rahasia), 'jurusan intelijen ditandai rahasia');
  assert.equal((await v.get('/ringkasan-detail?bagian=ngawur&nilai=O')).status, 400);
  assert.ok((await a.get('/ringkasan-detail?bagian=darah&nilai=O')).body.rows.some((r) => r.key === 'IKB-0101'), 'admin melihat nama pada popup golongan darah');
  assert.ok(!(await v.get('/ringkasan-detail?bagian=darah&nilai=O')).body.rows.some((r) => r.key === 'IKB-0101'), 'anggota shadow tidak disebut namanya bagi non-admin');
  const rg = (await v.get('/alumni-ringkasan')).body; assert.ok(rg.sections.find((x) => x.key === 'darah').items.some((i) => i.label === 'O' && i.n >= 1), 'anggota shadow ikut dihitung di statistik (golongan darah)');
  assert.equal((await v.get('/kampus-detail?nama=' + encodeURIComponent('Sekolah Tinggi Intelijen Negara (STIN)'))).status, 403, 'daftar nama tetap terkunci');
  const ad = (await a.get('/alumni/IKB-0101')).body; assert.equal(ad.profil_terisi, true); assert.equal(ad.pekerjaan.length, 1, 'admin melihat semuanya');
  const row = (await a.get('/users?q=Xena')).body.rows[0]; assert.equal(row.mode, 'shadow'); assert.equal(row.mode_override, null);
  assert.equal((await a.put('/users/' + row.id, { mode: 'show' })).status, 200);
  assert.equal((await a.get('/users?q=Xena')).body.rows[0].mode, 'show'); assert.equal((await v.get('/alumni/IKB-0101')).body.profil_terisi, true, 'override Show menampilkan penuh');
  assert.equal((await a.put('/users/' + row.id, { mode: 'ngawur' })).status, 400);
  await a.put('/users/' + row.id, { mode: '' }); assert.equal((await a.get('/users?q=Xena')).body.rows[0].mode, 'shadow');
});

test('email akun: diubah di menu Akun dengan kata sandi, tidak lewat profil', async () => {
  const a = await ensureAdmin(), { q1, run } = require('../server/db'); const mk = async (b) => { const u = (await a.post('/users', { angkatan: 5, password: 'sandi-email-1', ...b })).body; return { u, c: await login(u.username, 'sandi-email-1') }; };
  const x = await mk({ name: 'Email Kosong' }), y = await mk({ name: 'Email Ada', email: 'ada.email@contoh.id' }); const kurang = async () => (await x.c.get('/profile')).body.progress.bagian[0].missing.includes('Email');
  assert.equal(await kurang(), true); const p = await x.c.put('/profile', { draft: true, social: { email: 'lewat.profil@contoh.id', instagram: 'abc' } }); assert.equal(p.status, 200); assert.equal(p.body.account.email, null, 'profil tidak mengubah email akun'); assert.ok(!('email' in p.body.profile.social)); assert.equal(await kurang(), true);
  const ubah = (c, email, current = 'sandi-email-1') => c.post('/auth/email', { email, current });
  assert.equal((await ubah(x.c, 'baru@contoh.id', 'salah')).status, 400); assert.equal((await ubah(x.c, 'bukan-email')).status, 400); assert.equal((await ubah(x.c, '')).status, 400); assert.equal((await ubah(x.c, 'ADA.email@contoh.id')).status, 409); assert.equal((await client().post('/auth/email', { email: 'z@contoh.id' })).status, 401);
  await run("INSERT INTO email_tokens(token_hash,purpose,user_id,email,expires_at,created_at) VALUES('uji-email','reset',?,'ada.email@contoh.id','2999-01-01','2025-01-01')", y.u.id);
  assert.equal((await ubah(x.c, 'Baru@Contoh.id')).body.email, 'baru@contoh.id'); assert.equal(await kurang(), false); assert.equal((await ubah(x.c, 'baru@contoh.id')).status, 400, 'sama dengan yang sekarang'); await login('baru@contoh.id', 'sandi-email-1');
  assert.equal((await ubah(y.c, 'ada.baru@contoh.id')).status, 200); assert.equal(await q1("SELECT 1 FROM email_tokens WHERE token_hash='uji-email'"), undefined, 'tautan reset ke email lama batal'); assert.equal((await x.c.get('/alumni/ID' + y.u.id)).body.kontak.email, 'ada.baru@contoh.id');
  assert.ok(!JSON.stringify((await x.c.get('/alumni?limit=60')).body.rows).includes('@'), 'daftar direktori tidak memuat email');
  for (let i = 0; i < 5; i++) await ubah(y.c, 'c@contoh.id', 'salah'); assert.equal((await ubah(y.c, 'c@contoh.id')).status, 429);
});

test('organisasi SMA: daftar isian, gabung ejaan, dan pilihan di formulir profil', async () => {
  const a = await ensureAdmin(); const isi = [['Org Satu', 'org1@contoh.id', 'Paskibra  Uji'], ['Org Dua', 'org2@contoh.id', 'paskibra uji'], ['Org Tiga', 'org3@contoh.id', 'Paskibraa Uji']]; const c = [];
  for (const [n, e, org] of isi) { await a.post('/users', { name: n, angkatan: 5, email: e, password: 'sandi-org-1' }); const l = await login(e, 'sandi-org-1'); assert.equal((await l.put('/profile', { draft: true, orgs_sma_ada: 'ya', orgs_sma: [{ nama: org, posisi: 'Anggota', mulai: '2010', selesai: '2011' }] })).status, 200); c.push(l); }
  const ada = async () => (await a.get('/merge-admin?jenis=org_sma')).body; let d = await ada(); assert.deepEqual(d.rows.filter((r) => /uji/i.test(r.nama)).map((r) => r.n), [2, 1], 'beda huruf dan spasi digabung'); assert.deepEqual(Object.keys(d.rows[0]).sort(), ['n', 'nama'], 'tanpa nama alumni'); assert.ok(d.saran.some((g) => g.length === 2 && g.every((r) => /uji/i.test(r.nama))), 'beda ejaan disarankan');
  assert.equal((await c[0].get('/merge-admin?jenis=org_sma')).status, 403); assert.equal((await c[0].post('/merge', { jenis: 'org_sma', sumber: ['x'], tujuan: 'y' })).status, 403);
  const m = await a.post('/merge', { jenis: 'org_sma', sumber: ['Paskibra Uji', 'Paskibraa Uji'], tujuan: 'Paskibraka Uji' }); assert.equal(m.body.profil, 3); d = await ada(); assert.deepEqual(d.rows.filter((r) => /uji/i.test(r.nama)), [{ nama: 'Paskibraka Uji', n: 3 }]);
  const o = (await c[2].get('/profile')).body.profile.orgs_sma[0]; assert.deepEqual([o.nama, o.posisi, o.mulai], ['Paskibraka Uji', 'Anggota', '2010']); assert.ok((await c[2].get('/profile/opsi-kerja')).body.org_sma.includes('Paskibraka Uji'));
  assert.equal((await a.post('/merge-hapus', { jenis: 'org_sma', nama: 'Paskibraka Uji' })).body.entri, 3); assert.ok(!(await ada()).rows.some((r) => /uji/i.test(r.nama)));
});

test('merge nama kampus/instansi dan logo (admin)', async () => {
  const a = await ensureAdmin();
  assert.equal((await a.get('/logo-admin?jenis=kampus')).status, 200);
  assert.equal((await a.get('/logo-admin?jenis=salah')).status, 400);
  assert.equal((await a.get('/merge-admin?jenis=jurusan')).status, 200);
  assert.equal((await a.post('/merge', { jenis: 'kampus', sumber: [], tujuan: 'X' })).status, 400);
  const r = await a.post('/merge', { jenis: 'instansi', sumber: ['PT Contoh', 'pt contoh.'], tujuan: 'PT Contoh Baru' });
  assert.equal(r.status, 200); assert.equal(r.body.ok, true);
  assert.equal((await client().get('/merge-admin?jenis=kampus')).status, 401);
});

test('edit nama perusahaan dengan bagian', async () => {
  const a = await ensureAdmin();
  assert.equal((await a.post('/merge', { jenis: 'instansi', sumber: ['Tidak Ada'], tujuan: 'PT Baru', bagian: 'Divisi A' })).status, 200);
  assert.equal((await a.post('/merge', { jenis: 'instansi', sumber: ['X'], tujuan: 'Y', bagian: 'z'.repeat(151) })).status, 400);
});

test('edit jurusan dengan nama kampus', async () => {
  const a = await ensureAdmin();
  assert.equal((await a.post('/merge', { jenis: 'jurusan', sumber: ['Tidak Ada'], tujuan: 'Teknik Sipil', kampus: 'Universitas Gadjah Mada' })).status, 200);
  assert.equal((await a.post('/merge', { jenis: 'jurusan', sumber: ['X'], tujuan: 'Y', kampus: 'k'.repeat(121) })).status, 400);
});

test('Isian Field: admin menambah pilihan, langsung berlaku di profil', async () => {
  const a = await ensureAdmin();
  assert.equal((await a.post('/opsi', { kunci: 'hobi', nilai: 'Mendaki Gunung' })).status, 200);
  assert.equal((await a.post('/opsi', { kunci: 'hobi', nilai: 'mendaki gunung' })).status, 409);
  assert.equal((await a.post('/opsi', { kunci: 'salah', nilai: 'x' })).status, 400);
  assert.ok((await a.get('/profile')).body.options.hobi.includes('Mendaki Gunung'));
  const f = (await a.get('/opsi-admin')).body.fields.find((x) => x.kunci === 'hobi'); assert.deepEqual(f.tambahan, ['Mendaki Gunung']);
  assert.equal((await a.del('/opsi?kunci=hobi&nilai=Membaca')).status, 404);
  assert.equal((await a.del('/opsi?kunci=hobi&nilai=Mendaki%20Gunung')).status, 200);
  assert.ok(!(await a.get('/profile')).body.options.hobi.includes('Mendaki Gunung'));
  assert.equal((await client().get('/opsi-admin')).status, 401);
});

test('rincian jurusan/bagian pada kampus/instansi', async () => {
  const a = await ensureAdmin();
  assert.equal((await a.get('/merge-rincian?jenis=kampus&nama=Universitas%20Lampung')).status, 200);
  assert.equal((await a.get('/merge-rincian?jenis=jurusan&nama=X')).status, 400);
  assert.equal((await a.post('/merge-sub', { jenis: 'instansi', induk: 'PT X', dari: 'A', ke: 'B' })).status, 200);
  assert.equal((await a.post('/merge-sub', { jenis: 'kampus', induk: 'PT X', dari: 'A', ke: '' })).status, 400);
});

test('hapus nama kampus/jurusan/instansi/bagian', async () => {
  const a = await ensureAdmin();
  for (const b of [{ jenis: 'kampus', nama: 'Tidak Ada' }, { jenis: 'jurusan', nama: 'Tidak Ada', induk: 'X' }, { jenis: 'instansi', nama: 'Tidak Ada' }, { jenis: 'bagian', nama: 'A', induk: 'PT X' }]) assert.equal((await a.post('/merge-hapus', b)).status, 200);
  assert.equal((await a.post('/merge-hapus', { jenis: 'bagian', nama: 'A' })).status, 400);
  assert.equal((await client().post('/merge-hapus', { jenis: 'kampus', nama: 'X' })).status, 401);
});

test('pengguna duplikat dan terakhir login', async () => {
  const a = await ensureAdmin();
  const r = await a.get('/merge-admin?jenis=pengguna'); assert.equal(r.status, 200); assert.ok(Array.isArray(r.body.pengguna));
  const u = await a.get('/users'); assert.equal(u.status, 200); assert.ok('last_login' in (u.body.rows?.[0] || { last_login: null }));
});

test('journey kelengkapan: total per angkatan', async () => {
  const a = await ensureAdmin();
  assert.equal((await a.put('/kelengkapan-total', { totals: { 1: '120', 2: '95', 3: 'abc' } })).status, 200);
  const j = (await a.get('/kelengkapan-journey')).body; assert.equal(j.tahap.length, 5); assert.equal(j.per[0].total, 120); assert.equal(j.per[2].total, null); assert.equal(j.sum_total, 215);
  assert.equal((await a.get('/kelengkapan-journey?angkatan=1')).body.tahap[0].n, 120);
  assert.equal((await client().get('/kelengkapan-journey')).status, 401);
});

test('profil: nama lengkap tanpa - . \' dan tiap kata berawal huruf kapital', async () => {
  const ad = await ensureAdmin(); await ad.put('/settings', { akses_menu: TERBUKA }); await ad.post('/users', { name: 'Nama Uji', angkatan: 2, member_no: 'IKB-0777', password: 'sandi-awal-1' }); const al = await login('namauji', 'sandi-awal-1'); const put = (n) => al.put('/profile', { draft: true, full_name: n });
  for (const n of ['Budi-Santoso', 'Budi S. Santoso', "D'Arc Putri", 'budi santoso', 'Budi santoso']) assert.equal((await put(n)).status, 400, n);
  const ok = await put('Bima Sakti'); assert.equal(ok.status, 200, JSON.stringify(ok.body));
});

test('admin mengganti nama angkatan', async () => {
  const a = await ensureAdmin(); const asli = (await a.get('/angkatan-admin')).body.rows[0].bawaan;
  assert.equal((await a.put('/angkatan-nama', { names: { 1: 'Angkatan Satu' } })).status, 200);
  assert.equal((await a.get('/ref')).body.ANGKATAN[0], 'Angkatan Satu');
  assert.equal((await a.put('/angkatan-nama', { names: { 1: 'X', 2: 'x' } })).status, 400);
  assert.equal((await a.put('/angkatan-nama', { names: { 1: '' } })).status, 200);
  assert.equal((await a.get('/ref')).body.ANGKATAN[0], asli);
  assert.equal((await client().put('/angkatan-nama', { names: {} })).status, 401);
});

test('agenda: pengelola ditunjuk admin, target angkatan, RSVP + kuota, agenda lewat', async () => {
  const a = await ensureAdmin();
  const mk = async (n, e, ang) => { const u = (await a.post('/users', { name: n, angkatan: ang, email: e, password: 'sandi-ag-1234' })).body; return { u, c: await login(e, 'sandi-ag-1234') }; };
  const p = await mk('Pengelola Ag', 'pag@contoh.id', 4), s4 = await mk('Anggota Empat', 's4ag@contoh.id', 4), s5 = await mk('Anggota Lima', 's5ag@contoh.id', 5);
  const ag = { judul: 'Rapat Angkatan IV', tanggal: '2099-01-10', jam: '09:00', jam_selesai: '11:00', angkatan: 4, kuota: 1 };
  assert.equal((await p.c.post('/agenda', ag)).status, 403, 'belum ditunjuk');
  assert.equal((await p.c.put('/agenda-penulis/' + p.u.id, {})).status, 403, 'hanya admin yang menunjuk');
  assert.equal((await a.put('/agenda-penulis/' + p.u.id, {})).status, 200);
  assert.equal((await p.c.post('/agenda', { ...ag, jam_selesai: '08:00' })).status, 400, 'jam selesai sebelum mulai');
  assert.equal((await p.c.post('/agenda', { ...ag, tautan: 'javascript:x' })).status, 400, 'tautan harus http(s)');
  const n = await p.c.post('/agenda', ag); assert.equal(n.status, 201);
  const umum = await a.post('/agenda', { judul: 'Umum', tanggal: '2099-02-01' }); assert.equal(umum.status, 201);
  assert.deepEqual((await s4.c.get('/agenda')).body.rows.map((x) => x.judul), ['Rapat Angkatan IV', 'Umum']);
  assert.deepEqual((await s5.c.get('/agenda')).body.rows.map((x) => x.judul), ['Umum'], 'angkatan lain tidak melihat agenda khusus');
  assert.equal((await s5.c.put(`/agenda/${n.body.id}/rsvp`, { status: 'hadir' })).status, 403);
  assert.equal((await s4.c.put(`/agenda/${n.body.id}/rsvp`, { status: 'ikut' })).status, 400);
  assert.equal((await s4.c.put(`/agenda/${n.body.id}/rsvp`, { status: 'hadir' })).body.hadir, 1);
  assert.equal((await p.c.put(`/agenda/${n.body.id}/rsvp`, { status: 'hadir' })).status, 409, 'kuota penuh');
  assert.equal((await p.c.put(`/agenda/${n.body.id}/rsvp`, { status: 'tidak' })).body.tidak, 1);
  assert.equal((await s4.c.put(`/agenda/${n.body.id}/rsvp`, { status: 'tidak' })).status, 409, 'hadir tidak bisa diganti');
  assert.equal((await s4.c.del(`/agenda/${n.body.id}/rsvp`)).status, 404, 'tidak ada pembatalan');
  assert.equal((await s4.c.get('/agenda')).body.rows[0].saya, 'hadir');
  assert.equal((await s4.c.get('/agenda?bulan=2099-01')).body.rows.length, 1, 'untuk kalender Homepage');
  const orang = async (c, st, extra = '') => (await c.get(`/agenda/${n.body.id}/orang?status=${st}${extra}`)).body;
  assert.equal((await s5.c.get(`/agenda/${n.body.id}/orang`)).status, 403, 'angkatan lain tidak boleh membuka detail');
  const dt = (await s4.c.get('/agenda/' + n.body.id)).body; assert.equal(dt.jenis, 'reuni'); assert.ok(dt.total >= 2); assert.equal(dt.belum, dt.total - 2, 'belum = anggota angkatan 4 yang belum mengisi');
  assert.deepEqual((await orang(s4.c, 'hadir')).rows.map((x) => x.name), ['Anggota Empat']);
  assert.deepEqual((await orang(s4.c, 'tidak')).rows.map((x) => x.name), ['Pengelola Ag']);
  const bl = await orang(s4.c, 'belum'); assert.equal(bl.total, dt.belum); assert.deepEqual(bl.per_angkatan.map((x) => x.angkatan), [4], 'agenda khusus angkatan 4 hanya menghitung angkatan 4');
  assert.equal((await orang(s4.c, 'hadir', '&limit=1&page=2')).rows.length, 0, 'pagination');
  const um2 = (await a.get('/agenda')).body.rows.find((x) => x.judul === 'Umum'); assert.ok(um2.total >= 3 && um2.belum === um2.total - um2.hadir - um2.tidak);
  assert.equal((await s4.c.get('/agenda-notif')).body.rows.filter((r) => r.aksi === 'konfirmasi').length, 1, 'hanya Umum yang belum dikonfirmasi');
  assert.equal((await s4.c.post('/agenda', ag)).status, 403);
  assert.equal((await p.c.post('/agenda', { ...ag, jenis: 'olahraga' })).status, 201); assert.equal((await p.c.get('/agenda')).body.rows.some((x) => x.jenis === 'olahraga'), true);
  assert.equal((await s4.c.del(`/agenda/${n.body.id}`)).status, 403);
  assert.equal((await p.c.del(`/agenda/${umum.body.id}`)).status, 403, 'bukan miliknya');
  await a.put('/agenda/' + umum.body.id, { judul: 'Umum', tanggal: '2000-01-01' });
  assert.equal((await s5.c.put(`/agenda/${umum.body.id}/rsvp`, { status: 'hadir' })).status, 400, 'agenda lewat');
  assert.equal((await s5.c.get('/agenda?when=lampau')).body.rows.length, 1);
  assert.equal((await p.c.del(`/agenda/${n.body.id}`)).status, 200);
  assert.equal((await admin.put('/agenda-penulis/' + p.u.id, {})).status, 200); assert.equal((await admin.del('/agenda-penulis/' + p.u.id)).status, 200);
});

test('agenda: impor konfirmasi massal (admin) mencocokkan nama, pratinjau, tanpa menurunkan hadir', async () => {
  const a = await ensureAdmin();
  const u1 = (await a.post('/users', { name: 'Budi M.Q. Santoso', angkatan: 6, email: 'bi1@contoh.id', password: 'sandi-im-1234' })).body, u2 = (await a.post('/users', { name: 'Citra Lestari', angkatan: 6, email: 'bi2@contoh.id', password: 'sandi-im-1234' })).body;
  const ag = (await a.post('/agenda', { judul: 'Perkumpulan', tanggal: '2099-05-01', angkatan: 6 })).body;
  const c1 = await login('bi1@contoh.id', 'sandi-im-1234'); assert.equal((await c1.post(`/agenda/${ag.id}/impor`, { hadir: 'x' })).status, 403);
  const pv = (await a.post(`/agenda/${ag.id}/impor`, { hadir: 'budi mq santoso, Tidak Ada', tidak: 'CITRA LESTARI' })).body;
  assert.equal(pv.hadir.cocok, 1); assert.deepEqual(pv.hadir.tidak_ditemukan, ['Tidak Ada']); assert.equal(pv.disimpan, false); assert.ok(Array.isArray(pv.saran['Tidak Ada']));
  assert.deepEqual((await a.post(`/agenda/${ag.id}/impor`, { hadir: 'Budi MQ Santosa' })).body.saran['Budi MQ Santosa'], ['Budi M.Q. Santoso'], 'saran ejaan mirip');
  assert.equal((await a.get(`/agenda/${ag.id}`)).body.hadir, 0, 'pratinjau tidak menyimpan');
  await a.post(`/agenda/${ag.id}/impor`, { hadir: 'budi mq santoso', tidak: 'Citra Lestari', simpan: true });
  const d = (await a.get(`/agenda/${ag.id}`)).body; assert.equal(d.hadir, 1); assert.equal(d.tidak, 1);
  const r2 = (await a.post(`/agenda/${ag.id}/impor`, { tidak: 'Budi M.Q. Santoso', simpan: true })).body; assert.deepEqual(r2.tidak.konflik, ['Budi M.Q. Santoso']);
  assert.equal((await a.get(`/agenda/${ag.id}`)).body.hadir, 1);
});

test('agenda: admin mengelola konfirmasi anggota', async () => {
  const a = await ensureAdmin();
  const u = (await a.post('/users', { name: 'Kelola Satu', angkatan: 7, email: 'kl1@contoh.id', password: 'sandi-kl-1234' })).body;
  const ag = (await a.post('/agenda', { judul: 'Kelola', tanggal: '2099-06-01', angkatan: 7, kuota: 1 })).body; const c = await login('kl1@contoh.id', 'sandi-kl-1234');
  assert.equal((await c.put(`/agenda/${ag.id}/rsvp/${u.id}`, { status: 'hadir' })).status, 403);
  assert.equal((await a.put(`/agenda/${ag.id}/rsvp/${u.id}`, { status: 'hadir' })).status, 200);
  assert.equal((await a.get(`/agenda/${ag.id}`)).body.hadir, 1);
  assert.equal((await a.put(`/agenda/${ag.id}/rsvp/${u.id}`, { status: 'tidak' })).status, 200, 'admin boleh mengubah hadir');
  assert.equal((await a.put(`/agenda/${ag.id}/rsvp/${u.id}`, { status: 'belum' })).status, 200);
  const d = (await a.get(`/agenda/${ag.id}`)).body; assert.equal(d.hadir + d.tidak, 0);
  assert.equal((await a.put(`/agenda/${ag.id}/rsvp/${u.id}`, { status: 'x' })).status, 400);
});

test('buat akun dari master terpilih', async () => {
  const a = await ensureAdmin();
  assert.equal((await a.get('/master/daftar?status=belum&q=zzzz')).status, 200);
  assert.equal((await a.post('/master/buat-akun', { password: 'sandi-awal-1', ids: [] })).status, 400);
  assert.equal((await a.post('/master/buat-akun', { password: 'sandi-awal-1', ids: [999999] })).body.dibuat, 0);
  assert.equal((await a.post('/master/buat-akun', { tanpa_sandi: true, ids: [999999] })).status, 200);
  assert.equal((await a.post('/master/buat-akun', { password: 'pendek', ids: [1] })).status, 400);
  assert.equal((await client().get('/master/daftar')).status, 401);
});

test('agenda: ekspor Excel hanya admin', async () => {
  const a = await ensureAdmin(); const ag = (await a.post('/agenda', { judul: 'Ekspor', tanggal: '2099-07-01' })).body;
  const u = (await a.post('/users', { name: 'Eks Satu', angkatan: 8, email: 'eks1@contoh.id', password: 'sandi-ek-1234' })).body; const c = await login('eks1@contoh.id', 'sandi-ek-1234');
  assert.equal((await c.get(`/agenda/${ag.id}/ekspor`)).status, 403);
  const r = await fetch(base + `/agenda/${ag.id}/ekspor`, { headers: { Cookie: a.cookie() } });
  assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /spreadsheetml/); const b = Buffer.from(await r.arrayBuffer()); assert.equal(b.slice(0, 2).toString(), 'PK');
  const wb = new (require('exceljs').Workbook)(); await wb.xlsx.load(b); const ws = wb.worksheets[0]; assert.equal(ws.getRow(1).getCell(4).value, 'Domisili (Kota/Kabupaten)'); assert.equal(ws.getRow(1).getCell(5).value, 'Status Konfirmasi'); assert.equal(ws.getRow(2).getCell(4).value, '-', 'tanpa profil → -');
  const kab = require('../server/profile').normData(JSON.stringify({ address: { ktp: { kab: { kode: '18.71', nama: 'Kota Bandar Lampung' } }, domisili_list: [{ saat_ini: true, kab: { kode: '31.74', nama: 'Kota Jakarta Selatan' } }] } })).address; assert.ok(kab, 'normData memuat address');
});

test('berpulang: admin menandai anggota, keluar dari Aktif, doa 1 akun 1 hitungan, hapus mengaktifkan kembali', async () => {
  const a = await ensureAdmin(); await a.post('/users', { name: 'Almarhum Contoh', angkatan: 6, member_no: 'IKB-0888', password: 'sandi-awal-1' }); await a.post('/users', { name: 'Pendoa Satu', angkatan: 6, member_no: 'IKB-0889', password: 'sandi-awal-1' });
  const p = await login('pendoasatu', 'sandi-awal-1'); const uid = (await a.get('/users?q=IKB-0888')).body.rows[0].id;
  assert.equal((await p.get('/berpulang/kandidat')).status, 403); assert.equal((await p.post('/berpulang', { user_id: uid, angkatan: 6, tanggal: '2024-01-02' })).status, 403, 'hanya admin');
  assert.ok((await a.get('/berpulang/kandidat')).body.rows.some((u) => u.id === uid));
  assert.equal((await a.post('/berpulang', { user_id: uid, angkatan: 6, tanggal: '2999-01-01' })).status, 400, 'tanggal masa depan');
  const r = await a.post('/berpulang', { user_id: uid, angkatan: 6, tanggal: '2024-01-02' }); assert.equal(r.status, 201); const id = r.body.id;
  assert.equal((await a.post('/berpulang', { user_id: uid, angkatan: 6, tanggal: '2024-01-02' })).status, 409);
  assert.ok(!(await p.get('/alumni?q=IKB-0888')).body.rows.some((x) => x.key === 'IKB-0888'), 'hilang dari Aktif');
  assert.deepEqual((await p.post(`/berpulang/${id}/doa`)).body, { saya: true, n: 1 }); const l = (await p.get('/berpulang')).body.rows[0]; assert.equal(l.nama, 'Almarhum Contoh'); assert.equal(l.n, 1); assert.equal(l.saya, true);
  assert.deepEqual((await p.post(`/berpulang/${id}/doa`)).body, { saya: false, n: 0 });
  assert.equal((await a.put('/berpulang/' + id, { tanggal: '2024-02-03' })).status, 200); assert.equal((await p.del('/berpulang/' + id)).status, 403);
  assert.equal((await a.del('/berpulang/' + id)).status, 200); assert.ok((await p.get('/alumni?q=IKB-0888')).body.rows.some((x) => x.key === 'IKB-0888'), 'aktif kembali');
});

test('Shadow: ulang tahun tetap muncul di kalender (tanpa foto), angkatan tampil', async () => {
  const a = await ensureAdmin();
  const mk = async (n, e) => { const u = (await a.post('/users', { name: n, angkatan: 6, email: e, password: 'sandi-sh-12345' })).body; return { u, c: await login(e, 'sandi-sh-12345') }; };
  const x = await mk('Bayangan Kal', 'bk@contoh.id'), y = await mk('Pelihat Kal', 'pk@contoh.id');
  const hi = new Date().toISOString().slice(0, 10); await x.c.put('/profile', { draft: true, identity: { tanggal_lahir: '1991' + hi.slice(4) } });
  assert.equal((await a.put('/users/' + x.u.id, { mode: 'shadow' })).status, 200);
  const r = (await y.c.get('/ulang-tahun')).body.rows.find((z) => z.id === x.u.id); assert.ok(r, 'tetap di kalender'); assert.equal(r.photo, null); assert.equal(r.angkatan, 6); assert.equal(r.pekerjaan, '');
});

test('direktori: filter profil lengkap', async () => {
  const a = await ensureAdmin(); const all = (await a.get('/alumni?limit=60')).body, only = (await a.get('/alumni?lengkap=1&limit=60')).body;
  assert.ok(all.rows.every((x) => typeof x.lengkap === 'boolean')); assert.equal(only.rows.length, all.rows.filter((x) => x.lengkap).length); assert.ok(only.rows.every((x) => x.lengkap));
});

test('rapikan nama: pratinjau lalu terapkan', async () => {
  const a = await ensureAdmin();
  const { run, q1 } = require('../server/db');
  await run("INSERT INTO master_alumni(email,name,created_at) VALUES(?,?,?)", 'rapi1@example.com', 'BUDI SANTOSO, S.H.', '2026-01-01');
  const p = await a.post('/master/rapikan-nama', { apply: false });
  assert.equal(p.status, 200); assert.ok(p.body.daftar.some((c) => c.lama === 'BUDI SANTOSO, S.H.' && c.baru === 'Budi Santoso, S.H.'));
  assert.equal((await q1("SELECT name FROM master_alumni WHERE email='rapi1@example.com'")).name, 'BUDI SANTOSO, S.H.', 'pratinjau tidak mengubah');
  assert.equal((await a.post('/master/rapikan-nama', { apply: true })).body.diterapkan, true);
  assert.equal((await q1("SELECT name FROM master_alumni WHERE email='rapi1@example.com'")).name, 'Budi Santoso, S.H.');
  assert.equal((await client().post('/master/rapikan-nama', {})).status, 401);
});

test('domisili luar negeri: validasi, peta luar, filter direktori; anggota shadow disembunyikan', async () => {
  const a = await ensureAdmin(); await a.put('/settings', { akses_menu: TERBUKA });
  for (const [n, no] of [['Hans Jerman', 'IKB-0201'], ['Shin Jepang', 'IKB-0202'], ['Lia Pengamat', 'IKB-0203']]) await a.post('/users', { name: n, angkatan: 5, member_no: no, password: 'sandi-awal-1' });
  const neg = (await a.get('/negara')).body; assert.ok(neg.length > 200 && neg.some((c) => c.kode === 'DE' && c.nama === 'Jerman') && !neg.some((c) => c.kode === 'ID'));
  const h = await login('hansjerman', 'sandi-awal-1'), s = await login('shinjepang', 'sandi-awal-1'), v = await login('liapengamat', 'sandi-awal-1');
  assert.equal((await h.put('/profile', { draft: true, address: { domisili_list: [{ luar_negeri: true, negara: 'XX', kota_ln: 'Berlin' }] } })).status, 400, 'negara tidak valid ditolak');
  assert.equal((await h.put('/profile', { draft: true, address: { domisili_list: [{ luar_negeri: true, negara: 'DE', kota_ln: 'Berlin' }] } })).status, 200);
  assert.equal((await s.put('/profile', { draft: true, address: { domisili_list: [{ luar_negeri: true, negara: 'JP', kota_ln: 'Tokyo' }] } })).status, 200);
  const row = (await a.get('/users?q=Shin')).body.rows[0]; await a.put('/users/' + row.id, { mode: 'shadow' });
  const la = (await a.get('/peta')).body.luar, lv = (await v.get('/peta')).body.luar;
  assert.deepEqual(la.filter((p) => ['DE', 'JP'].includes(p.kode)).map((p) => [p.kode, p.n, p.w]).sort(), [['DE', 1, 'eropa'], ['JP', 1, 'asia']], 'admin melihat semua');
  assert.deepEqual(lv.filter((p) => ['DE', 'JP'].includes(p.kode)).map((p) => p.kode), ['DE'], 'negara anggota shadow tersembunyi bagi non-admin');
  const dir = (await v.get('/alumni?negara=DE')).body.rows; assert.deepEqual(dir.map((r) => [r.name, r.kota]), [['Hans Jerman', 'Berlin, Jerman']]);
  assert.equal((await v.get('/alumni?negara=JP')).body.rows.length, 0);
  assert.equal((await v.get('/alumni/IKB-0202')).status, 403); assert.equal((await v.get('/alumni?q=Shin')).body.rows[0].kota, '', 'domisili luar negeri anggota shadow tidak bocor');
});

test('dashboard-stat: 4 kotak mengikuti filter angkatan', async () => {
  const a = await ensureAdmin(); await a.put('/settings', { alumni_total: '500' }); await a.put('/kelengkapan-total', { totals: { 5: 40 } });
  const all = (await a.get('/dashboard-stat')).body, s5 = (await a.get('/dashboard-stat?angkatan=5')).body, s9 = (await a.get('/dashboard-stat?angkatan=9')).body;
  assert.equal(all.total, 500); assert.ok(all.terpetakan >= s5.terpetakan && all.angkatan >= 1);
  const bp = await a.post('/berpulang', { user_id: (await a.get('/users?q=Hans')).body.rows[0].id, angkatan: 5, tanggal: '2026-01-01' }); assert.equal(bp.status, 201, JSON.stringify(bp.body));
  const s5b = (await a.get('/dashboard-stat?angkatan=5')).body; assert.equal(s5b.terpetakan, s5.terpetakan, 'yang berpulang tetap dihitung (aktif keluar, berpulang masuk)');
  assert.equal(s5.total, 40); assert.equal(s5.angkatan, 1); assert.equal(s9.total, null);
});

test('ekspor kampus dan instansi', async () => {
  const a = await ensureAdmin();
  const r = await fetch(base + '/kampus-instansi/export?format=csv', { headers: { Cookie: a.cookie() } }); assert.equal(r.status, 200); assert.match(await r.text(), /Jumlah alumni/);
  assert.equal((await client().get('/kampus-instansi/export')).status, 401);
});

test('agenda: transportasi Perkumpulan Besar wajib setelah hadir, validasi kendaraan pribadi, rekap admin, notifikasi', async () => {
  const a = await ensureAdmin();
  const mk = async (n, e) => { const u = (await a.post('/users', { name: n, angkatan: 9, email: e, password: 'sandi-tr-1234' })).body; return { u, c: await login(e, 'sandi-tr-1234') }; };
  const x = await mk('Trans Satu', 'tr1@contoh.id'), y = await mk('Trans Dua', 'tr2@contoh.id');
  const ag = (await a.post('/agenda', { judul: 'Reuni Tr', tanggal: '2099-08-01', jenis: 'reuni', angkatan: 9 })).body, rp = (await a.post('/agenda', { judul: 'Rapat Tr', tanggal: '2099-08-02', jenis: 'rapat' })).body;
  const T = (c, b, id = ag.id) => c.put(`/agenda/${id}/transport`, b);
  assert.equal((await T(x.c, { moda: 'bus_bakauheni' })).status, 400, 'harus hadir dulu');
  await x.c.put(`/agenda/${ag.id}/rsvp`, { status: 'hadir' }); await y.c.put(`/agenda/${ag.id}/rsvp`, { status: 'hadir' }); await x.c.put(`/agenda/${rp.id}/rsvp`, { status: 'hadir' });
  assert.equal((await x.c.get('/agenda')).body.rows.find((r) => r.id === ag.id).butuh_transport, true);
  assert.equal((await x.c.get('/agenda-notif')).body.rows.filter((r) => r.aksi === 'transport').length, 1);
  assert.equal((await T(x.c, { moda: 'kereta' })).status, 400);
  assert.equal((await T(x.c, { moda: 'pribadi' })).status, 400, 'kendaraan wajib');
  assert.equal((await T(x.c, { moda: 'pribadi', kendaraan: 'mobil' })).status, 400, 'tumpangan wajib dijawab');
  assert.equal((await T(x.c, { moda: 'pribadi', kendaraan: 'mobil', tumpangan: true })).status, 400, 'kapasitas wajib');
  assert.equal((await T(x.c, { moda: 'pribadi', kendaraan: 'motor', tumpangan: true, kapasitas: 2 })).status, 400, 'motor maks 1');
  assert.equal((await T(x.c, { moda: 'pribadi', kendaraan: 'mobil', tumpangan: false })).status, 200);
  assert.equal((await T(y.c, { moda: 'bus_bandar_lampung' })).status, 200);
  assert.equal((await T(x.c, { moda: 'bus_bakauheni' }, rp.id)).status, 400, 'hanya Perkumpulan Besar');
  const row = (await x.c.get('/agenda')).body.rows.find((r) => r.id === ag.id); assert.equal(row.butuh_transport, false); assert.equal(row.t_moda, 'pribadi');
  assert.equal((await x.c.get('/agenda-notif')).body.rows.filter((r) => r.aksi === 'transport').length, 0);
  assert.equal((await x.c.get(`/agenda/${ag.id}/transport-rekap`)).status, 403);
  const rk = (await a.get(`/agenda/${ag.id}/transport-rekap`)).body; assert.deepEqual([rk.pribadi, rk.mobil, rk.bersedia, rk.kapasitas, rk.bandar_lampung, rk.bakauheni, rk.belum_mengisi], [1, 1, 0, 0, 1, 0, 0]);
});

test('agenda: menumpang teman + titik kumpul kendaraan pribadi', async () => {
  const a = await ensureAdmin();
  const mk = async (n, e) => { const u = (await a.post('/users', { name: n, angkatan: 10, email: e, password: 'sandi-mt-1234' })).body; return { u, c: await login(e, 'sandi-mt-1234') }; };
  const x = await mk('Penumpang Mt', 'mt1@contoh.id'), y = await mk('Pengemudi Mt', 'mt2@contoh.id'), z = await mk('Belum Hadir Mt', 'mt3@contoh.id');
  const ag = (await a.post('/agenda', { judul: 'Reuni Mt', tanggal: '2099-09-01', jenis: 'reuni', angkatan: 10 })).body; const T = (c, b) => c.put(`/agenda/${ag.id}/transport`, b);
  await x.c.put(`/agenda/${ag.id}/rsvp`, { status: 'hadir' }); await y.c.put(`/agenda/${ag.id}/rsvp`, { status: 'hadir' });
  assert.deepEqual((await x.c.get(`/agenda/${ag.id}/teman?q=mt`)).body.rows.map((r) => r.name), ['Pengemudi Mt'], 'hanya yang hadir, bukan diri sendiri');
  assert.equal((await T(x.c, { moda: 'menumpang' })).status, 400, 'teman wajib');
  assert.equal((await T(x.c, { moda: 'menumpang', teman_id: z.u.id })).status, 400, 'teman harus hadir');
  assert.equal((await T(x.c, { moda: 'menumpang', teman_id: y.u.id })).status, 200);
  assert.equal((await T(x.c, { moda: 'menumpang', teman_lain: 'Pak Dosen' })).status, 200, 'Lainnya');
  const base = { moda: 'pribadi', kendaraan: 'mobil', tumpangan: true, kapasitas: 2 };
  assert.equal((await T(y.c, base)).status, 400, 'kota wajib');
  const kab = (await y.c.get('/wilayah?level=kab&prov=18')).body; assert.ok(kab.length >= 15 && kab.length < 20 && kab.every((w) => w.kode.startsWith('18.')), 'hanya Lampung'); const k = kab.find((w) => /Bandar Lampung/.test(w.nama)); const kec = (await y.c.get('/wilayah?parent=' + k.kode)).body[0];
  assert.equal((await T(y.c, { ...base, kota_kode: '31.74', kec_kode: '31.74.01', titik_kumpul: 'X' })).status, 400, 'di luar Lampung ditolak');
  assert.equal((await T(y.c, { ...base, kota_kode: k.kode, kec_kode: '99.99.99', titik_kumpul: 'X' })).status, 400, 'kecamatan harus sesuai kota');
  assert.equal((await T(y.c, { ...base, kota_kode: k.kode, kec_kode: kec.kode })).status, 400, 'titik kumpul wajib');
  assert.equal((await T(y.c, { ...base, kota_kode: k.kode, kec_kode: kec.kode, titik_kumpul: 'Depan Indomaret' })).status, 200);
  const mine = (await y.c.get(`/agenda/${ag.id}/transport`)).body.transport; assert.equal(mine.kota_nama, k.nama); assert.equal(mine.titik_kumpul, 'Depan Indomaret');
  assert.equal((await a.get(`/agenda/${ag.id}/transport-rekap`)).body.menumpang, 1);
  assert.equal((await a.get(`/agenda/${ag.id}/ekspor`)).status, 200);
});

test('agenda: presensi QR (PIC/admin tampil QR, anggota pindai di hari H, profil 100%)', async () => {
  const a = await ensureAdmin(); const hari = new Date().toLocaleDateString('sv-SE');
  const pic = (await a.post('/users', { name: 'Pic Presensi', angkatan: 3, email: 'pic1@contoh.id', password: 'sandi-pc-1234' })).body, pc = await login('pic1@contoh.id', 'sandi-pc-1234');
  const inc = await login('pic1@contoh.id', 'sandi-pc-1234');
  const ag = (await a.post('/agenda', { judul: 'Hari Ini', tanggal: hari, jenis: 'rapat' })).body, nanti = (await a.post('/agenda', { judul: 'Nanti', tanggal: '2099-12-01', jenis: 'rapat' })).body;
  assert.equal((await pc.get(`/agenda/${ag.id}/qr`)).status, 403, 'belum jadi PIC');
  assert.equal((await pc.put(`/agenda/${ag.id}/pic/${pic.id}`, {})).status, 403, 'hanya admin menugaskan');
  assert.equal((await a.put(`/agenda/${ag.id}/pic/${pic.id}`, {})).status, 200);
  const q1r = (await pc.get(`/agenda/${ag.id}/qr`)).body; assert.match(q1r.token, /^RP1\.\d+\.\d+\.[a-f0-9]{32}$/); assert.match(q1r.svg, /<svg/); assert.ok(q1r.ms_next > 0 && q1r.ms_next <= 8000);
  assert.equal((await a.get(`/agenda/${nanti.id}/qr`)).status, 400, 'QR hanya di hari H');
  assert.equal((await pc.post(`/agenda/${ag.id}/presensi`, { token: q1r.token })).status, 403, 'profil belum 100%');
  const cici = await login('ciciparamita', 'sandi-baru-1');
  if ((await cici.get('/profile')).body.progress.pct < 100) { const png = await require('sharp')({ create: { width: 64, height: 96, channels: 3, background: '#335' } }).png().toBuffer(); for (const kind of ['photo', 'seremoni']) { const fd = new FormData(); fd.append('file', new Blob([png], { type: 'image/png' }), 'f.png'); await fetch(`${base}/profile/photo?kind=${kind}`, { method: 'POST', headers: { Cookie: cici.cookie() }, body: fd }); } }
  assert.equal((await cici.get('/profile')).body.progress.pct, 100, 'syarat: profil 100%');
  assert.equal((await cici.post(`/agenda/${ag.id}/presensi`, { token: 'RP1.1.1.' + 'a'.repeat(32) })).status, 400, 'token palsu');
  assert.equal((await cici.post(`/agenda/${nanti.id}/presensi`, { token: q1r.token })).status, 400, 'bukan hari H');
  const ok = (await cici.post(`/agenda/${ag.id}/presensi`, { token: (await pc.get(`/agenda/${ag.id}/qr`)).body.token })).body;
  assert.equal(ok.ok, true); assert.equal(ok.sudah, false); assert.equal(ok.acara, 'Hari Ini'); assert.match(ok.jam, /^\d{2}:\d{2}$/); assert.ok(ok.nama && ok.angkatan);
  assert.equal((await cici.post(`/agenda/${ag.id}/presensi`, { token: 'x' })).body.sudah, true, 'satu kali per orang');
  assert.equal((await cici.get('/agenda')).body.rows.find((r) => r.id === ag.id).presensi_at != null, true);
  assert.equal((await a.get(`/agenda/${ag.id}/orang?status=presensi`)).body.total, 1);
  assert.equal((await a.del(`/agenda/${ag.id}/pic/${pic.id}`)).status, 200); assert.equal((await pc.get(`/agenda/${ag.id}/qr`)).status, 403);
});

test('galeri: unggah, validasi, verifikasi admin, hak akses', async () => {
  const a = await ensureAdmin(); const sharp = require('sharp');
  const png = await sharp({ create: { width: 200, height: 120, channels: 3, background: '#a33' } }).png().toBuffer();
  const mk = async (name, ang) => { const r = await a.post('/users', { name, angkatan: ang, password: 'sandi-awal-1', email: name.replace(/ /g, '').toLowerCase() + '@galeri.test' }); assert.equal(r.status, 201, JSON.stringify(r.body)); return r.body; };
  const [u1, u2, u3] = [await mk('Gala Satu', 4), await mk('Gala Dua', 4), await mk('Gala Tiga', 6)];
  const m1 = await login(u1.username, 'sandi-awal-1'), m2 = await login(u2.username, 'sandi-awal-1');
  const send = (c, over = {}, file = png) => { const f = { nama_aktivitas: 'Buka Puasa Bersama', tanggal: '2025-03-10', prov_kode: '18', kab_kode: '18.71', tempat: 'Aula Kampus', hadir: JSON.stringify([u2.id, u3.id]), ...over }; const fd = new FormData(); for (const [k, v] of Object.entries(f)) if (v != null) fd.append(k, v); if (file) fd.append('foto', new Blob([file], { type: 'image/png' }), 'm.png'); return fetch(`${base}/galeri`, { method: 'POST', headers: { Cookie: c.cookie() }, body: fd }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) })); };
  // validasi
  assert.equal((await send(m1, {}, null)).status, 400, 'foto wajib');
  for (const over of [{ nama_aktivitas: ' ' }, { tempat: '' }, { tanggal: '2099-01-01' }, { tanggal: 'x' }, { prov_kode: '' }, { kab_kode: '' }, { kab_kode: '11.71' }, { hadir: '[999999]' }, { hadir: 'bukan-json' }, { hadir: JSON.stringify(Array.from({ length: 101 }, (_, i) => i + 1)) }]) assert.equal((await send(m1, over)).status, 400, JSON.stringify(over));
  assert.equal((await send(m1, {}, Buffer.from('bukan gambar'))).status, 400, 'bukan foto ditolak');
  // buat → Menunggu, belum publik
  const ok = await send(m1); assert.equal(ok.status, 201); assert.equal(ok.body.status, 'Menunggu'); const id = ok.body.id;
  assert.equal((await m2.get('/galeri')).body.rows.some((r) => r.id === id), false, 'belum tampil di galeri bersama');
  assert.equal((await m2.get(`/galeri/${id}`)).status, 404, 'orang lain tidak bisa membuka momen yang belum disetujui');
  assert.equal((await m1.get('/galeri?tab=saya')).body.rows[0].status, 'Menunggu');
  assert.equal((await m1.get(`/galeri/${id}`)).body.hadir.length, 2);
  assert.equal((await m1.get('/galeri?tab=menunggu')).status, 403);
  assert.equal((await a.get('/galeri?tab=menunggu')).body.rows.some((r) => r.id === id), true);
  // hanya admin yang memverifikasi
  assert.equal((await m1.post(`/galeri/${id}/approve`)).status, 403); assert.equal((await m2.post(`/galeri/${id}/reject`, { alasan: 'x' })).status, 403);
  assert.equal((await a.post(`/galeri/${id}/approve`)).status, 200);
  assert.equal((await a.post(`/galeri/${id}/approve`)).status, 409, 'tidak bisa diverifikasi dua kali');
  const pub = (await m2.get('/galeri')).body; assert.equal(pub.rows.find((r) => r.id === id).jumlah_hadir, 2);
  const det = (await m2.get(`/galeri/${id}`)).body; assert.ok(det.provinsi && det.kota, 'provinsi dan kota terisi dari kode wilayah');
  // filter nama + tanggal
  assert.equal((await m2.get('/galeri?q=puasa')).body.total, 1); assert.equal((await m2.get('/galeri?q=tidakada')).body.total, 0);
  assert.equal((await m2.get('/galeri?dari=2025-03-10&sampai=2025-03-10')).body.total, 1); assert.equal((await m2.get('/galeri?dari=2025-03-11')).body.total, 0); assert.equal((await m2.get('/galeri?dari=bukan')).status, 400);
  // foto tersaji untuk anggota login
  const img = await fetch(`${base.replace('/api', '')}/uploads/${det.file}`, { headers: { Cookie: m2.cookie() } }); assert.equal(img.status, 200);
  // tolak butuh alasan; ditolak tidak publik, pengunggah melihat alasan
  const id2 = (await send(m1, { nama_aktivitas: 'Reuni Kecil' })).body.id;
  assert.equal((await a.post(`/galeri/${id2}/reject`, {})).status, 400, 'alasan wajib');
  assert.equal((await a.post(`/galeri/${id2}/reject`, { alasan: 'Foto buram' })).status, 200);
  assert.equal((await m2.get('/galeri?q=Reuni')).body.total, 0); assert.equal((await m1.get(`/galeri/${id2}`)).body.alasan_tolak, 'Foto buram');
  // pemilih alumni
  const pk = (await m1.get('/galeri/alumni?q=Gala')).body.rows; assert.ok(pk.length >= 3); assert.deepEqual(Object.keys(pk[0]).sort(), ['angkatan', 'id', 'name', 'photo']);
  assert.ok((await m1.get('/galeri/alumni?angkatan=6')).body.rows.every((x) => x.angkatan === 6));
  // hapus: bukan pengunggah ditolak; pengunggah dan admin boleh
  assert.equal((await m2.del(`/galeri/${id}`)).status, 403); assert.equal((await m1.del(`/galeri/${id2}`)).status, 200);
  assert.equal((await a.del(`/galeri/${id}`)).status, 200); assert.equal((await m1.get(`/galeri/${id}`)).status, 404);
  const log = (await a.get('/audit')).body; assert.ok(JSON.stringify(log).includes('SETUJUI') && JSON.stringify(log).includes('TOLAK'));
});

test('logo-zip: admin mengunduh semua logo dalam ZIP, non-admin ditolak', async () => {
  const a = await ensureAdmin(); const raw = (c) => fetch(base + '/logo-zip', { headers: { Cookie: c.cookie() } });
  const r = await raw(a); assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /zip/);
  const z = await require('jszip').loadAsync(Buffer.from(await r.arrayBuffer())); const names = Object.keys(z.files);
  assert.ok(names.some((n) => /^lainnya\/universitas-indonesia\.png$|^kampus\/.*\.png$/.test(n)), 'logo bawaan ikut: ' + names.slice(0, 3));
  await a.post('/users', { name: 'Logo Biasa', angkatan: 5, member_no: 'IKB-0801', password: 'sandi-awal-1' });
  const u = await login('logobiasa', 'sandi-awal-1'); assert.equal((await raw(u)).status, 403);
});

test('kolaborasi: ajakan, minat+kuota, komentar, laporan, moderasi galang dana, hak akses', async () => {
  const a = await ensureAdmin(); const mkU = async (name) => { const r = await a.post('/users', { name, angkatan: 5, password: 'sandi-awal-1', email: name.replace(/ /g, '').toLowerCase() + '@kolab.test' }); assert.equal(r.status, 201, JSON.stringify(r.body)); return login(name.replace(/ /g, '').toLowerCase() + '@kolab.test', 'sandi-awal-1'); };
  const ani = await mkU('Kolab Satu'), bima = await mkU('Kolab Dua');
  assert.equal((await client().get('/kolaborasi')).status, 401);
  const ref = (await ani.get('/kolaborasi/ref')).body; assert.deepEqual(ref.jenis.map((j) => j.key), ['kerja', 'bimbingan', 'usaha', 'beasiswa', 'proyek', 'donasi', 'relawan', 'konsultasi', 'hobi']); assert.equal(ref.jenis[1].label, 'Bimbingan dan Pelatihan'); assert.equal((await ani.get('/kolaborasi/hitung')).body.jumlah.relawan, 0); assert.ok(ref.kategori.length > 10);
  assert.equal((await ani.post('/kolaborasi', { jenis: 'ngawur', judul: 'x', deskripsi: 'y' })).status, 400);
  assert.equal((await ani.post('/kolaborasi', { jenis: 'relawan', judul: 'Bakti sosial', deskripsi: 'Butuh relawan', kategori: 'Ngawur' })).status, 400);
  assert.equal((await ani.post('/kolaborasi', { jenis: 'beasiswa', judul: 'Beasiswa S2', deskripsi: 'Info', tautan: 'javascript:alert(1)' })).status, 400);
  const mk = await ani.post('/kolaborasi', { jenis: 'relawan', judul: 'Bakti sosial desa', deskripsi: 'Butuh relawan', kuota: 1, kategori: 'Kesehatan' }); assert.equal(mk.status, 201, JSON.stringify(mk.body)); assert.equal(mk.body.moderasi, 'Disetujui'); const id = mk.body.id;
  assert.ok((await bima.get('/kolaborasi?jenis=relawan')).body.rows.some((x) => x.id === id));
  assert.equal((await ani.post(`/kolaborasi/${id}/minat`, {})).status, 400, 'pembuat tidak boleh tertarik pada ajakannya');
  assert.equal((await bima.post(`/kolaborasi/${id}/minat`, { pesan: 'Saya dokter' })).status, 201); assert.equal((await bima.post(`/kolaborasi/${id}/minat`, {})).status, 400, 'tidak ganda');
  let d = (await ani.get('/kolaborasi/' + id)).body; assert.equal(d.peminat_daftar.length, 1); assert.equal(d.peminat_daftar[0].pesan, 'Saya dokter');
  d = (await bima.get('/kolaborasi/' + id)).body; assert.equal(d.saya.status, 'Menunggu'); assert.equal(d.peminat_daftar.length, 0, 'anggota lain belum melihat peminat yang belum diterima');
  assert.equal((await bima.post(`/kolaborasi/${id}/minat/${(await bima.get('/auth/me')).body.user.id}/putusan`, { status: 'Diterima' })).status, 403);
  const bid = (await bima.get('/auth/me')).body.user.id; assert.equal((await ani.post(`/kolaborasi/${id}/minat/${bid}/putusan`, { status: 'Diterima' })).status, 200);
  assert.equal((await bima.get('/kolaborasi/' + id)).body.peminat_daftar[0].pesan, '', 'pesan hanya untuk pembuat');
  assert.equal((await bima.put('/kolaborasi/' + id, { judul: 'Ubah', deskripsi: 'x' })).status, 403);
  assert.equal((await ani.post(`/kolaborasi/${id}/status`, { status: 'Berjalan' })).status, 200); assert.equal((await bima.get('/kolaborasi?status=Berjalan')).body.rows.length, 1);
  const kc = await bima.post(`/kolaborasi/${id}/komentar`, { isi: 'Semangat!' }); assert.equal(kc.status, 201); assert.equal((await bima.post(`/kolaborasi/${id}/komentar`, { isi: '  ' })).status, 400);
  assert.equal((await bima.post(`/kolaborasi/${id}/lapor`, { komentar_id: kc.body.id, alasan: 'spam' })).status, 201); assert.equal((await bima.post(`/kolaborasi/${id}/lapor`, { komentar_id: kc.body.id, alasan: 'spam' })).status, 400);
  assert.equal((await bima.get('/kolaborasi-laporan')).status, 403); assert.equal((await a.get('/kolaborasi-laporan')).body.rows.length, 1);
  assert.equal((await a.post(`/kolaborasi/${id}/sembunyikan`, {})).status, 200); assert.equal((await bima.get('/kolaborasi/' + id)).status, 404, 'tersembunyi bagi anggota lain'); assert.equal((await ani.get('/kolaborasi/' + id)).status, 200, 'pembuat tetap melihat');
  assert.equal((await ani.post(`/kolaborasi/${id}/sembunyikan`, {})).status, 403); assert.equal((await a.post(`/kolaborasi/${id}/sembunyikan`, { sembunyikan: false })).status, 200);
  assert.equal((await bima.del(`/kolaborasi/${id}/komentar/${kc.body.id}`)).status, 200);
  // galang dana: wajib info penyaluran, menunggu persetujuan admin
  assert.equal((await ani.post('/kolaborasi', { jenis: 'donasi', judul: 'Bantu korban banjir', deskripsi: 'Galang dana' })).status, 400);
  const dn = await ani.post('/kolaborasi', { jenis: 'donasi', judul: 'Bantu korban banjir', deskripsi: 'Galang dana', info_dana: 'Rek. BSI a.n. Panitia', target_dana: 5000000 }); assert.equal(dn.status, 201); assert.equal(dn.body.moderasi, 'Menunggu');
  assert.equal((await bima.get('/kolaborasi/' + dn.body.id)).status, 404, 'belum tayang'); assert.equal((await a.get('/kolaborasi?tab=menunggu')).body.rows.length, 1);
  assert.equal((await a.post(`/kolaborasi/${dn.body.id}/reject`, {})).status, 400, 'alasan wajib'); assert.equal((await a.post(`/kolaborasi/${dn.body.id}/approve`)).status, 200);
  assert.equal((await bima.get('/kolaborasi/' + dn.body.id)).body.info_dana, 'Rek. BSI a.n. Panitia');
  assert.equal((await ani.put('/kolaborasi/' + dn.body.id, { judul: 'Bantu korban banjir 2', deskripsi: 'x', info_dana: 'Rek. baru' })).body.moderasi, 'Menunggu', 'ubah isi → disetujui ulang');
  assert.equal((await bima.del('/kolaborasi/' + id)).status, 403); assert.equal((await ani.del('/kolaborasi/' + id)).status, 200); assert.equal((await a.del('/kolaborasi/' + dn.body.id)).status, 200);
});

test('foto-daftar: admin melihat daftar foto profil/seremoni, non-admin ditolak', async () => {
  const a = await ensureAdmin(); const r = await a.get('/foto-daftar'); assert.equal(r.status, 200); assert.ok(Array.isArray(r.body.rows));
  await a.post('/users', { name: 'Foto Biasa', angkatan: 5, member_no: 'IKB-0802', password: 'sandi-awal-1' });
  assert.equal((await (await login('fotobiasa', 'sandi-awal-1')).get('/foto-daftar')).status, 403);
});

test('logo-zip per jenis: ZIP kampus tidak memuat logo instansi', async () => {
  const a = await ensureAdmin(); const nama = async (j) => { const r = await fetch(base + '/logo-zip?jenis=' + j, { headers: { Cookie: a.cookie() } }); assert.equal(r.status, 200); return Object.keys((await require('jszip').loadAsync(Buffer.from(await r.arrayBuffer()))).files).filter((n) => !n.endsWith('/')); };
  const k = await nama('kampus'); assert.ok(k.length > 0 && k.every((n) => n.startsWith('kampus/') || n === 'daftar-kampus.csv') && !k.some((n) => /default-instansi/.test(n)), 'hanya folder kampus');
  assert.ok((await nama('instansi')).every((n) => n.startsWith('instansi/') || n === 'daftar-instansi.csv'));
});

test('cache baca: penulisan yang bersamaan dengan pembacaan tidak meninggalkan data basi', async () => {
  const db = require('../server/db.js'); const baca = async () => (await db.cq("SELECT name FROM users WHERE username='admin'"))[0].name; const asli = await baca();
  const set = (n) => db.run("UPDATE users SET name=? WHERE username='admin'", n);
  await Promise.all([set('Uji Satu'), baca(), baca()]); assert.equal(await baca(), 'Uji Satu');
  await db.tx(async () => { await set('Uji Dua'); assert.equal(await baca(), 'Uji Dua'); }); assert.equal(await baca(), 'Uji Dua');
  await assert.rejects(db.tx(async () => { await set('Batal'); await baca(); throw new Error('batal'); })); assert.equal(await baca(), 'Uji Dua');
  await set(asli); assert.equal(await baca(), asli);
});

test('/auth/me menyertakan foto profil (tanpa panggilan /profile terpisah)', async () => {
  const a = await ensureAdmin(); const [me, p] = [await a.get('/auth/me'), await a.get('/profile')]; assert.equal(me.status, 200); assert.ok('photo' in me.body); assert.equal(me.body.photo, p.body.photo ?? null);
});
