'use strict';
/* Agenda Ikasbangsa: admin + penulis terpilih membuat agenda (opsional khusus satu angkatan); anggota melihat dan RSVP hadir/tidak hadir. */
const express = require('express');
const { q, q1, run, tx, audit, nowStr, todayStr } = require('./db');
const { HttpError } = require('./util');
const ANG = require('./ref');
const { fotoBaru } = require('./flyer');
const storage = require('./storage');
const JENIS = ['reuni', 'rapat', 'olahraga'];
/* anggota yang dihitung: aktif, disetujui, punya angkatan (akun admin awal tidak dihitung) */
const MEMB = "u.active=1 AND u.approval='Disetujui' AND u.angkatan IS NOT NULL";
const CNT = (st) => `(SELECT COUNT(*) FROM agenda_rsvp s JOIN users u ON u.id=s.user_id WHERE s.agenda_id=a.id AND s.status='${st}' AND ${MEMB})`;
const TOTAL = `(SELECT COUNT(*) FROM users u WHERE ${MEMB} AND (a.angkatan IS NULL OR u.angkatan=a.angkatan))`;

const crypto = require('crypto');
module.exports = function agendaRouter({ ADMIN, SECRET } = {}) {
  const r = express.Router();
  const isAdmin = (u) => u.role === 'admin';
  const boleh = async (u) => isAdmin(u) || !!(await q1('SELECT 1 x FROM agenda_penulis WHERE user_id=?', u.id));
  const WRITE = async (req, res, next) => ((await boleh(req.user)) ? next() : res.status(403).json({ error: 'Anda tidak berwenang mengelola agenda' }));
  const txt = (v, max, nm, req) => { const s = String(v ?? '').trim(); if (req && !s) throw new HttpError(400, nm + ' wajib diisi'); if (s.length > max) throw new HttpError(400, `${nm} maksimal ${max} karakter`); return s; };
  const jamOk = (v, nm) => { const j = String(v || '').trim(); if (j && !/^([01]\d|2[0-3]):[0-5]\d$/.test(j)) throw new HttpError(400, nm + ' tidak valid'); return j; };
  const body = (b) => {
    const tanggal = String(b.tanggal || ''); if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal) || Number.isNaN(Date.parse(tanggal))) throw new HttpError(400, 'Tanggal tidak valid');
    const jam = jamOk(b.jam, 'Jam mulai'), jam_selesai = jamOk(b.jam_selesai, 'Jam selesai'); if (jam_selesai && !jam) throw new HttpError(400, 'Isi jam mulai terlebih dahulu'); if (jam_selesai && jam_selesai <= jam) throw new HttpError(400, 'Jam selesai harus setelah jam mulai');
    const tautan = txt(b.tautan, 300, 'Tautan', false); if (tautan && !/^https?:\/\/[^\s]+$/i.test(tautan)) throw new HttpError(400, 'Tautan harus diawali http:// atau https://');
    let angkatan = null; if (b.angkatan !== '' && b.angkatan != null) { angkatan = Number(b.angkatan); if (!Number.isInteger(angkatan) || angkatan < 1 || angkatan > (ANG.ANGKATAN?.length || 11)) throw new HttpError(400, 'Angkatan tidak valid'); }
    let kuota = null; if (b.kuota !== '' && b.kuota != null) { kuota = Number(b.kuota); if (!Number.isInteger(kuota) || kuota < 1 || kuota > 100000) throw new HttpError(400, 'Kuota harus bilangan bulat positif'); }
    const jenis = JENIS.includes(b.jenis) ? b.jenis : 'reuni';
    return { jenis, judul: txt(b.judul, 120, 'Judul', true), tanggal, jam, jam_selesai, tempat: txt(b.tempat, 150, 'Tempat'), tautan, deskripsi: txt(b.deskripsi, 3000, 'Deskripsi'), angkatan, kuota };
  };
  const shape = (x, u, mgr) => ({ ...x, hadir: Number(x.hadir), tidak: Number(x.tidak), total: Number(x.total), belum: Math.max(0, Number(x.total) - Number(x.hadir) - Number(x.tidak)), saya: x.saya || null, milikku: isAdmin(u) || x.author_id === u.id, pic: isAdmin(u) || !!x.is_pic, presensi_at: x.presensi_at || null, butuh_transport: x.jenis === 'reuni' && x.saya === 'hadir' && !x.t_moda, kelola: mgr });

  r.get('/agenda', async (req, res) => {
    const u = req.user, mgr = await boleh(u), past = req.query.when === 'lampau', t = todayStr();
    const bln = /^\d{4}-\d{2}$/.test(req.query.bulan || '') ? req.query.bulan : null; // untuk kalender Homepage
    const lim = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
    const vis = (isAdmin(u) || u.role === 'pengurus' || mgr) ? '' : ' AND (a.angkatan IS NULL OR a.angkatan=?)';
    const args = [u.id, u.id, u.id, u.id, bln || t, ...(vis ? [u.angkatan] : []), lim];
    const rows = await q(`SELECT a.*, ${CNT('hadir')} hadir, ${CNT('tidak')} tidak, ${TOTAL} total,
      (SELECT s.status FROM agenda_rsvp s WHERE s.agenda_id=a.id AND s.user_id=?) saya, (SELECT t.moda FROM agenda_transport t WHERE t.agenda_id=a.id AND t.user_id=?) t_moda, (SELECT 1 FROM agenda_pic c WHERE c.agenda_id=a.id AND c.user_id=?) is_pic, (SELECT p.scan_at FROM agenda_presensi p WHERE p.agenda_id=a.id AND p.user_id=?) presensi_at FROM agenda a WHERE ${bln ? 'substr(a.tanggal,1,7)=?' : `a.tanggal ${past ? '<' : '>='} ?`}${vis} ORDER BY a.tanggal ${past && !bln ? 'DESC' : 'ASC'}, a.jam ${past && !bln ? 'DESC' : 'ASC'}, a.id LIMIT ?`, ...args);
    res.json({ boleh: mgr, hari_ini: t, rows: rows.map((x) => shape(x, u, mgr)) });
  });
  r.post('/agenda', WRITE, async (req, res) => {
    const d = body(req.body || {}); const f = await fotoBaru(req.body.foto, null);
    const x = await q1('INSERT INTO agenda(jenis,judul,tanggal,jam,jam_selesai,tempat,tautan,deskripsi,angkatan,kuota,foto,author_id,author_name,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)', d.jenis, d.judul, d.tanggal, d.jam, d.jam_selesai, d.tempat, d.tautan, d.deskripsi, d.angkatan, d.kuota, f.nilai, req.user.id, req.user.name, nowStr());
    await audit(req.user, 'BUAT', 'agenda', d.judul, null, req.ip); res.status(201).json({ id: x?.id });
  });
  const own = async (req) => { const x = await q1('SELECT id,judul,foto,author_id FROM agenda WHERE id=?', Number(req.params.id)); if (!x) throw new HttpError(404, 'Agenda tidak ditemukan'); if (!isAdmin(req.user) && x.author_id !== req.user.id) throw new HttpError(403, 'Hanya pembuat atau admin yang dapat mengubahnya'); return x; };
  r.put('/agenda/:id', WRITE, async (req, res) => {
    const x = await own(req), d = body(req.body || {});
    if (d.kuota) { const n = Number((await q1("SELECT COUNT(*) c FROM agenda_rsvp WHERE agenda_id=? AND status='hadir'", x.id)).c); if (d.kuota < n) throw new HttpError(400, `Kuota tidak boleh di bawah jumlah yang sudah hadir (${n})`); }
    const f = await fotoBaru(req.body.foto, x.foto);
    await run('UPDATE agenda SET jenis=?,judul=?,tanggal=?,jam=?,jam_selesai=?,tempat=?,tautan=?,deskripsi=?,angkatan=?,kuota=?,foto=? WHERE id=?', d.jenis, d.judul, d.tanggal, d.jam, d.jam_selesai, d.tempat, d.tautan, d.deskripsi, d.angkatan, d.kuota, f.nilai, x.id); if (f.hapus) await storage.remove(f.hapus);
    await audit(req.user, 'UBAH', 'agenda', d.judul, null, req.ip); res.json({ ok: true });
  });
  r.delete('/agenda/:id', WRITE, async (req, res) => {
    const x = await own(req); await run('DELETE FROM agenda_rsvp WHERE agenda_id=?', x.id); await run('DELETE FROM agenda_presensi WHERE agenda_id=?', x.id); await run('DELETE FROM agenda_pic WHERE agenda_id=?', x.id); await run('DELETE FROM agenda WHERE id=?', x.id); if (x.foto) await storage.remove(x.foto);
    await audit(req.user, 'HAPUS', 'agenda', x.judul, null, req.ip); res.json({ ok: true });
  });

  /* RSVP: hanya untuk agenda yang belum lewat dan sesuai angkatan; kuota membatasi "hadir" */
  r.put('/agenda/:id/rsvp', async (req, res) => {
    const status = req.body?.status; if (!['hadir', 'tidak'].includes(status)) throw new HttpError(400, 'Status harus hadir atau tidak');
    const u = req.user; const out = await tx(async () => {
      const a = await q1('SELECT * FROM agenda WHERE id=?', Number(req.params.id)); if (!a) throw new HttpError(404, 'Agenda tidak ditemukan');
      if (a.tanggal < todayStr()) throw new HttpError(400, 'Agenda sudah lewat');
      if (a.angkatan && a.angkatan !== u.angkatan) throw new HttpError(403, 'Agenda ini khusus angkatan lain');
      const cur = await q1('SELECT status FROM agenda_rsvp WHERE agenda_id=? AND user_id=?', a.id, u.id);
      if (cur?.status === 'hadir' && status !== 'hadir') throw new HttpError(409, 'Kehadiran yang sudah dikonfirmasi tidak dapat diubah atau dibatalkan');
      if (status === 'hadir' && a.kuota && cur?.status !== 'hadir' && Number((await q1("SELECT COUNT(*) c FROM agenda_rsvp WHERE agenda_id=? AND status='hadir'", a.id)).c) >= a.kuota) throw new HttpError(409, 'Kuota sudah penuh');
      if (cur) await run('UPDATE agenda_rsvp SET status=?, updated_at=? WHERE agenda_id=? AND user_id=?', status, nowStr(), a.id, u.id);
      else await run('INSERT INTO agenda_rsvp(agenda_id,user_id,status,updated_at) VALUES(?,?,?,?)', a.id, u.id, status, nowStr());
      return a.id;
    });
    const c = await q1("SELECT (SELECT COUNT(*) FROM agenda_rsvp WHERE agenda_id=? AND status='hadir') h, (SELECT COUNT(*) FROM agenda_rsvp WHERE agenda_id=? AND status='tidak') t", out, out);
    res.json({ saya: status, hadir: Number(c.h), tidak: Number(c.t) });
  });
  /* detail + daftar orang per status (hadir/tidak/belum), dikelompokkan per angkatan, berhalaman. Semua anggota boleh melihat. */
  const seeA = async (req) => {
    const a = await q1(`SELECT a.*, ${CNT('hadir')} hadir, ${CNT('tidak')} tidak, ${TOTAL} total, (SELECT s.status FROM agenda_rsvp s WHERE s.agenda_id=a.id AND s.user_id=?) saya FROM agenda a WHERE a.id=?`, req.user.id, Number(req.params.id));
    if (!a) throw new HttpError(404, 'Agenda tidak ditemukan');
    const mgr = await boleh(req.user); if (a.angkatan && a.angkatan !== req.user.angkatan && !mgr && req.user.role !== 'pengurus') throw new HttpError(403, 'Agenda ini khusus angkatan lain');
    return shape(a, req.user, mgr);
  };
  r.get('/agenda/:id', async (req, res) => res.json(await seeA(req)));
  r.get('/agenda/:id/orang', async (req, res) => {
    const a = await seeA(req); const st = ['hadir', 'tidak', 'belum', 'presensi'].includes(req.query.status) ? req.query.status : 'hadir';
    const ang = Number(req.query.angkatan) || null, limit = Math.min(50, Math.max(1, Number(req.query.limit) || 10)), page = Math.max(1, Number(req.query.page) || 1);
    const from = st === 'presensi' ? `users u JOIN agenda_presensi s ON s.user_id=u.id AND s.agenda_id=? WHERE ${MEMB}` : st === 'belum' ? `users u WHERE ${MEMB} AND NOT EXISTS (SELECT 1 FROM agenda_rsvp s WHERE s.agenda_id=? AND s.user_id=u.id)` : `users u JOIN agenda_rsvp s ON s.user_id=u.id AND s.agenda_id=? AND s.status='${st}' WHERE ${MEMB}`;
    const scope = (a.angkatan ? ` AND u.angkatan=${Number(a.angkatan)}` : '') + (ang ? ` AND u.angkatan=${ang}` : ''); // angka sudah dinormalkan
    const per = await q(`SELECT u.angkatan, COUNT(*) n FROM ${from}${a.angkatan ? ` AND u.angkatan=${Number(a.angkatan)}` : ''} GROUP BY u.angkatan ORDER BY u.angkatan`, a.id);
    const total = Number((await q1(`SELECT COUNT(*) c FROM ${from}${scope}`, a.id)).c);
    const rows = await q(`SELECT u.id,u.name,u.angkatan,u.member_no${st === 'presensi' ? ',s.scan_at' : ''} FROM ${from}${scope} ORDER BY ${st === 'presensi' ? 's.scan_at' : 'u.angkatan, u.name'} LIMIT ? OFFSET ?`, a.id, limit, (page - 1) * limit);
    res.json({ rows, total, page, limit, pages: Math.max(1, Math.ceil(total / limit)), per_angkatan: per.map((x) => ({ angkatan: x.angkatan, n: Number(x.n) })) });
  });

  /* notifikasi (lonceng): agenda mendatang sesuai angkatan yang belum saya konfirmasi */
  r.get('/agenda-notif', async (req, res) => {
    const u = req.user, t = todayStr();
    const rows = await q('SELECT a.id,a.judul,a.jenis,a.tanggal,a.jam,a.tempat,\'konfirmasi\' aksi FROM agenda a WHERE a.tanggal>=? AND (a.angkatan IS NULL OR a.angkatan=?) AND NOT EXISTS (SELECT 1 FROM agenda_rsvp s WHERE s.agenda_id=a.id AND s.user_id=?) ORDER BY a.tanggal, a.jam, a.id LIMIT 10', t, u.angkatan || 0, u.id);
    const tr = await q("SELECT a.id,a.judul,a.jenis,a.tanggal,a.jam,a.tempat,'transport' aksi FROM agenda a JOIN agenda_rsvp s ON s.agenda_id=a.id AND s.user_id=? AND s.status='hadir' WHERE a.jenis='reuni' AND a.tanggal>=? AND NOT EXISTS (SELECT 1 FROM agenda_transport x WHERE x.agenda_id=a.id AND x.user_id=?) ORDER BY a.tanggal, a.id LIMIT 10", u.id, t, u.id);
    res.json({ rows: [...tr, ...rows] });
  });

  /* presensi QR: PIC/admin menampilkan QR yang berganti tiap 8 detik; anggota memindai pada hari H */
  const SLOT = 8000, nowSlot = () => Math.floor(Date.now() / SLOT);
  const sign = (id, slot) => crypto.createHmac('sha256', SECRET || 'rk').update(`RP1.${id}.${slot}`).digest('hex').slice(0, 32);
  const tokenOf = (id, slot = nowSlot()) => `RP1.${id}.${slot}.${sign(id, slot)}`;
  const okToken = (id, tok) => { const m = /^RP1\.(\d+)\.(\d+)\.([a-f0-9]{32})$/.exec(String(tok || '')); if (!m || Number(m[1]) !== id) return false; const sl = Number(m[2]), now = nowSlot(); if (sl > now || sl < now - 2) return false; const a = Buffer.from(m[3]), b = Buffer.from(sign(id, sl)); return a.length === b.length && crypto.timingSafeEqual(a, b); };
  const isPic = async (u, id) => isAdmin(u) || !!(await q1('SELECT 1 x FROM agenda_pic WHERE agenda_id=? AND user_id=?', id, u.id));
  const hariH = async (id) => { const a = await q1('SELECT id,judul,tanggal,angkatan FROM agenda WHERE id=?', id); if (!a) throw new HttpError(404, 'Agenda tidak ditemukan'); return a; };
  r.get('/agenda/:id/qr', async (req, res) => {
    const id = Number(req.params.id), a = await hariH(id); if (!(await isPic(req.user, id))) throw new HttpError(403, 'Hanya admin atau PIC agenda ini yang dapat menampilkan QR');
    if (a.tanggal !== todayStr()) throw new HttpError(400, 'QR presensi hanya tersedia pada hari pelaksanaan agenda');
    const token = tokenOf(id), svg = await require('qrcode').toString(token, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
    res.set('Cache-Control', 'no-store'); res.json({ token, svg, ms_next: SLOT - (Date.now() % SLOT), jumlah: Number((await q1('SELECT COUNT(*) c FROM agenda_presensi WHERE agenda_id=?', id)).c) });
  });
  r.post('/agenda/:id/presensi', async (req, res) => {
    const id = Number(req.params.id), a = await hariH(id), u = req.user;
    if (a.tanggal !== todayStr()) throw new HttpError(400, 'Presensi hanya dapat dilakukan pada hari pelaksanaan agenda');
    if (a.angkatan && a.angkatan !== u.angkatan && !isAdmin(u) && u.role !== 'pengurus') throw new HttpError(403, 'Agenda ini khusus angkatan lain');
    if (!isAdmin(u)) { const g = await require('./profile').completeness(u); if (!g.complete) throw new HttpError(403, 'Lengkapi profil Anda hingga 100% sebelum presensi.'); }
    const out = (at, sudah) => ({ ok: true, sudah, nama: u.name, angkatan: ANG.ANGKATAN[u.angkatan - 1] || '', acara: a.judul, jam: String(at).slice(11, 16) });
    const cur = await q1('SELECT scan_at FROM agenda_presensi WHERE agenda_id=? AND user_id=?', id, u.id); if (cur) return res.json(out(cur.scan_at, true));
    if (!okToken(id, req.body?.token)) throw new HttpError(400, 'QR tidak valid atau sudah kedaluwarsa. Pindai ulang QR yang sedang tampil.');
    const at = nowStr(); await run('INSERT OR IGNORE INTO agenda_presensi(agenda_id,user_id,scan_at) VALUES(?,?,?)', id, u.id, at);
    await audit(u, 'PRESENSI', 'agenda', a.judul, { jam: at.slice(11, 16) }, req.ip); res.json(out(at, false));
  });
  /* PIC presensi per agenda (admin menugaskan) */
  r.get('/agenda/:id/pic', ADMIN, async (req, res) => res.json({ rows: await q('SELECT u.id,u.name,u.angkatan FROM agenda_pic c JOIN users u ON u.id=c.user_id WHERE c.agenda_id=? ORDER BY u.name', Number(req.params.id)) }));
  r.put('/agenda/:id/pic/:uid', ADMIN, async (req, res) => {
    const a = await hariH(Number(req.params.id)), u = await q1('SELECT id,name FROM users WHERE id=?', Number(req.params.uid)); if (!u) throw new HttpError(404, 'Anggota tidak ditemukan');
    await run('INSERT OR IGNORE INTO agenda_pic(agenda_id,user_id) VALUES(?,?)', a.id, u.id); await audit(req.user, 'UBAH', 'agenda_pic', a.judul, { pic: u.name, izin: true }, req.ip); res.json({ ok: true });
  });
  r.delete('/agenda/:id/pic/:uid', ADMIN, async (req, res) => { await run('DELETE FROM agenda_pic WHERE agenda_id=? AND user_id=?', Number(req.params.id), Number(req.params.uid)); await audit(req.user, 'UBAH', 'agenda_pic', req.params.id, { uid: req.params.uid, izin: false }, req.ip); res.json({ ok: true }); });

  /* kebutuhan transportasi: khusus Perkumpulan Besar (jenis 'reuni'), wajib diisi setelah konfirmasi hadir */
  const MODA = { bus_bakauheni: 'Bus dari Pelabuhan Bakauheni', bus_bandar_lampung: 'Bus dari Bandar Lampung', pribadi: 'Kendaraan pribadi', menumpang: 'Menumpang teman' };
  const tText = (t) => (!t ? 'Belum mengisi' : t.moda === 'menumpang' ? `Menumpang teman: ${t.teman_nama || t.teman_lain || '-'}` : t.moda !== 'pribadi' ? MODA[t.moda] : `Kendaraan pribadi (${t.kendaraan === 'motor' ? 'motor' : 'mobil'}), ${t.tumpangan ? `bersedia ditumpangi, kapasitas tambahan ${t.kapasitas} orang, ${t.kec_nama || ''}, ${t.kota_nama || ''}, titik kumpul: ${t.titik_kumpul || '-'}` : 'tidak bersedia ditumpangi'}`);
  r.get('/agenda/:id/transport', async (req, res) => { const t = await q1('SELECT t.moda,t.kendaraan,t.tumpangan,t.kapasitas,t.teman_id,t.teman_lain,t.kota_kode,t.kota_nama,t.kec_kode,t.kec_nama,t.titik_kumpul,(SELECT name FROM users WHERE id=t.teman_id) teman_nama FROM agenda_transport t WHERE t.agenda_id=? AND t.user_id=?', Number(req.params.id), req.user.id); res.json({ transport: t ? { ...t, tumpangan: !!t.tumpangan } : null, moda: MODA });
  });
  /* daftar teman yang hadir (untuk pilihan Menumpang Teman), dengan pencarian nama */
  r.get('/agenda/:id/teman', async (req, res) => {
    const qy = String(req.query.q || '').trim().slice(0, 50);
    res.json({ rows: await q(`SELECT u.id,u.name,u.angkatan FROM agenda_rsvp s JOIN users u ON u.id=s.user_id WHERE s.agenda_id=? AND s.status='hadir' AND u.id<>? AND ${MEMB} AND u.name LIKE ? ORDER BY u.name LIMIT 30`, Number(req.params.id), req.user.id, '%' + qy + '%') }); });
  r.put('/agenda/:id/transport', async (req, res) => {
    const a = await q1('SELECT id,jenis,tanggal FROM agenda WHERE id=?', Number(req.params.id)); if (!a) throw new HttpError(404, 'Agenda tidak ditemukan');
    if (a.jenis !== 'reuni') throw new HttpError(400, 'Agenda ini tidak memerlukan data transportasi'); if (a.tanggal < todayStr()) throw new HttpError(400, 'Agenda sudah lewat');
    if (!(await q1("SELECT 1 x FROM agenda_rsvp WHERE agenda_id=? AND user_id=? AND status='hadir'", a.id, req.user.id))) throw new HttpError(400, 'Konfirmasi hadir terlebih dahulu');
    const b = req.body || {}; if (!MODA[b.moda]) throw new HttpError(400, 'Pilih kebutuhan transportasi');
    const f = { kendaraan: null, tumpangan: null, kapasitas: null, teman_id: null, teman_lain: null, kota_kode: null, kota_nama: null, kec_kode: null, kec_nama: null, titik_kumpul: null };
    if (b.moda === 'menumpang') {
      if (b.teman_id) { const tid = Number(b.teman_id); if (tid === req.user.id || !(await q1("SELECT 1 x FROM agenda_rsvp WHERE agenda_id=? AND user_id=? AND status='hadir'", a.id, tid))) throw new HttpError(400, 'Teman yang dipilih harus sudah konfirmasi hadir'); f.teman_id = tid; }
      else { f.teman_lain = String(b.teman_lain || '').trim().slice(0, 100); if (!f.teman_lain) throw new HttpError(400, 'Pilih nama teman atau tulis nama pada isian Lainnya'); }
    }
    if (b.moda === 'pribadi') {
      if (!['motor', 'mobil'].includes(b.kendaraan)) throw new HttpError(400, 'Pilih jenis kendaraan: motor atau mobil'); f.kendaraan = b.kendaraan;
      if (typeof b.tumpangan !== 'boolean') throw new HttpError(400, 'Pilih apakah bersedia kendaraannya ditumpangi'); f.tumpangan = b.tumpangan ? 1 : 0;
      if (b.tumpangan) {
        const kap = Number(b.kapasitas); if (!Number.isInteger(kap) || kap < 1 || kap > (f.kendaraan === 'motor' ? 1 : 12)) throw new HttpError(400, `Kapasitas tambahan harus 1–${f.kendaraan === 'motor' ? 1 : 12} orang`); f.kapasitas = kap;
        const { wilNama } = require('./profile'), kk = String(b.kota_kode || ''), kc = String(b.kec_kode || '');
        if (kk.length !== 5 || !kk.startsWith('18.') || !wilNama(kk)) throw new HttpError(400, 'Pilih kota/kabupaten di Provinsi Lampung'); if (kc.length !== 8 || !kc.startsWith(kk + '.') || !wilNama(kc)) throw new HttpError(400, 'Pilih kecamatan sesuai kota/kabupaten');
        f.kota_kode = kk; f.kota_nama = wilNama(kk); f.kec_kode = kc; f.kec_nama = wilNama(kc);
        f.titik_kumpul = String(b.titik_kumpul || '').trim().slice(0, 120); if (!f.titik_kumpul) throw new HttpError(400, 'Isi titik kumpul');
      }
    }
    const has = await q1('SELECT 1 x FROM agenda_transport WHERE agenda_id=? AND user_id=?', a.id, req.user.id);
    const cols = ['kendaraan', 'tumpangan', 'kapasitas', 'teman_id', 'teman_lain', 'kota_kode', 'kota_nama', 'kec_kode', 'kec_nama', 'titik_kumpul'];
    if (has) await run(`UPDATE agenda_transport SET moda=?,${cols.map((c) => c + '=?').join(',')},updated_at=? WHERE agenda_id=? AND user_id=?`, b.moda, ...cols.map((c) => f[c]), nowStr(), a.id, req.user.id);
    else await run(`INSERT INTO agenda_transport(agenda_id,user_id,moda,${cols.join(',')},updated_at) VALUES(?,?,?,${cols.map(() => '?').join(',')},?)`, a.id, req.user.id, b.moda, ...cols.map((c) => f[c]), nowStr());
    res.json({ ok: true });
  });
  r.get('/agenda/:id/transport-rekap', ADMIN, async (req, res) => {
    const id = Number(req.params.id), c = async (w) => Number((await q1(`SELECT COUNT(*) c FROM agenda_transport t JOIN users u ON u.id=t.user_id WHERE t.agenda_id=? AND ${MEMB}${w}`, id)).c);
    const kap = Number((await q1(`SELECT COALESCE(SUM(t.kapasitas),0) c FROM agenda_transport t JOIN users u ON u.id=t.user_id WHERE t.agenda_id=? AND ${MEMB} AND t.tumpangan=1`, id)).c);
    const hadir = Number((await q1(`SELECT COUNT(*) c FROM agenda_rsvp s JOIN users u ON u.id=s.user_id WHERE s.agenda_id=? AND s.status='hadir' AND ${MEMB}`, id)).c);
    const bk = await c(" AND t.moda='bus_bakauheni'"), bl = await c(" AND t.moda='bus_bandar_lampung'"), pr = await c(" AND t.moda='pribadi'"), mt = await c(" AND t.moda='menumpang'");
    res.json({ menumpang: mt, bakauheni: bk, bandar_lampung: bl, pribadi: pr, motor: await c(" AND t.moda='pribadi' AND t.kendaraan='motor'"), mobil: await c(" AND t.moda='pribadi' AND t.kendaraan='mobil'"), bersedia: await c(' AND t.tumpangan=1'), kapasitas: kap, belum_mengisi: Math.max(0, hadir - bk - bl - pr - mt) });
  });

  /* ekspor Excel (admin): semua anggota yang dihitung pada agenda + status konfirmasi */
  r.get('/agenda/:id/ekspor', ADMIN, async (req, res) => {
    const a = await q1('SELECT id,judul,tanggal,angkatan,jenis FROM agenda WHERE id=?', Number(req.params.id)); if (!a) throw new HttpError(404, 'Agenda tidak ditemukan');
    const rows = await q(`SELECT u.name,u.angkatan,s.status,p.data, t.moda, t.kendaraan, t.tumpangan, t.kapasitas, t.teman_lain, t.kota_nama, t.kec_nama, t.titik_kumpul, (SELECT n.name FROM users n WHERE n.id=t.teman_id) teman_nama FROM users u LEFT JOIN agenda_rsvp s ON s.user_id=u.id AND s.agenda_id=? LEFT JOIN user_profiles p ON p.user_id=u.id LEFT JOIN agenda_transport t ON t.user_id=u.id AND t.agenda_id=s.agenda_id WHERE ${MEMB}${a.angkatan ? ` AND u.angkatan=${Number(a.angkatan)}` : ''} ORDER BY u.angkatan, u.name`, a.id);
    const safe = (v) => { const t = String(v ?? ''); return /^[=+\-@\t\r]/.test(t) ? "'" + t : t; };
    const wb = new (require('exceljs').Workbook)(), ws = wb.addWorksheet('Konfirmasi');
    ws.columns = [{ header: 'No', key: 'no', width: 6 }, { header: 'Nama', key: 'nama', width: 40 }, { header: 'Angkatan', key: 'ang', width: 28 }, { header: 'Domisili (Kota/Kabupaten)', key: 'kab', width: 32 }, { header: 'Status Konfirmasi', key: 'st', width: 20 }, { header: 'Transportasi', key: 'tr', width: 60 }];
    ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }; ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF132B52' } }; ws.views = [{ state: 'frozen', ySplit: 1 }];
    const { normData, currentDom } = require('./profile'); /* domisili saat ini; cadangan kota KTP; kosong → '-' */
    const kota = (d) => { const ad = normData(d).address || {}; return currentDom(ad)?.kab?.nama || ad.ktp?.kab?.nama || '-'; };
    const ST = { hadir: 'Hadir', tidak: 'Tidak hadir' };
    rows.forEach((x, i) => ws.addRow({ no: i + 1, nama: safe(x.name), ang: ANG.ANGKATAN[x.angkatan - 1] || String(x.angkatan), kab: (kota(x.data) === '-' ? '-' : safe(kota(x.data))), st: ST[x.status] || 'Belum konfirmasi', tr: x.status !== 'hadir' ? '-' : a.jenis !== 'reuni' ? '-' : tText(x.moda ? x : null) }));
    const buf = await wb.xlsx.writeBuffer(); const fn = ('konfirmasi-' + a.judul + '-' + a.tanggal).replace(/[^A-Za-z0-9._-]+/g, '-').slice(0, 80) + '.xlsx';
    await audit(req.user, 'EKSPOR', 'agenda', a.judul, { baris: rows.length }, req.ip);
    res.set({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="${fn}"` }).send(Buffer.from(buf));
  });

  /* admin: atur konfirmasi anggota mana pun (hadir / tidak / belum = hapus), tanpa batas kuota atau tanggal */
  r.put('/agenda/:id/rsvp/:uid', ADMIN, async (req, res) => {
    const status = req.body?.status; if (!['hadir', 'tidak', 'belum'].includes(status)) throw new HttpError(400, 'Status tidak valid');
    const a = await q1('SELECT id,judul,angkatan FROM agenda WHERE id=?', Number(req.params.id)); if (!a) throw new HttpError(404, 'Agenda tidak ditemukan');
    const u = await q1(`SELECT u.id,u.name FROM users u WHERE u.id=? AND ${MEMB}${a.angkatan ? ` AND u.angkatan=${Number(a.angkatan)}` : ''}`, Number(req.params.uid)); if (!u) throw new HttpError(404, 'Anggota tidak ditemukan pada agenda ini');
    if (status === 'belum') await run('DELETE FROM agenda_rsvp WHERE agenda_id=? AND user_id=?', a.id, u.id);
    else if (await q1('SELECT 1 x FROM agenda_rsvp WHERE agenda_id=? AND user_id=?', a.id, u.id)) await run('UPDATE agenda_rsvp SET status=?, updated_at=? WHERE agenda_id=? AND user_id=?', status, nowStr(), a.id, u.id);
    else await run('INSERT INTO agenda_rsvp(agenda_id,user_id,status,updated_at) VALUES(?,?,?,?)', a.id, u.id, status, nowStr());
    await audit(req.user, 'UBAH', 'agenda_rsvp', a.judul, { anggota: u.name, status }, req.ip); res.json({ ok: true });
  });

  /* impor konfirmasi massal (admin): cocokkan nama ke anggota; simpan=false hanya pratinjau. Tidak menurunkan 'hadir' menjadi 'tidak'. */
  const norm = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  const names = (t) => [...new Set(String(t || '').split(/[,\n;]+/).map((x) => x.trim()).filter(Boolean))];
  const toks = (v) => String(v || '').toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 1);
  const near = (a, b) => a === b || (Math.min(a.length, b.length) >= 4 && (a.startsWith(b.slice(0, 4)) && b.startsWith(a.slice(0, 4))));
  r.post('/agenda/:id/impor', ADMIN, async (req, res) => {
    const a = await q1('SELECT id,angkatan,judul FROM agenda WHERE id=?', Number(req.params.id)); if (!a) throw new HttpError(404, 'Agenda tidak ditemukan');
    const users = await q(`SELECT u.id,u.name FROM users u WHERE ${MEMB}${a.angkatan ? ` AND u.angkatan=${Number(a.angkatan)}` : ''}`);
    const idx = new Map(); for (const u of users) { const k = norm(u.name); (idx.get(k) || idx.set(k, []).get(k)).push(u); }
    const saran = (n) => { const t = toks(n); return users.map((u) => ({ name: u.name, sc: t.filter((x) => toks(u.name).some((y) => near(x, y))).length })).filter((x) => x.sc >= 2).sort((x, y) => y.sc - x.sc).slice(0, 3).map((x) => x.name); };
    const out = { hadir: { cocok: 0, tidak_ditemukan: [], ganda: [] }, tidak: { cocok: 0, tidak_ditemukan: [], ganda: [], konflik: [] } }, todo = [], seen = new Set();
    for (const st of ['hadir', 'tidak']) for (const n of names(req.body?.[st])) {
      const m = idx.get(norm(n)) || []; if (!m.length) { out[st].tidak_ditemukan.push(n); (out.saran ||= {})[n] = saran(n); continue; } if (m.length > 1) { out[st].ganda.push(n); continue; }
      if (seen.has(m[0].id)) continue; seen.add(m[0].id); todo.push([m[0].id, st, n]);
    }
    const cur = new Map((await q('SELECT user_id,status FROM agenda_rsvp WHERE agenda_id=?', a.id)).map((x) => [x.user_id, x.status]));
    const apply = [];
    for (const [uid, st, n] of todo) { if (st === 'tidak' && cur.get(uid) === 'hadir') { out.tidak.konflik.push(n); continue; } out[st].cocok++; apply.push([uid, st]); }
    if (req.body?.simpan) await tx(async () => { for (const [uid, st] of apply) { if (cur.has(uid)) await run('UPDATE agenda_rsvp SET status=?, updated_at=? WHERE agenda_id=? AND user_id=?', st, nowStr(), a.id, uid); else await run('INSERT INTO agenda_rsvp(agenda_id,user_id,status,updated_at) VALUES(?,?,?,?)', a.id, uid, st, nowStr()); } });
    if (req.body?.simpan) await audit(req.user, 'IMPOR', 'agenda_rsvp', a.judul, { hadir: out.hadir.cocok, tidak: out.tidak.cocok }, req.ip);
    res.json({ ...out, disimpan: !!req.body?.simpan });
  });

  /* otorisasi pengelola agenda (admin) */
  r.get('/agenda-penulis', ADMIN, async (req, res) => res.json({ rows: await q('SELECT u.id,u.name,u.username,u.member_no,u.angkatan FROM agenda_penulis w JOIN users u ON u.id=w.user_id ORDER BY u.name') }));
  r.put('/agenda-penulis/:id', ADMIN, async (req, res) => {
    const u = await q1('SELECT id,name FROM users WHERE id=?', Number(req.params.id)); if (!u) throw new HttpError(404, 'Anggota tidak ditemukan');
    await run('INSERT OR IGNORE INTO agenda_penulis(user_id) VALUES(?)', u.id); await audit(req.user, 'UBAH', 'penulis_agenda', u.name, { izin: true }, req.ip); res.json({ ok: true });
  });
  r.delete('/agenda-penulis/:id', ADMIN, async (req, res) => { await run('DELETE FROM agenda_penulis WHERE user_id=?', Number(req.params.id)); await audit(req.user, 'UBAH', 'penulis_agenda', req.params.id, { izin: false }, req.ip); res.json({ ok: true }); });
  return r;
};
