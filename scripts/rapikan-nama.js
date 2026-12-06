'use strict';
/* Rapikan huruf kapital nama lengkap (users.name, master_alumni.name). Dry-run bawaan; tambah --apply untuk menulis.
   Aturan: kata huruf kecil -> Kapital (kecuali bin/binti/bte); kata huruf besar -> Kapital hanya bila SELURUH nama huruf besar (inisial seperti "NA" aman);
   gelar (S.H., S.Kom., M.Pd., dr., Dr., Ir., Drs., H., Hj.) dan angka romawi dipertahankan. */
const { q, run, ready } = require('../server/db'); const apply = process.argv.includes('--apply');
const GELAR = { 'sh': 'S.H.', 'skom': 'S.Kom.', 'ssos': 'S.Sos.', 'spd': 'S.Pd.', 'mpd': 'M.Pd.', 'st': 'S.T.', 'se': 'S.E.', 'strkom': 'S.Tr.Kom.', 'strpel': 'S.Tr.Pel.', 'sap': 'S.A.P.', 'skm': 'S.K.M.', 'ssi': 'S.Si.', 'mm': 'M.M.', 'msi': 'M.Si.', 'mt': 'M.T.', 'mkom': 'M.Kom.', 'dr': 'dr.', 'drs': 'Drs.', 'ir': 'Ir.', 'hj': 'Hj.' };
const PART = new Set(['bin', 'binti', 'bte', 'binte']); const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
function rapikan(nama) {
  const n = String(nama || '').replace(/\s+/g, ' ').trim(); if (!n) return n;
  const inti = n.split(' ').filter((w) => !/\./.test(w) || w === w.toUpperCase()).join(' '); const semuaBesar = inti === inti.toUpperCase() && inti !== inti.toLowerCase();
  return n.split(' ').map((w, i) => {
    const g = GELAR[w.toLowerCase().replace(/[.,]/g, '')]; if (g && (w.includes('.') || i > 0) && w !== cap(w) + '') { if (w.toLowerCase() === w || w.toUpperCase() === w) return g + (w.endsWith(',') ? ',' : ''); }
    if (w === w.toLowerCase() && /[a-z]/.test(w)) return PART.has(w) && i > 0 ? w : w.replace(/(^|[-.])([a-z])/g, (m, a, b) => a + b.toUpperCase());
    if (semuaBesar && w.length > 1) { if (/^[IVX]{2,}$/.test(w)) return w; return w.toLowerCase().replace(/(^|[-.])([a-z])/g, (m, a, b) => a + b.toUpperCase()); }
    return w;
  }).join(' ');
}
module.exports = { rapikan };
if (require.main === module) (async () => {
  await ready(); let ubah = 0;
  for (const tbl of ['users', 'master_alumni']) for (const r of await q(`SELECT id, name FROM ${tbl}`)) {
    const b = rapikan(r.name); if (b === r.name) continue; ubah++; console.log(`${tbl}#${r.id}: "${r.name}" -> "${b}"`);
    if (apply) await run(`UPDATE ${tbl} SET name=? WHERE id=?`, b, r.id);
  }
  console.log(apply ? 'APPLIED' : 'DRY-RUN', { diubah: ubah }); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
