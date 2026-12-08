'use strict';
/* Rapikan huruf kapital nama lengkap (users.name, master_alumni.name). Dry-run bawaan; tambah --apply untuk menulis.
   Aturan: kata huruf kecil -> Kapital (kecuali bin/binti/bte); kata huruf besar -> Kapital hanya bila SELURUH nama huruf besar (inisial seperti "NA" aman);
   gelar (S.H., S.Kom., M.Pd., dr., Dr., Ir., Drs., H., Hj.) dan angka romawi dipertahankan. */
const { q, run, ready } = require('../server/db'); const apply = process.argv.includes('--apply');
const { rapikan } = require('../server/nama');
if (require.main === module) (async () => {
  await ready(); let ubah = 0;
  for (const tbl of ['users', 'master_alumni']) for (const r of await q(`SELECT id, name FROM ${tbl}`)) {
    const b = rapikan(r.name); if (b === r.name) continue; ubah++; console.log(`${tbl}#${r.id}: "${r.name}" -> "${b}"`);
    if (apply) await run(`UPDATE ${tbl} SET name=? WHERE id=?`, b, r.id);
  }
  console.log(apply ? 'APPLIED' : 'DRY-RUN', { diubah: ubah }); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
