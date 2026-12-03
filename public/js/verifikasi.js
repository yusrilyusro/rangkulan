import { state, api, esc, toast, confirmBox, empty, fmtDT, angLabel } from './core.js';

export default async function (el) {
  const draw = async () => {
    const d = await api('/verifikasi');
    el.innerHTML = `<div class="pagehead"><div><h2>Verifikasi Pendaftaran</h2><p>Anda memverifikasi pendaftar <b>${esc(angLabel(d.angkatan ?? state.user.verif_angkatan))}</b>.</p></div></div>
    ${d.rows.length ? `<div class="card"><table class="t"><thead><tr><th>Nama</th><th>Email</th><th>Angkatan</th><th>Mendaftar</th><th></th></tr></thead><tbody>${d.rows.map((r) => `<tr><td><b>${esc(r.name)}</b></td><td>${esc(r.email || '–')}</td><td>${esc(angLabel(r.angkatan))}</td><td>${esc(fmtDT(r.created_at))}</td><td class="acts"><button class="btn sm" data-ok="${r.id}">Setujui</button><button class="btn ghost sm" data-no="${r.id}">Tolak</button></td></tr>`).join('')}</tbody></table></div>` : empty('Tidak ada pendaftar menunggu', 'Pendaftar baru dari angkatan Anda akan muncul di sini.')}`;
    el.onclick = async (e) => {
      const ok = e.target.closest('[data-ok]'), no = e.target.closest('[data-no]'); if (!ok && !no) return;
      const id = (ok || no).dataset.ok || (ok || no).dataset.no; const r = d.rows.find((x) => String(x.id) === id);
      if (no && !(await confirmBox({ title: 'Tolak pendaftaran', message: `Tolak pendaftaran ${r.name}?`, confirmText: 'Tolak', danger: true }))) return;
      try { await api(`/users/${id}/${ok ? 'approve' : 'reject'}`, { method: 'POST' }); toast(`${r.name} ${ok ? 'disetujui' : 'ditolak'}`); draw(); } catch (er) { toast(er.message, 'warn'); }
    };
  };
  await draw();
}
