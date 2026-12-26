'use strict';
/* Journey keanggotaan (tab Kelengkapan): total alumni → di database → punya akun → pernah login → profil 100%, per angkatan. */
const express = require('express');
const { q, q1, audit, getSettings, setSetting } = require('./db');
const { HttpError } = require('./util');
const { progressRows } = require('./profile');
const REF = require('./ref');

const KEY = 'alumni_total_angkatan';
async function totals() { try { const t = JSON.parse((await q1('SELECT value FROM settings WHERE key=?', KEY))?.value || '{}'); return t && typeof t === 'object' ? t : {}; } catch (_) { return {}; } }
const cnt = (rows) => { const m = new Map(); for (const r of rows) m.set(Number(r.a) || 0, Number(r.n)); return m; };

module.exports = function journeyRouter({ ADMIN, STAFF }) {
  const r = express.Router();
  r.get('/kelengkapan-journey', STAFF, async (req, res) => {
    const N = REF.ANGKATAN.length, tot = await totals(), s = await getSettings();
    const login = "COALESCE(u.last_login,(SELECT MAX(a.created_at) FROM audit_logs a WHERE a.action='LOGIN' AND a.username=u.username)) IS NOT NULL";
    const akun = cnt(await q("SELECT u.angkatan a, COUNT(*) n FROM users u WHERE u.username<>'admin' AND u.approval='Disetujui' GROUP BY u.angkatan"));
    const lg = cnt(await q(`SELECT u.angkatan a, COUNT(*) n FROM users u WHERE u.username<>'admin' AND u.approval='Disetujui' AND ${login} GROUP BY u.angkatan`));
    const mst = cnt(await q("SELECT m.angkatan a, COUNT(*) n FROM master_alumni m WHERE m.user_id IS NULL AND NOT EXISTS(SELECT 1 FROM users u WHERE u.username<>'admin' AND COALESCE(m.email,'')<>'' AND lower(u.email)=lower(m.email)) GROUP BY m.angkatan"));
    const lk = new Map(); for (const x of await progressRows()) if (x.status === 'Lengkap') lk.set(Number(x.angkatan) || 0, (lk.get(Number(x.angkatan) || 0) || 0) + 1);
    const per = Array.from({ length: N }, (_, i) => i + 1).map((a) => ({ angkatan: a, total: tot[a] == null ? null : Number(tot[a]), database: (akun.get(a) || 0) + (mst.get(a) || 0), akun: akun.get(a) || 0, login: lg.get(a) || 0, lengkap: lk.get(a) || 0 }));
    const sum = (k) => per.reduce((x, p) => x + (p[k] || 0), 0) + (k === 'database' ? (akun.get(0) || 0) + (mst.get(0) || 0) : k === 'akun' ? akun.get(0) || 0 : k === 'login' ? lg.get(0) || 0 : k === 'lengkap' ? lk.get(0) || 0 : 0);
    const sumTotal = per.reduce((x, p) => x + (p.total || 0), 0), dipakai = Number(String(s.alumni_total || '').replace(/\D/g, '')) || 0;
    const ang = /^\d{1,2}$/.test(req.query.angkatan || '') ? Number(req.query.angkatan) : 0, one = per.find((p) => p.angkatan === ang);
    const tahap = ang ? [one.total, one.database, one.akun, one.login, one.lengkap] : [dipakai || sumTotal || null, sum('database'), sum('akun'), sum('login'), sum('lengkap')];
    res.json({ tahap: ['Total alumni', 'Sudah di database', 'Sudah punya akun', 'Sudah pernah masuk', 'Profil 100% lengkap'].map((label, i) => ({ label, n: tahap[i] })), per, sum_total: sumTotal, total_keseluruhan: dipakai });
  });
  r.get('/kelengkapan-total', ADMIN, async (req, res) => res.json({ totals: await totals() }));
  r.put('/kelengkapan-total', ADMIN, async (req, res) => {
    const N = REF.ANGKATAN.length, src = req.body.totals && typeof req.body.totals === 'object' ? req.body.totals : null; if (!src) throw new HttpError(400, 'Data tidak valid');
    const out = {}; for (let a = 1; a <= N; a++) { const v = String(src[a] ?? '').replace(/\D/g, '').slice(0, 5); if (v !== '') out[a] = Number(v); }
    await setSetting(KEY, JSON.stringify(out)); await audit(req.user, 'UBAH', 'pengaturan', KEY, out, req.ip); res.json({ ok: true, totals: out });
  });
  return r;
};
module.exports.totals = totals;
