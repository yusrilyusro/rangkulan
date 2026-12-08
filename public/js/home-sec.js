import { state, api, esc, modal, qs, angLabel } from './core.js';

const mono = (n) => { const m = n.match(/\(([^)]{2,12})\)\s*$/); if (m) return m[1]; return n.split(/\s+/).filter((w) => /^[A-Z]/.test(w) && !/^(Dan|Of)$/.test(w)).map((w) => w[0]).join('').slice(0, 4) || n.slice(0, 2).toUpperCase(); };
const slug = (n) => n.toLowerCase().replace(/\([^)]*\)/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const svg = (p) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
export const IC = {
  'Teknik dan Teknologi': '<rect x="5" y="5" width="14" height="14" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/>',
  'Sains dan Matematika': '<path d="M9 3h6M10 3v6L4.5 19a1.5 1.5 0 0 0 1.3 2h12.4a1.5 1.5 0 0 0 1.3-2L14 9V3"/><path d="M7.5 15h9"/>',
  Kesehatan: '<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/>',
  'Ekonomi dan Bisnis': '<path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 5-6"/>',
  'Hukum dan Pemerintahan': '<path d="M12 3v18M5 21h14M5 7h14"/><path d="m5 7-3 7a3 3 0 0 0 6 0zM19 7l-3 7a3 3 0 0 0 6 0z"/>',
  'Pertanian dan Lingkungan': '<path d="M12 21v-9"/><path d="M12 12C12 8 9 6 5 6c0 4 2 6 7 6zM12 14c0-3 2-5 7-5 0 4-2 5-7 5z"/>',
  Pendidikan: '<path d="m2 9 10-5 10 5-10 5z"/><path d="M6 11.5V16c0 1.5 3 3 6 3s6-1.5 6-3v-4.5"/>',
  'Sosial dan Humaniora': '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.5 3-6 6.5-6s6.5 2.5 6.5 6"/><circle cx="17" cy="9" r="2.5"/><path d="M17 14c2.5 0 4.5 1.8 4.5 5"/>',
  'Seni dan Desain': '<path d="M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.5-2-.6-1.3.2-2.5 1.7-2.5H18a3 3 0 0 0 3-3C21 7 17 3 12 3z"/><circle cx="8" cy="11" r="1"/><circle cx="12" cy="7.5" r="1"/><circle cx="16" cy="11" r="1"/>',
  'Transportasi dan Logistik': '<path d="M3 17h18M5 17V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v9M5 12h14"/><circle cx="8" cy="17" r="1.5"/><circle cx="16" cy="17" r="1.5"/>',
  Lainnya: '<rect x="4" y="4" width="7" height="7"/><rect x="13" y="4" width="7" height="7"/><rect x="4" y="13" width="7" height="7"/><rect x="13" y="13" width="7" height="7"/>',
};
/* ikon sektor industri (kunci = nama sektor) */
export const ICS = {
  Pemerintahan: '<path d="M3 10 12 4l9 6"/><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"/>',
  'Perbankan dan Jasa Keuangan': '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6"/>',
  'Retail dan FMCG': '<path d="M5 8h14l-1 12H6z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  'Telekomunikasi dan IT': '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  'Energi dan Pertambangan': '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  Kesehatan: IC.Kesehatan, Pendidikan: IC.Pendidikan, 'Transportasi dan Logistik': IC['Transportasi dan Logistik'],
  'Manufaktur dan Industri': '<path d="M3 21V11l6 4v-4l6 4V5h4v16z"/>',
  'Konstruksi dan Properti': '<path d="M4 21V9l8-6 8 6v12z"/><path d="M10 21v-6h4v6"/>',
  'Media dan Kreatif': '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3z"/>',
  'Pertanian, Perkebunan, dan Perikanan': IC['Pertanian dan Lingkungan'],
  'Makanan dan Minuman': '<path d="M6 3v7a2 2 0 0 0 2 2v9M10 3v7a2 2 0 0 1-2 2M8 3v5M17 21V3c-2 1-3.5 3.5-3.5 7 0 2 1 3 3.5 3"/>',
  'Hiburan dan Akomodasi': '<path d="M3 20V8M3 14h18v6M21 14v-2a3 3 0 0 0-3-3h-7v5"/><circle cx="7" cy="11" r="1.5"/>',
  'Industri Hijau dan Keberlanjutan': '<path d="M5 19c0-9 5-14 15-14 0 10-5 15-14 15"/><path d="M5 19c2-5 5-8 9-10"/>', Lainnya: IC.Lainnya,
};
const COIN = ICS['Perbankan dan Jasa Keuangan'], MEGA = '<path d="M3 10v4h4l8 5V5l-8 5z"/><path d="M18 9a4 4 0 0 1 0 6"/>', BALL = '<circle cx="12" cy="12" r="9"/><path d="M12 3v18M3 12h18"/>', PLANE = '<path d="M22 3 2 11l7 3 3 7z"/><path d="m9 14 13-11"/>', SHIELD = '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>', GLOBE = '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>';
/* ikon hobi dan minat (kunci = pilihan di profil) */
const HM = {
  Membaca: '<path d="M12 6c-2-1.5-5-2-8-2v14c3 0 6 .5 8 2 2-1.5 5-2 8-2V4c-3 0-6 .5-8 2zM12 6v14"/>',
  Menulis: '<path d="M4 20l1-4L16 5l3 3L8 19z"/><path d="m14 7 3 3"/>',
  Memasak: '<path d="M4 11h16v6a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3zM2 11h20M9 7c0-1.5 1-1.5 1-3M14 7c0-1.5 1-1.5 1-3"/>',
  Fotografi: '<path d="M4 8h3l2-3h6l2 3h3v12H4z"/><circle cx="12" cy="13" r="3.5"/>',
  Videografi: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 11 5-3v8l-5-3"/>',
  'Desain Grafis': '<path d="M12 3l7 7-7 11-7-11z"/><circle cx="12" cy="11" r="1.5"/>',
  Musik: '<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  Menyanyi: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  Olahraga: BALL, Traveling: PLANE, Berkebun: IC['Pertanian dan Lingkungan'],
  'Menonton Film': '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M3 11h18M7 7l3-4M13 7l3-4"/>',
  'Bermain Game': '<rect x="2" y="7" width="20" height="11" rx="5"/><path d="M7 10v5M4.5 12.5h5M16 12h.01M18.5 14h.01"/>',
  'Berbicara di Depan Umum': MEGA, 'Kegiatan Sosial': IC['Sosial dan Humaniora'],
  'Kerajinan Tangan': '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.5 8 20 19M8.5 16 20 5"/>',
  'Teknologi Informasi': ICS['Telekomunikasi dan IT'], 'Data dan Analitik': IC['Ekonomi dan Bisnis'], 'Desain dan Kreatif': IC['Seni dan Desain'], 'Komunikasi dan Media': ICS['Media dan Kreatif'],
  Hukum: IC['Hukum dan Pemerintahan'], Kesehatan: IC.Kesehatan, 'Pendidikan dan Pengajaran': IC.Pendidikan, 'Transportasi dan Logistik': IC['Transportasi dan Logistik'], 'Teknik dan Konstruksi': ICS['Konstruksi dan Properti'],
  'Perencanaan dan Tata Kota': '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/>', 'Pertanian dan Perikanan': IC['Pertanian dan Lingkungan'], Lingkungan: IC['Pertanian dan Lingkungan'], 'Energi dan Pertambangan': ICS['Energi dan Pertambangan'],
  'Bisnis dan Kewirausahaan': '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5h6v2M3 13h18"/>', 'Keuangan dan Akuntansi': COIN, 'Pemasaran dan Penjualan': MEGA, 'Pemerintahan dan Kebijakan Publik': ICS.Pemerintahan, 'Hubungan Internasional': GLOBE, Politik: IC['Hukum dan Pemerintahan'],
  'Manajemen Proyek': '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="m8 12 3 3 5-6"/>', 'Kepemimpinan dan Organisasi': IC['Sosial dan Humaniora'], 'Kegiatan Sosial dan Kemasyarakatan': '<path d="M12 21s-8-5-8-11a4.5 4.5 0 0 1 8-2.5A4.5 4.5 0 0 1 20 10c0 6-8 11-8 11z"/>',
  Keagamaan: '<path d="M12 3l2.5 6H21l-5 4 2 7-6-4-6 4 2-7-5-4h6.5z"/>', 'Olahraga dan Kebugaran': BALL, 'Seni dan Budaya': IC['Seni dan Desain'], 'Pariwisata dan Perhotelan': PLANE, 'Pertahanan dan Keamanan': SHIELD, Lainnya: IC.Lainnya,
};
const AGAMA = {
  Islam: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  'Kristen Protestan': '<path d="M12 3v18M7 8h10"/>',
  Katolik: '<path d="M12 2v20M6 8h12"/><circle cx="12" cy="8" r="2"/>',
  Hindu: '<path d="M12 20c-4 0-8-2-9-6 3 0 5 1 6 2 0-4 1-8 3-11 2 3 3 7 3 11 1-1 3-2 6-2-1 4-5 6-9 6z"/>',
  Buddha: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2"/><path d="M12 4v6M12 14v6M4 12h6M14 12h6M6.3 6.3l4.3 4.3M13.4 13.4l4.3 4.3M17.7 6.3l-4.3 4.3M10.6 13.4l-4.3 4.3"/>',
  Konghucu: '<circle cx="12" cy="12" r="9"/><path d="M12 3a4.5 4.5 0 0 1 0 9 4.5 4.5 0 0 0 0 9"/><circle cx="12" cy="7.5" r="1"/><circle cx="12" cy="16.5" r="1"/>',
};

/* tata letak treemap (squarified), koordinat 0..W x 0..H */
function squarify(items, W, H) {
  const tot = items.reduce((s, i) => s + i.n, 0) || 1, out = []; let x = 0, y = 0, w = W, h = H; let rest = items.map((i) => ({ ...i, a: (i.n / tot) * W * H }));
  const worst = (row, s) => { const sum = row.reduce((t, i) => t + i.a, 0), mx = Math.max(...row.map((i) => i.a)), mn = Math.min(...row.map((i) => i.a)); return Math.max((s * s * mx) / (sum * sum), (sum * sum) / (s * s * mn)); };
  while (rest.length) {
    const s = Math.min(w, h); const row = [rest[0]]; let i = 1; while (i < rest.length && worst([...row, rest[i]], s) <= worst(row, s)) row.push(rest[i++]);
    rest = rest.slice(row.length); const sum = row.reduce((t, r) => t + r.a, 0);
    if (w >= h) { const rw = sum / h; let cy = y; for (const r of row) { const rh = r.a / rw; out.push({ ...r, x, y: cy, w: rw, h: rh }); cy += rh; } x += rw; w -= rw; }
    else { const rh = sum / w; let cx = x; for (const r of row) { const rw = r.a / rh; out.push({ ...r, x: cx, y, w: rw, h: rh }); cx += rw; } y += rh; h -= rh; }
  }
  return out;
}

const DEF_INSTANSI = '/logos/default-instansi.png'; // logo bawaan untuk instansi yang belum diunggah logonya
const cards = (items, off = 0, def = '') => `<div class="kgrid">${items.map((k, i) => { const lock = k.rahasia && state.user.role !== 'admin'; return `<div class="kc ${lock ? 'lock' : 'click'}" data-i="${off + i}"><span class="kl"><span>${esc(mono(k.nama))}</span><img src="${k.logo ? `/uploads/logo-${slug(k.nama)}.webp?v=${k.logo}` : `/logos/${slug(k.nama)}.png`}" ${def ? `data-def="${def}"` : ''} alt=""></span><span class="kn" title="${esc(k.nama)}${lock ? ' (daftar nama tidak ditampilkan)' : ''}">${esc(k.nama)}</span><b title="${k.n} alumni">${k.n}</b></div>`; }).join('')}</div>`;
const logos = (box) => box.querySelectorAll('.kl img').forEach((i) => { const ok = () => i.naturalWidth && i.classList.add('ok'); const bad = () => { if (i.dataset.def && !i.src.endsWith(i.dataset.def)) i.src = i.dataset.def; }; i.addEventListener('error', bad); i.complete ? (i.naturalWidth ? ok() : bad()) : i.addEventListener('load', ok); });
const listModal = async (title, url, line) => {
  const m = modal(title, '<div class="skeleton">Memuat…</div>', { size: 'lg' });
  try { const d = await api(url); m.body.innerHTML = d.rows.length ? `<div class="dl">${d.rows.map((r) => `<a class="dl-r" href="#/alumni/${esc(r.key)}"><span><b>${esc(r.name)}</b><small>${esc(angLabel(r.angkatan))} · ${line(r)}</small></span><span class="dl-y">${esc(r.y)}</span></a>`).join('')}</div>` : '<p class="muted">Tidak ada data.</p>'; m.body.onclick = (e) => { if (e.target.closest('a')) m.close(); }; }
  catch (e) { m.body.innerHTML = `<div class="alert err">${esc(e.message)}</div>`; }
};
/* popup berkelompok: tiap baris punya ikon v yang membuka daftar nama alumni (klik nama -> kartu alumni di Direktori); baris rahasia tidak bisa dibuka non-admin */
function groupModal(title, head, items, line) {
  const adm = state.user.role === 'admin';
  const m = modal(title, `<p class="small muted" style="margin-top:0">${head}</p><div class="dl">${items.map((r, i) => { const lock = r.rahasia && !adm; return `<div class="gx" data-i="${i}"><div class="dl-r${lock ? '' : ' gx-h'}"${lock ? '' : ' role="button" tabindex="0" aria-expanded="false"'}><span>${esc(r.label)}</span><span class="dl-y">${r.n} alumni${lock ? '' : ` <i class="gx-c">${svg('<path d="m6 9 6 6 6-6"/>')}</i>`}</span></div><div class="gx-b" hidden></div></div>`; }).join('')}</div>`, { size: 'lg' });
  const toggle = async (h) => {
    const g = h.parentElement, b = g.querySelector('.gx-b'), open = b.hidden; b.hidden = !open; h.setAttribute('aria-expanded', open); g.classList.toggle('open', open);
    if (!open || b.dataset.ok) return; b.innerHTML = '<div class="skeleton">Memuat…</div>';
    try { const d = await api(items[+g.dataset.i].url); b.innerHTML = d.rows.length ? d.rows.map((r) => `<a class="dl-r" href="#/alumni/${esc(r.key)}"><span><b>${esc(r.name)}</b><small>${esc(angLabel(r.angkatan))} · ${esc(line(r))}</small></span><span class="dl-y">${esc(r.y)}</span></a>`).join('') : '<p class="muted small">Tidak ada data.</p>'; b.dataset.ok = 1; }
    catch (er) { b.innerHTML = `<div class="alert err">${esc(er.message)}</div>`; }
  };
  m.body.onclick = (e) => { if (e.target.closest('a')) { m.close(); return; } const h = e.target.closest('.gx-h'); if (h) toggle(h); };
  m.body.onkeydown = (e) => { const h = e.target.closest('.gx-h'); if (h && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggle(h); } };
}
/* kartu berhalaman: 5 baris per halaman (jumlah kolom mengikuti lebar) */
function pager(el, items, onPick, def = '') {
  let pg = 0, lw = 0; el.innerHTML = '<div class="kg"></div><div class="kpg"></div>'; const g = el.firstChild, p = el.lastChild;
  const draw = () => {
    const cols = Math.max(1, Math.floor(((el.clientWidth || 600) + 10) / 260)), size = cols * 5, pages = Math.max(1, Math.ceil(items.length / size)); pg = Math.min(pg, pages - 1);
    g.innerHTML = cards(items.slice(pg * size, pg * size + size), pg * size, def); logos(g);
    p.innerHTML = pages > 1 ? `<button data-d="-1" ${pg <= 0 ? 'disabled' : ''} aria-label="Sebelumnya">‹</button><span>${pg + 1}/${pages}</span><button data-d="1" ${pg >= pages - 1 ? 'disabled' : ''} aria-label="Berikutnya">›</button>` : '';
  };
  el.onclick = (e) => { const b = e.target.closest('[data-d]'); if (b && !b.disabled) { pg += +b.dataset.d; draw(); return; } const c = e.target.closest('.kc.click'); if (c) onPick(items[+c.dataset.i]); };
  const ro = new ResizeObserver(() => { if (!el.isConnected) { ro.disconnect(); return; } if (Math.abs(el.clientWidth - lw) > 1) { lw = el.clientWidth; draw(); } }); ro.observe(el); draw();
}
const mkSection = (box, head, render) => { let a = ''; const run = () => render(a); box.parentElement.addEventListener('angkatan', (e) => { a = e.detail; run(); }); return run; };
const J = ['Semua', 'Diploma', 'Sarjana', 'Master', 'Doktor', 'Profesi'];

export function kampus(box) {
  let f = '';
  mkSection(box, '', async function load(a) {
    const d = await api('/kampus-data?' + qs({ angkatan: a, jenjang: f }));
    const mx = Math.max(1, ...d.rumpun.map((r) => r.n)); const tm = squarify(d.rumpun, 100, 25);
    box.innerHTML = `<div class="toolbar" style="margin-bottom:12px"><div><h3 style="margin:0">Kampus dan Sekolah Dinas</h3><div class="muted" style="font-size:12px">Pendidikan Lanjut</div></div><div class="sp"></div><div><label class="f">Jenjang</label><select class="in" id="kj">${J.map((j) => `<option value="${j === 'Semua' ? '' : j}" ${(j === 'Semua' ? '' : j) === f ? 'selected' : ''}>${j}</option>`).join('')}</select></div></div>
      ${d.kampus.length ? '<div class="kwrap"></div>' : '<p class="muted small">Belum ada data pendidikan lanjut.</p>'}
      <h3 style="margin:22px 0 10px;font-size:14px">Rumpun Jurusan</h3>
      ${tm.length ? `<div class="tm">${tm.map((r) => { const t = 0.28 + 0.72 * Math.pow(r.n / mx, 0.6); return `<div data-nm="${esc(r.nama)}" aria-label="${esc(r.nama)}: ${r.n} alumni" role="button" tabindex="0" class="tm-b ${t > 0.55 ? 'dk' : ''}${r.h < 6 || r.w < 9 ? ' sm' : ''}" style="left:${r.x}%;top:${(r.y / 25) * 100}%;width:${r.w}%;height:${(r.h / 25) * 100}%;--t:${t.toFixed(2)}" title="${esc(r.nama)}: ${r.n} alumni"><div>${svg(IC[r.ikon || r.nama] || IC.Lainnya)}<span>${esc(r.nama)}</span><b>${r.n}</b></div></div>`; }).join('')}</div>` : '<p class="muted small">Belum ada data jurusan.</p>'}`;
    box.querySelector('.tm')?.addEventListener('click', async (e) => {
      const b = e.target.closest('.tm-b'); if (!b) return; const nm = b.dataset.nm; const m = modal('Rumpun ' + nm, '<div class="skeleton">Memuat…</div>', { size: 'lg' });
      try { const x = await api('/rumpun-detail?' + qs({ nama: nm, angkatan: a, jenjang: f })); m.close(); if (!x.rows.length) return modal('Rumpun ' + nm, '<p class="muted">Tidak ada data.</p>', { size: 'lg' }); groupModal('Rumpun ' + nm, x.rows.length + ' jurusan', x.rows.map((r) => ({ label: r.jurusan, n: r.n, rahasia: r.rahasia, url: '/jurusan-detail?' + qs({ nama: r.jurusan, angkatan: a, jenjang: f }) })), (r) => [r.jenjang, r.universitas].filter(Boolean).join(' · ') || 'Pendidikan'); }
      catch (er) { m.body.innerHTML = `<div class="alert err">${esc(er.message)}</div>`; }
    });
    box.querySelector('#kj').onchange = (e) => { f = e.target.value; load(a); };
    if (d.kampus.length) pager(box.querySelector('.kwrap'), d.kampus, (k) => listModal(k.nama, '/kampus-detail?' + qs({ nama: k.nama, angkatan: a, jenjang: f }), (r) => esc([r.jenjang, r.jurusan].filter(Boolean).join(' ') || 'Pendidikan lanjut')));
  })('');
}

export function pekerjaan(box) {
  let f = '';
  mkSection(box, '', async function load(a) {
    const d = await api('/pekerjaan-data?' + qs({ angkatan: a, kategori: f })); const mx = Math.max(1, ...d.sektor.map((r) => r.n)), tm = squarify(d.sektor, 100, 25);
    box.innerHTML = `<div class="toolbar" style="margin-bottom:12px"><div><h3 style="margin:0">Pekerjaan dan Karya</h3><div class="muted" style="font-size:12px">Instansi tempat alumni berkarya</div></div><div class="sp"></div><div><label class="f">Kategori pekerjaan</label><select class="in" id="pk"><option value="">Semua</option>${d.kategori.map((k) => `<option ${k === f ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select></div></div>
      <h3 style="margin:0 0 10px;font-size:14px">Instansi</h3>
      ${d.instansi.length ? '<div class="kwrap"></div>' : '<p class="muted small">Belum ada data pekerjaan.</p>'}
      <h3 style="margin:22px 0 10px;font-size:14px">Sektor Industri</h3>
      ${tm.length ? `<div class="tm">${tm.map((r) => { const t = 0.28 + 0.72 * Math.pow(r.n / mx, 0.6); return `<div data-nm="${esc(r.nama)}" aria-label="${esc(r.nama)}: ${r.n} alumni" role="button" tabindex="0" class="tm-b ${t > 0.55 ? 'dk' : ''}${r.h < 6 || r.w < 9 ? ' sm' : ''}" style="left:${r.x}%;top:${(r.y / 25) * 100}%;width:${r.w}%;height:${(r.h / 25) * 100}%;--t:${t.toFixed(2)}" title="${esc(r.nama)}: ${r.n} alumni"><div>${svg(ICS[r.ikon || r.nama] || IC[r.ikon] || ICS.Lainnya)}<span>${esc(r.nama)}</span><b>${r.n}</b></div></div>`; }).join('')}</div>` : ''}`;
    box.querySelector('.tm')?.addEventListener('click', async (e) => {
      const b = e.target.closest('.tm-b'); if (!b) return; const m = modal('Sektor ' + b.dataset.nm, '<div class="skeleton">Memuat…</div>', { size: 'lg' });
      try { const x = await api('/sektor-detail?' + qs({ nama: b.dataset.nm, angkatan: a, kategori: f })); m.close(); if (!x.rows.length) return modal('Sektor ' + b.dataset.nm, '<p class="muted">Tidak ada data.</p>', { size: 'lg' }); groupModal('Sektor ' + b.dataset.nm, x.rows.length + ' instansi', x.rows.map((r) => ({ label: r.instansi, n: r.n, rahasia: r.rahasia, url: '/pekerjaan-detail?' + qs({ nama: r.instansi, angkatan: a, kategori: f }) })), (r) => r.jabatan || 'Bekerja'); }
      catch (er) { m.body.innerHTML = `<div class="alert err">${esc(er.message)}</div>`; }
    });
    box.querySelector('#pk').onchange = (e) => { f = e.target.value; load(a); };
    if (d.instansi.length) pager(box.querySelector('.kwrap'), d.instansi, (k) => listModal(k.nama, '/pekerjaan-detail?' + qs({ nama: k.nama, angkatan: a, kategori: f }), (r) => esc(r.jabatan || 'Bekerja')), DEF_INSTANSI);
  })('');
}

export function ringkasan(box) {
  const PG = { hobi: 0, minat: 0 };
  mkSection(box, '', async function load(a) {
    const d = await api('/alumni-ringkasan' + (a ? `?angkatan=${a}` : '')); const S = (k) => d.sections.find((s) => s.key === k)?.items || [];
    const g = S('gender'), L = g.find((i) => /laki/i.test(i.label))?.n || 0, P = g.find((i) => /perempuan/i.test(i.label))?.n || 0, T = L + P || 1, pl = Math.round((L / T) * 100);
    const ik = (l) => (l === 'Belum diisi' ? '<path d="M6 12h12"/>' : null); const list = (items, ic, all = items, bag = '') => { const mx = Math.max(1, ...all.map((i) => i.n)); return items.map((i) => `<div class="rl${bag ? ' rx' : ''}"${bag ? ` data-bag="${bag}" data-v="${esc(i.label)}" role="button" tabindex="0"` : ''}><span class="ri">${svg(ik(i.label) || ic(i.label))}</span><span class="rn">${esc(i.label)}</span><b>${i.n}</b><div class="bar-t"><i style="width:${Math.round((i.n / mx) * 100)}%"></i></div></div>`).join('') || '<p class="muted small" style="margin:0">Belum ada data.</p>'; };
    box.innerHTML = `<div style="margin-bottom:12px"><h3 style="margin:0">Ringkasan Alumni</h3><div class="muted small">${d.total} alumni${a ? ` · ${esc(angLabel(+a))}` : ''}</div></div>
      <section class="card" style="margin-bottom:16px"><h3>Jenis Kelamin</h3><div class="gb-l"><span>Laki-Laki · <b>${L}</b></span><span><b>${P}</b> · Perempuan</span></div><div class="gb"><div class="gb-a" style="width:${(L / T) * 100}%">${L ? pl + '%' : ''}</div><div class="gb-b" style="width:${(P / T) * 100}%">${P ? 100 - pl + '%' : ''}</div></div></section>
      <div class="grid g2"><section class="card"><h3>Agama</h3>${list(S('agama'), (l) => AGAMA[l] || '<path d="M6 12h12"/>', S('agama'), 'agama')}</section><section class="card"><h3>Golongan Darah</h3>${list(S('darah'), (l) => '<path d="M12 2.5s7 7 7 12a7 7 0 0 1-14 0c0-5 7-12 7-12z"/>' + (/^(A|B|AB|O)$/.test(l) ? `<text x="12" y="17" text-anchor="middle" font-size="${l.length > 1 ? 7 : 8.5}" font-weight="700" font-family="sans-serif" fill="currentColor" stroke="none">${l}</text>` : ''), S('darah'), 'darah')}</section></div>
      <div class="grid g2" style="margin-top:16px"><section class="card"><h3>Hobi</h3><div data-pb="hobi"></div></section><section class="card"><h3>Minat</h3><div data-pb="minat"></div></section></div>`;
    /* hobi dan minat: 5 baris per halaman */
    const draw = (k) => {
      const items = S(k), pages = Math.max(1, Math.ceil(items.length / 5)); PG[k] = Math.min(PG[k], pages - 1); const el = box.querySelector(`[data-pb="${k}"]`);
      el.innerHTML = list(items.slice(PG[k] * 5, PG[k] * 5 + 5), (l) => HM[l] || HM.Lainnya, items, k) + (pages > 1 ? `<div class="kpg"><button data-d="-1" ${PG[k] <= 0 ? 'disabled' : ''} aria-label="Sebelumnya">‹</button><span>${PG[k] + 1}/${pages}</span><button data-d="1" ${PG[k] >= pages - 1 ? 'disabled' : ''} aria-label="Berikutnya">›</button></div>` : '');
      el.onclick = (e) => { const b = e.target.closest('[data-d]'); if (b && !b.disabled) { PG[k] += +b.dataset.d; draw(k); } };
    };
    draw('hobi'); draw('minat');
    const NM = { agama: 'Agama', darah: 'Golongan Darah', hobi: 'Hobi', minat: 'Minat' };
    const open = (r) => listModal(`${NM[r.dataset.bag]}: ${r.dataset.v}`, '/ringkasan-detail?' + qs({ bagian: r.dataset.bag, nilai: r.dataset.v, angkatan: a }), (x) => esc(x.kota || 'Alumni'));
    box.onclick = (e) => { const r = e.target.closest('.rx'); if (r) open(r); };
    box.onkeydown = (e) => { const r = e.target.closest('.rx'); if (r && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open(r); } };
  })('');
}
