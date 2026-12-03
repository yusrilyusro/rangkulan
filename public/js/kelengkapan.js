import { api, esc, icon, badge, listPage, empty, qs, angLabel } from './core.js';

export default async function (el, { embedded = false } = {}) {
  const d0 = await api('/profile-progress'); const s = d0.summary; const avg = d0.rows.length ? Math.round(d0.rows.reduce((a, r) => a + r.pct, 0) / d0.rows.length) : 0;
  const pct = (n) => (s.total ? Math.round((n / s.total) * 100) : 0);
  el.innerHTML = `${embedded ? '' : '<div class="pagehead"><div><h2>Kelengkapan Profil</h2><p>Pantau siapa yang sudah dan belum melengkapi profil.</p></div></div>'}
    <div class="grid g4" style="margin-bottom:16px"><div class="card stat"><div class="small muted">Total anggota</div><div class="statv">${s.total}</div><div class="small muted">rata-rata kelengkapan ${avg}%</div></div>
      <div class="card stat"><div class="small muted">Lengkap</div><div class="statv">${s.lengkap}</div><div class="small muted">${pct(s.lengkap)}%</div></div>
      <div class="card stat"><div class="small muted">Belum lengkap</div><div class="statv">${s.belum_lengkap}</div></div>
      <div class="card stat"><div class="small muted">Belum mulai</div><div class="statv">${s.belum_mulai}</div></div></div>
    <div class="toolbar"><div><label class="f">Angkatan</label><select class="in" id="ak"><option value="">Semua</option></select></div><div><label class="f">Status</label><select class="in" id="st"><option value="">Semua</option>${['Lengkap', 'Belum lengkap', 'Belum mulai'].map((x) => `<option>${x}</option>`).join('')}</select></div><div class="sp"></div>
      <div class="menu-wrap"><button class="btn ghost" id="ex">${icon('download')} Ekspor</button><div class="menu" id="exm"></div></div></div>
    <div class="card flush"><div class="table-wrap" id="tb"></div></div>`;
  const all = d0.rows; const years = [...new Set(all.map((r) => r.angkatan).filter(Boolean))].sort((a, b) => a - b);
  el.querySelector('#ak').insertAdjacentHTML('beforeend', years.map((y) => `<option value="${y}">${esc(angLabel(y))}</option>`).join(''));
  const draw = () => {
    const a = el.querySelector('#ak').value, st = el.querySelector('#st').value; const rows = all.filter((r) => (!a || String(r.angkatan) === a) && (!st || r.status === st));
    el.querySelector('#tb').innerHTML = rows.length ? `<table class="t"><thead><tr><th>Nama</th><th>Angkatan</th><th>Status</th><th>Kelengkapan</th><th>Yang belum diisi</th><th></th></tr></thead><tbody>${rows.map((r) => `<tr><td><b>${esc(r.name)}</b><div class="small muted">${esc(r.member_no)}</div></td><td>${esc(angLabel(r.angkatan))}</td><td>${badge(r.status)}</td>
      <td style="min-width:120px"><div class="pf-bar"><i style="width:${r.pct}%"></i></div><div class="small muted">${r.pct}%</div></td><td class="small">${esc(r.missing.slice(0, 3).join(', '))}${r.missing.length > 3 ? ` <span class="muted">+${r.missing.length - 3}</span>` : ''}</td>
      <td><a class="btn ghost sm" href="#/alumni/${esc(r.member_no || "ID" + r.id)}">Lihat</a></td></tr>`).join('')}</tbody></table>` : empty('Tidak ada data', 'Ubah filter untuk melihat anggota lain.');
    el.querySelector('#exm').innerHTML = [['xlsx', 'Excel (.xlsx)'], ['pdf', 'PDF (.pdf)'], ['csv', 'CSV (.csv)']].map(([f, l]) => `<a href="/api/profile-progress/export?${qs({ angkatan: a, format: f })}" download>${icon('file')} ${l}</a>`).join('');
  };
  el.querySelectorAll('#ak,#st').forEach((x) => x.addEventListener('change', draw)); el.querySelector('#ex').onclick = (e) => { e.stopPropagation(); el.querySelector('#exm').classList.toggle('open'); };
  document.addEventListener('click', () => el.querySelector('#exm')?.classList.remove('open'), { once: false }); draw();
}
