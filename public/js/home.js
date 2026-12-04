import { state, api, esc, icon, avatar, angLabel } from './core.js';

export default async function (el) {
  const dir = await api('/alumni?limit=1');
  const p = state.progress || { pct: 0, complete: false };
  el.innerHTML = `<div class="pagehead"><div><h2>Selamat Datang, ${esc(state.user.name)}!</h2><p>Saling asah, asih, dan asuh dalam satu rangkulan</p></div></div>
    ${p.complete ? '' : `<div class="card hm-prog"><div><b>Lengkapi profil Anda</b><div class="small muted">Profil Anda ${p.pct}% lengkap. Profil yang lengkap membantu teman seangkatan menemukan Anda.</div><div class="pf-bar" style="margin-top:8px"><i style="width:${p.pct}%"></i></div></div><a class="btn" href="#/profile">${icon('edit')} Lengkapi sekarang</a></div>`}
    <div class="grid g3" style="margin-bottom:16px">
      <div class="card stat"><div class="small muted">Alumni keseluruhan</div><div class="statv">${esc(state.settings.alumni_total || '-')}</div></div>
      <div class="card stat"><div class="small muted">Alumni terdaftar</div><div class="statv">${esc(dir.all)}</div></div>
      <div class="card stat"><div class="small muted">Jumlah angkatan</div><div class="statv">${esc(dir.angkatan.length)}</div></div></div>
    <div id="peta" style="margin-bottom:28px"></div><div id="kp" style="margin-bottom:28px"></div><div id="pk" style="margin-bottom:28px"></div><div id="rk"></div>`;
  import('./peta.js').then((m) => m.default(el.querySelector('#peta'))).catch(() => {});
  import('./home-sec.js').then((m) => { m.kampus(el.querySelector('#kp')); m.pekerjaan(el.querySelector('#pk')); m.ringkasan(el.querySelector('#rk')); }).catch(() => {});
}
