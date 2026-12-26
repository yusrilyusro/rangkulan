/* Syarat membuka menu. Admin bebas. Tiap menu: 'buka' (tanpa syarat), 'dasar' (Identitas + Foto + Alamat), 'penuh' (profil 100%).
   Diatur admin di Pengaturan (setelan akses_menu); data menu yang masih terkunci tidak dikirim server. */
const { getSettings } = require('./db');
const { completeness } = require('./profile');

const BAWAAN = { home: 'dasar', dashboard: 'penuh', agenda: 'dasar', kolaborasi: 'penuh', alumni: 'penuh', galeri: 'penuh', struktur: 'dasar', kelengkapan: 'penuh', verifikasi: 'penuh' };
const SYARAT = ['buka', 'dasar', 'penuh'], DASAR = ['identitas', 'foto', 'alamat'];
/* selalu terbuka: akun, profil sendiri, dan data rujukan formulirnya */
const BEBAS = /^\/(auth|profile|wilayah|negara|settings)(\/|$)/;
/* alamat API → menu pemiliknya (cukup salah satu terbuka). Alamat yang tidak terdaftar menuntut profil 100%. */
const PETA = [
  [/^\/(pengumuman|kegiatan|ulang-tahun|rayakan)(\/|$)/, ['home']], [/^\/flyer$/, ['home', 'agenda']], [/^\/(agenda|agenda-notif)(\/|$)/, ['agenda']], [/^\/(struktur|angkatan)(\/|$)/, ['struktur']],
  [/^\/(dashboard-stat|peta|kampus-data|kampus-detail|pekerjaan-data|pekerjaan-detail|rumpun-detail|jurusan-detail|sektor-detail|ringkasan-detail|alumni-ringkasan)$/, ['dashboard']],
  [/^\/(alumni|berpulang)(\/|$)/, ['alumni']], [/^\/galeri(\/|$)/, ['galeri']], [/^\/(kolaborasi|kolaborasi-laporan)(\/|$)/, ['kolaborasi']],
  [/^\/(profile-progress|kelengkapan-journey|kelengkapan-total)(\/|$)/, ['kelengkapan']], [/^\/(verifikasi|users\/\d+\/(approve|reject))$/, ['verifikasi']],
];
/* setelan tersimpan (JSON) digabung dengan bawaan; nilai asing diabaikan */
const syarat = (s) => { let o = {}; try { o = JSON.parse(s.akses_menu || '{}') || {}; } catch (_) { /* pakai bawaan */ } return Object.fromEntries(Object.entries(BAWAAN).map(([k, v]) => [k, SYARAT.includes(o[k]) ? o[k] : v])); };
const terpenuhi = (sy, g) => sy === 'buka' || g.complete || (sy === 'dasar' && DASAR.every((k) => !g.bagian.find((b) => b.key === k).missing.length));
/* status tiap menu untuk satu pengguna: { home: { syarat, ok }, … } */
const status = (user, s, g) => Object.fromEntries(Object.entries(syarat(s)).map(([k, v]) => [k, { syarat: v, ok: user.role === 'admin' || terpenuhi(v, g) }]));

async function penjaga(req, res, next) {
  if (req.user.role === 'admin' || BEBAS.test(req.path)) return next();
  const sy = syarat(await getSettings()), butuh = (PETA.find(([re]) => re.test(req.path)) || [0, []])[1].map((m) => sy[m]);
  if (butuh.includes('buka')) return next();
  const g = await completeness(req.user); const s = butuh.includes('dasar') ? 'dasar' : 'penuh'; if (terpenuhi(s, g)) return next();
  res.status(403).json({ error: s === 'dasar' ? 'Lengkapi Identitas, Foto, dan Alamat pada profil Anda untuk membuka menu ini.' : 'Lengkapi profil Anda hingga 100% untuk membuka menu ini.', locked: true, syarat: s, kosong: g.kosong, contoh: g.contoh });
}
module.exports = { penjaga, status, syarat, SYARAT, BAWAAN };
