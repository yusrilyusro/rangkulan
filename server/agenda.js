'use strict';
/* Agenda Ikasbangsa: admin + penulis terpilih membuat agenda (opsional khusus satu angkatan); anggota melihat dan RSVP hadir/tidak hadir. */
const express = require('express');
const { q, q1, run, tx, audit, nowStr, todayStr } = require('./db');
const { HttpError } = require('./util');
const ANG = require('./ref');

module.exports = function agendaRouter({ ADMIN } = {}) {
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
    return { judul: txt(b.judul, 120, 'Judul', true), tanggal, jam, jam_selesai, tempat: txt(b.tempat, 150, 'Tempat'), tautan, deskripsi: txt(b.deskripsi, 3000, 'Deskripsi'), angkatan, kuota };
  };
  const shape = (x, u, mgr) => ({ ...x, hadir: Number(x.hadir), tidak: Number(x.tidak), saya: x.saya || null, milikku: isAdmin(u) || x.author_id === u.id, kelola: mgr });

  r.get('/agenda', async (req, res) => {
    const u = req.user, mgr = await boleh(u), past = req.query.when === 'lampau', t = todayStr();
    const lim = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
    const vis = (isAdmin(u) || u.role === 'pengurus' || mgr) ? '' : ' AND (a.angkatan IS NULL OR a.angkatan=?)';
    const args = [u.id, t, ...(vis ? [u.angkatan] : []), lim];
    const rows = await q(`SELECT a.*, (SELECT COUNT(*) FROM agenda_rsvp s WHERE s.agenda_id=a.id AND s.status='hadir') hadir, (SELECT COUNT(*) FROM agenda_rsvp s WHERE s.agenda_id=a.id AND s.status='tidak') tidak,
      (SELECT s.status FROM agenda_rsvp s WHERE s.agenda_id=a.id AND s.user_id=?) saya FROM agenda a WHERE a.tanggal ${past ? '<' : '>='} ?${vis} ORDER BY a.tanggal ${past ? 'DESC' : 'ASC'}, a.jam ${past ? 'DESC' : 'ASC'}, a.id LIMIT ?`, ...args);
    res.json({ boleh: mgr, hari_ini: t, rows: rows.map((x) => shape(x, u, mgr)) });
  });
  r.post('/agenda', WRITE, async (req, res) => {
    const d = body(req.body || {});
    const x = await q1('INSERT INTO agenda(judul,tanggal,jam,jam_selesai,tempat,tautan,deskripsi,angkatan,kuota,author_id,author_name,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', d.judul, d.tanggal, d.jam, d.jam_selesai, d.tempat, d.tautan, d.deskripsi, d.angkatan, d.kuota, req.user.id, req.user.name, nowStr());
    await audit(req.user, 'BUAT', 'agenda', d.judul, null, req.ip); res.status(201).json({ id: x?.id });
  });
  const own = async (req) => { const x = await q1('SELECT id,judul,author_id FROM agenda WHERE id=?', Number(req.params.id)); if (!x) throw new HttpError(404, 'Agenda tidak ditemukan'); if (!isAdmin(req.user) && x.author_id !== req.user.id) throw new HttpError(403, 'Hanya pembuat atau admin yang dapat mengubahnya'); return x; };
  r.put('/agenda/:id', WRITE, async (req, res) => {
    const x = await own(req), d = body(req.body || {});
    if (d.kuota) { const n = Number((await q1("SELECT COUNT(*) c FROM agenda_rsvp WHERE agenda_id=? AND status='hadir'", x.id)).c); if (d.kuota < n) throw new HttpError(400, `Kuota tidak boleh di bawah jumlah yang sudah hadir (${n})`); }
    await run('UPDATE agenda SET judul=?,tanggal=?,jam=?,jam_selesai=?,tempat=?,tautan=?,deskripsi=?,angkatan=?,kuota=? WHERE id=?', d.judul, d.tanggal, d.jam, d.jam_selesai, d.tempat, d.tautan, d.deskripsi, d.angkatan, d.kuota, x.id);
    await audit(req.user, 'UBAH', 'agenda', d.judul, null, req.ip); res.json({ ok: true });
  });
  r.delete('/agenda/:id', WRITE, async (req, res) => {
    const x = await own(req); await run('DELETE FROM agenda_rsvp WHERE agenda_id=?', x.id); await run('DELETE FROM agenda WHERE id=?', x.id);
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
      if (status === 'hadir' && a.kuota && cur?.status !== 'hadir' && Number((await q1("SELECT COUNT(*) c FROM agenda_rsvp WHERE agenda_id=? AND status='hadir'", a.id)).c) >= a.kuota) throw new HttpError(409, 'Kuota sudah penuh');
      if (cur) await run('UPDATE agenda_rsvp SET status=?, updated_at=? WHERE agenda_id=? AND user_id=?', status, nowStr(), a.id, u.id);
      else await run('INSERT INTO agenda_rsvp(agenda_id,user_id,status,updated_at) VALUES(?,?,?,?)', a.id, u.id, status, nowStr());
      return a.id;
    });
    const c = await q1("SELECT (SELECT COUNT(*) FROM agenda_rsvp WHERE agenda_id=? AND status='hadir') h, (SELECT COUNT(*) FROM agenda_rsvp WHERE agenda_id=? AND status='tidak') t", out, out);
    res.json({ saya: status, hadir: Number(c.h), tidak: Number(c.t) });
  });
  r.delete('/agenda/:id/rsvp', async (req, res) => { await run('DELETE FROM agenda_rsvp WHERE agenda_id=? AND user_id=?', Number(req.params.id), req.user.id); res.json({ ok: true }); });
  r.get('/agenda/:id/peserta', WRITE, async (req, res) => {
    const x = await own(req);
    res.json({ rows: await q('SELECT u.name,u.angkatan,u.member_no,s.status FROM agenda_rsvp s JOIN users u ON u.id=s.user_id WHERE s.agenda_id=? ORDER BY s.status, u.name', x.id) });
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
