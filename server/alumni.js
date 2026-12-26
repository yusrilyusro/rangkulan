'use strict';
/* Direktori Alumni: 1 anggota = 1 kartu. Memuat daftar (cari, filter angkatan/status), detail, ringkasan statistik, dan ulang tahun anggota. */
const express = require('express');
const { q, cq, q1, run, audit, todayStr } = require('./db');
const { HttpError, like } = require('./util');
const { normData, currentDom, modeOf, domShadow, progress } = require('./profile');
const LOGO = require('./logo');
const KAB = require('./data/kab.json');
const NEG = require('./data/negara.json'); const NEGK = Object.fromEntries(NEG.map((c) => [c.k, c]));

const NO_RE = /^[A-Za-z0-9][A-Za-z0-9./-]{0,19}$/;
const SELECT = `SELECT u.id, u.member_no, u.name, u.email, u.angkatan, u.dir_label, u.mode_override, p.data, p.photo, p.photo2,
    EXISTS(SELECT 1 FROM org_members o WHERE (o.member_no=u.member_no OR lower(o.name)=lower(u.name)) AND o.status='Aktif') pengurus
  FROM users u LEFT JOIN user_profiles p ON p.user_id=u.id WHERE u.active=1 AND u.username<>'admin'`;
/* mode shadow (non-admin yang melihat): hanya nama, foto profil, dan kota domisili; tanpa nomor anggota dan angkatan (juga tidak ditemukan lewat keduanya), selebihnya dianggap belum diisi */
function shade(req, rows) {
  if (req.user.role === 'admin') return rows;
  return rows.map((x) => { if (modeOf(x.mode_override, x.data) !== 'shadow') return x; const dom = domShadow(x.data); return { ...x, _tl: normData(x.data).identity.tanggal_lahir, _ang: x.angkatan, shadow: true, member_no: null, angkatan: null, dir_label: null, pengurus: 0, photo2: null, data: dom ? JSON.stringify({ address: { domisili_list: [dom] } }) : '{}' }; });
}
const cqs = async (req, sql) => shade(req, await cq(sql));
/* statistik (kartu, treemap, ringkasan, peta) menghitung semua anggota termasuk shadow; mode shadow hanya menyembunyikan profil di direktori, daftar nama, dan kontak */
const status = (r) => r.dir_label || (r.pengurus ? 'Pengurus' : 'Alumni');
const year = (ym) => (ym ? ym.slice(0, 4) : '');
/* tiap entri: {t: teks, y: rentang tahun}; "sekarang" hanya bila ditandai masih aktif, tanpa tahun selesai ditulis tahun mulai saja */
const yr = (mulai, selesai, saat) => (mulai ? year(mulai) + (saat ? ' - Sekarang' : selesai && year(selesai) !== year(mulai) ? ' - ' + year(selesai) : '') : '');
const newest = (a, b, flag) => { const k = (x) => (x[flag] ? '9999-99' : x.selesai || x.mulai || ''); return k(b).localeCompare(k(a)) || String(b.mulai || '').localeCompare(String(a.mulai || '')); };
const ent = (l, flag, ok, text) => [...l].sort((a, b) => newest(a, b, flag)).filter(ok).map((e) => ({ t: text(e), y: yr(e.mulai, e.selesai, e[flag]) }));
const pendidikan = (l) => ent(l, 'saat_ini', (e) => e.jenjang || e.universitas, (e) => [e.jenjang, [e.jurusan, e.universitas].filter(Boolean).join(' ')].filter(Boolean).join(' · '));
const pekerjaan = (l) => ent(l, 'masih', (j) => j.jabatan || j.perusahaan, (j) => [j.jabatan, j.perusahaan, j.remote && 'Remote'].filter(Boolean).join(' · '));
const tags = (list, lain, extra) => (list || []).map((x) => (x === 'Lainnya' ? lain || '' : x)).filter(Boolean);
const pencapaian = (l) => [...l].filter((a) => a.detail).sort((a, b) => String(b.tahun || '').localeCompare(String(a.tahun || ''))).map((a) => ({ t: a.detail, y: a.tahun ? String(a.tahun) : '' }));
const organisasi = (l) => ent(l, 'masih', (o) => o.nama, (o) => [o.posisi, o.nama].filter(Boolean).join(' · '));
const domisili = (d) => { const a = currentDom(d.address); return a && a.kab ? a.kab.nama : ''; };
const kabKode = (d) => { const a = currentDom(d.address); return a && a.kab ? a.kab.kode || '' : ''; };
const provinsi = (d) => { const a = currentDom(d.address); return a && a.prov ? a.prov.nama : ''; };
const negaraOf = (d) => { const a = currentDom(d.address); return a && a.luar_negeri && NEGK[a.negara] ? a : null; };
const terkini = (d) => pekerjaan(d.jobs)[0]?.t || '';

function card(r) {
  const d = normData(r.data);
  return { key: r.shadow ? null : r.member_no || 'ID' + r.id, /* tanpa key: kartu tidak dapat dibuka */ member_no: r.member_no, name: r.name, panggilan: d.identity.nama_panggilan || '', angkatan: r.angkatan, status: status(r), photo: r.photo || null, kota: negaraOf(d) ? [negaraOf(d).kota_ln, NEGK[negaraOf(d).negara].n].filter(Boolean).join(', ') : domisili(d), negara: negaraOf(d)?.negara || '', kab: kabKode(d), provinsi: provinsi(d), pekerjaan: terkini(d), lengkap: progress(d, r.name, !!r.photo, !!r.photo2, r.angkatan, r.email).kosong === 0 };
}

/* Ringkasan: statistik deskriptif seluruh anggota. Nilai kosong dihitung sebagai "Belum diisi". */
const BELUM = 'Belum diisi';
const norm = (x) => String(x || '').replace(/\s+/g, ' ').trim();
function tally(people, pick) {
  const m = new Map();
  for (const d of people) {
    const vals = [...new Set((d ? pick(d) : []).map(norm).filter(Boolean))];
    for (const v of vals.length ? vals : [BELUM]) { const k = v.toLowerCase(); const e = m.get(k) || { label: v, n: 0 }; e.n++; m.set(k, e); }
  }
  return [...m.values()].sort((a, b) => (a.label === BELUM) - (b.label === BELUM) || b.n - a.n || a.label.localeCompare(b.label, 'id'));
}
const sections = (people) => [
  { key: 'gender', title: 'Jenis Kelamin', items: tally(people, (d) => [d.identity.jenis_kelamin]) },
  { key: 'agama', title: 'Agama', items: tally(people, (d) => [d.identity.agama]) },
  { key: 'darah', title: 'Golongan Darah', items: tally(people, (d) => [d.identity.golongan_darah]) },
  { key: 'hobi', title: 'Hobi', items: tally(people, (d) => d.interests.hobi) },
  { key: 'minat', title: 'Minat', items: tally(people, (d) => d.interests.minat) },
];

/* Kampus / pekerjaan: agregat untuk semua anggota; daftar nama hanya lewat endpoint detail (STIN dan BIN: khusus admin) */
const RAHASIA = /intelijen|\b(BIN|STIN)\b/i;
const JUR_RAHASIA = /intelijen|\bagen\b|\b(BIN|STIN)\b/i; // jurusan yang daftar namanya tidak dibuka untuk non-admin
const JJ = { Diploma: 'Diploma', Sarjana: 'Sarjana atau Setara', Master: 'Magister', Doktor: 'Doktor', Profesi: 'Profesi' };
const KATEGORI_KERJA = require('./profile').OPT.kategori_kerja; // sama dengan isian profil (admin bisa menambah)
const RUMPUN = [
  ['Transportasi dan Logistik', /transportasi|pelayaran|perkeretaapian|logistik|lalu lintas|penerbangan|kebandarudaraan|kepelabuhanan/],
  ['Kesehatan', /kedokteran|keperawatan|farmasi|kesehatan|gizi|kebidanan|kebidanan|biomedis|veteriner/],
  ['Ekonomi dan Bisnis', /ekonomi|manajemen|akuntansi|bisnis|keuangan|perbankan|pajak|bea|kepabeanan|perdagangan|perpajakan|kewirausahaan/],
  ['Hukum dan Pemerintahan', /hukum|pemerintahan|politik|administrasi|kebijakan|imigrasi|pemasyarakatan|intelijen|keamanan|pertahanan|kepolisian|hubungan internasional|diplomasi/],
  ['Pertanian dan Lingkungan', /pertanian|agribisnis|agroteknologi|agronomi|kehutanan|perikanan|peternakan|lingkungan|kelautan|pangan|perkebunan|tanah/],
  ['Pendidikan', /pendidikan|keguruan|pgsd|guru|pedagogi/],
  ['Teknik dan Teknologi', /teknik|teknologi|informatika|komputer|sistem informasi|elektro|mesin|sipil|industri|arsitektur|geodesi|geomatika|siber|sandi|telekomunikasi|tambang|perminyakan|mekatronika|rekayasa|perencanaan wilayah|data/],
  ['Sains dan Matematika', /matematika|fisika|kimia|biologi|statistik|meteorologi|klimatologi|geofisika|astronomi|aktuaria|sains/],
  ['Sosial dan Humaniora', /sosial|sosiologi|psikologi|komunikasi|sastra|bahasa|sejarah|filsafat|antropologi|jurnalistik|humas|agama|teologi|syariah|hubungan masyarakat/],
  ['Seni dan Desain', /seni|desain|musik|film|dkv|kriya/],
];
const rumpunAuto = (j) => { const t = String(j || '').toLowerCase(); for (const [n, re] of RUMPUN) if (re.test(t)) return n; return 'Lainnya'; };
/* rumpun: kata kunci bawaan + rumpun buatan admin + pemindahan per jurusan (tabel rumpun_peta) */
const BUILTIN = [...RUMPUN.map((r) => r[0]), 'Lainnya'];
const jkey = (j) => norm(j).toLowerCase();
async function rumpunCfg() {
  const cus = await q('SELECT nama, ikon FROM rumpun_kustom ORDER BY nama'); const names = [...BUILTIN, ...cus.map((c) => c.nama)];
  const ikon = Object.fromEntries([...BUILTIN.map((n) => [n, n]), ...cus.map((c) => [c.nama, c.ikon])]);
  const ov = new Map((await q('SELECT jurusan, rumpun FROM rumpun_peta')).filter((o) => names.includes(o.rumpun)).map((o) => [o.jurusan, o.rumpun]));
  return { names, ikon, cus, ov, of: (j) => ov.get(jkey(j)) || rumpunAuto(j) };
}
/* sektor industri: kata kunci pada nama instansi + sektor buatan admin + pemindahan per instansi (tabel sektor_peta). Beda dari kategori pekerjaan (ASN, BUMN, dst.) */
const SEKTOR = [
  ['Pemerintahan', /kementerian|kemenko|pemerintah|pemkab|pemkot|pemprov|\bdinas\b|\bbadan\b|\bbin\b|intelijen|polri|polda|polres|polsek|kepolisian|\btni\b|tentara|angkatan|kodam|kodim|korem|mahkamah|kejaksaan|kejati|kejari|\bdpr|\bdprd|sekretariat|\bkpk\b|\bojk\b|bank indonesia|bappenas|bea cukai|imigrasi|pemasyarakatan|kecamatan|kelurahan|kantor wilayah|kanwil|lembaga negara|komisi|\bkpu\b|bawaslu|ombudsman|\bbkn\b|\bbnn\b|\bbnpt\b|bakamla|basarnas|pengadilan|satpol/i],
  ['Perbankan dan Jasa Keuangan', /\bbank\b|\bbri\b|\bbni\b|\bbca\b|mandiri|btn|syariah indonesia|asuransi|insurance|leasing|pembiayaan|sekuritas|finance|finansial|fintech|koperasi|modal ventura|pegadaian|\bpnm\b|akuntan|audit|kantor jasa/i],
  ['Telekomunikasi dan IT', /telkom|telekomunikasi|indosat|xl axiata|smartfren|tri indonesia|teknologi|technology|software|digital|\bit\b|siber|data center|gojek|tokopedia|traveloka|bukalapak|google|microsoft|startup|sistem informasi/i],
  ['Industri Hijau dan Keberlanjutan', /energi terbarukan|renewable|surya|solar|tenaga angin|bioenergi|biomassa|hijau|\bgreen\b|lingkungan hidup|daur ulang|recycl|limbah|\bwaste\b|sustainab|keberlanjutan|karbon|carbon|konservasi|ramah lingkungan/i],
  ['Energi dan Pertambangan', /pertamina|\bpln\b|energi|energy|minyak|\bmigas\b|tambang|mining|batubara|geothermal|panas bumi|listrik|\bpgn\b|medco|adaro|freeport|antam|timah|bukit asam|\bpetro/i],
  ['Kesehatan', /rumah sakit|\brs\b|\brsud\b|\brsup\b|puskesmas|klinik|kesehatan|farmasi|pharma|apotek|kimia farma|kalbe|\bbpjs/i],
  ['Pendidikan', /universitas|institut|politeknik|sekolah|\bsma\b|\bsmk\b|\bsmp\b|\bsd\b|madrasah|pesantren|akademi|\bstan\b|\bstis\b|kampus|bimbel|bimbingan belajar|ruangguru|lembaga pendidikan|yayasan pendidikan/i],
  ['Transportasi dan Logistik', /garuda|lion air|citilink|angkasa pura|kereta api|\bkai\b|pelni|pelindo|jne|\bj&t\b|pos indonesia|logistik|logistics|transportasi|maskapai|airlines|pelayaran|shipping|damri|grab|bandara|pelabuhan|ekspedisi/i],
  ['Makanan dan Minuman', /restoran|restaurant|\bcafe\b|kafe|kuliner|makanan|minuman|\bfood\b|beverage|bakery|\broti\b|katering|catering|\bkopi\b|coffee|warung|bakso|\bmie\b|indofood|mayora|garudafood|ultrajaya|kapal api|sido muncul|nestle|danone|\baqua\b|\bteh\b/i],
  ['Retail dan FMCG', /retail|alfamart|indomaret|unilever|indofood|mayora|wings|nestle|danone|mart\b|supermarket|swalayan|toko|fmcg|consumer|ritel|distributor|sinar mas agro|garudafood|ultrajaya|sido muncul|gudang garam|djarum|sampoerna|kapal api/i],
  ['Manufaktur dan Industri', /manufaktur|manufacturing|pabrik|industri|industries|astra|toyota|honda|yamaha|krakatau|semen|pupuk|\bpt pal\b|\bpindad\b|dirgantara|barata|inka|textile|tekstil|baja|steel|otomotif|automotive|plastik/i],
  ['Konstruksi dan Properti', /konstruksi|construction|wijaya|waskita|hutama|adhi|pembangunan perumahan|properti|property|real estate|developer|arsitek|kontraktor|bumi serpong|ciputra|summarecon/i],
  ['Media dan Kreatif', /media|televisi|\btv\b|radio|koran|surat kabar|kompas|detik|tempo|antara|film|studio|produksi|production|agensi|agency|advertising|periklanan|penerbit|jurnalis|creative|kreatif|rumah produksi/i],
  ['Hiburan dan Akomodasi', /hotel|hospitality|resort|penginapan|\bvilla\b|wisata|pariwisata|\btour\b|hiburan|entertainment|cinema|bioskop|\bxxi\b|rekreasi|theme park|ancol|karaoke|perhotelan/i],
  ['Pertanian, Perkebunan, dan Perikanan', /pertanian|perkebunan|perikanan|kehutanan|peternakan|agro|agri|sawit|petani|nelayan|aquaculture|tambak|\bptpn\b|perhutani|\bbulog\b|pangan|kelautan/i],
];
const SEK_BUILTIN = [...SEKTOR.map((r) => r[0]), 'Lainnya'];
const REN = { 'Pertanian dan Perikanan': 'Pertanian, Perkebunan, dan Perikanan' }; const ren = (n) => REN[n] || n;
const sektorAuto = (n) => { const t = String(n || ''); for (const [k, re] of SEKTOR) if (re.test(t)) return k; return 'Lainnya'; };
async function sektorCfg() {
  const cus = (await q('SELECT nama, ikon FROM sektor_kustom ORDER BY nama')).map((c) => ({ nama: c.nama, ikon: ren(c.ikon) })); const names = [...SEK_BUILTIN, ...cus.map((c) => c.nama)];
  const ikon = Object.fromEntries([...SEK_BUILTIN.map((n) => [n, n]), ...cus.map((c) => [c.nama, c.ikon])]);
  const ov = new Map((await q('SELECT instansi, sektor FROM sektor_peta')).map((o) => ({ instansi: o.instansi, sektor: ren(o.sektor) })).filter((o) => names.includes(o.sektor)).map((o) => [o.instansi, o.sektor]));
  /* prioritas: pemindahan admin per instansi, lalu isian sektor di profil, lalu tebakan dari nama instansi */
  const prof = (v) => { let t = String(v || '').replace(/ & /g, ' dan ').replace(/^Manufaktur$/, 'Manufaktur dan Industri'); t = ren(t); return names.includes(t) && t !== 'Lainnya' ? t : ''; };
  return { names, ikon, cus, ov, of: (n) => ov.get(jkey(n)) || sektorAuto(n), ofJob: (j) => ov.get(jkey(j.perusahaan)) || prof(j.sektor) || sektorAuto(j.perusahaan) };
}
const angRows = (all, a) => (/^\d{1,2}$/.test(a || '') ? all.filter((x) => String(x.angkatan) === a) : all);
const yy = (v) => (v ? String(v).slice(0, 4) : '');
const span = (e, flag) => `${yy(e.mulai) || '-'} - ${e[flag] ? 'Sekarang' : yy(e.selesai) || '-'}`;
const byCount = (a, b) => b.n - a.n || a.nama.localeCompare(b.nama, 'id');

module.exports = function alumniRouter({ ADMIN } = {}) {
  const r = express.Router();
  r.get('/alumni', async (req, res) => {
    let rows = (await cqs(req, SELECT + ' ORDER BY LOWER(u.name), u.id')).map((x) => ({ ...card(x), _p: (x.name + ' ' + (x.member_no || '')).toLowerCase() }));
    const angkatan = [...new Set(rows.map((x) => x.angkatan).filter(Boolean))].sort((a, b) => a - b);
    const counts = Object.fromEntries(angkatan.map((a) => [a, rows.filter((x) => x.angkatan === a).length]));
    const provinsi_list = Object.entries(rows.reduce((m, x) => (x.provinsi && (m[x.provinsi] = (m[x.provinsi] || 0) + 1), m), {})).map(([nama, n]) => ({ nama, n })).sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
    const kab_list = Object.values(rows.reduce((m, x) => (x.kab && (m[x.kab] = m[x.kab] || { kode: x.kab, nama: x.kota, provinsi: x.provinsi, n: 0 }).n++, m), {})).sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
    const total = rows.length, pengurus = rows.filter((x) => x.status === 'Pengurus').length;
    const s = String(req.query.q || '').trim().toLowerCase();
    if (s) rows = rows.filter((x) => x._p.includes(s) || x.kota.toLowerCase().includes(s) || x.pekerjaan.toLowerCase().includes(s));
    if (/^\d{1,2}$/.test(req.query.angkatan || '')) rows = rows.filter((x) => String(x.angkatan) === req.query.angkatan);
    if (req.query.negara) rows = rows.filter((x) => x.negara === req.query.negara);
    if (req.query.kab) rows = rows.filter((x) => x.kab === req.query.kab);
    if (req.query.provinsi) rows = rows.filter((x) => x.provinsi === req.query.provinsi);
    if (req.query.status) rows = rows.filter((x) => x.status === req.query.status);
    if (req.query.lengkap === '1') rows = rows.filter((x) => x.lengkap);
    const limit = Math.min(60, Math.max(1, parseInt(req.query.limit, 10) || 24)); const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    res.json({ rows: rows.slice((page - 1) * limit, page * limit).map(({ _p, ...x }) => x), total: rows.length, page, pages: Math.max(1, Math.ceil(rows.length / limit)), limit, angkatan, counts, provinsi_list, kab_list, all: total, pengurus });
  });
  /* peta persebaran (domisili terkini, per kota/kabupaten) + kampus/sekolah dinas pendidikan lanjut; hanya agregat */
  /* 4 kotak statistik dashboard; ikut filter angkatan. Total per angkatan diisi admin (Kelengkapan), total keseluruhan dari pengaturan. */
  r.get('/dashboard-stat', async (req, res) => {
    const ang = /^\d{1,2}$/.test(req.query.angkatan || '') ? Number(req.query.angkatan) : 0; const rows = await cq(SELECT + ' ORDER BY u.id');
    const sel = ang ? rows.filter((x) => x.angkatan === ang) : rows; const num = (v) => { const n = Number(String(v ?? '').replace(/\D/g, '')); return v === '' || v == null || !n ? null : n; };
    let total; if (ang) { let t = {}; try { t = JSON.parse((await q1('SELECT value FROM settings WHERE key=?', 'alumni_total_angkatan'))?.value || '{}'); } catch (_) {} total = num(t[ang]); } else total = num((await q1('SELECT value FROM settings WHERE key=?', 'alumni_total'))?.value);
    res.json({ total, terpetakan: sel.length + Number((await q1(`SELECT COUNT(*) n FROM berpulang${ang ? ' WHERE angkatan=?' : ''}`, ...(ang ? [ang] : [])))?.n || 0), angkatan: ang ? 1 : new Set(rows.map((x) => x.angkatan).filter(Boolean)).size });
  });
  r.get('/negara', (req, res) => res.json(NEG.map((c) => ({ kode: c.k, nama: c.n })).sort((a, b) => a.nama.localeCompare(b.nama, 'id'))));
  r.get('/peta', async (req, res) => {
    const all = await cq(SELECT + ' ORDER BY u.id'); const angkatan = [...new Set(all.map((x) => x.angkatan).filter(Boolean))].sort((a, b) => a - b);
    const rows = /^\d{1,2}$/.test(req.query.angkatan || '') ? all.filter((x) => String(x.angkatan) === req.query.angkatan) : all;
    const pts = new Map(), kmp = new Map(), neg = new Map(); const admin = req.user.role === 'admin';
    for (const x of rows) {
      const d = normData(x.data); const a = currentDom(d.address);
      if (a?.luar_negeri && NEGK[a.negara] && (admin || modeOf(x.mode_override, x.data) !== 'shadow')) { const c = NEGK[a.negara]; const p = neg.get(c.k) || { kode: c.k, nama: c.n, w: c.w, lat: c.lat, lng: c.lng, n: 0 }; p.n++; neg.set(c.k, p); }
      if (a?.kab?.kode && KAB[a.kab.kode]) { const p = pts.get(a.kab.kode) || { kode: a.kab.kode, nama: a.kab.nama, provinsi: a.prov?.nama || '', lat: KAB[a.kab.kode][0], lng: KAB[a.kab.kode][1], n: 0 }; p.n++; pts.set(a.kab.kode, p); }
      for (const nm of new Set((d.education || []).map((e) => String(e.universitas || '').trim()).filter(Boolean))) { const e = kmp.get(nm.toLowerCase()) || { nama: nm, n: 0 }; e.n++; kmp.set(nm.toLowerCase(), e); }
    }
    res.json({ total: rows.length, titik: [...pts.values()], luar: [...neg.values()].sort((a, b) => b.n - a.n || a.nama.localeCompare(b.nama, 'id')), kampus: [...kmp.values()].sort((a, b) => b.n - a.n || a.nama.localeCompare(b.nama, 'id')), angkatan, counts: Object.fromEntries(angkatan.map((g) => [g, all.filter((x) => x.angkatan === g).length])) });
  });
  r.get('/kampus-data', async (req, res) => {
    const rows = angRows(await cq(SELECT + ' ORDER BY u.id'), req.query.angkatan); const jj = JJ[req.query.jenjang];
    const km = new Map(), rp = new Map(); const cfg = await rumpunCfg();
    for (const x of rows) {
      const ed = (normData(x.data).education || []).filter((e) => !jj || e.jenjang === jj);
      for (const nm of new Set(ed.map((e) => norm(e.universitas)).filter(Boolean))) { const k = nm.toLowerCase(); const e = km.get(k) || { nama: nm, n: 0, rahasia: RAHASIA.test(nm) }; e.n++; km.set(k, e); }
      for (const g of new Set(ed.map((e) => (e.jurusan ? cfg.of(e.jurusan) : '')).filter(Boolean))) rp.set(g, (rp.get(g) || 0) + 1);
    }
    const up = await LOGO.uploaded(); const lg = (o) => { const v = up.get(LOGO.slug(o.nama)); return v ? { ...o, logo: v } : o; };
    res.json({ kampus: [...km.values()].sort(byCount).map(lg), rumpun: [...rp].map(([nama, n]) => ({ nama, n, ikon: cfg.ikon[nama] || 'Lainnya' })).sort(byCount) });
  });
  r.get('/kampus-detail', async (req, res) => {
    const nama = norm(req.query.nama); if (!nama) throw new HttpError(400, 'Nama kampus wajib diisi');
    if (RAHASIA.test(nama) && req.user.role !== 'admin') throw new HttpError(403, 'Daftar nama untuk kampus ini tidak dapat dilihat');
    const jj = JJ[req.query.jenjang]; const out = [];
    for (const x of angRows(await cqs(req, SELECT + ' ORDER BY LOWER(u.name), u.id'), req.query.angkatan)) {
      for (const e of normData(x.data).education || []) if (norm(e.universitas).toLowerCase() === nama.toLowerCase() && (!jj || e.jenjang === jj)) out.push({ key: x.member_no || 'ID' + x.id, name: x.name, angkatan: x.angkatan, jenjang: e.jenjang || '', jurusan: e.jurusan || '', y: span(e, 'saat_ini') });
    }
    res.json({ nama, rows: out });
  });
  r.get('/pekerjaan-data', async (req, res) => {
    const rows = angRows(await cq(SELECT + ' ORDER BY u.id'), req.query.angkatan); const kat = KATEGORI_KERJA.includes(req.query.kategori) ? req.query.kategori : '';
    const m = new Map();
    for (const x of rows) for (const nm of new Set((normData(x.data).jobs || []).filter((j) => !kat || j.kategori === kat).map((j) => norm(j.perusahaan)).filter(Boolean))) { const k = nm.toLowerCase(); const e = m.get(k) || { nama: nm, n: 0, rahasia: RAHASIA.test(nm) }; e.n++; m.set(k, e); }
    const sc = await sektorCfg(), sk = new Map();
    for (const x of rows) for (const g of new Set((normData(x.data).jobs || []).filter((j) => norm(j.perusahaan) && (!kat || j.kategori === kat)).map(sc.ofJob))) sk.set(g, (sk.get(g) || 0) + 1);
    const up = await LOGO.uploaded(); const lg = (o) => { const v = up.get(LOGO.slug(o.nama)); return v ? { ...o, logo: v } : o; };
    res.json({ instansi: [...m.values()].sort(byCount).map(lg), kategori: KATEGORI_KERJA, sektor: [...sk].map(([nama, n]) => ({ nama, n, ikon: sc.ikon[nama] || 'Lainnya' })).sort(byCount) });
  });
  r.get('/pekerjaan-detail', async (req, res) => {
    const nama = norm(req.query.nama); if (!nama) throw new HttpError(400, 'Nama instansi wajib diisi');
    if (RAHASIA.test(nama) && req.user.role !== 'admin') throw new HttpError(403, 'Daftar nama untuk instansi ini tidak dapat dilihat');
    const kat = KATEGORI_KERJA.includes(req.query.kategori) ? req.query.kategori : ''; const out = [];
    for (const x of angRows(await cqs(req, SELECT + ' ORDER BY LOWER(u.name), u.id'), req.query.angkatan)) {
      for (const j of normData(x.data).jobs || []) if (norm(j.perusahaan).toLowerCase() === nama.toLowerCase() && (!kat || j.kategori === kat)) out.push({ key: x.member_no || 'ID' + x.id, name: x.name, angkatan: x.angkatan, jabatan: j.jabatan || '', y: span(j, 'masih') });
    }
    res.json({ nama, rows: out });
  });
  r.get('/rumpun-detail', async (req, res) => {
    const nama = norm(req.query.nama); const cfg = await rumpunCfg(); const jj = JJ[req.query.jenjang]; const m = new Map();
    for (const x of angRows(await cq(SELECT + ' ORDER BY u.id'), req.query.angkatan)) {
      const seen = new Set();
      for (const e of normData(x.data).education || []) { const j = norm(e.jurusan); if (!j || (jj && e.jenjang !== jj) || cfg.of(j) !== nama || seen.has(jkey(j))) continue; seen.add(jkey(j)); const k = jkey(j); const o = m.get(k) || { jurusan: j, n: 0, rahasia: JUR_RAHASIA.test(j) }; o.n++; m.set(k, o); }
    }
    res.json({ nama, rows: [...m.values()].sort((a, b) => b.n - a.n || a.jurusan.localeCompare(b.jurusan, 'id')) });
  });
  /* daftar alumni satu jurusan (membuka ikon v di popup rumpun); anggota shadow tidak muncul */
  r.get('/jurusan-detail', async (req, res) => {
    const nama = norm(req.query.nama); if (!nama) throw new HttpError(400, 'Jurusan wajib diisi');
    if (JUR_RAHASIA.test(nama) && req.user.role !== 'admin') throw new HttpError(403, 'Daftar nama untuk jurusan ini tidak dapat dilihat');
    const jj = JJ[req.query.jenjang]; const out = [];
    for (const x of angRows(await cqs(req, SELECT + ' ORDER BY LOWER(u.name), u.id'), req.query.angkatan)) {
      for (const e of normData(x.data).education || []) if (jkey(e.jurusan) === jkey(nama) && (!jj || e.jenjang === jj)) out.push({ key: x.member_no || 'ID' + x.id, name: x.name, angkatan: x.angkatan, jenjang: e.jenjang || '', universitas: e.universitas || '', y: span(e, 'saat_ini') });
    }
    res.json({ nama, rows: out });
  });
  /* admin: kelola rumpun jurusan */
  r.get('/rumpun-admin', ADMIN, async (req, res) => {
    const cfg = await rumpunCfg(); const m = new Map();
    for (const x of await q(SELECT + ' ORDER BY u.id')) { const seen = new Set(); for (const e of normData(x.data).education || []) { const j = norm(e.jurusan); if (!j || seen.has(jkey(j))) continue; seen.add(jkey(j)); const o = m.get(jkey(j)) || { jurusan: j, n: 0 }; o.n++; m.set(jkey(j), o); } }
    res.json({ rumpun: cfg.names.map((n) => ({ nama: n, ikon: cfg.ikon[n], kustom: cfg.cus.some((c) => c.nama === n) })), jurusan: [...m.values()].map((o) => ({ ...o, rumpun: cfg.of(o.jurusan), dipindah: cfg.ov.has(jkey(o.jurusan)) })).sort((a, b) => a.jurusan.localeCompare(b.jurusan, 'id')) });
  });
  r.post('/rumpun', ADMIN, async (req, res) => {
    const nama = norm(req.body?.nama).slice(0, 40), ikon = String(req.body?.ikon || '');
    if (nama.length < 2) throw new HttpError(400, 'Nama rumpun minimal 2 karakter'); if (!BUILTIN.includes(ikon)) throw new HttpError(400, 'Pilih ikon yang tersedia');
    const cfg = await rumpunCfg(); if (cfg.names.some((n) => n.toLowerCase() === nama.toLowerCase())) throw new HttpError(409, 'Nama rumpun sudah ada');
    await run('INSERT INTO rumpun_kustom(nama,ikon) VALUES(?,?)', nama, ikon); await audit(req.user, 'TAMBAH', 'rumpun', nama, { ikon }, req.ip); res.json({ ok: true });
  });
  r.delete('/rumpun', ADMIN, async (req, res) => {
    const nama = norm(req.query.nama); const cfg = await rumpunCfg(); if (!cfg.cus.some((c) => c.nama === nama)) throw new HttpError(404, 'Hanya rumpun buatan admin yang dapat dihapus');
    await run('DELETE FROM rumpun_peta WHERE rumpun=?', nama); await run('DELETE FROM rumpun_kustom WHERE nama=?', nama); await audit(req.user, 'HAPUS', 'rumpun', nama, {}, req.ip); res.json({ ok: true });
  });
  r.put('/rumpun-jurusan', ADMIN, async (req, res) => {
    const j = norm(req.body?.jurusan), tujuan = norm(req.body?.rumpun); if (!j) throw new HttpError(400, 'Jurusan wajib diisi');
    const cfg = await rumpunCfg();
    if (!tujuan || tujuan === rumpunAuto(j)) await run('DELETE FROM rumpun_peta WHERE jurusan=?', jkey(j));
    else { if (!cfg.names.includes(tujuan)) throw new HttpError(400, 'Rumpun tidak dikenal'); await run('INSERT INTO rumpun_peta(jurusan,rumpun) VALUES(?,?) ON CONFLICT(jurusan) DO UPDATE SET rumpun=excluded.rumpun', jkey(j), tujuan); }
    await audit(req.user, 'UBAH', 'rumpun', j, { rumpun: tujuan || '(otomatis)' }, req.ip); res.json({ ok: true });
  });
  r.get('/sektor-detail', async (req, res) => {
    const nama = norm(req.query.nama); const sc = await sektorCfg(); const kat = KATEGORI_KERJA.includes(req.query.kategori) ? req.query.kategori : ''; const m = new Map();
    for (const x of angRows(await cq(SELECT + ' ORDER BY u.id'), req.query.angkatan)) {
      const seen = new Set();
      for (const j of normData(x.data).jobs || []) { const p = norm(j.perusahaan); if (!p || (kat && j.kategori !== kat) || sc.ofJob(j) !== nama || seen.has(jkey(p))) continue; seen.add(jkey(p)); const o = m.get(jkey(p)) || { instansi: p, n: 0, rahasia: RAHASIA.test(p) }; o.n++; m.set(jkey(p), o); }
    }
    res.json({ nama, rows: [...m.values()].sort((a, b) => b.n - a.n || a.instansi.localeCompare(b.instansi, 'id')) });
  });
  /* admin: kelola sektor industri (bentuk respons sama dengan rumpun-admin: jurusan = instansi) */
  r.get('/sektor-admin', ADMIN, async (req, res) => {
    const sc = await sektorCfg(); const m = new Map();
    for (const x of await q(SELECT + ' ORDER BY u.id')) { const seen = new Set(); for (const j of normData(x.data).jobs || []) { const p = norm(j.perusahaan); if (!p || seen.has(jkey(p))) continue; seen.add(jkey(p)); const o = m.get(jkey(p)) || { jurusan: p, n: 0 }; o.n++; m.set(jkey(p), o); } }
    res.json({ rumpun: sc.names.map((n) => ({ nama: n, ikon: sc.ikon[n], kustom: sc.cus.some((c) => c.nama === n) })), jurusan: [...m.values()].map((o) => ({ ...o, rumpun: sc.of(o.jurusan), dipindah: sc.ov.has(jkey(o.jurusan)) })).sort((a, b) => a.jurusan.localeCompare(b.jurusan, 'id')) });
  });
  r.post('/sektor', ADMIN, async (req, res) => {
    const nama = norm(req.body?.nama).slice(0, 40), ikon = String(req.body?.ikon || '');
    if (nama.length < 2) throw new HttpError(400, 'Nama sektor minimal 2 karakter'); if (!SEK_BUILTIN.includes(ikon)) throw new HttpError(400, 'Pilih ikon yang tersedia');
    const sc = await sektorCfg(); if (sc.names.some((n) => n.toLowerCase() === nama.toLowerCase())) throw new HttpError(409, 'Nama sektor sudah ada');
    await run('INSERT INTO sektor_kustom(nama,ikon) VALUES(?,?)', nama, ikon); await audit(req.user, 'TAMBAH', 'sektor', nama, { ikon }, req.ip); res.json({ ok: true });
  });
  r.delete('/sektor', ADMIN, async (req, res) => {
    const nama = norm(req.query.nama); const sc = await sektorCfg(); if (!sc.cus.some((c) => c.nama === nama)) throw new HttpError(404, 'Hanya sektor buatan admin yang dapat dihapus');
    await run('DELETE FROM sektor_peta WHERE sektor=?', nama); await run('DELETE FROM sektor_kustom WHERE nama=?', nama); await audit(req.user, 'HAPUS', 'sektor', nama, {}, req.ip); res.json({ ok: true });
  });
  r.put('/sektor-instansi', ADMIN, async (req, res) => {
    const n = norm(req.body?.jurusan), tujuan = norm(req.body?.rumpun); if (!n) throw new HttpError(400, 'Instansi wajib diisi');
    const sc = await sektorCfg();
    if (!tujuan || tujuan === sektorAuto(n)) await run('DELETE FROM sektor_peta WHERE instansi=?', jkey(n));
    else { if (!sc.names.includes(tujuan)) throw new HttpError(400, 'Sektor tidak dikenal'); await run('INSERT INTO sektor_peta(instansi,sektor) VALUES(?,?) ON CONFLICT(instansi) DO UPDATE SET sektor=excluded.sektor', jkey(n), tujuan); }
    await audit(req.user, 'UBAH', 'sektor', n, { sektor: tujuan || '(otomatis)' }, req.ip); res.json({ ok: true });
  });
  /* daftar nama untuk popup Ringkasan (agama, golongan darah, hobi, minat); anggota shadow tidak disebut namanya bagi non-admin */
  r.get('/ringkasan-detail', async (req, res) => {
    const pick = { agama: (d) => [d.identity.agama], darah: (d) => [d.identity.golongan_darah], hobi: (d) => d.interests.hobi, minat: (d) => d.interests.minat }[req.query.bagian];
    if (!pick) throw new HttpError(400, 'Bagian tidak dikenal'); const nilai = norm(req.query.nilai).toLowerCase(); if (!nilai) throw new HttpError(400, 'Nilai wajib diisi');
    const out = [];
    for (const x of angRows(await cq(SELECT + ' ORDER BY LOWER(u.name), u.id'), req.query.angkatan)) {
      if (req.user.role !== 'admin' && modeOf(x.mode_override, x.data) === 'shadow') continue;
      const vals = (x.data && x.data !== '{}' ? (pick(normData(x.data)) || []) : []).map(norm).filter(Boolean);
      if ((vals.length ? vals : [BELUM]).some((v) => v.toLowerCase() === nilai)) out.push({ key: x.member_no || 'ID' + x.id, name: x.name, angkatan: x.angkatan, kota: domisili(normData(x.data)), y: '' });
    }
    res.json({ nilai: req.query.nilai, rows: out });
  });
  r.get('/alumni-ringkasan', async (req, res) => {
    let rows = await cq(SELECT + ' ORDER BY u.member_no');
    if (/^\d{1,2}$/.test(req.query.angkatan || '')) rows = rows.filter((x) => String(x.angkatan) === req.query.angkatan);
    const angkatan = [...new Set((await q("SELECT DISTINCT angkatan FROM users WHERE active=1 AND angkatan IS NOT NULL AND username<>'admin'")).map((x) => x.angkatan))].sort((a, b) => a - b);
    res.json({ total: rows.length, angkatan, sections: sections(rows.map((x) => (x.data && x.data !== '{}' ? normData(x.data) : null))) });
  });
  r.get('/alumni/:no', async (req, res) => {
    if (!NO_RE.test(req.params.no) && !/^ID\d+$/i.test(req.params.no)) throw new HttpError(404, 'Anggota tidak ditemukan');
    const byId = /^ID\d+$/i.test(req.params.no); let x = await q1(SELECT + (byId ? ' AND u.id=?' : ' AND u.member_no=?'), byId ? Number(req.params.no.slice(2)) : req.params.no.toUpperCase()); if (!x) throw new HttpError(404, 'Anggota tidak ditemukan'); x = shade(req, [x])[0]; if (x.shadow) throw new HttpError(403, 'Profil alumni ini tidak dapat dibuka');
    const d = normData(x.data); const so = d.social; const adm = req.user.role === 'admin', i = d.identity;
    /* yang menyembunyikan kontaknya sendiri juga tidak dapat melihat WhatsApp/TikTok orang lain */
    const vp = adm ? null : await q1('SELECT data FROM user_profiles WHERE user_id=?', req.user.id); const vi = vp ? normData(vp.data).identity : {};
    const vWa = !!(vi.sembunyikan_wa ?? vi.sembunyikan_kontak), vTt = !!(vi.sembunyikan_tiktok ?? vi.sembunyikan_kontak); const hWa = !adm && (vWa || !!(i.sembunyikan_wa ?? i.sembunyikan_kontak)), hTt = !adm && (vTt || !!(i.sembunyikan_tiktok ?? i.sembunyikan_kontak));
    res.json({ ...card(x), gelar_depan: d.identity.gelar_depan || '', gelar_belakang: d.identity.gelar_belakang || '', profil_terisi: !!(x.data && x.data !== '{}'), pendidikan: pendidikan(d.education), pekerjaan: pekerjaan(d.jobs), organisasi: organisasi(d.orgs), organisasi_sma: organisasi(d.orgs_sma), foto_seremoni: x.photo2 || null, status_kawin: d.identity.status_kawin || '', pencapaian: pencapaian(d.achievements),
      jurusan_sma: d.identity.jurusan_sma || '', hobi: tags(d.interests.hobi, d.interests.hobi_lain), minat: tags(d.interests.minat, d.interests.minat_lain), karir_impian: d.interests.karir_impian || '', motivasi: d.interests.motivasi || '', kontak_disembunyikan: hWa || hTt, anda_wa: vWa, anda_tiktok: vTt, wa_disembunyikan: hWa, tiktok_disembunyikan: hTt,
      kontak: { email: x.email || '', linkedin: so.linkedin || '', instagram: so.instagram || '', tiktok: hTt ? '' : so.tiktok || '', facebook: so.facebook || '', twitter: so.twitter || '', threads: so.threads || '', lainnya: Array.isArray(so.lainnya) ? so.lainnya : [], whatsapp: hWa ? '' : d.identity.whatsapp || '' } });
  });

  /* Ulang tahun: hanya bulan-tanggal yang dibuka (tahun lahir tidak ditampilkan). ?bulan=1..12 (bawaan: bulan ini) */
  r.get('/ulang-tahun', async (req, res) => {
    const today = todayStr(); const mon = /^(0?[1-9]|1[0-2])$/.test(req.query.bulan || '') ? String(req.query.bulan).padStart(2, '0') : today.slice(5, 7);
    const out = [];
    for (const x of await cqs(req, SELECT + ' ORDER BY u.name')) {
      const tl = x._tl ?? normData(x.data).identity.tanggal_lahir; if (!/^\d{4}-\d{2}-\d{2}$/.test(tl || '')) continue; /* Shadow: tanggal-bulan lahir tetap dipakai untuk kalender (foto tetap kosong, angkatan tampil) */
      if (tl.slice(5, 7) !== mon) continue;
      out.push({ ...card(x), ...(x.shadow ? { angkatan: x._ang, photo: null } : {}), id: x.id, tanggal: tl.slice(8, 10), bulan: mon, hari_ini: tl.slice(5) === today.slice(5) });
    }
    const thn = Number(today.slice(0, 4)); const pr = new Map((await q('SELECT user_id, COUNT(*) n, SUM(CASE WHEN dari_id=? THEN 1 ELSE 0 END) saya FROM perayaan WHERE tahun=? GROUP BY user_id', req.user.id, thn)).map((z) => [z.user_id, z]));
    for (const o of out) { const z = pr.get(o.id); o.perayaan = z ? Number(z.n) : 0; o.sudah = !!(z && Number(z.saya)); o.diri = o.id === req.user.id; }
    out.sort((a, b) => Number(a.tanggal) - Number(b.tanggal) || a.name.localeCompare(b.name, 'id'));
    res.json({ bulan: mon, rows: out, hari_ini: out.filter((x) => x.hari_ini) });
  });
  return r;
};
