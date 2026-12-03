import { api, esc, angLabel } from './core.js';

const mono = (n) => { const m = n.match(/\(([^)]{2,12})\)\s*$/); if (m) return m[1]; return n.split(/\s+/).filter((w) => /^[A-Z]/.test(w) && !/^(Dan|Of)$/.test(w)).map((w) => w[0]).join('').slice(0, 4) || n.slice(0, 2).toUpperCase(); };
const slug = (n) => n.toLowerCase().replace(/\([^)]*\)/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const PIN = 'M0 0C-3.2-4.6-5.2-7-5.2-9.6a5.2 5.2 0 0 1 10.4 0C5.2-7 3.2-4.6 0 0Z';

/* Peta persebaran alumni (domisili terkini) dan kampus pendidikan lanjut; filter angkatan di atas */
export default async function (box) {
  const geo = await fetch('/data/indonesia.json').then((r) => r.json());
  let a = ''; const load = async () => {
    const d = await api('/peta' + (a ? `?angkatan=${a}` : ''));
    const px = (p) => [(p.lng - geo.x0) * geo.s, (geo.y0 - p.lat) * geo.s];
    const pins = d.titik.map((p) => { const [x, y] = px(p); return `<g class="pin" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})" data-t="${esc(p.nama)}" data-n="${p.n}"><path d="${PIN}" fill="#d92d20" stroke="#fff" stroke-width=".8"/><circle cy="-9.6" r="1.9" fill="#fff"/></g>`; }).join('');
    const maxN = Math.max(1, ...d.kampus.map((k) => k.n));
    box.innerHTML = `<div class="toolbar" style="margin-bottom:12px"><div><h3 style="margin:0">Persebaran Alumni</h3><div class="muted small">${d.total} alumni · domisili terkini${a ? ` · ${esc(angLabel(+a))}` : ''}</div></div><div class="sp"></div><div><label class="f">Angkatan</label><select class="in" id="pa"><option value="">Semua</option>${d.angkatan.map((g) => `<option value="${g}" ${String(g) === a ? 'selected' : ''}>${esc(angLabel(g))} (${d.counts[g]})</option>`).join('')}</select></div></div>
      <section class="card" style="padding:12px"><div class="peta"><svg viewBox="0 0 ${geo.w} ${geo.h}" role="img" aria-label="Peta persebaran alumni">${geo.prov.map((p) => `<path d="${p.d}" class="pv"/>`).join('')}${pins}</svg><div class="peta-tip" hidden></div></div>${d.titik.length ? '' : '<p class="muted small" style="margin:8px 0 0">Belum ada alumni dengan domisili terisi.</p>'}</section>
      <h3 style="margin:22px 0 10px">Kampus dan Sekolah Dinas (Pendidikan Lanjut)</h3>
      ${d.kampus.length ? `<div class="kgrid">${d.kampus.map((k) => `<div class="kc"><span class="kl"><span>${esc(mono(k.nama))}</span><img src="/logos/${slug(k.nama)}.png" alt=""></span><span class="kn">${esc(k.nama)}</span><b title="${k.n} alumni">${k.n}</b></div>`).join('')}</div>` : '<p class="muted small">Belum ada data pendidikan lanjut.</p>'}`;
    box.querySelector('#pa').onchange = (e) => { a = e.target.value; load(); };
    box.querySelectorAll('.kl img').forEach((i) => { const ok = () => i.naturalWidth && i.classList.add('ok'); i.complete ? ok() : i.addEventListener('load', ok); });
    const wrap = box.querySelector('.peta'), tip = box.querySelector('.peta-tip');
    wrap.onmousemove = (e) => { const g = e.target.closest('.pin'); if (!g) { tip.hidden = true; return; } const r = wrap.getBoundingClientRect(); tip.innerHTML = `<b>${esc(g.dataset.t)}</b><br>${g.dataset.n} alumni`; tip.hidden = false; tip.style.left = e.clientX - r.left + 12 + 'px'; tip.style.top = e.clientY - r.top - 8 + 'px'; };
    wrap.onmouseleave = () => { tip.hidden = true; };
  };
  await load();
}
