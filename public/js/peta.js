import { api, esc, angLabel } from './core.js';

const PIN = 'M0 0C-3.2-4.6-5.2-7-5.2-9.6a5.2 5.2 0 0 1 10.4 0C5.2-7 3.2-4.6 0 0Z';

/* Peta persebaran alumni (domisili terkini) dan kampus pendidikan lanjut; filter angkatan di atas */
export default async function (box) {
  const geo = await fetch('/data/indonesia.json').then((r) => r.json());
  let a = '', showPin = true; const load = async () => {
    const d = await api('/peta' + (a ? `?angkatan=${a}` : ''));
    const px = (p) => [(p.lng - geo.x0) * geo.s, (geo.y0 - p.lat) * geo.s];
    const pins = d.titik.map((p) => { const [x, y] = px(p); return `<g class="pin" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})" data-t="${esc(p.nama)}" data-n="${p.n}" data-k="${esc(p.kode)}"><g class="pi"><path d="${PIN}" fill="#d92d20" stroke="#fff" stroke-width=".8"/><circle cy="-9.6" r="1.9" fill="#fff"/></g></g>`; }).join('');
    const pc = {}; d.titik.forEach((p) => { const k = String(p.kode).slice(0, 2); pc[k] = (pc[k] || 0) + p.n; }); const pm = Math.max(1, ...Object.values(pc));
    const pf = (p) => { const n = pc[p.kode] || 0; return n ? `fill:#1f4e8c;fill-opacity:${(0.22 + 0.78 * Math.sqrt(n / pm)).toFixed(2)}` : 'fill:#e3e7ee'; };
    box.innerHTML = `<div class="toolbar" style="margin-bottom:12px"><div><h3 style="margin:0">Persebaran Alumni</h3><div class="muted small">${d.total} alumni · domisili terkini${a ? ` · ${esc(angLabel(+a))}` : ''}</div></div><div class="sp"></div><div><label class="f">Angkatan</label><select class="in" id="pa"><option value="">Semua</option>${d.angkatan.map((g) => `<option value="${g}" ${String(g) === a ? 'selected' : ''}>${esc(angLabel(g))} (${d.counts[g]})</option>`).join('')}</select></div></div>
      <section class="card" style="padding:12px"><div class="peta"><div class="zm"><button data-z="1" title="Perbesar" aria-label="Perbesar">+</button><button data-z="-1" title="Perkecil" aria-label="Perkecil">−</button><button data-z="0" title="Atur ulang" aria-label="Atur ulang">⟲</button><button data-p="1" class="pt" title="Tampilkan/sembunyikan pin" aria-label="Pin" aria-pressed="true">📍</button></div><svg viewBox="0 0 ${geo.w} ${geo.h}" role="img" aria-label="Peta persebaran alumni">${geo.prov.map((p) => `<path d="${p.d}" class="pv" data-pn="${esc(p.nama)}" data-pc="${pc[p.kode] || 0}" style="${pf(p)}"></path>`).join('')}${pins}</svg><div class="peta-tip" hidden></div></div>${d.titik.length ? '' : '<p class="muted small" style="margin:8px 0 0">Belum ada alumni dengan domisili terisi.</p>'}<div class="rk-g">${['Provinsi', 'Kota / Kabupaten'].map((t, i) => `<div class="rk" data-k="${i}"><div class="rk-h"><b>${t}</b><span class="rk-n"><button class="rk-b2" data-d="-1" aria-label="Sebelumnya">‹</button><span class="rk-p"></span><button class="rk-b2" data-d="1" aria-label="Berikutnya">›</button></span></div><div class="rk-b"></div></div>`).join('')}</div></section>`;
    const prov = Object.entries(d.titik.reduce((m, p) => (p.provinsi && (m[p.provinsi] = (m[p.provinsi] || 0) + p.n), m), {})).map(([nama, n]) => ({ nama, n })).sort((x, y) => y.n - x.n || x.nama.localeCompare(y.nama, 'id'));
    const kota = d.titik.map((p) => ({ nama: p.nama, n: p.n, kode: p.kode })).sort((x, y) => y.n - x.n || x.nama.localeCompare(y.nama, 'id'));
    const rank = (el, list, href) => { let pg = 0; const pages = Math.max(1, Math.ceil(list.length / 5)); const draw = () => { el.querySelector('.rk-b').innerHTML = list.slice(pg * 5, pg * 5 + 5).map((r) => `<a class="rk-r" href="${href(r)}"><span>${esc(r.nama)}</span><b>${r.n}</b></a>`).join('') || '<p class="muted small" style="margin:6px 0">Belum ada data.</p>'; el.querySelector('.rk-p').textContent = `${pg + 1}/${pages}`; el.querySelector('[data-d="-1"]').disabled = pg <= 0; el.querySelector('[data-d="1"]').disabled = pg >= pages - 1; }; el.onclick = (e) => { const b = e.target.closest('[data-d]'); if (b && !b.disabled) { pg += +b.dataset.d; draw(); } }; draw(); };
    const rks = box.querySelectorAll('.rk'); rank(rks[0], prov, (r) => '#/alumni/prov=' + encodeURIComponent(r.nama)); rank(rks[1], kota, (r) => '#/alumni/kab=' + encodeURIComponent(r.kode));
    box.querySelector('#pa').onchange = (e) => { a = e.target.value; load(); box.dispatchEvent(new CustomEvent('angkatan', { detail: a, bubbles: true })); };
    const wrap = box.querySelector('.peta'), tip = box.querySelector('.peta-tip');
    wrap.onmousemove = (e) => { const g = e.target.closest(showPin ? '.pin' : '.pv'); if (!g) { tip.hidden = true; return; } const r = wrap.getBoundingClientRect(); tip.innerHTML = showPin ? `<b>${esc(g.dataset.t)}</b><br>${g.dataset.n} alumni` : `<b>${esc(g.dataset.pn)}</b><br>${g.dataset.pc} alumni`; tip.hidden = false; tip.style.left = e.clientX - r.left + 12 + 'px'; tip.style.top = e.clientY - r.top - 8 + 'px'; };
    const svg = wrap.querySelector('svg'); let z = 1, cx = geo.w / 2, cy = geo.h / 2, moved = false, drag = null;
    const view = () => { const w = geo.w / z, h = geo.h / z; cx = Math.min(geo.w - w / 2, Math.max(w / 2, cx)); cy = Math.min(geo.h - h / 2, Math.max(h / 2, cy)); svg.setAttribute('viewBox', `${(cx - w / 2).toFixed(1)} ${(cy - h / 2).toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)}`); svg.style.setProperty('--k', (1 / Math.pow(z, 0.85)).toFixed(3)); wrap.classList.toggle('zoomed', z > 1); };
    const at = (e) => { const r = svg.getBoundingClientRect(), w = geo.w / z, h = geo.h / z; return [cx - w / 2 + ((e.clientX - r.left) / r.width) * w, cy - h / 2 + ((e.clientY - r.top) / r.height) * h]; };
    const zoom = (d, a) => { const o = z; z = d === 0 ? 1 : Math.min(60, Math.max(1, z * (d > 0 ? 1.7 : 1 / 1.7))); if (z === 1) { cx = geo.w / 2; cy = geo.h / 2; } else if (a) { cx = a[0] - (a[0] - cx) * (o / z); cy = a[1] - (a[1] - cy) * (o / z); } view(); };
    const pt = wrap.querySelector('.pt'), sync = () => { wrap.classList.toggle('nopin', !showPin); pt.setAttribute('aria-pressed', showPin); pt.classList.toggle('off', !showPin); }; sync();
    wrap.querySelector('.zm').onclick = (e) => { if (e.target.closest('[data-p]')) { showPin = !showPin; sync(); tip.hidden = true; return; } const b = e.target.closest('[data-z]'); if (b) zoom(+b.dataset.z); };
    wrap.addEventListener('wheel', (e) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoom(e.deltaY < 0 ? 1 : -1, at(e)); }, { passive: false });
    svg.addEventListener('pointerdown', (e) => { if (z > 1) { drag = { x: e.clientX, y: e.clientY }; moved = false; } });
    window.addEventListener('pointermove', (e) => { if (!drag) return; const r = svg.getBoundingClientRect(), dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.abs(dx) + Math.abs(dy) > 4) moved = true; if (!moved) return; cx -= dx * (geo.w / z / r.width); cy -= dy * (geo.h / z / r.height); drag = { x: e.clientX, y: e.clientY }; view(); });
    window.addEventListener('pointerup', () => { drag = null; });
    wrap.ondblclick = (e) => { if (e.target.closest('.zm')) return; zoom(1, at(e)); };
    wrap.onclick = (e) => { const g = e.target.closest('.pin'); if (!moved) { if (g) location.hash = '#/alumni/kab=' + encodeURIComponent(g.dataset.k); else { const v = e.target.closest('.pv'); if (v && +v.dataset.pc) location.hash = '#/alumni/prov=' + encodeURIComponent(v.dataset.pn); } } moved = false; };
    wrap.onmouseleave = () => { tip.hidden = true; };
  };
  await load();
}
