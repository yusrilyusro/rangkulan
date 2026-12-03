import { state, api, esc, icon, avatar, angLabel } from './core.js';

export default async function (el) {
  const dir = await api('/alumni?limit=1');
  const p = state.progress || { pct: 0, complete: false }; const first = state.user.name.split(' ')[0];
  el.innerHTML = `<div class="pagehead"><div><h2>Selamat Datang, ${esc(first)}!</h2><p>${esc(state.settings.org_full || '')} · ${esc(state.user.member_no || '')}</p></div></div>
    ${p.complete ? '' : `<div class="card hm-prog"><div><b>Lengkapi profil Anda</b><div class="small muted">Profil Anda ${p.pct}% lengkap. Profil yang lengkap membantu teman seangkatan menemukan Anda.</div><div class="pf-bar" style="margin-top:8px"><i style="width:${p.pct}%"></i></div></div><a class="btn" href="#/profile">${icon('edit')} Lengkapi sekarang</a></div>`}
    <div class="grid g3" style="margin-bottom:16px">
      <div class="card stat"><div class="small muted">Alumni keseluruhan</div><div class="statv">${esc(state.settings.alumni_total || '-')}</div></div>
      <div class="card stat"><div class="small muted">Alumni terdaftar</div><div class="statv">${esc(dir.all)}</div></div>
      <div class="card stat"><div class="small muted">Jumlah angkatan</div><div class="statv">${esc(dir.angkatan.length)}</div></div></div>
    <div id="peta" style="margin-bottom:24px"></div>
    <div id="rk" style="margin-top:24px"></div>`;
  ringkasan(el.querySelector('#rk')); import('./peta.js').then((m) => m.default(el.querySelector('#peta'))).catch(() => {});
}

/* Ringkasan statistik alumni: mengikuti filter Angkatan pada peta (event 'angkatan') */
function ringkasan(box) {
  const load = async (a) => {
    const d = await api('/alumni-ringkasan' + (a ? `?angkatan=${a}` : ''));
    box.innerHTML = `<div style="margin-bottom:12px"><h3 style="margin:0">Ringkasan Alumni</h3><div class="muted small">${d.total} alumni${a ? ` · ${esc(angLabel(+a))}` : ''}</div></div>
      <div class="grid g3">${d.sections.map((s) => { const max = Math.max(1, ...s.items.map((i) => i.n)); return `<section class="card"><h3>${esc(s.title)}</h3>${s.items.length ? s.items.slice(0, 8).map((i) => `<div class="bar"><div class="bar-l"><span>${esc(i.label)}</span><b>${i.n}</b></div><div class="bar-t"><i style="width:${Math.round((i.n / max) * 100)}%"></i></div></div>`).join('') + (s.items.length > 8 ? `<div class="small muted">+${s.items.length - 8} lainnya</div>` : '') : '<p class="muted small" style="margin:0">Belum ada data.</p>'}</section>`; }).join('')}</div>`;
  };
  load('');
  box.parentElement.addEventListener('angkatan', (e) => load(e.detail), { once: false });
}
