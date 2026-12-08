'use strict';
/* Memulihkan nama instansi/bagian pekerjaan setelah salah Merge & Edit, dari salinan database sebelum merge.
   Hanya menyentuh jobs[i].perusahaan dan jobs[i].bagian pada profil yang jumlah pekerjaannya sama dengan cadangan.
   Pakai:  PROD_URL=... BACKUP_URL=... node scripts/pulihkan-instansi.js --tujuan "Nama tujuan merge" [--apply]
   Tanpa --apply hanya menampilkan rencana (tidak mengubah apa pun). Logo dan pengelompokan sektor tidak dipulihkan di sini. */
const norm = (x) => String(x || '').replace(/\s+/g, ' ').trim();
function plan(prod, bak, tujuan) {
  const B = new Map(bak.map((r) => [r.user_id, r.data])), out = [];
  for (const r of prod) {
    let p, b; try { p = JSON.parse(r.data || '{}'); b = JSON.parse(B.get(r.user_id) || '{}'); } catch (_) { continue; }
    const pj = p.jobs || [], bj = b.jobs || []; if (!pj.length || pj.length !== bj.length) continue; let ch = 0;
    pj.forEach((j, i) => { if (norm(j.perusahaan).toLowerCase() !== norm(tujuan).toLowerCase()) return; if (norm(bj[i].perusahaan) === norm(j.perusahaan) && norm(bj[i].bagian) === norm(j.bagian)) return; out.push({ user_id: r.user_id, i, dari: `${j.perusahaan} / ${j.bagian || ''}`, ke: `${bj[i].perusahaan} / ${bj[i].bagian || ''}` }); j.perusahaan = bj[i].perusahaan; j.bagian = bj[i].bagian; ch++; });
    if (ch) out[out.length - 1].data = JSON.stringify(p);
  }
  return out;
}
module.exports = { plan };
if (require.main === module) (async () => {
  const a = process.argv, tujuan = a[a.indexOf('--tujuan') + 1], apply = a.includes('--apply');
  if (!process.env.PROD_URL || !process.env.BACKUP_URL || a.indexOf('--tujuan') < 0 || !tujuan) { console.error('Wajib: PROD_URL, BACKUP_URL, --tujuan "nama"'); process.exit(1); }
  const pg = require('pg'), mk = (u) => new pg.Pool({ connectionString: u, max: 2, ssl: /sslmode=disable|localhost|127\.0\.0\.1/.test(u) ? false : { rejectUnauthorized: false } });
  const P = mk(process.env.PROD_URL), K = mk(process.env.BACKUP_URL);
  const rows = async (c) => (await c.query('SELECT user_id, data FROM user_profiles')).rows;
  const r = plan(await rows(P), await rows(K), tujuan);
  r.forEach((x) => console.log(`profil #${x.user_id} pekerjaan ${x.i + 1}: ${x.dari}  ->  ${x.ke}`));
  const users = [...new Map(r.filter((x) => x.data).map((x) => [x.user_id, x.data])).entries()];
  console.log(`${r.length} entri di ${users.length} profil ${apply ? 'dipulihkan' : '(rencana, belum diubah; tambahkan --apply)'}`);
  if (apply) for (const [id, data] of users) await P.query('UPDATE user_profiles SET data=$1, updated_at=$2 WHERE user_id=$3', [data, new Date().toISOString().slice(0, 19).replace('T', ' '), id]);
  await P.end(); await K.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
