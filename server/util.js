'use strict';
/* Helper umum: galat HTTP, validasi isian, dan pembangun klausa pencarian. */
class HttpError extends Error { constructor(status, msg, extra) { super(msg); this.status = status; this.extra = extra; } }
const bad = (m) => new HttpError(400, m);
const str = (v, max = 500) => (v == null ? '' : String(v).trim().slice(0, max));
const need = (v, label, max = 500) => { const s = str(v, max); if (!s) throw bad(`${label} wajib diisi`); return s; };
const oneOf = (v, list, label) => { const s = str(v, 100); if (!list.includes(s)) throw bad(`${label} tidak valid`); return s; };
const like = (s) => '%' + String(s).replace(/[\\%_]/g, (m) => '\\' + m) + '%';
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next); // Express 5 sudah menangkap galat async; dipakai untuk kejelasan
module.exports = { HttpError, bad, str, need, oneOf, like, wrap };
