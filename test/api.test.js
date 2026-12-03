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
  return { get: (u) => call('GET', u), post: (u, b) => call('POST', u, b ?? {}), put: (u, b) => call('PUT', u, b), del: (u) => call('DELETE', u) };
}
const login = async (username, password) => { const c = client(); const r = await c.post('/auth/login', { username, password }); assert.equal(r.status, 200, JSON.stringify(r.body)); return c; };
let admin;
const ensureAdmin = async () => (admin ||= await login('admin', 'admin-pass-123'));
const COMPLETE = (over = {}) => ({ full_name: 'Alumni Contoh', identity: { jenis_kelamin: 'Laki-Laki', whatsapp: '081234567890', tempat_lahir: 'Metro', tanggal_lahir: '1995-05-17', jurusan_sma: 'IPA' }, edu_ada: 'tidak', orgs_ada: 'tidak',
  address: { same_as_ktp: false, domisili: { prov: { kode: '18' }, kab: { kode: '18.71' } } }, social: { email: 'a@example.com', instagram: '@alumni' }, interests: { hobi: ['Membaca'], motivasi: 'Semangat' }, ...over });

test('login: admin awal berhasil, sandi salah ditolak', async () => {
  const c = client(); assert.equal((await c.post('/auth/login', { username: 'admin', password: 'salah' })).status, 401);
  const r = await c.post('/auth/login', { username: 'admin', password: 'admin-pass-123' }); assert.equal(r.status, 200); assert.equal(r.body.user.role, 'admin');
});

test('endpoint terlindungi menolak tamu (401)', async () => {
  const c = client(); for (const u of ['/auth/me', '/alumni', '/struktur', '/users', '/profile']) assert.equal((await c.get(u)).status, 401, u);
});

test('admin menambah anggota: Nomor Anggota IKB-<angkatan>-<urut> berurutan per angkatan', async () => {
  const a = await ensureAdmin();
  const r1 = await a.post('/users', { name: 'Ani Wulandari', angkatan: 2014, email: 'ani@example.com', password: 'sandi-awal-1' });
  const r2 = await a.post('/users', { name: 'Bima Sakti', angkatan: 2014, password: 'sandi-awal-1' });
  const r3 = await a.post('/users', { name: 'Cici Paramita', angkatan: 2016, password: 'sandi-awal-1' });
  assert.equal(r1.body.member_no, 'IKB-2014-0001'); assert.equal(r2.body.member_no, 'IKB-2014-0002'); assert.equal(r3.body.member_no, 'IKB-2016-0001');
  assert.equal((await a.post('/users', { name: 'Dobel Email', angkatan: 2014, email: 'ANI@example.com', password: 'sandi-awal-1' })).status, 409, 'email duplikat (tanpa peka huruf) ditolak');
  assert.equal((await a.post('/users', { name: 'Terlalu Tua', angkatan: 1890, password: 'sandi-awal-1' })).status, 400, 'angkatan di luar rentang ditolak');
});

test('login dengan username, email, atau Nomor Anggota', async () => {
  for (const id of ['aniwulandari', 'ani@example.com', 'ikb-2014-0001', 'IKB-2014-0001']) await login(id, 'sandi-awal-1');
});

test('pendaftaran mandiri: menunggu → tidak bisa login → disetujui → bernomor', async () => {
  const a = await ensureAdmin(); const c = client();
  const reg = await c.post('/auth/register', { name: 'Dodi Pratama', email: 'dodi@example.com', password: 'rahasia-dodi', angkatan: 2019 }); assert.equal(reg.status, 201);
  const pend = await c.post('/auth/login', { username: 'dodi@example.com', password: 'rahasia-dodi' }); assert.equal(pend.status, 403); assert.match(pend.body.error, /menunggu/i);
  const row = (await a.get('/users?approval=Menunggu')).body.rows.find((u) => u.email === 'dodi@example.com'); assert.ok(row); assert.equal(row.member_no, null);
  const ok = await a.post(`/users/${row.id}/approve`); assert.equal(ok.status, 200); assert.equal(ok.body.member_no, 'IKB-2019-0001');
  assert.equal((await c.post('/auth/login', { username: 'IKB-2019-0001', password: 'rahasia-dodi' })).status, 200);
});

test('pendaftaran ditolak admin tidak dapat masuk', async () => {
  const a = await ensureAdmin(); const c = client();
  await c.post('/auth/register', { name: 'Eka Ditolak', email: 'eka@example.com', password: 'rahasia-eka', angkatan: 2017 });
  const row = (await a.get('/users?approval=Menunggu')).body.rows.find((u) => u.email === 'eka@example.com');
  assert.equal((await a.post(`/users/${row.id}/reject`)).status, 200);
  assert.equal((await c.post('/auth/login', { username: 'eka@example.com', password: 'rahasia-eka' })).status, 403);
  assert.equal((await a.post(`/users/${row.id}/reject`)).status, 400, 'tidak bisa menolak dua kali');
});

test('pendaftaran: validasi dan penutupan pendaftaran mandiri', async () => {
  const a = await ensureAdmin(); const c = client();
  assert.equal((await c.post('/auth/register', { name: 'Fani', email: 'fani@example.com', password: 'pendek', angkatan: 2018 })).status, 400);
  assert.equal((await c.post('/auth/register', { name: 'Fani Lestari', email: 'bukan-email', password: 'rahasia-fani', angkatan: 2018 })).status, 400);
  await a.put('/settings', { open_registration: false });
  assert.equal((await c.post('/auth/register', { name: 'Fani Lestari', email: 'fani@example.com', password: 'rahasia-fani', angkatan: 2018 })).status, 403);
  await a.put('/settings', { open_registration: true });
});

test('impor massal: melewati baris bermasalah dan melaporkan alasannya', async () => {
  const a = await ensureAdmin();
  const r = await a.post('/users/import', { password: 'sandi-impor-1', rows: [{ name: 'Gani Impor', angkatan: 2015 }, { name: 'Hana Impor', angkatan: 1800 }, { name: '', angkatan: 2015 }, { name: 'Gani Impor', angkatan: 2015 }] });
  assert.equal(r.status, 201); assert.equal(r.body.created, 2, 'nama sama boleh (username dibuat unik)'); assert.equal(r.body.skipped.length, 2);
  assert.equal((await a.post('/users/import', { password: 'pendek', rows: [{ name: 'X Y', angkatan: 2015 }] })).status, 400);
});

test('kewenangan alumni: tidak bisa mengelola pengguna, struktur, atau pemantauan', async () => {
  const al = await login('ani@example.com', 'sandi-awal-1');
  for (const [m, u, b] of [['get', '/users'], ['post', '/users', { name: 'X Y', angkatan: 2015, password: 'sandi-awal-1' }], ['put', '/settings', { org_name: 'Hack' }], ['get', '/audit'], ['get', '/profile-progress'], ['post', '/struktur', { name: 'X', period: '2024-2027', position: 'Ketua Umum' }]])
    assert.equal((await al[m](u, b)).status, 403, `${m} ${u}`);
});

test('profil: draf boleh tidak lengkap; simpan penuh menolak isian wajib kosong', async () => {
  const al = await login('ani@example.com', 'sandi-awal-1');
  assert.equal((await al.put('/profile', { draft: true, identity: { jenis_kelamin: 'Perempuan' } })).status, 200);
  const r = await al.put('/profile', { draft: false, identity: { jenis_kelamin: 'Perempuan' } }); assert.equal(r.status, 400); assert.match(r.body.error, /Foto profil/);
  const me = (await al.get('/profile')).body; assert.ok(me.progress.pct < 100); assert.ok(me.progress.missing.includes('Foto profil'));
});

test('profil: validasi format (WhatsApp, tanggal lahir, wilayah, Instagram)', async () => {
  const al = await login('bimasakti', 'sandi-awal-1'); const put = (over) => al.put('/profile', { draft: true, ...over });
  assert.equal((await put({ identity: { whatsapp: '12345' } })).status, 400);
  assert.equal((await put({ identity: { tanggal_lahir: '2999-01-01' } })).status, 400);
  assert.equal((await put({ identity: { tanggal_lahir: '1995-02-31' } })).status, 400);
  assert.equal((await put({ address: { domisili: { prov: { kode: '18' }, kab: { kode: '32.01' } } } })).status, 400, 'kota harus anak dari provinsi');
  assert.equal((await put({ social: { instagram: 'ada spasi!' } })).status, 400);
  const ok = await put({ identity: { whatsapp: '0812-3456-7890' }, social: { instagram: 'https://instagram.com/bima.s' } });
  assert.equal(ok.status, 200); assert.equal(ok.body.profile.identity.whatsapp, '+6281234567890'); assert.equal(ok.body.profile.social.instagram, 'bima.s');
});

test('profil tanpa foto tidak bisa 100%; direktori menyembunyikan kontak sesuai pilihan privasi', async () => {
  const cici = await login('cicisparamita'.slice(0, 0) + 'ikb-2016-0001', 'sandi-awal-1');
  const r = await cici.put('/profile', { draft: true, ...COMPLETE({ identity: { ...COMPLETE().identity, sembunyikan_kontak: true } }) }); assert.equal(r.status, 200);
  const viewer = await login('ani@example.com', 'sandi-awal-1'); const a = await ensureAdmin();
  const hidden = (await viewer.get('/alumni/IKB-2016-0001')).body; assert.equal(hidden.kontak_disembunyikan, true); assert.deepEqual(hidden.kontak, {});
  assert.equal((await a.get('/alumni/IKB-2016-0001')).body.kontak.whatsapp, '+6281234567890', 'admin tetap melihat kontak');
  await cici.put('/profile', { draft: true, ...COMPLETE() });
  assert.equal((await viewer.get('/alumni/IKB-2016-0001')).body.kontak.whatsapp, '+6281234567890');
});

test('direktori: cari, filter angkatan, nomor tidak valid → 404', async () => {
  const v = await login('ani@example.com', 'sandi-awal-1');
  const all = (await v.get('/alumni?limit=60')).body; assert.ok(all.total >= 5);
  const k = (await v.get('/alumni?angkatan=2014')).body; assert.ok(k.rows.length >= 2 && k.rows.every((r) => r.angkatan === 2014));
  assert.equal((await v.get('/alumni?q=zzzz-tidak-ada')).body.total, 0);
  assert.equal((await v.get('/alumni/NGAWUR')).status, 404); assert.equal((await v.get('/alumni/IKB-2099-0001')).status, 404);
  assert.ok(!JSON.stringify(all.rows).includes('password'), 'tidak membocorkan data sensitif');
});

test('ulang tahun: hanya bulan-tanggal, tanpa tahun lahir', async () => {
  const v = await login('ani@example.com', 'sandi-awal-1'); const r = (await v.get('/ulang-tahun?bulan=5')).body;
  const cici = r.rows.find((x) => x.member_no === 'IKB-2016-0001'); assert.ok(cici); assert.equal(cici.tanggal, '17'); assert.ok(!JSON.stringify(r).includes('1995'));
});

test('struktur: admin CRUD, alumni hanya membaca; status Pengurus mengikuti struktur', async () => {
  const a = await ensureAdmin(); const v = await login('ani@example.com', 'sandi-awal-1');
  assert.equal((await a.post('/struktur', { period: '2024', position: 'Ketua Umum', member_no: 'IKB-2014-0001' })).status, 400, 'format periode');
  assert.equal((await a.post('/struktur', { period: '2024-2027', position: 'Ketua Umum', member_no: 'IKB-2014-9999' })).status, 400, 'nomor anggota tak dikenal');
  const c = await a.post('/struktur', { period: '2024-2027', position: 'Ketua Umum', member_no: 'IKB-2014-0001' }); assert.equal(c.status, 201);
  const s = (await v.get('/struktur')).body; assert.equal(s.period, '2024-2027'); assert.equal(s.rows[0].name, 'Ani Wulandari');
  assert.equal((await v.get('/alumni/IKB-2014-0001')).body.status, 'Pengurus');
  assert.equal((await a.put('/users/' + (await a.get('/users?q=Ani')).body.rows[0].id, { dir_label: 'Almarhum' })).status, 200);
  assert.equal((await v.get('/alumni/IKB-2014-0001')).body.status, 'Almarhum', 'label manual admin menimpa otomatis');
  assert.equal((await a.del('/struktur/' + c.body.id)).status, 200);
});

test('ganti kata sandi: wajib sandi lama, minimal 8 karakter, harus berbeda', async () => {
  const c = await login('ikb-2016-0001', 'sandi-awal-1');
  assert.equal((await c.post('/auth/password', { current: 'salah', next: 'baru-12345' })).status, 400);
  assert.equal((await c.post('/auth/password', { current: 'sandi-awal-1', next: 'pendek' })).status, 400);
  assert.equal((await c.post('/auth/password', { current: 'sandi-awal-1', next: 'sandi-awal-1' })).status, 400);
  assert.equal((await c.post('/auth/password', { current: 'sandi-awal-1', next: 'sandi-baru-1' })).status, 200);
  await login('ikb-2016-0001', 'sandi-baru-1');
});

test('kunci profil: bila aktif, alumni dengan profil belum lengkap hanya dapat membuka Profil', async () => {
  const a = await ensureAdmin(); await a.put('/settings', { profile_lock: true });
  try {
    const al = await login('bimasakti', 'sandi-awal-1');
    const r = await al.get('/alumni'); assert.equal(r.status, 403); assert.equal(r.body.locked, true);
    assert.equal((await al.get('/profile')).status, 200, 'Profil tetap terbuka');
    assert.equal((await a.get('/alumni')).status, 200, 'admin tidak terkunci');
  } finally { await a.put('/settings', { profile_lock: false }); }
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
