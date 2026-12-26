import { ROLE, state, angLabel, angOpts, api, esc, icon, toast, busy, opts, eyeify, photoUrl, confirmBox, compressImage, modal, uid as idOf, MAX_UPLOAD, avatar } from './core.js';
import { refreshMe, menus } from './main.js';

const get = (o, path, d = '') => path.split('.').reduce((a, k) => (a == null ? a : a[k]), o) ?? d;
const LV = ['prov', 'kab', 'kec']; const LBL = { prov: 'Provinsi', kab: 'Kota / Kabupaten', kec: 'Kecamatan' };
const cache = new Map();
const wil = async (parent = '') => { if (!cache.has(parent)) cache.set(parent, await api('/wilayah' + (parent ? `?parent=${parent}` : ''))); return cache.get(parent); };
const f = (label, inner, cls = '', hint = '') => { let req = false; if (/ \*$/.test(label)) { label = label.slice(0, -2); req = true; } return `<div class="${cls}"><label class="f">${esc(label)}${req ? ' <span class="req">*</span>' : ''}</label>${inner}${hint ? `<div class="hint">${esc(hint)}</div>` : ''}</div>`; };
const inp = (name, v, o = {}) => `<input class="in" ${name ? `name="${name}"` : ''} ${o.d ? `data-f="${o.d}"` : ''} value="${esc(v)}" ${o.type ? `type="${o.type}"` : ''} ${o.ph ? `placeholder="${esc(o.ph)}"` : ''} ${o.list ? `list="${o.list}"` : ''} maxlength="${o.max || 120}" ${o.mode ? `inputmode="${o.mode}"` : ''} autocomplete="off">`;
const sel = (name, list, v, ph, d) => `<select class="in" ${name ? `name="${name}"` : ''} ${d ? `data-f="${d}"` : ''}>${opts(list, v, ph)}</select>`;
const radios = (name, list, v) => `<div class="chips">${list.map(([k, l]) => `<label class="chip-c"><input type="radio" name="${name}" value="${esc(k)}" ${v === k ? 'checked' : ''}><span>${esc(l)}</span></label>`).join('')}</div>`;
const YN = [['ya', 'Ya'], ['tidak', 'Tidak']];
let NEG; const negara = () => (NEG ||= api('/negara').catch(() => { NEG = null; return []; }));
const today = () => new Date().toISOString().slice(0, 10);

/* ----- wilayah berantai (provinsi → kota/kab → kecamatan), bisa juga lokasi luar negeri (ln) ----- */
const addrHtml = (id, title, { depth = 3, req = false, ln = '' } = {}) => { const star = req ? ' *' : ''; return `<fieldset class="addr" data-addr="${id}" data-depth="${depth}"><legend>${esc(title)}</legend>
  ${ln ? `<div class="chips" style="margin-bottom:14px">${[['id', 'Di Indonesia'], ['ln', 'Luar negeri']].map(([k, l]) => `<label class="chip-c"><input type="radio" data-loc value="${k}" name="${ln}" ${k === 'id' ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div><div class="fgrid" data-ln hidden>${f('Negara *', '<select class="in" data-negara><option value="">Pilih negara…</option></select>')}${f('Kota *', `<input class="in" data-kota maxlength="60" placeholder="mis. Berlin" autocomplete="off">`)}</div>` : ''}
  <div class="fgrid" data-lvgrid>${LV.slice(0, depth).map((lv) => f(LBL[lv] + star, `<select class="in" data-lv="${lv}"><option value="">Pilih ${LBL[lv].toLowerCase()}…</option></select>`)).join('')}</div></fieldset>`; };

/* ----- kolom ketik + daftar saring ----- */
const low = (t) => String(t || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim();
const inits = (t) => low(t).split(' ').filter((w) => !['dan', 'di', 'of', 'the', 'pt', 'cv', 'persero', 'tbk'].includes(w)).map((w) => w[0]).join('');
const grams = (t) => { const s = ` ${t} `, g = new Set(); for (let i = 0; i < s.length - 1; i++) g.add(s.slice(i, i + 2)); return g; };
/* nilai kemiripan: awalan > memuat > semua kata ada > singkatan (PLN, UGM) > salah ketik ringan (hanya bila fuzzy) */
function score(text, q, fuzzy) {
  const t = low(text), k = low(q); if (!k) return 1; if (t.startsWith(k)) return 6; if (t.includes(' ' + k)) return 5; if (t.includes(k)) return 4;
  if (k.split(' ').every((w) => t.includes(w))) return 3; if (k.length > 1 && !k.includes(' ') && inits(text).startsWith(k)) return 3; if (!fuzzy || k.length < 4) return 0;
  const a = grams(k), b = grams(t); let n = 0; a.forEach((x) => { if (b.has(x)) n++; }); const d = (2 * n) / (a.size + b.size); return d > 0.5 ? 1 + d : 0;
}
const rank = (list, q, txt, fuzzy) => list.map((x, i) => [score(txt(x), q, fuzzy), i, x]).filter((x) => x[0]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).map((x) => x[2]);
/* papan ketik: panah memilih, Enter mengambil (tanpa mengirim formulir), Escape menutup */
function cbKeys(input, list, choose) {
  const lid = idOf(list, 'cbl'); list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Pilihan');
  for (const [k, v] of [['role', 'combobox'], ['aria-expanded', 'false'], ['aria-controls', lid], ['aria-autocomplete', 'list'], ['aria-haspopup', 'listbox']]) input.setAttribute(k, v);
  const aktif = () => { const o = list.hidden ? null : list.querySelector('.cb-o.on'); if (o) input.setAttribute('aria-activedescendant', o.id); else input.removeAttribute('aria-activedescendant'); };
  new MutationObserver(() => { input.setAttribute('aria-expanded', String(!list.hidden)); aktif(); }).observe(list, { attributes: true, attributeFilter: ['hidden'] });
  new MutationObserver(() => { [...list.children].forEach((o, n) => { const p = o.classList.contains('cb-o'); o.id = `${lid}-${n}`; o.setAttribute('role', 'option'); o.setAttribute('aria-selected', String(p && o.textContent === input.value)); if (!p) o.setAttribute('aria-disabled', 'true'); }); aktif(); }).observe(list, { childList: true });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') e.preventDefault(); if (list.hidden) return; const it = [...list.querySelectorAll('.cb-o')]; let i = it.findIndex((x) => x.classList.contains('on'));
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!it.length) return; it[i]?.classList.remove('on'); i = (i + (e.key === 'ArrowDown' ? 1 : i < 0 ? 0 : -1) + it.length) % it.length; it[i].classList.add('on'); it[i].scrollIntoView({ block: 'nearest' }); aktif(); }
    else if (e.key === 'Enter' && it[i]) choose(it[i]); else if (e.key === 'Escape') list.hidden = true;
  });
  list.onmousedown = (e) => { e.preventDefault(); const o = e.target.closest('.cb-o'); if (o) choose(o); };
}
const cbBox = (after) => { const w = document.createElement('div'); w.className = 'cb'; const list = document.createElement('div'); list.className = 'cb-list'; list.hidden = true; after.after(w); return { w, list }; };
/* pilihan tertutup: nilai tetap di <select> tersembunyi, hanya pilihan dari daftar yang sah */
function cbSync(s) { const c = s._cb; if (!c) return; const o = s.selectedOptions[0]; c.input.value = s.value && o ? o.textContent : ''; c.input.disabled = s.disabled; c.input.placeholder = s.options[0]?.textContent || ''; }
function cbEnhance(s) {
  if (s._cb) return; const { w, list } = cbBox(s); const input = document.createElement('input'); input.className = 'in'; input.autocomplete = 'off'; input.setAttribute('aria-label', s.closest('div')?.querySelector('label.f')?.textContent.replace('*', '').trim() || '');
  s.style.display = 'none'; w.append(input, list); s._cb = { input, list }; const lb = s.parentElement.querySelector(':scope > label.f'); if (lb) { lb.htmlFor = idOf(input, 'cb'); lb.dataset.ok = 1; if (lb.querySelector('.req')) input.setAttribute('aria-required', 'true'); }
  const render = (t) => { const all = [...s.options].filter((o) => o.value); let it = rank(all, t, (o) => o.textContent); const none = !it.length; if (none) it = all.filter((o) => o.value === 'Lainnya'); list.innerHTML = it.length ? (none ? '<div class="cb-e">Tidak ada yang cocok. Pilih Lainnya bila belum ada.</div>' : '') + it.slice(0, 200).map((o) => `<div class="cb-o" data-v="${esc(o.value)}">${esc(o.textContent)}</div>`).join('') : '<div class="cb-e">Tidak ada yang cocok</div>'; list.hidden = false; list.scrollTop = 0; };
  input.onfocus = () => { input.select(); render(''); }; input.oninput = () => render(input.value);
  cbKeys(input, list, (o) => { s.value = o.dataset.v; list.hidden = true; cbSync(s); s.dispatchEvent(new Event('change', { bubbles: true })); input.blur(); });
  input.onblur = () => { list.hidden = true; if (!input.value.trim() && s.value) { s.value = ''; s.dispatchEvent(new Event('change', { bubbles: true })); } cbSync(s); }; cbSync(s);
}
/* pilihan lebih dari 4 → bisa diketik untuk mencari */
const cbAll = (root) => root.querySelectorAll('select.in').forEach((s) => { if (!s._cb && !s.dataset.lv && [...s.options].filter((o) => o.value).length > 4) cbEnhance(s); });
/* isian bebas + saran dari yang sudah pernah diisi alumni lain */
function sgEnhance(input, items) {
  const { w, list } = cbBox(input); w.append(input, list);
  const render = () => { const q = input.value.trim(); const it = q ? rank(items, q, (x) => x, true).slice(0, 8) : items.slice(0, 50); const same = it.some((x) => low(x) === low(q)); list.innerHTML = (q && it.length && !same ? '<div class="cb-e">Mungkin yang Anda maksud:</div>' : '') + it.map((x) => `<div class="cb-o" data-v="${esc(x)}">${esc(x)}</div>`).join(''); list.hidden = !it.length; list.scrollTop = 0; };
  input.addEventListener('focus', render); input.addEventListener('input', render);
  cbKeys(input, list, (o) => { input.value = o.dataset.v; list.hidden = true; input.dispatchEvent(new Event('change', { bubbles: true })); });
  input.addEventListener('blur', () => { list.hidden = true; const hit = items.find((x) => low(x) === low(input.value)); if (hit && low(hit)) input.value = hit; });
}

async function fillLevel(root, lv, parent, val) {
  const s = root.querySelector(`[data-lv=${lv}]`); if (!s) return; cbEnhance(s); s.disabled = true; s.innerHTML = '<option value="">Memuat…</option>'; cbSync(s);
  const list = await wil(parent); s.innerHTML = `<option value="">Pilih ${LBL[lv].toLowerCase()}…</option>` + list.map((x) => `<option value="${x.kode}">${esc(x.nama)}</option>`).join(''); s.disabled = false; if (val) s.value = val; cbSync(s);
}
function resetFrom(root, i) { for (let j = i; j < LV.length; j++) { const s = root.querySelector(`[data-lv=${LV[j]}]`); if (!s) continue; cbEnhance(s); s.innerHTML = `<option value="">Pilih ${LBL[LV[j]].toLowerCase()}…</option>`; s.disabled = true; cbSync(s); } }
/* pasang pemilih alamat + isi nilai awal. Selama daftar wilayah dimuat, getAddr memakai nilai awal (_awal) agar penyimpanan cepat tidak menghapus alamat */
async function wireAddr(root, a) {
  const depth = +root.dataset.depth || 3; const lnBox = root.querySelector('[data-ln]'), grid = root.querySelector('[data-lvgrid]'); root._awal = a || {};
  root.querySelectorAll('[data-lv]').forEach(cbEnhance);
  LV.slice(0, depth).forEach((lv, i) => root.querySelector(`[data-lv=${lv}]`).addEventListener('change', async (e) => { root._awal = null; resetFrom(root, i + 1); if (e.target.value && i < depth - 1) await fillLevel(root, LV[i + 1], e.target.value); }));
  if (lnBox) {
    const ns = lnBox.querySelector('[data-negara]'); cbEnhance(ns); const tog = () => { const x = root.querySelector('[data-loc]:checked')?.value === 'ln'; lnBox.hidden = !x; grid.hidden = x; };
    if (a?.luar_negeri) { root.querySelector('[data-loc][value=ln]').checked = true; lnBox.querySelector('[data-kota]').value = a.kota_ln || ''; }
    root.querySelectorAll('[data-loc]').forEach((r) => r.addEventListener('change', () => { root._awal = null; tog(); })); tog();
    for (const c of await negara()) ns.add(new Option(c.nama, c.kode)); if (a?.luar_negeri && !ns.value) ns.value = a.negara || ''; cbSync(ns);
  }
  await fillLevel(root, 'prov', '', a?.prov?.kode);
  for (let i = 1; i < depth; i++) { const par = a?.[LV[i - 1]]?.kode; if (par && root._awal) await fillLevel(root, LV[i], par, a?.[LV[i]]?.kode); else if (!par) resetFrom(root, i); }
  root._awal = null;
}
const getAddr = (root) => {
  if (root._awal) { const a = root._awal; return a.luar_negeri ? { luar_negeri: true, negara: a.negara, kota_ln: a.kota_ln } : Object.fromEntries(LV.map((lv) => [lv, a[lv]?.kode ? { kode: a[lv].kode } : null])); }
  if (root.querySelector('[data-loc]:checked')?.value === 'ln') return { luar_negeri: true, negara: root.querySelector('[data-negara]').value, kota_ln: root.querySelector('[data-kota]').value.trim() };
  return Object.fromEntries(LV.map((lv) => { const v = root.querySelector(`[data-lv=${lv}]`)?.value; return [lv, v ? { kode: v } : null]; }));
};

/* ----- crop pas foto: geser + zoom, hasil persegi (tampil bulat) ----- */
export function cropCircle(blob, square = false) {
  return new Promise((resolve) => {
    const V = 280, img = new Image(), url = URL.createObjectURL(blob); let out = null;
    img.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
    img.onload = () => {
      let z = 1, cx = img.width / 2, cy = img.height / 2; const base = V / Math.min(img.width, img.height);
      const m = modal('Atur foto profil', `<div class="crop"><canvas width="${V}" height="${V}"></canvas><div class="crop-mask${square ? ' sq' : ''}"></div></div><input type="range" class="crop-z" min="1" max="4" step="0.01" value="1" aria-label="Zoom"><p class="small muted" style="margin:6px 0 0;text-align:center">Geser foto untuk memosisikan, geser slider untuk zoom.</p>`,
        { footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="crop-ok">Gunakan foto</button>', onClose: () => { URL.revokeObjectURL(url); resolve(out); } });
      const cv = m.el.querySelector('canvas'), box = m.el.querySelector('.crop');
      const clamp = () => { const h = V / (base * z) / 2; cx = Math.min(img.width - h, Math.max(h, cx)); cy = Math.min(img.height - h, Math.max(h, cy)); };
      const draw = (c, size) => { const k = base * z; c.fillStyle = '#fff'; c.fillRect(0, 0, size, size); c.drawImage(img, cx - V / k / 2, cy - V / k / 2, V / k, V / k, 0, 0, size, size); };
      const paint = () => { clamp(); draw(cv.getContext('2d'), V); }; paint();
      let last = null; box.onpointerdown = (e) => { last = [e.clientX, e.clientY]; box.setPointerCapture(e.pointerId); box.style.cursor = 'grabbing'; };
      box.onpointermove = (e) => { if (!last) return; const k = base * z; cx -= (e.clientX - last[0]) / k; cy -= (e.clientY - last[1]) / k; last = [e.clientX, e.clientY]; paint(); };
      box.onpointerup = box.onpointercancel = () => { last = null; box.style.cursor = ''; };
      const zr = m.el.querySelector('.crop-z'); zr.oninput = () => { z = +zr.value; paint(); };
      box.onwheel = (e) => { e.preventDefault(); z = Math.min(4, Math.max(1, z - e.deltaY / 500)); zr.value = z; paint(); };
      m.el.querySelector('#crop-ok').onclick = () => { const o = document.createElement('canvas'); o.width = o.height = 800; draw(o.getContext('2d'), 800); o.toBlob((b) => { out = b; m.close(); }, 'image/jpeg', 0.9); };
    };
    img.src = url;
  });
}

/* ----- daftar berulang (pendidikan, pekerjaan, organisasi, pencapaian) ----- */
function repeater(box, addBtn, items, { max, html, read, after }) {
  const draw = (list) => { box.innerHTML = list.map((it, i) => `<div class="edu" data-row="${i}"><div class="edu-h"><b>#${i + 1}</b><button type="button" class="btn ghost sm" data-rm="${i}">${icon('x')} Hapus</button></div>${html(it, i)}</div>`).join(''); after?.(box, list); cbAll(box); };
  const cur = () => [...box.querySelectorAll('[data-row]')].map((r) => read(r));
  draw(items);
  addBtn.onclick = () => { const l = cur(); if (l.length >= max) return toast(`Maksimal ${max} entri`, 'warn'); l.push({}); draw(l); box.lastElementChild?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); };
  box.onclick = (e) => { const b = e.target.closest('[data-rm]'); if (!b) return; const l = cur(); l.splice(+b.dataset.rm, 1); draw(l); box.dispatchEvent(new Event('input', { bubbles: true })); };
  return { get: cur };
}
const rv = (r, d) => r.querySelector(`[data-f=${d}]`)?.value.trim() || '';
const rc = (r, d) => !!r.querySelector(`[data-f=${d}]`)?.checked;
/* periode cukup tahun; data lama "YYYY-MM" dikirim apa adanya selama tahunnya tidak diganti */
const ry = (r, d) => { const s = r.querySelector(`[data-f=${d}]`); return !s || s.disabled ? '' : s.value && s.dataset.old?.startsWith(s.value) ? s.dataset.old : s.value; };
const thn = (d, v, max) => { let ys = ''; const y = String(v || '').slice(0, 4); for (let i = max; i >= 1960; i--) ys += `<option${String(i) === y ? ' selected' : ''}>${i}</option>`; return `<select class="in" data-f="${d}" data-old="${esc(v || '')}"><option value="">Pilih tahun…</option>${ys}</select>`; };
const NOW = new Date().getFullYear();
const period = (it, flag, lbl, future = 0) => `<div class="per full">${f('Tahun mulai *', thn('mulai', it.mulai, NOW))}${f('Tahun selesai *', thn('selesai', it.selesai, NOW + future))}${flag ? `<label class="chk"><input type="checkbox" data-f="${flag}" ${it[flag] ? 'checked' : ''}> ${lbl}</label>` : ''}</div>`;
const wirePeriod = (r, flag) => { cbAll(r); const c = flag && r.querySelector(`[data-f=${flag}]`), s = r.querySelector('[data-f=selesai]'); if (!c) return; const sync = () => { s.disabled = c.checked; if (c.checked) s.value = ''; cbSync(s); }; c.addEventListener('change', sync); sync(); };

/* halaman formulir (kunci sama dengan BAGIAN di server) */
const STEPS = [['identitas', 'Identitas', 'Data diri dan kontak utama Anda.'], ['foto', 'Foto', 'Foto profil tampil di direktori dan kartu Anda.'], ['alamat', 'Alamat', 'Cukup sampai kecamatan.'], ['pendidikan', 'Pendidikan Lanjut', 'Pendidikan setelah lulus SMA.'], ['pekerjaan', 'Pekerjaan', 'Pekerjaan sekarang dan sebelumnya.'],
  ['pencapaian', 'Pencapaian', 'Opsional. Boleh dilewati.'], ['organisasi', 'Organisasi', 'Organisasi semasa SMA, organisasi lain, dan kontribusi sosial.'], ['minat', 'Minat', 'Bantu alumni lain menemukan teman yang sehobi.'], ['darurat', 'Kontak Darurat', 'Tidak ditampilkan kepada alumni lain.'], ['sosmed', 'Media Sosial', 'Opsional. Tambahkan akun yang ingin Anda bagikan.']];
const PH_SOS = { instagram: '@namaanda', tiktok: '@namaanda', facebook: '@namaanda atau tautan profil', twitter: '@namaanda', threads: '@namaanda', linkedin: 'https://www.linkedin.com/in/namaanda', lainnya: '@namaanda atau tautan' };

export default async function (el, { tab } = {}) {
  const uid = state.user.role === 'admin' && /^\d+$/.test(tab || '') && Number(tab) !== state.user.id ? Number(tab) : 0; const Q = uid ? `?uid=${uid}` : '';
  const d = await api('/profile' + Q); const OK = { perusahaan: [], bagian: [], org_sma: [], ...(await api('/profile/opsi-kerja').catch(() => ({}))) }; const O = d.options; const P = d.profile || {}; let photo = d.photo; const val = (p, x = '') => get(P, p, x) || x; const own = !uid; let prog = d.progress, step = 0;
  const sec = (title, body, id = '') => `<section class="card pf-sec" ${id ? `id="${id}"` : ''}>${title ? `<h3>${esc(title)}</h3>` : ''}${body}</section>`;
  const INST = [...new Set([...O.ptn, ...O.ikatan_dinas])].filter((x) => x !== 'Lainnya').sort((x, y) => x.localeCompare(y, 'id')).concat('Lainnya');
  const photoCard = (kind, title, hint, tall) => `<div class="card pf-photo"><h3>${title} ${tall ? '<span class="opt">Opsional</span>' : '<span class="req">*</span>'}</h3><div class="pf-prev${tall ? ' tall' : ''}" data-prev="${kind}"></div><div class="small muted" style="margin:8px 0 12px">${hint}</div><div class="acts" style="justify-content:flex-start"><label class="btn ghost sm" style="cursor:pointer">${icon('upload')} Unggah foto<input type="file" accept="image/*,.heic,.heif" hidden data-file="${kind}"></label><button type="button" class="btn ghost sm" data-del="${kind}">${icon('x')} Hapus</button></div><div class="small" data-perr="${kind}" style="color:var(--error);margin-top:6px"></div></div>`;

  el.innerHTML = `${uid ? `<div class="alert info" style="margin-bottom:14px">Anda (administrator) sedang mengubah profil <b>${esc(d.account.name)}</b>. <a href="#/settings">← Kembali ke Pengaturan</a></div>` : ''}
  <div class="card pf-top"><div class="pf-avatar" id="pf-av"></div><div class="pf-who"><div class="pf-name">${esc(d.account.name)}</div><div class="muted small">${esc(d.account.member_no || 'Belum bernomor')} · ${esc(angLabel(d.account.angkatan))} · ${esc(ROLE[d.account.role])}</div></div>
    <div class="pf-prog"><div class="small muted">Kelengkapan profil</div><div class="pf-bar"><i id="pf-bar"></i></div><div class="small" id="pf-pct"></div></div></div>
  <div class="alert info pf-buka" id="pf-buka" hidden></div>
  <nav class="pf-steps" id="pf-steps" aria-label="Bagian profil"></nav>
  <form id="pf" novalidate><div class="pf-head"><div class="small muted" id="pf-no"></div><h2 id="pf-title"></h2><p class="muted" id="pf-desc"></p></div>
  <div class="alert err" id="pf-err" role="alert" hidden></div><div class="alert warn" id="pf-miss" role="status" hidden></div>
  <div data-step="0" hidden>
  ${d.account.email ? '' : `<div class="alert warn" style="margin-bottom:14px">${uid ? 'Akun ini belum punya email. Isi lewat <a href="#/settings">Pengaturan, tab Pengguna</a>.' : 'Akun Anda belum punya email. <a href="#/akun"><b>Tambahkan email di menu Akun</b></a> agar profil bisa 100% lengkap.'}</div>`}
  ${sec('', `<div class="fgrid">${f('Nama Lengkap *', inp('full_name', d.account.name, { max: 100 }), '', 'Tulis nama saja, tanpa gelar. Setiap kata diawali huruf kapital; tanpa tanda hubung (-), titik (.), atau apostrof (\').')}${f('Nama Panggilan *', inp('identity.nama_panggilan', val('identity.nama_panggilan'), { max: 50 }))}
    ${f('Gelar Depan', inp('identity.gelar_depan', val('identity.gelar_depan'), { max: 30, ph: 'mis. Dr., Ir., drg.' }))}${f('Gelar Belakang', inp('identity.gelar_belakang', val('identity.gelar_belakang'), { max: 50, ph: 'mis. S.Kom., M.T.' }))}
    ${f('Nomor Anggota', `<input class="in" value="${esc(d.account.member_no || '')}" placeholder="Belum diberikan" disabled>`, '', 'Diberikan oleh administrator.')}${f('Angkatan *', `<select class="in" name="angkatan">${angOpts(d.account.angkatan, 'Pilih angkatan…')}</select>`)}
    ${f('Jenis Kelamin *', radios('identity.jenis_kelamin', O.jenis_kelamin.map((x) => [x, x]), val('identity.jenis_kelamin')))}${f('Agama *', sel('identity.agama', O.agama, val('identity.agama'), 'Pilih agama…'))}${f('Golongan Darah *', radios('identity.golongan_darah', O.golongan_darah.map((x) => [x, x]), val('identity.golongan_darah')))}
    ${f('Tempat Lahir *', inp('identity.tempat_lahir', val('identity.tempat_lahir'), { ph: 'Kota/kabupaten tempat lahir' }))}${f('Tanggal Lahir *', `<input class="in" type="date" name="identity.tanggal_lahir" value="${esc(val('identity.tanggal_lahir'))}" min="1930-01-01" max="${today()}">`, '', 'Hanya tanggal dan bulan yang tampil untuk alumni lain.')}
    ${f('Nomor WhatsApp *', inp('identity.whatsapp', val('identity.whatsapp'), { type: 'tel', ph: '0812xxxxxxxx', max: 20 }))}${f('Jurusan di SMA *', sel('identity.jurusan_sma', O.jurusan_sma, val('identity.jurusan_sma'), 'Pilih jurusan…'))}${f('Status Perkawinan *', sel('identity.status_kawin', O.status_kawin, val('identity.status_kawin'), 'Pilih status…'))}</div>`)}
  </div>
  <div data-step="1" hidden>
  <div class="pf-photos">${photoCard('photo', 'Foto Profil', 'Foto wajah yang jelas, disarankan rasio 4:5. Foto besar dikompres otomatis.')}${photoCard('seremoni', 'Foto Seremoni (Full Body)', 'Foto seluruh badan berpakaian seremoni, tampak depan.', true)}</div>
  </div>
  <div data-step="2" hidden>
  ${sec('Domisili Terkini', addrHtml('dom', 'Tempat tinggal sekarang', { req: true, ln: 'loc-dom' }))}
  ${sec('Alamat Asal', addrHtml('ktp', 'Daerah asal di Indonesia', { req: true }))}
  </div>
  <div data-step="3" hidden>
  ${sec('', `<label class="f">Apakah menempuh atau pernah menempuh pendidikan lanjut setelah SMA (Ikatan Dinas atau Perguruan Tinggi)? <span class="req">*</span></label>${radios('edu_ada', YN, P.edu_ada || (P.education?.length ? 'ya' : ''))}<div id="edu-w" hidden style="margin-top:14px"><div id="edus"></div><button type="button" class="btn ghost sm" id="edu-add" style="margin-top:12px">${icon('plus')} Tambah pendidikan lanjut</button></div>`)}
  </div>
  <div data-step="4" hidden>
  ${sec('', `<label class="f">Apakah sedang atau pernah bekerja? <span class="req">*</span></label>${radios('jobs_ada', YN, P.jobs_ada || (P.jobs?.length ? 'ya' : ''))}<div id="job-w" hidden style="margin-top:14px"><div id="jobs"></div><button type="button" class="btn ghost sm" id="job-add" style="margin-top:12px">${icon('plus')} Tambah pekerjaan</button></div>`)}
  </div>
  <div data-step="5" hidden>
  ${sec('', `<p class="small muted" style="margin:0 0 10px">Boleh dikosongkan (maksimal 5); bila ditambahkan, detail dan tahun wajib diisi.</p><div id="ach"></div><button type="button" class="btn ghost sm" id="ach-add" style="margin-top:12px">${icon('plus')} Tambah pencapaian</button>`)}
  </div>
  <div data-step="6" hidden>
  ${sec('Riwayat Organisasi SMA Kebangsaan', `<label class="f">Apakah pernah aktif di organisasi di SMA Kebangsaan? <span class="req">*</span></label>${radios('orgs_sma_ada', YN, P.orgs_sma_ada || '')}<div id="sma-w" hidden style="margin-top:14px"><div id="orgs-sma"></div><button type="button" class="btn ghost sm" id="sma-add" style="margin-top:12px">${icon('plus')} Tambah organisasi</button></div>`)}
  ${sec('Organisasi Lain', `<label class="f">Apakah aktif di organisasi lain? <span class="req">*</span></label>${radios('orgs_ada', YN, P.orgs_ada || '')}<div id="org-w" hidden style="margin-top:14px"><div id="orgs"></div><button type="button" class="btn ghost sm" id="org-add" style="margin-top:12px">${icon('plus')} Tambah organisasi</button></div>`)}
  ${sec('Kontribusi Sosial', `<label class="f">Apakah pernah melakukan kontribusi sosial? <span class="req">*</span></label>${radios('kontribusi_ada', YN, P.kontribusi_ada || (P.kontribusi?.length ? 'ya' : ''))}<div id="kon-w" hidden style="margin-top:14px"><div id="kon"></div><button type="button" class="btn ghost sm" id="kon-add" style="margin-top:12px">${icon('plus')} Tambah kontribusi sosial</button></div>`)}
  </div>
  <div data-step="7" hidden>
  ${sec('', `<label class="f">Hobi <span class="req">*</span></label><div class="chips" id="hobi">${O.hobi.map((h) => `<label class="chip-c"><input type="checkbox" value="${esc(h)}" ${(P.interests?.hobi || []).includes(h) ? 'checked' : ''}><span>${esc(h)}</span></label>`).join('')}</div>
    <div id="hobi-lain" style="margin-top:12px" ${(P.interests?.hobi || []).includes('Lainnya') ? '' : 'hidden'}>${f('Hobi Lainnya *', inp('interests.hobi_lain', val('interests.hobi_lain'), { max: 100 }))}</div>
    <label class="f" style="margin-top:18px">Minat (bidang yang Anda kuasai atau antusias) <span class="req">*</span></label><div class="chips" id="minat">${O.minat.map((h) => `<label class="chip-c"><input type="checkbox" value="${esc(h)}" ${(P.interests?.minat || []).includes(h) ? 'checked' : ''}><span>${esc(h)}</span></label>`).join('')}</div>
    <div id="minat-lain" style="margin-top:12px" ${(P.interests?.minat || []).includes('Lainnya') ? '' : 'hidden'}>${f('Minat Lainnya *', inp('interests.minat_lain', val('interests.minat_lain'), { max: 100 }))}</div>
    <div class="fgrid" style="margin-top:16px">${f('Karier Impian (opsional)', inp('interests.karir_impian', val('interests.karir_impian'), { max: 100 }))}${f('Kalimat Motivasi (opsional)', inp('interests.motivasi', val('interests.motivasi'), { max: 200, ph: 'Tampil di kartu profil Anda' }))}</div>`)}
  </div>
  <div data-step="8" hidden>
  ${sec('', `<div class="fgrid">${f('Nama Kontak *', inp('emergency.nama', val('emergency.nama')))}${f('Hubungan *', sel('emergency.hubungan', O.hubungan, val('emergency.hubungan'), 'Pilih hubungan…'))}${f('Nomor WhatsApp *', inp('emergency.whatsapp', val('emergency.whatsapp'), { type: 'tel', max: 20 }))}</div>`)}
  </div>
  <div data-step="9" hidden>
  ${sec('Media Sosial', `<div id="sos"></div><button type="button" class="btn ghost sm" id="sos-add">${icon('plus')} Tambah media sosial</button>`)}
  ${sec('Privasi Kontak', `<p class="small muted" style="margin:0 0 10px">Email dan media sosial Anda tampil di direktori alumni. Kontak berikut dapat Anda sembunyikan dari alumni lain:</p><div style="display:grid;gap:10px"><label class="chk"><input type="checkbox" name="identity.sembunyikan_wa" ${val('identity.sembunyikan_wa', val('identity.sembunyikan_kontak', false)) ? 'checked' : ''}> Sembunyikan nomor WhatsApp saya</label><label class="chk"><input type="checkbox" name="identity.sembunyikan_tiktok" ${val('identity.sembunyikan_tiktok', val('identity.sembunyikan_kontak', false)) ? 'checked' : ''}> Sembunyikan TikTok saya</label></div>`)}
  </div>
  <div class="pf-save"><button class="btn ghost" id="pf-back" type="button">${icon('chevleft')} Kembali</button><span class="small muted" id="pf-saved">${d.updated_at ? '<span class="pf-lama">Terakhir disimpan</span> ' + esc(d.updated_at.slice(8, 10) + '/' + d.updated_at.slice(5, 7) + '/' + d.updated_at.slice(0, 4) + ' ' + d.updated_at.slice(11, 16)) : ''}</span><button class="btn" id="pf-next" type="submit"></button></div></form>`;

  const form = el.querySelector('#pf'); eyeify(el);
  /* foto: pas foto + foto seremoni */
  const PH = { photo: d.photo, seremoni: d.photo2 };
  const drawPhoto = () => { for (const k of ['photo', 'seremoni']) { const u = PH[k]; el.querySelector(`[data-prev=${k}]`).innerHTML = u ? `<img src="${photoUrl(u)}" alt="">` : '<div class="pf-none">Belum ada foto</div>'; el.querySelector(`[data-del=${k}]`).hidden = !u; }
    el.querySelector('#pf-av').innerHTML = PH.photo ? `<img src="${photoUrl(PH.photo)}" alt="">` : esc(d.account.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()); };
  drawPhoto();
  const purl = (k) => '/api/profile/photo' + (Q ? Q + '&' : '?') + 'kind=' + k;
  el.querySelectorAll('[data-file]').forEach((inpf) => { inpf.onchange = async (e) => {
    const k = inpf.dataset.file; const file = e.target.files[0]; e.target.value = ''; if (!file) return; const err = el.querySelector(`[data-perr=${k}]`); err.textContent = '';
    if (file.size > MAX_UPLOAD) { err.textContent = 'Foto terlalu besar (maksimal 25 MB sebelum dikompres)'; return; }
    try { let blob = await compressImage(file, k === 'photo' ? 1600 : 1400); if (k === 'photo') { blob = await cropCircle(blob); if (!blob) return; } const fd = new FormData(); fd.append('file', blob, 'foto.jpg'); const r = await fetch(purl(k), { method: 'POST', body: fd, credentials: 'same-origin' }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Unggah gagal'); PH[k] = j.file; err.textContent = ''; drawPhoto(); setProg(j.progress); if (own && k === 'photo') { state.photo = j.file; const av = document.getElementById('av'); if (av) av.innerHTML = `<img src="${photoUrl(j.file)}" alt="">`; } toast('Foto diperbarui'); }
    catch (er) { err.textContent = er.message; }
  }; });
  el.querySelectorAll('[data-del]').forEach((b) => { b.onclick = async () => { const k = b.dataset.del; if (!(await confirmBox({ title: 'Hapus foto', message: 'Hapus foto ini?', confirmText: 'Hapus', danger: true }))) return; const j = await api(purl(k).slice(4), { method: 'DELETE' }); PH[k] = null; setProg(j.progress); if (own && k === 'photo') state.photo = null; drawPhoto(); }; });

  /* daftar berulang */
  const EDU = repeater(form.querySelector('#edus'), form.querySelector('#edu-add'), P.education || [], { max: 5,
    html: (it) => `<input type="hidden" data-f="kategori" value="${esc(it.kategori || '')}"><div class="fgrid">${f('Jenjang *', sel('', O.jenjang, it.jenjang, 'Pilih jenjang…', 'jenjang'))}${f('Institusi *', sel('', INST, it.institusi, 'Ketik nama atau singkatan kampus…', 'institusi'), '', 'Belum ada di daftar? Pilih Lainnya.')}<div class="full" data-lainw ${it.institusi === 'Lainnya' ? '' : 'hidden'}>${f('Nama Institusi *', inp('', it.institusi_lain || '', { d: 'institusi_lain', max: 120 }), '', 'Tulis nama lengkap. Contoh: Universitas Gadjah Mada, bukan UGM.')}</div>${f('Fakultas *', inp('', it.fakultas || '', { d: 'fakultas', max: 100, ph: 'mis. Fakultas Teknik' }))}${f('Jurusan / Program Studi *', inp('', it.jurusan || '', { d: 'jurusan', max: 100, ph: 'mis. Teknik Informatika' }))}${period(it, 'saat_ini', 'Masih menempuh pendidikan', 10)}</div>`,
    read: (r) => ({ kategori: rv(r, 'kategori'), jenjang: rv(r, 'jenjang'), institusi: rv(r, 'institusi'), institusi_lain: rv(r, 'institusi_lain'), fakultas: rv(r, 'fakultas'), jurusan: rv(r, 'jurusan'), mulai: ry(r, 'mulai'), selesai: ry(r, 'selesai'), saat_ini: rc(r, 'saat_ini') }),
    after: (b) => b.querySelectorAll('[data-row]').forEach((r) => { wirePeriod(r, 'saat_ini'); const ins = r.querySelector('[data-f=institusi]'); ins.addEventListener('change', () => { r.querySelector('[data-lainw]').hidden = ins.value !== 'Lainnya'; }); }) });
  const lainOf = (list, v) => (v && !list.includes(v) ? v : '');
  const cbSel = (k, list, v) => `<select class="in" data-f="${k}_pil">${opts([...list, 'Lainnya'], v ? (list.includes(v) ? v : 'Lainnya') : '', 'Pilih atau ketik untuk mencari…')}</select>`;
  const pil = (r, k) => { const v = rv(r, k + '_pil'); return v === 'Lainnya' ? rv(r, k + '_lain') : v; };
  const bare = (x) => (x?.luar_negeri || x?.prov ? x : {});
  const JOBS = repeater(form.querySelector('#jobs'), form.querySelector('#job-add'), P.jobs || [], { max: 5,
    html: (it, i) => `<div class="fgrid">${f('Perusahaan / Instansi *', inp('', it.perusahaan || '', { d: 'perusahaan', max: 150, ph: 'Ketik nama instansi…' }), 'full', 'Tulis nama lengkap, bukan singkatan. Bila sudah pernah diisi alumni lain, pilih dari saran yang muncul.')}${f('Posisi *', inp('', it.jabatan || '', { d: 'jabatan', max: 100, ph: 'mis. Analis Data' }))}${f('Bagian *', inp('', it.bagian || '', { d: 'bagian', max: 150, ph: 'mis. Direktorat Sumber Daya Manusia' }), '', 'Direktorat, bidang, departemen, atau kantor cabang.')}${f('Sektor Industri *', sel('', O.sektor_industri, it.sektor, 'Pilih atau ketik sektor…', 'sektor'))}${f('Tipe *', sel('', O.tipe_kerja, it.tipe, 'Pilih tipe…', 'tipe'))}
      ${uid ? f('Kategori Pekerjaan (khusus admin)', sel('', O.kategori_kerja, it.kategori, 'Belum dikategorikan', 'kategori')) : `<input type="hidden" data-f="kategori" value="${esc(it.kategori || '')}">`}${period(it, 'masih', 'Masih bekerja di sini')}<label class="chk full"><input type="checkbox" data-f="remote" ${it.remote ? 'checked' : ''}> Kerja remote (jarak jauh)</label></div>${addrHtml('job', 'Lokasi kerja (opsional)', { depth: 2, ln: `loc-job-${i}` })}`,
    read: (r) => ({ kategori: rv(r, 'kategori'), jabatan: rv(r, 'jabatan'), perusahaan: rv(r, 'perusahaan'), bagian: rv(r, 'bagian'), sektor: rv(r, 'sektor'), tipe: rv(r, 'tipe'), mulai: ry(r, 'mulai'), selesai: ry(r, 'selesai'), masih: rc(r, 'masih'), remote: rc(r, 'remote'), ...getAddr(r.querySelector('[data-addr]')) }),
    after: (b, list) => b.querySelectorAll('[data-row]').forEach((r, i) => { wirePeriod(r, 'masih'); wireAddr(r.querySelector('[data-addr]'), bare(list[i])).catch(() => {}); const p = r.querySelector('[data-f=perusahaan]'), was = low(p.value);
      sgEnhance(p, OK.perusahaan); sgEnhance(r.querySelector('[data-f=bagian]'), OK.bagian); if (!uid) p.addEventListener('change', () => { if (low(p.value) !== was) r.querySelector('[data-f=kategori]').value = ''; }); /* instansi berganti: kategori lama tidak berlaku lagi, dirapikan admin */ }) });
  const ORGS = repeater(form.querySelector('#orgs'), form.querySelector('#org-add'), P.orgs || [], { max: 5,
    html: (it) => `<div class="fgrid">${f('Nama Organisasi *', inp('', it.nama || '', { d: 'nama', max: 150 }))}${f('Posisi *', inp('', it.posisi || '', { d: 'posisi', max: 100 }))}${period(it, 'masih', 'Masih aktif')}</div>`,
    read: (r) => ({ nama: rv(r, 'nama'), posisi: rv(r, 'posisi'), mulai: ry(r, 'mulai'), selesai: ry(r, 'selesai'), masih: rc(r, 'masih') }),
    after: (b) => b.querySelectorAll('[data-row]').forEach((r) => wirePeriod(r, 'masih')) });
  const SMA = repeater(form.querySelector('#orgs-sma'), form.querySelector('#sma-add'), P.orgs_sma || [], { max: 5,
    html: (it) => `<div class="fgrid">${f('Nama Organisasi *', cbSel('nama', OK.org_sma, it.nama), '', 'Belum ada di daftar? Pilih Lainnya.')}<div data-lainw ${lainOf(OK.org_sma, it.nama) ? '' : 'hidden'}>${f('Nama Organisasi (Lainnya) *', inp('', lainOf(OK.org_sma, it.nama), { d: 'nama_lain', max: 150 }))}</div>${f('Posisi *', inp('', it.posisi || '', { d: 'posisi', max: 100 }))}${period(it, null)}</div>`,
    read: (r) => ({ nama: pil(r, 'nama'), posisi: rv(r, 'posisi'), mulai: ry(r, 'mulai'), selesai: ry(r, 'selesai'), masih: false }),
    after: (b) => b.querySelectorAll('[data-row]').forEach((r) => { wirePeriod(r); const s = r.querySelector('[data-f=nama_pil]'); cbEnhance(s); s.addEventListener('change', () => { r.querySelector('[data-lainw]').hidden = s.value !== 'Lainnya'; }); }) });
  /* media sosial: satu baris per akun */
  const so = P.social || {}; const akun = d.sosmed.flatMap(([k]) => (k === 'lainnya' ? (so.lainnya || []).map((x) => ({ platform: k, ...x })) : so[k] ? [{ platform: k, akun: /^https?:/.test(so[k]) ? so[k] : '@' + so[k] }] : []));
  const SOS = repeater(form.querySelector('#sos'), form.querySelector('#sos-add'), akun, { max: 10,
    html: (it) => `<div class="fgrid">${f('Media sosial *', sel('', d.sosmed, it.platform, 'Pilih media sosial…', 'platform'))}<div data-lainw ${it.platform === 'lainnya' ? '' : 'hidden'}>${f('Nama media sosial *', inp('', it.nama || '', { d: 'nama', max: 30, ph: 'mis. YouTube' }))}</div>${f('Akun *', inp('', it.akun || '', { d: 'akun', max: 250, ph: PH_SOS[it.platform] || '@namaanda' }))}</div>`,
    read: (r) => ({ platform: rv(r, 'platform'), nama: rv(r, 'nama'), akun: rv(r, 'akun') }),
    after: (b) => b.querySelectorAll('[data-row]').forEach((r) => { const s = r.querySelector('[data-f=platform]'); s.addEventListener('change', () => { r.querySelector('[data-lainw]').hidden = s.value !== 'lainnya'; r.querySelector('[data-f=akun]').placeholder = PH_SOS[s.value] || '@namaanda'; }); }) });
  const ACH = repeater(form.querySelector('#ach'), form.querySelector('#ach-add'), P.achievements || [], { max: 5,
    html: (it) => `<div class="fgrid">${f('Detail pencapaian / penghargaan *', inp('', it.detail || '', { d: 'detail', max: 200 }), 'full')}${f('Tahun *', inp('', it.tahun || '', { d: 'tahun', max: 4, mode: 'numeric', ph: 'mis. 2020' }))}</div>`,
    read: (r) => ({ detail: rv(r, 'detail'), tahun: rv(r, 'tahun') }) });

  const KON = repeater(form.querySelector('#kon'), form.querySelector('#kon-add'), P.kontribusi || [], { max: 5,
    html: (it) => `<div class="fgrid">${f('Deskripsi singkat *', inp('', it.deskripsi || '', { d: 'deskripsi', max: 150 }), 'full')}${f('Keterangan *', `<textarea class="in" data-f="keterangan" maxlength="500">${esc(it.keterangan || '')}</textarea>`, 'full')}${f('Tahun *', inp('', it.tahun || '', { d: 'tahun', max: 4, mode: 'numeric', ph: 'mis. 2020' }))}</div>`,
    read: (r) => ({ deskripsi: rv(r, 'deskripsi'), keterangan: rv(r, 'keterangan'), tahun: rv(r, 'tahun') }) });

  /* alamat: satu domisili terkini dan alamat asal (dimuat di belakang; tidak menahan formulir) */
  const A = P.address || {}, legacy = A.same_as_ktp ? A.ktp : A.domisili;
  const domL = A.domisili_list || (legacy ? [{ ...legacy, saat_ini: true }] : []); const domCur = domL.find((x) => x.saat_ini) || domL[domL.length - 1] || null;
  const dom = form.querySelector('[data-addr=dom]'), ktp = form.querySelector('[data-addr=ktp]'); for (const [r, v] of [[dom, domCur], [ktp, A.ktp]]) wireAddr(r, v).catch(() => toast('Daftar wilayah gagal dimuat. Muat ulang halaman sebelum mengubah alamat.', 'error'));
  cbAll(form);

  /* tampilkan/sembunyikan bagian bersyarat */
  const yn = (name, wrap) => { const sync = () => { form.querySelector(wrap).hidden = form.querySelector(`[name=${name}]:checked`)?.value !== 'ya'; }; form.querySelectorAll(`[name=${name}]`).forEach((r) => r.addEventListener('change', sync)); sync(); };
  yn('edu_ada', '#edu-w'); yn('jobs_ada', '#job-w'); yn('kontribusi_ada', '#kon-w'); yn('orgs_sma_ada', '#sma-w'); yn('orgs_ada', '#org-w');
  const minat = form.querySelector('#minat'); minat.addEventListener('change', () => { form.querySelector('#minat-lain').hidden = !minat.querySelector('[value=Lainnya]').checked; });
  const hobi = form.querySelector('#hobi'); hobi.addEventListener('change', () => { form.querySelector('#hobi-lain').hidden = !hobi.querySelector('[value=Lainnya]').checked; });

  /* kumpulkan isian → payload */
  function collect(draft) {
    const b = { draft, identity: {}, social: {}, emergency: {}, interests: {} };
    form.querySelectorAll('[name]').forEach((x) => {
      if ('loc' in x.dataset || (x.type === 'radio' && !x.checked) || x.disabled) return; const v = x.type === 'checkbox' ? x.checked : x.value.trim(); const path = x.name.split('.'); let o = b; path.slice(0, -1).forEach((k) => { o = o[k] = o[k] || {}; }); o[path.at(-1)] = v;
    });
    b.interests.hobi = [...hobi.querySelectorAll('input:checked')].map((x) => x.value); b.interests.minat = [...minat.querySelectorAll('input:checked')].map((x) => x.value);
    b.education = EDU.get(); b.jobs = JOBS.get(); b.orgs = ORGS.get(); b.orgs_sma = SMA.get(); b.achievements = ACH.get(); b.kontribusi = KON.get();
    b.address = { ktp: getAddr(ktp), domisili_list: [{ ...getAddr(dom), saat_ini: true }] }; b.social.akun = SOS.get();
    if (draft && step !== 0 && b.full_name === d.account.name) delete b.full_name; // nama lama yang belum sesuai aturan tidak menahan halaman lain
    return b;
  }
  const refresh = async () => { if (own) await refreshMe(); };

  /* ----- halaman per bagian: tersimpan setiap berpindah ----- */
  const $ = (q) => el.querySelector(q); const er = $('#pf-err'), ms = $('#pf-miss'), next = $('#pf-next'); let dirty = false, warned = false;
  const bag = () => prog.bagian[step];
  function drawSteps() {
    $('#pf-steps').innerHTML = STEPS.map(([k, l], i) => { const x = prog.bagian.find((y) => y.key === k); const st = !x.total ? '' : x.missing.length ? ' todo' : ' done'; return `<button type="button" class="pf-st${st}${i === step ? ' on' : ''}" data-go="${i}" ${i === step ? 'aria-current="step"' : ''}><i>${st === ' done' ? icon('check') : i + 1}</i><span>${l}</span>${x.total ? `<span class="sr">${x.missing.length ? x.missing.length + ' isian wajib kosong' : 'lengkap'}</span>` : ''}</button>`; }).join('');
    const nav = $('#pf-steps'), on = nav.querySelector('.on'); if (on) nav.scrollTo({ left: on.offsetLeft - (nav.clientWidth - on.offsetWidth) / 2, behavior: 'smooth' });
  }
  /* menu yang terbuka menurut isian terbaru (syaratnya sama dengan server/akses.js); mengabari saat ada menu yang baru terbuka */
  const terbuka = (sy) => sy === 'buka' || !prog.kosong || (sy === 'dasar' && ['identitas', 'foto', 'alamat'].every((k) => !prog.bagian.find((x) => x.key === k).missing.length));
  const nm = (l) => (l.length > 1 ? l.slice(0, -1).join(', ') + ', dan ' + l[l.length - 1] : l.join('')); let lama = null;
  function drawBuka() {
    if (!own || state.user.role === 'admin') return; const M = menus(), kunci = M.filter((m) => !terbuka(m.syarat)); const b = $('#pf-buka'), tahap = kunci.some((m) => m.syarat === 'dasar') ? 'dasar' : 'penuh'; const l = kunci.filter((m) => m.syarat === tahap).map((m) => m.label);
    b.hidden = !l.length; b.innerHTML = `${tahap === 'dasar' ? 'Lengkapi <b>Identitas, Foto, dan Alamat</b>' : 'Lengkapi <b>semua bagian</b>'} untuk membuka ${esc(nm(l))}.`;
    const baru = lama ? M.filter((m) => lama.has(m.id) && !kunci.includes(m)).map((m) => m.label) : []; if (baru.length) toast(`Menu terbuka: ${nm(baru)}`); if (lama && lama.size !== kunci.length) refreshMe().catch(() => {}); lama = new Set(kunci.map((m) => m.id));
  }
  function setProg(p) { if (!p) return; prog = p; drawBuka(); $('#pf-bar').style.width = p.pct + '%'; $('#pf-pct').textContent = p.pct + '%' + (p.kosong ? ` · ${p.kosong} isian wajib lagi` : ' · lengkap'); drawSteps(); }
  const label = () => { next.innerHTML = step === STEPS.length - 1 ? 'Selesai' : warned ? 'Lewati dulu' : `Lanjut ${icon('chevright')}`; };
  function show(i, scroll = true) {
    bersih(); step = i; warned = false; er.hidden = ms.hidden = true; form.querySelectorAll('[data-step]').forEach((x) => { x.hidden = +x.dataset.step !== i; });
    $('#pf-no').textContent = `Langkah ${i + 1} dari ${STEPS.length}`; $('#pf-title').textContent = STEPS[i][1]; $('#pf-desc').textContent = STEPS[i][2]; $('#pf-back').style.visibility = i ? '' : 'hidden'; label(); drawSteps();
    if (scroll) $('#pf-steps').scrollIntoView({ block: 'start' });
  }
  /* ----- tanda pada kolom yang bermasalah: teks pesan server dicocokkan dengan label isiannya ----- */
  const nmL = (l) => low([...l.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join(' '));
  const labels = (root) => [...root.querySelectorAll('label.f')].filter((l) => { const h = l.parentElement.closest('[hidden]'); return !h || 'step' in h.dataset; });
  const BARIS = [[/organisasi sma/i, '#orgs-sma', 'orgs_sma_ada'], [/organisasi/i, '#orgs', 'orgs_ada'], [/pendidikan/i, '#edus', 'edu_ada'], [/pekerjaan/i, '#jobs', 'jobs_ada'], [/pencapaian/i, '#ach'], [/kontribusi/i, '#kon', 'kontribusi_ada']];
  const tanya = (nama) => form.querySelector(`[name=${nama}]`).closest('.chips').parentElement.querySelector('label.f');
  function kolomKurang(m) { // m: label isian wajib dari server, mis. "Pekerjaan 2: Posisi"
    const [, awal, no, isi] = /^(?:(.+?)(?: (\d+))?: )?(.+)$/.exec(m); let root = form;
    if (/^pilih Ya|^isi minimal/.test(isi)) { const b = BARIS.find(([re]) => re.test(awal)); return b?.[2] ? tanya(b[2]) : null; }
    if (no) root = form.querySelectorAll(`${BARIS.find(([re]) => re.test(awal))?.[1] || '#x'} > [data-row]`)[no - 1];
    else if (awal) root = { Domisili: dom, 'Alamat asal': ktp, 'Kontak darurat': form.querySelector('[data-step="8"]') }[awal];
    if (!root) return null; const l = labels(root), k = low(isi); return l.find((x) => nmL(x) === k) || l.find((x) => nmL(x).startsWith(k)) || (awal === 'Domisili' ? l[0] : null);
  }
  function kolomGalat(msg) { // msg: pesan galat server, mis. "Format email tidak valid"
    const t = ` ${low(msg)} `, no = /#(\d+)/.exec(msg)?.[1]; let roots = [form.querySelector(`[data-step="${step}"]`), form];
    const b = no && BARIS.find(([re]) => re.test(msg)); if (b) roots = [form.querySelectorAll(`${b[1]} > [data-row]`)[no - 1]]; else if (/kontak darurat/i.test(msg)) roots = [form.querySelector('[data-step="8"]')];
    const sos = d.sosmed.find(([, l]) => t.includes(` ${low(l)} `)); if (sos) { const r = [...form.querySelectorAll('#sos [data-row]')].filter((x) => rv(x, 'platform') === sos[0]).pop(); if (r) return r.querySelector('[data-f=akun]').parentElement.querySelector('label.f'); }
    for (const r of roots) { const l = r && labels(r).filter((x) => nmL(x) && t.includes(` ${nmL(x)} `)).sort((x, y) => nmL(y).length - nmL(x).length)[0]; if (l) return l; } return null;
  }
  const kontrol = (l) => document.getElementById(l.htmlFor) || l.parentElement.querySelector('input,select,textarea');
  const lingkup = (l) => (l.parentElement.matches('section') ? l.nextElementSibling.matches('.ferr') ? l.nextElementSibling.nextElementSibling : l.nextElementSibling : l.parentElement);
  let tanda = [];
  const lepas = (x) => { x.p.remove(); x.w.classList.remove('bad'); x.c?.removeAttribute('aria-invalid'); if (x.c) { if (x.h) x.c.setAttribute('aria-describedby', x.h); else x.c.removeAttribute('aria-describedby'); } };
  const bersih = () => { tanda.forEach(lepas); tanda = []; };
  function tandai(l, pesan) {
    const w = lingkup(l), c = kontrol(l), p = document.createElement('div'); p.className = 'ferr'; p.textContent = pesan; const h = c?.getAttribute('aria-describedby') || '';
    l.after(p); w.classList.add('bad'); if (c) { c.setAttribute('aria-invalid', 'true'); c.setAttribute('aria-describedby', `${idOf(p, 'e')} ${h}`.trim()); } tanda.push({ p, w, c, h });
  }
  const tuju = (x) => x.scrollIntoView({ behavior: 'smooth', block: 'center' });
  function tandaiKurang() { bersih(); bag().missing.forEach((m) => { if (m === 'Foto profil') { el.querySelector('[data-perr=photo]').textContent = 'Belum diisi'; return; } const l = kolomKurang(m); if (l && !tanda.some((x) => x.w === lingkup(l))) tandai(l, /pilih Ya/.test(m) ? 'Pilih Ya atau Tidak' : /minimal satu/.test(m) ? 'Isi minimal satu' : 'Belum diisi'); }); const a = form.querySelector('.ferr'); if (a) tuju(a.parentElement.matches('section') ? a : a.parentElement); return !!a; }
  form.addEventListener('input', (e) => { tanda = tanda.filter((x) => { if (x.w.isConnected && !x.w.contains(e.target)) return true; lepas(x); return false; }); });
  form.addEventListener('change', (e) => { tanda = tanda.filter((x) => { if (x.w.isConnected && !x.w.contains(e.target)) return true; lepas(x); return false; }); });
  const pendek = (l) => l.replace(/^Kontak darurat: /, '');
  async function save() {
    er.hidden = true;
    try { const b = collect(true); const r = await api('/profile' + Q, { method: 'PUT', body: b }); dirty = false; d.account.name = r.account.name; $('.pf-name').textContent = r.account.name; $('#pf-saved').textContent = 'Tersimpan'; setProg(r.progress); return true; }
    catch (e) { const l = el.isConnected && kolomGalat(e.message); if (l) { const s = +l.closest('[data-step]').dataset.step; if (s !== step) show(s, false); } bersih(); er.hidden = false; er.textContent = e.message; if (l) { tandai(l, e.message); kontrol(l)?.focus({ preventScroll: true }); tuju(l); } else tuju(er); return false; }
  }
  const go = async (i, btn) => { if (i === step) return; if (!dirty) return show(i); await busy(btn, async () => { if (await save()) show(i); }); };
  form.addEventListener('input', () => { dirty = true; $('#pf-saved').textContent = 'Belum disimpan'; if (warned) { warned = false; ms.hidden = true; label(); } });
  form.addEventListener('change', () => { dirty = true; $('#pf-saved').textContent = 'Belum disimpan'; });
  form.onsubmit = (e) => { e.preventDefault(); busy(next, async () => {
    const lewati = warned; if (dirty && !(await save())) return;
    if (step === STEPS.length - 1) {
      await refresh(); if (!prog.kosong) { toast('Profil Anda sudah lengkap'); if (own) location.hash = '#/home'; return; }
      ms.innerHTML = `Tersimpan. Masih ada ${prog.kosong} isian wajib yang kosong:<div class="pf-left">${prog.bagian.map((x, i) => (x.missing.length ? `<button type="button" class="btn ghost sm" data-go="${i}">${esc(STEPS[i][1])} (${x.missing.length})</button>` : '')).join('')}</div>`; ms.hidden = false; ms.scrollIntoView({ behavior: 'smooth', block: 'center' }); return;
    }
    const kurang = bag().missing; if (kurang.length && !lewati) { warned = true; ms.innerHTML = `<b>Belum diisi di halaman ini:</b> ${esc(kurang.map(pendek).join(', '))}.`; ms.hidden = false; label(); if (!tandaiKurang()) tuju(ms); return; }
    show(step + 1);
  }); };
  /* pindah menu atau menutup tab saat ada isian yang belum tersimpan */
  addEventListener('hashchange', async () => { if (dirty) toast((await save()) ? 'Isian profil tersimpan' : 'Isian profil belum tersimpan: ' + er.textContent, dirty ? 'error' : 'ok'); }, { once: true });
  const keluar = (e) => { if (!el.isConnected) return removeEventListener('beforeunload', keluar); if (dirty) e.preventDefault(); }; addEventListener('beforeunload', keluar);
  $('#pf-back').onclick = (e) => go(step - 1, e.currentTarget);
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (b) go(+b.dataset.go, b).then(() => { if (b.closest('.pf-left') && step === +b.dataset.go) tandaiKurang(); }); });
  setProg(d.progress); const minta = STEPS.findIndex(([k]) => k === tab), first = minta >= 0 ? minta : d.progress.bagian.findIndex((x) => x.missing.length); show(first < 0 ? 0 : first, false);
}
