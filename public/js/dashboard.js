import { state, api, esc } from './core.js';

export default async function (el) {
  const dir = await api('/alumni?limit=1');
  el.innerHTML = `<div class="grid g3" style="margin-bottom:16px">
      <div class="card stat"><div class="small muted">Alumni keseluruhan</div><div class="statv">${esc(state.settings.alumni_total || '-')}</div></div>
      <div class="card stat"><div class="small muted">Alumni terdaftar</div><div class="statv">${esc(dir.all)}</div></div>
      <div class="card stat"><div class="small muted">Jumlah angkatan</div><div class="statv">${esc(dir.angkatan.length)}</div></div></div>
    <div id="peta" style="margin-bottom:28px"></div><div id="kp" style="margin-bottom:28px"></div><div id="pk" style="margin-bottom:28px"></div><div id="rk"></div>`;
  import('./peta.js?v=5').then((m) => m.default(el.querySelector('#peta'))).catch(() => {});
  import('./home-sec.js').then((m) => { m.kampus(el.querySelector('#kp')); m.pekerjaan(el.querySelector('#pk')); m.ringkasan(el.querySelector('#rk')); }).catch(() => {});
}
