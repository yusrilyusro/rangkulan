import { state, api, esc } from './core.js';

export default async function (el) {
  el.innerHTML = `<div class="dstat" id="dst" style="margin-bottom:16px"></div>
    <div id="peta" style="margin-bottom:28px"></div><div id="kp" style="margin-bottom:28px"></div><div id="pk" style="margin-bottom:28px"></div><div id="rk"></div>`;
  const stat = async (a) => { const d = await api('/dashboard-stat' + (a ? `?angkatan=${a}` : '')); const pc = d.total > 0 ? Math.min(100, (d.terpetakan / d.total) * 100).toFixed(1).replace('.', ',') + '%' : '-';
    el.querySelector('#dst').innerHTML = [['Alumni keseluruhan', d.total ?? '-'], ['Alumni terpetakan', d.terpetakan], ['Progres pemetaan', pc], ['Jumlah angkatan', d.angkatan]].map(([l, v]) => `<div class="card stat"><div class="small muted">${l}</div><div class="statv">${esc(v)}</div></div>`).join(''); };
  stat(''); el.addEventListener('angkatan', (e) => stat(e.detail));
  import('./peta.js?v=8').then((m) => m.default(el.querySelector('#peta'))).catch(() => {});
  import('./home-sec.js').then((m) => { m.kampus(el.querySelector('#kp')); m.pekerjaan(el.querySelector('#pk')); m.ringkasan(el.querySelector('#rk')); }).catch(() => {});
}
