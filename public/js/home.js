import { state, api, esc, icon, avatar, angLabel } from './core.js';

const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

export default async function (el) {
  const [bd, dir] = await Promise.all([api('/ulang-tahun'), api('/alumni?limit=1')]);
  const p = state.progress || { pct: 0, complete: false }; const first = state.user.name.split(' ')[0];
  const mon = BULAN[+bd.bulan - 1];
  const bcard = (r) => `<a class="bd" href="#/alumni/${esc(r.key)}">${avatar(r.photo, r.name, 'sm')}<span><b>${esc(r.panggilan || r.name)}</b><small>${esc(r.name)} · ${esc(angLabel(r.angkatan))}</small></span><span class="bd-d${r.hari_ini ? ' today' : ''}">${esc(r.tanggal)} ${esc(mon.slice(0, 3))}</span></a>`;
  el.innerHTML = `<div class="pagehead"><div><h2>Selamat Datang, ${esc(first)}!</h2><p>${esc(state.settings.org_full || '')} · ${esc(state.user.member_no || '')}</p></div></div>
    ${p.complete ? '' : `<div class="card hm-prog"><div><b>Lengkapi profil Anda</b><div class="small muted">Profil Anda ${p.pct}% lengkap. Profil yang lengkap membantu teman seangkatan menemukan Anda.</div><div class="pf-bar" style="margin-top:8px"><i style="width:${p.pct}%"></i></div></div><a class="btn" href="#/profile">${icon('edit')} Lengkapi sekarang</a></div>`}
    <div class="grid g3" style="margin-bottom:16px">
      <div class="card stat"><div class="small muted">Alumni terdaftar</div><div class="statv">${esc(dir.all)}</div></div>
      <div class="card stat"><div class="small muted">Angkatan</div><div class="statv">${esc(dir.angkatan.length)}</div></div>
      <div class="card stat"><div class="small muted">Pengurus aktif</div><div class="statv">${esc(dir.pengurus)}</div></div></div>
    <div id="peta" style="margin-bottom:24px"></div>
    <div class="grid g2">
      <section class="card"><h3>${icon('calendar')} Ulang tahun hari ini</h3>${bd.hari_ini.length ? `<div class="bds">${bd.hari_ini.map(bcard).join('')}</div>` : '<p class="muted small" style="margin:0">Tidak ada yang berulang tahun hari ini.</p>'}</section>
      <section class="card"><h3>${icon('calendar')} Ulang tahun bulan ${esc(mon)}</h3>${bd.rows.length ? `<div class="bds">${bd.rows.slice(0, 12).map(bcard).join('')}</div>${bd.rows.length > 12 ? `<p class="small muted" style="margin:10px 0 0">dan ${bd.rows.length - 12} lainnya</p>` : ''}` : '<p class="muted small" style="margin:0">Belum ada tanggal lahir yang tercatat untuk bulan ini.</p>'}</section></div>
    <div id="rk" style="margin-top:24px"></div>`;
  ringkasan(el.querySelector('#rk')); import('./peta.js').then((m) => m.default(el.querySelector('#peta'))).catch(() => {});
}

/* Ringkasan statistik alumni (dulu tab di Direktori) */
async function ringkasan(box) {
  let a = ''; const load = async () => {
    const d = await api('/alumni-ringkasan' + (a ? `?angkatan=${a}` : ''));
    box.innerHTML = `<div class="toolbar" style="margin-bottom:12px"><div><h3 style="margin:0">Ringkasan Alumni</h3><div class="muted small">${d.total} alumni${a ? ` · ${esc(angLabel(+a))}` : ''}</div></div><div class="sp"></div><div><label class="f">Angkatan</label><select class="in" id="ra"><option value="">Semua</option>${d.angkatan.map((x) => `<option value="${x}" ${String(x) === a ? 'selected' : ''}>${esc(angLabel(x))}</option>`).join('')}</select></div></div>
      <div class="grid g3">${d.sections.map((s) => { const max = Math.max(1, ...s.items.map((i) => i.n)); return `<section class="card"><h3>${esc(s.title)}</h3>${s.items.length ? s.items.slice(0, 8).map((i) => `<div class="bar"><div class="bar-l"><span>${esc(i.label)}</span><b>${i.n}</b></div><div class="bar-t"><i style="width:${Math.round((i.n / max) * 100)}%"></i></div></div>`).join('') + (s.items.length > 8 ? `<div class="small muted">+${s.items.length - 8} lainnya</div>` : '') : '<p class="muted small" style="margin:0">Belum ada data.</p>'}</section>`; }).join('')}</div>`;
    box.querySelector('#ra').onchange = (e) => { a = e.target.value; load(); };
  };
  await load();
}
