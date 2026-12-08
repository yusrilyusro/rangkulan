import { ROLE, state, angLabel, angOpts, api, esc, icon, toast, busy, opts, eyeify, photoUrl, confirmBox, compressImage, modal, MAX_UPLOAD, avatar } from './core.js';
import { refreshMe } from './main.js';

const get = (o, path, d = '') => path.split('.').reduce((a, k) => (a == null ? a : a[k]), o) ?? d;
const LV = ['prov', 'kab', 'kec', 'kel']; const LBL = { prov: 'Provinsi', kab: 'Kota / Kabupaten', kec: 'Kecamatan', kel: 'Kelurahan' };
const cache = new Map();
const wil = async (parent = '') => { if (!cache.has(parent)) cache.set(parent, await api('/wilayah' + (parent ? `?parent=${parent}` : ''))); return cache.get(parent); };
const f = (label, inner, cls = '', hint = '') => { let req = false; if (/ \*$/.test(label)) { label = label.slice(0, -2); req = true; } return `<div class="${cls}"><label class="f">${esc(label)}${req ? ' <span class="req">*</span>' : ''}</label>${inner}${hint ? `<div class="hint">${esc(hint)}</div>` : ''}</div>`; };
const inp = (name, v, o = {}) => `<input class="in" ${name ? `name="${name}"` : ''} ${o.d ? `data-f="${o.d}"` : ''} value="${esc(v)}" ${o.type ? `type="${o.type}"` : ''} ${o.ph ? `placeholder="${esc(o.ph)}"` : ''} ${o.list ? `list="${o.list}"` : ''} maxlength="${o.max || 120}" ${o.mode ? `inputmode="${o.mode}"` : ''} autocomplete="off">`;
const sel = (name, list, v, ph, d) => `<select class="in" ${name ? `name="${name}"` : ''} ${d ? `data-f="${d}"` : ''}>${opts(list, v, ph)}</select>`;
const radios = (name, list, v) => `<div class="chips">${list.map(([k, l]) => `<label class="chip-c"><input type="radio" name="${name}" value="${esc(k)}" ${v === k ? 'checked' : ''}><span>${esc(l)}</span></label>`).join('')}</div>`;
const YN = [['ya', 'Ya'], ['tidak', 'Tidak']];
const today = () => new Date().toISOString().slice(0, 10);

/* ----- wilayah berantai (provinsi → kota/kab → kecamatan → kelurahan); depth = jumlah tingkat yang dipakai ----- */
const addrHtml = (id, title, a, { depth = 4, extra = '', req = false, detail = true, all = false } = {}) => `<fieldset class="addr" data-addr="${id}" data-depth="${depth}"><legend>${esc(title)}</legend>${extra}
  <div class="fgrid" data-lvgrid>${LV.slice(0, depth).map((lv) => f(LBL[lv] + (req && (all || (lv !== 'kec' && lv !== 'kel')) ? ' *' : ''), `<select class="in" data-lv="${lv}"><option value="">Pilih ${LBL[lv].toLowerCase()}…</option></select>`)).join('')}
  ${detail ? `${f('Kode Pos' + (all ? ' *' : ''), inp('', a?.kode_pos || '', { d: 'kode_pos', max: 5, mode: 'numeric', ph: '5 digit' }))}` : ''}</div></fieldset>`;
/* kolom ketik + daftar saring; nilai tetap disimpan di <select> tersembunyi, hanya pilihan dari daftar yang sah */
function cbSync(s) { const c = s._cb; if (!c) return; const o = s.selectedOptions[0]; c.input.value = s.value && o ? o.textContent : ''; c.input.disabled = s.disabled; c.input.placeholder = s.options[0]?.textContent || ''; }
function cbEnhance(s) {
  if (s._cb) return; const w = document.createElement('div'); w.className = 'cb'; const input = document.createElement('input'); input.className = 'in'; input.autocomplete = 'off'; const list = document.createElement('div'); list.className = 'cb-list'; list.hidden = true;
  s.style.display = 'none'; s.after(w); w.append(input, list); s._cb = { input, list };
  const render = (t) => { t = t.toLowerCase(); let it = [...s.options].filter((o) => o.value && o.textContent.toLowerCase().includes(t)); const none = !it.length; if (none) it = [...s.options].filter((o) => o.value === 'Lainnya'); list.innerHTML = it.length ? (none ? '<div class="cb-e">Tidak ada yang cocok. Pilih Lainnya bila belum ada.</div>' : '') + it.map((o) => `<div class="cb-o" data-v="${esc(o.value)}">${esc(o.textContent)}</div>`).join('') : '<div class="cb-e">Tidak ada yang cocok</div>'; list.hidden = false; };
  input.onfocus = () => { input.select(); render(''); }; input.oninput = () => render(input.value);
  list.onmousedown = (e) => { e.preventDefault(); const o = e.target.closest('.cb-o'); if (!o) return; s.value = o.dataset.v; list.hidden = true; cbSync(s); s.dispatchEvent(new Event('change')); input.blur(); };
  input.onblur = () => { list.hidden = true; cbSync(s); }; cbSync(s);
}
async function fillLevel(root, lv, parent, val) {
  const s = root.querySelector(`[data-lv=${lv}]`); if (!s) return; cbEnhance(s); s.disabled = true; s.innerHTML = '<option value="">Memuat…</option>';
  const list = await wil(parent); s.innerHTML = `<option value="">Pilih ${LBL[lv].toLowerCase()}…</option>` + list.map((x) => `<option value="${x.kode}">${esc(x.nama)}</option>`).join(''); s.disabled = false; if (val) s.value = val; cbSync(s);
}
function resetFrom(root, i) { for (let j = i; j < 4; j++) { const s = root.querySelector(`[data-lv=${LV[j]}]`); if (!s) continue; cbEnhance(s); s.innerHTML = `<option value="">Pilih ${LBL[LV[j]].toLowerCase()}…</option>`; s.disabled = true; cbSync(s); } }
async function setAddr(root, a) {
  const depth = +root.dataset.depth || 4;
  await fillLevel(root, 'prov', '', a?.prov?.kode);
  for (let i = 1; i < depth; i++) { const par = a?.[LV[i - 1]]?.kode; if (par) await fillLevel(root, LV[i], par, a?.[LV[i]]?.kode); else resetFrom(root, i); }
  const kp = root.querySelector('[data-f=kode_pos]'); if (kp) kp.value = a?.kode_pos || '';
}
function wireAddr(root) {
  const depth = +root.dataset.depth || 4; root.querySelectorAll('[data-lv]').forEach(cbEnhance);
  LV.slice(0, depth).forEach((lv, i) => root.querySelector(`[data-lv=${lv}]`).addEventListener('change', async (e) => { resetFrom(root, i + 1); if (e.target.value && i < depth - 1) await fillLevel(root, LV[i + 1], e.target.value); }));
}
const getAddr = (root) => ({ ...Object.fromEntries(LV.map((lv) => { const v = root.querySelector(`[data-lv=${lv}]`)?.value; return [lv, v ? { kode: v } : null]; })), kode_pos: root.querySelector('[data-f=kode_pos]')?.value.trim() || '' });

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
  const draw = (list) => { box.innerHTML = list.map((it, i) => `<div class="edu" data-row="${i}"><div class="edu-h"><b>#${i + 1}</b><button type="button" class="btn ghost sm" data-rm="${i}">${icon('x')} Hapus</button></div>${html(it, i)}</div>`).join(''); after?.(box, list); };
  const cur = () => [...box.querySelectorAll('[data-row]')].map((r) => read(r));
  box.addEventListener('change', (e) => { const w = e.target.closest('.mth'); if (!w) return; const m = w.querySelector('[data-m]').value, y = w.querySelector('[data-y]').value; w.querySelector('[data-f]').value = m && y ? `${y}-${m}` : ''; });
  draw(items);
  addBtn.onclick = () => { const l = cur(); if (l.length >= max) return toast(`Maksimal ${max} entri`, 'warn'); l.push({}); draw(l); };
  box.onclick = (e) => { const b = e.target.closest('[data-rm]'); if (!b) return; const l = cur(); l.splice(+b.dataset.rm, 1); draw(l); };
  return { get: cur };
}
const rv = (r, d) => r.querySelector(`[data-f=${d}]`)?.value.trim() || '';
const rc = (r, d) => !!r.querySelector(`[data-f=${d}]`)?.checked;
const BLN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const mth = (d, v) => { const [y, m] = (v || '').split('-'); const yr = new Date().getFullYear(); let ys = ''; for (let i = yr + 10; i >= 1960; i--) ys += `<option${String(i) === y ? ' selected' : ''}>${i}</option>`;
  return `<span class="mth"><select class="in" data-m><option value="">Bulan</option>${BLN.map((n, i) => { const k = String(i + 1).padStart(2, '0'); return `<option value="${k}"${m === k ? ' selected' : ''}>${n}</option>`; }).join('')}</select><select class="in" data-y><option value="">Tahun</option>${ys}</select><input type="hidden" data-f="${d}" value="${esc(v || '')}"></span>`; };
const period = (it, flag, lbl) => `<div class="per full">${f('Bulan & tahun mulai *', mth('mulai', it.mulai))}${f('Bulan & tahun selesai *', mth('selesai', it.selesai))}${flag ? `<label class="chk"><input type="checkbox" data-f="${flag}" ${it[flag] ? 'checked' : ''}> ${lbl}</label>` : ''}</div>`;
const wirePeriod = (r, flag) => { const c = flag && r.querySelector(`[data-f=${flag}]`), s = r.querySelector('[data-f=selesai]'); if (!c) return; const sync = () => { s.disabled = c.checked; const w = s.closest('.mth'); w.querySelectorAll('select').forEach((x) => { x.disabled = c.checked; if (c.checked) x.value = ''; }); if (c.checked) s.value = ''; }; c.addEventListener('change', sync); sync(); };

export default async function (el, { tab } = {}) {
  const uid = state.user.role === 'admin' && /^\d+$/.test(tab || '') && Number(tab) !== state.user.id ? Number(tab) : 0; const Q = uid ? `?uid=${uid}` : '';
  const d = await api('/profile' + Q); const OK = await api('/profile/opsi-kerja').catch(() => ({ perusahaan: [], bagian: [] })); const O = d.options; const P = d.profile || {}; let photo = d.photo; const val = (p, x = '') => get(P, p, x) || x; const own = !uid;
  const sec = (title, body, id = '') => `<section class="card pf-sec" ${id ? `id="${id}"` : ''}><h3>${esc(title)}</h3>${body}</section>`;
  const instOpts = (kat, v) => (kat ? opts(kat === 'Ikatan Dinas' ? O.ikatan_dinas : O.ptn, v, 'Pilih…') : '<option value="">Pilih kategori dulu…</option>');
  const photoCard = (kind, title, hint, tall) => `<div class="card pf-photo"><h3>${title} <span style="color:var(--error)">*</span></h3><div class="pf-prev${tall ? ' tall' : ''}" data-prev="${kind}"></div><div class="small muted" style="margin:8px 0 12px">${hint}</div><div class="acts" style="justify-content:flex-start"><label class="btn ghost sm" style="cursor:pointer">${icon('upload')} Unggah foto<input type="file" accept="image/*,.heic,.heif" hidden data-file="${kind}"></label><button type="button" class="btn ghost sm" data-del="${kind}">${icon('x')} Hapus</button></div><div class="small" data-perr="${kind}" style="color:var(--error);margin-top:6px"></div></div>`;

  el.innerHTML = `${uid ? `<div class="alert info" style="margin-bottom:14px">Anda (administrator) sedang mengubah profil <b>${esc(d.account.name)}</b>. <a href="#/settings">← Kembali ke Pengaturan</a></div>` : ''}
  <div class="pagehead"><div><h2>Profil</h2><p>Lengkapi profil agar teman seangkatan dapat menemukan Anda. Isian bertanda <span style="color:var(--error)">*</span> wajib diisi.</p></div></div>
  <div class="card pf-top"><div class="pf-avatar" id="pf-av"></div><div class="pf-who"><div class="pf-name">${esc(d.account.name)}</div><div class="muted small">${esc(d.account.member_no || 'Belum bernomor')} · ${esc(angLabel(d.account.angkatan))} · ${esc(ROLE[d.account.role])}</div></div>
    <div class="pf-prog"><div class="small muted">Kelengkapan profil</div><div class="pf-bar"><i id="pf-bar" style="width:${d.progress.pct}%"></i></div><div class="small" id="pf-pct">${d.progress.pct}%</div></div></div>
  <div class="pf-photos">${photoCard('photo', 'Pas Foto', 'Foto wajah yang jelas (jadi foto profil), disarankan rasio 4:5. Maksimal 3 MB (foto lebih besar dikompres otomatis).')}${photoCard('seremoni', 'Foto Seremoni (Full Body)', 'Foto seluruh badan berpakaian seremoni, tampak depan. Maksimal 3 MB (foto lebih besar dikompres otomatis).', true)}</div>
  <form id="pf" novalidate><div class="alert err" id="pf-err" hidden></div>
  ${sec('Identitas', `<div class="fgrid">${f('Nama Lengkap *', inp('full_name', d.account.name, { max: 100 }), '', 'Tulis nama saja, tanpa gelar. Setiap kata diawali huruf kapital; tanpa tanda hubung (-), titik (.), atau apostrof (\').')}${f('Nama Panggilan *', inp('identity.nama_panggilan', val('identity.nama_panggilan'), { max: 50 }))}
    ${f('Gelar Depan', inp('identity.gelar_depan', val('identity.gelar_depan'), { max: 30, ph: 'mis. Dr., Ir., drg.' }))}${f('Gelar Belakang', inp('identity.gelar_belakang', val('identity.gelar_belakang'), { max: 50, ph: 'mis. S.Kom., M.T.' }))}
    ${f('Nomor Anggota', `<input class="in" value="${esc(d.account.member_no || '')}" placeholder="Belum diberikan" disabled>`, '', 'Diberikan oleh administrator.')}${f('Angkatan *', `<select class="in" name="angkatan">${angOpts(d.account.angkatan, 'Pilih angkatan…')}</select>`)}
    ${f('Jenis Kelamin *', radios('identity.jenis_kelamin', O.jenis_kelamin.map((x) => [x, x]), val('identity.jenis_kelamin')))}${f('Agama *', sel('identity.agama', O.agama, val('identity.agama'), 'Pilih agama…'))}${f('Golongan Darah *', radios('identity.golongan_darah', O.golongan_darah.map((x) => [x, x]), val('identity.golongan_darah')))}
    ${f('Tempat Lahir *', inp('identity.tempat_lahir', val('identity.tempat_lahir'), { ph: 'Kota/kabupaten tempat lahir' }))}${f('Tanggal Lahir *', `<input class="in" type="date" name="identity.tanggal_lahir" value="${esc(val('identity.tanggal_lahir'))}" min="1930-01-01" max="${today()}">`, '', 'Hanya tanggal dan bulan yang tampil untuk anggota lain.')}
    ${f('Nomor WhatsApp *', inp('identity.whatsapp', val('identity.whatsapp'), { type: 'tel', ph: '0812xxxxxxxx', max: 20 }))}${f('Jurusan di SMA *', sel('identity.jurusan_sma', O.jurusan_sma, val('identity.jurusan_sma'), 'Pilih jurusan…'))}${f('Status Perkawinan *', sel('identity.status_kawin', O.status_kawin, val('identity.status_kawin'), 'Pilih status…'))}</div>`)}
  ${sec('Pendidikan Lanjut', `<label class="f">Apakah menempuh atau pernah menempuh pendidikan lanjut setelah SMA (Ikatan Dinas atau Perguruan Tinggi)? <span class="req">*</span></label>${radios('edu_ada', YN, P.edu_ada || (P.education?.length ? 'ya' : ''))}<div id="edu-w" hidden style="margin-top:14px"><div id="edus"></div><button type="button" class="btn ghost sm" id="edu-add" style="margin-top:12px">${icon('plus')} Tambah pendidikan lanjut</button></div>`)}
  ${sec('Pekerjaan', `<label class="f">Apakah sedang atau pernah bekerja? <span class="req">*</span></label>${radios('jobs_ada', YN, P.jobs_ada || (P.jobs?.length ? 'ya' : ''))}<div id="job-w" hidden style="margin-top:14px"><div id="jobs"></div><button type="button" class="btn ghost sm" id="job-add" style="margin-top:12px">${icon('plus')} Tambah pekerjaan</button></div>`)}
  ${sec('Riwayat Organisasi SMA Kebangsaan', `<label class="f">Apakah pernah aktif di organisasi di SMA Kebangsaan? <span class="req">*</span></label>${radios('orgs_sma_ada', YN, P.orgs_sma_ada || '')}<div id="sma-w" hidden style="margin-top:14px"><div id="orgs-sma"></div><button type="button" class="btn ghost sm" id="sma-add" style="margin-top:12px">${icon('plus')} Tambah organisasi</button></div>`)}
  ${sec('Organisasi Lain', `<label class="f">Apakah aktif di organisasi lain? <span class="req">*</span></label>${radios('orgs_ada', YN, P.orgs_ada || '')}<div id="org-w" hidden style="margin-top:14px"><div id="orgs"></div><button type="button" class="btn ghost sm" id="org-add" style="margin-top:12px">${icon('plus')} Tambah organisasi</button></div>`)}
  ${sec('Pencapaian dan Penghargaan', `<p class="small muted" style="margin:0 0 10px">Boleh dikosongkan (maksimal 5); bila ditambahkan, detail dan tahun wajib diisi.</p><div id="ach"></div><button type="button" class="btn ghost sm" id="ach-add" style="margin-top:12px">${icon('plus')} Tambah pencapaian</button>`)}
  ${sec('Kontribusi Sosial', `<label class="f">Apakah pernah melakukan kontribusi sosial? <span class="req">*</span></label>${radios('kontribusi_ada', YN, P.kontribusi_ada || (P.kontribusi?.length ? 'ya' : ''))}<div id="kon-w" hidden style="margin-top:14px"><div id="kon"></div><button type="button" class="btn ghost sm" id="kon-add" style="margin-top:12px">${icon('plus')} Tambah kontribusi sosial</button></div>`)}
  ${sec('Alamat', `${addrHtml('ktp', 'Alamat asal / sesuai KTP', val('address.ktp', null), { req: true, all: true })}<div style="height:16px"></div>${addrHtml('dom', 'Alamat domisili terkini', null, { req: true, all: true, extra: `<div class="fgrid">${f('Lokasi domisili *', '<select class="in" data-dloc><option value="id">Di Indonesia</option><option value="ln">Di luar Indonesia</option></select>')}</div><div class="fgrid" data-ln hidden>${f('Negara *', '<select class="in" data-f="negara"><option value="">Pilih negara…</option></select>')}${f('Kota *', inp('', '', { d: 'kota_ln', max: 60, ph: 'mis. Berlin' }))}</div>` })}`)}
  ${sec('Media Sosial', `<div class="fgrid">${f('Email *', inp('social.email', val('social.email', d.account.email || ''), { type: 'email', max: 120 }))}${f('Instagram *', inp('social.instagram', val('social.instagram') ? '@' + val('social.instagram') : '', { ph: '@namaanda', max: 80 }))}${f('LinkedIn', inp('social.linkedin', val('social.linkedin'), { ph: 'https://www.linkedin.com/in/namaanda', max: 250 }))}${f('TikTok', inp('social.tiktok', val('social.tiktok') ? '@' + val('social.tiktok') : '', { ph: '@namaanda', max: 80 }))}</div>`)}
  ${sec('Kontak Darurat', `<div class="fgrid">${f('Nama Kontak *', inp('emergency.nama', val('emergency.nama')))}${f('Hubungan *', sel('emergency.hubungan', O.hubungan, val('emergency.hubungan'), 'Pilih hubungan…'))}${f('Nomor WhatsApp *', inp('emergency.whatsapp', val('emergency.whatsapp'), { type: 'tel', max: 20 }))}</div><p class="small muted" style="margin:10px 0 0">Kontak darurat tidak ditampilkan di direktori.</p>`)}
  ${sec('Minat', `<label class="f">Hobi <span class="req">*</span></label><div class="chips" id="hobi">${O.hobi.map((h) => `<label class="chip-c"><input type="checkbox" value="${esc(h)}" ${(P.interests?.hobi || []).includes(h) ? 'checked' : ''}><span>${esc(h)}</span></label>`).join('')}</div>
    <div id="hobi-lain" style="margin-top:12px" ${(P.interests?.hobi || []).includes('Lainnya') ? '' : 'hidden'}>${f('Hobi Lainnya *', inp('interests.hobi_lain', val('interests.hobi_lain'), { max: 100 }))}</div>
    <label class="f" style="margin-top:18px">Minat (bidang yang Anda kuasai atau antusias) <span class="req">*</span></label><div class="chips" id="minat">${O.minat.map((h) => `<label class="chip-c"><input type="checkbox" value="${esc(h)}" ${(P.interests?.minat || []).includes(h) ? 'checked' : ''}><span>${esc(h)}</span></label>`).join('')}</div>
    <div id="minat-lain" style="margin-top:12px" ${(P.interests?.minat || []).includes('Lainnya') ? '' : 'hidden'}>${f('Minat Lainnya *', inp('interests.minat_lain', val('interests.minat_lain'), { max: 100 }))}</div>
    <div class="fgrid" style="margin-top:16px">${f('Karir Impian *', inp('interests.karir_impian', val('interests.karir_impian'), { max: 100 }))}${f('Kalimat Motivasi *', inp('interests.motivasi', val('interests.motivasi'), { max: 200, ph: 'Tampil di kartu profil Anda' }))}</div>`)}
  ${sec('Privasi Kontak', `<p class="small muted" style="margin:0 0 10px">Email dan Instagram Anda selalu tampil di direktori alumni. Anda dapat menyembunyikan kontak berikut dari anggota lain:</p><div style="display:grid;gap:10px"><label class="chk"><input type="checkbox" name="identity.sembunyikan_wa" ${val('identity.sembunyikan_wa', val('identity.sembunyikan_kontak', false)) ? 'checked' : ''}> Sembunyikan nomor WhatsApp saya</label><label class="chk"><input type="checkbox" name="identity.sembunyikan_tiktok" ${val('identity.sembunyikan_tiktok', val('identity.sembunyikan_kontak', false)) ? 'checked' : ''}> Sembunyikan TikTok saya</label></div>`)}
  <div class="pf-save"><span class="small muted">${d.updated_at ? 'Terakhir disimpan ' + esc(d.updated_at.slice(8, 10) + '/' + d.updated_at.slice(5, 7) + '/' + d.updated_at.slice(0, 4) + ' ' + d.updated_at.slice(11, 16)) : 'Belum pernah disimpan'}</span><button class="btn ghost" id="pf-draft" type="button">Simpan Sementara</button><button class="btn" id="pf-save" type="submit">Simpan Profil</button></div></form>
  ${own ? `<section class="card pf-sec" style="margin-top:20px"><h3>${icon('shield')} Keamanan: Ganti Kata Sandi</h3><div class="alert err" id="pw-err" hidden></div><div class="fgrid">${f('Kata sandi saat ini', '<input class="in" type="password" id="cp0" autocomplete="current-password">', 'full')}${f('Kata sandi baru', '<input class="in" type="password" id="cp1" autocomplete="new-password">', '', 'Minimal 8 karakter')}${f('Ulangi kata sandi baru', '<input class="in" type="password" id="cp2" autocomplete="new-password">')}</div><div style="margin-top:14px"><button class="btn" id="pw-save" type="button">Ganti Kata Sandi</button></div></section>` : ''}`;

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
    try { let blob = await compressImage(file, k === 'photo' ? 1600 : 1400); if (k === 'photo') { blob = await cropCircle(blob); if (!blob) return; } const fd = new FormData(); fd.append('file', blob, 'foto.jpg'); const r = await fetch(purl(k), { method: 'POST', body: fd, credentials: 'same-origin' }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Unggah gagal'); PH[k] = j.file; drawPhoto(); if (own && k === 'photo') { state.photo = j.file; const av = document.getElementById('av'); if (av) av.innerHTML = `<img src="${photoUrl(j.file)}" alt="">`; } toast('Foto diperbarui'); }
    catch (er) { err.textContent = er.message; }
  }; });
  el.querySelectorAll('[data-del]').forEach((b) => { b.onclick = async () => { const k = b.dataset.del; if (!(await confirmBox({ title: 'Hapus foto', message: 'Hapus foto ini?', confirmText: 'Hapus', danger: true }))) return; await api(purl(k).slice(4), { method: 'DELETE' }); PH[k] = null; if (own && k === 'photo') state.photo = null; drawPhoto(); }; });

  /* daftar berulang */
  const EDU = repeater(form.querySelector('#edus'), form.querySelector('#edu-add'), P.education || [], { max: 5,
    html: (it) => `<div class="fgrid">${f('Kategori *', sel('', O.kategori, it.kategori, 'Pilih…', 'kategori'))}${f('Jenjang *', sel('', O.jenjang, it.jenjang, 'Pilih…', 'jenjang'))}${f('Institusi *', `<select class="in" data-f="institusi">${instOpts(it.kategori, it.institusi)}</select>`)}<div data-lainw ${it.institusi === 'Lainnya' ? '' : 'hidden'}>${f('Nama Institusi *', inp('', it.institusi_lain || '', { d: 'institusi_lain', max: 120 }), '', 'Tulis nama lengkap, tanpa singkatan. Contoh: Universitas Gadjah Mada, bukan UGM.')}</div>${f('Fakultas *', inp('', it.fakultas || '', { d: 'fakultas', max: 100 }), '', 'Tulis nama lengkap, tanpa singkatan. Contoh: Fakultas Teknik, bukan FT.')}${f('Jurusan / Program Studi *', inp('', it.jurusan || '', { d: 'jurusan', max: 100 }), '', 'Tulis nama lengkap, tanpa singkatan. Contoh: Teknik Informatika, bukan TI.')}${period(it, 'saat_ini', 'Masih menempuh pendidikan')}</div>`,
    read: (r) => ({ kategori: rv(r, 'kategori'), jenjang: rv(r, 'jenjang'), institusi: rv(r, 'institusi'), institusi_lain: rv(r, 'institusi_lain'), fakultas: rv(r, 'fakultas'), jurusan: rv(r, 'jurusan'), mulai: rv(r, 'mulai'), selesai: rv(r, 'selesai'), saat_ini: rc(r, 'saat_ini') }),
    after: (b) => b.querySelectorAll('[data-row]').forEach((r) => { wirePeriod(r, 'saat_ini'); const kat = r.querySelector('[data-f=kategori]'), ins = r.querySelector('[data-f=institusi]'), lw = r.querySelector('[data-lainw]');
      kat.addEventListener('change', () => { ins.innerHTML = instOpts(kat.value, ''); lw.hidden = true; }); ins.addEventListener('change', () => { lw.hidden = ins.value !== 'Lainnya'; }); }) });
  const lainOf = (list, v) => (v && !list.includes(v) ? v : '');
  const cbSel = (k, list, v) => `<select class="in" data-f="${k}_pil">${opts([...list, 'Lainnya'], v ? (list.includes(v) ? v : 'Lainnya') : '', 'Pilih atau ketik untuk mencari…')}</select>`;
  const pil = (r, k) => { const v = rv(r, k + '_pil'); return v === 'Lainnya' ? rv(r, k + '_lain') : v; };
  const JOBS = repeater(form.querySelector('#jobs'), form.querySelector('#job-add'), P.jobs || [], { max: 5,
    html: (it) => `<div class="fgrid">${f('Kategori Pekerjaan *', sel('', O.kategori_kerja, it.kategori, 'Pilih…', 'kategori'))}${f('Jabatan *', inp('', it.jabatan || '', { d: 'jabatan', max: 100 }))}${f('Perusahaan / Instansi *', cbSel('perusahaan', OK.perusahaan, it.perusahaan), '', 'Tulis nama lengkap, tanpa singkatan. Contoh: Perusahaan Listrik Negara, bukan PLN. Pilih dari daftar atau ketik untuk mencari; bila belum ada, pilih Lainnya.')}<div data-lainw-perusahaan ${lainOf(OK.perusahaan, it.perusahaan) ? '' : 'hidden'}>${f('Nama Perusahaan / Instansi (Lainnya) *', inp('', lainOf(OK.perusahaan, it.perusahaan), { d: 'perusahaan_lain', max: 150 }))}</div>${f('Bagian *', cbSel('bagian', OK.bagian, it.bagian), '', 'Direktorat, Bidang, Departemen, Group, Kantor Cabang, dan lain-lain. Tulis nama lengkap, tanpa singkatan. Contoh: Direktorat Sumber Daya Manusia, bukan Dit. SDM. Pilih dari daftar atau ketik untuk mencari; bila belum ada, pilih Lainnya.')}<div data-lainw-bagian ${lainOf(OK.bagian, it.bagian) ? '' : 'hidden'}>${f('Nama Bagian (Lainnya) *', inp('', lainOf(OK.bagian, it.bagian), { d: 'bagian_lain', max: 150 }))}</div>${f('Sektor Industri *', sel('', O.sektor_industri, it.sektor, 'Pilih…', 'sektor'))}${f('Tipe *', sel('', O.tipe_kerja, it.tipe, 'Pilih…', 'tipe'))}${period(it, 'masih', 'Masih bekerja di sini')}</div>${addrHtml('job', 'Lokasi kerja', it, { depth: 2, detail: false })}`,
    read: (r) => ({ kategori: rv(r, 'kategori'), jabatan: rv(r, 'jabatan'), perusahaan: pil(r, 'perusahaan'), bagian: pil(r, 'bagian'), sektor: rv(r, 'sektor'), tipe: rv(r, 'tipe'), mulai: rv(r, 'mulai'), selesai: rv(r, 'selesai'), masih: rc(r, 'masih'), ...getAddr(r.querySelector('[data-addr]')) }),
    after: (b, list) => b.querySelectorAll('[data-row]').forEach((r, i) => { wirePeriod(r, 'masih'); const a = r.querySelector('[data-addr]'); wireAddr(a); setAddr(a, list[i]);
      for (const k of ['perusahaan', 'bagian']) { const s = r.querySelector(`[data-f=${k}_pil]`), w = r.querySelector(`[data-lainw-${k}]`); cbEnhance(s); s.addEventListener('change', () => { w.hidden = s.value !== 'Lainnya'; }); } }) });
  const ORGS = repeater(form.querySelector('#orgs'), form.querySelector('#org-add'), P.orgs || [], { max: 5,
    html: (it) => `<div class="fgrid">${f('Nama Organisasi *', inp('', it.nama || '', { d: 'nama', max: 150 }))}${f('Posisi *', inp('', it.posisi || '', { d: 'posisi', max: 100 }))}${period(it, 'masih', 'Masih aktif')}</div>`,
    read: (r) => ({ nama: rv(r, 'nama'), posisi: rv(r, 'posisi'), mulai: rv(r, 'mulai'), selesai: rv(r, 'selesai'), masih: rc(r, 'masih') }),
    after: (b) => b.querySelectorAll('[data-row]').forEach((r) => wirePeriod(r, 'masih')) });
  const SMA = repeater(form.querySelector('#orgs-sma'), form.querySelector('#sma-add'), P.orgs_sma || [], { max: 5,
    html: (it) => `<div class="fgrid">${f('Nama Organisasi *', inp('', it.nama || '', { d: 'nama', max: 150 }))}${f('Posisi *', inp('', it.posisi || '', { d: 'posisi', max: 100 }))}${period(it, null)}</div>`,
    read: (r) => ({ nama: rv(r, 'nama'), posisi: rv(r, 'posisi'), mulai: rv(r, 'mulai'), selesai: rv(r, 'selesai'), masih: rc(r, 'masih') }),
    after: (b) => b.querySelectorAll('[data-row]').forEach((r) => wirePeriod(r, 'masih')) });
  const ACH = repeater(form.querySelector('#ach'), form.querySelector('#ach-add'), P.achievements || [], { max: 5,
    html: (it) => `<div class="fgrid">${f('Detail pencapaian / penghargaan *', inp('', it.detail || '', { d: 'detail', max: 200 }), 'full')}${f('Tahun *', inp('', it.tahun || '', { d: 'tahun', max: 4, mode: 'numeric', ph: 'mis. 2020' }))}</div>`,
    read: (r) => ({ detail: rv(r, 'detail'), tahun: rv(r, 'tahun') }) });

  const KON = repeater(form.querySelector('#kon'), form.querySelector('#kon-add'), P.kontribusi || [], { max: 5,
    html: (it) => `<div class="fgrid">${f('Deskripsi singkat *', inp('', it.deskripsi || '', { d: 'deskripsi', max: 150 }), 'full')}${f('Keterangan *', `<textarea class="in" data-f="keterangan" maxlength="500">${esc(it.keterangan || '')}</textarea>`, 'full')}${f('Tahun *', inp('', it.tahun || '', { d: 'tahun', max: 4, mode: 'numeric', ph: 'mis. 2020' }))}</div>`,
    read: (r) => ({ deskripsi: rv(r, 'deskripsi'), keterangan: rv(r, 'keterangan'), tahun: rv(r, 'tahun') }) });

  /* alamat: satu domisili terkini dan alamat asal/KTP */
  const A = P.address || {}, legacy = A.same_as_ktp ? A.ktp : A.domisili;
  const domL = A.domisili_list || (legacy ? [{ ...legacy, saat_ini: true }] : []); const domCur = domL.find((x) => x.saat_ini) || domL[domL.length - 1] || null;
  const dom = form.querySelector('[data-addr=dom]'); wireAddr(dom); await setAddr(dom, domCur);
  { const loc = dom.querySelector('[data-dloc]'), ln = dom.querySelector('[data-ln]'), grid = dom.querySelector('[data-lvgrid]'), ns = dom.querySelector('[data-f=negara]');
    cbEnhance(ns); try { for (const c of await api('/negara')) ns.add(new Option(c.nama, c.kode)); } catch {}
    const tog = () => { const x = loc.value === 'ln'; ln.hidden = !x; grid.hidden = x; };
    loc.onchange = tog; if (domCur?.luar_negeri) { loc.value = 'ln'; ns.value = domCur.negara || ''; cbSync(ns); dom.querySelector('[data-f=kota_ln]').value = domCur.kota_ln || ''; } tog(); }
  const ktp = form.querySelector('[data-addr=ktp]'); wireAddr(ktp); await setAddr(ktp, val('address.ktp', null));

  /* tampilkan/sembunyikan bagian bersyarat */
  const yn = (name, wrap) => { const sync = () => { form.querySelector(wrap).hidden = form.querySelector(`[name=${name}]:checked`)?.value !== 'ya'; }; form.querySelectorAll(`[name=${name}]`).forEach((r) => r.addEventListener('change', sync)); sync(); };
  yn('edu_ada', '#edu-w'); yn('jobs_ada', '#job-w'); yn('kontribusi_ada', '#kon-w'); yn('orgs_sma_ada', '#sma-w'); yn('orgs_ada', '#org-w');
  const minat = form.querySelector('#minat'); minat.addEventListener('change', () => { form.querySelector('#minat-lain').hidden = !minat.querySelector('[value=Lainnya]').checked; });
  const hobi = form.querySelector('#hobi'); hobi.addEventListener('change', () => { form.querySelector('#hobi-lain').hidden = !hobi.querySelector('[value=Lainnya]').checked; });

  /* kumpulkan isian → payload */
  function collect(draft) {
    const b = { draft, identity: {}, social: {}, emergency: {}, interests: {} };
    form.querySelectorAll('[name]').forEach((x) => {
      if ((x.type === 'radio' && !x.checked) || x.disabled) return; const v = x.type === 'checkbox' ? x.checked : x.value.trim(); const path = x.name.split('.'); let o = b; path.slice(0, -1).forEach((k) => { o = o[k] = o[k] || {}; }); o[path.at(-1)] = v;
    });
    b.interests.hobi = [...hobi.querySelectorAll('input:checked')].map((x) => x.value); b.interests.minat = [...minat.querySelectorAll('input:checked')].map((x) => x.value);
    b.education = EDU.get(); b.jobs = JOBS.get(); b.orgs = ORGS.get(); b.orgs_sma = SMA.get(); b.achievements = ACH.get(); b.kontribusi = KON.get();
    b.address = { ktp: getAddr(ktp), domisili_list: [dom.querySelector('[data-dloc]').value === 'ln' ? { luar_negeri: true, negara: dom.querySelector('[data-f=negara]').value, kota_ln: dom.querySelector('[data-f=kota_ln]').value.trim(), saat_ini: true } : { ...getAddr(dom), saat_ini: true }] };
    return b;
  }
  const refresh = async () => { if (!own) return; await refreshMe(); };
  async function save(draft, btn) {
    const er = el.querySelector('#pf-err'); er.hidden = true;
    return busy(btn, async () => {
      try { const r = await api('/profile' + Q, { method: 'PUT', body: collect(draft) }); el.querySelector('#pf-bar').style.width = r.progress.pct + '%'; el.querySelector('#pf-pct').textContent = r.progress.pct + '%'; await refresh(); toast(draft ? 'Draf profil disimpan' : 'Profil disimpan'); if (!draft && own && !state.lock) location.hash = '#/home'; }
      catch (e) { er.hidden = false; er.textContent = e.message; const nm = /^Nama lengkap/.test(e.message) && form.querySelector('[name=full_name]'); if (nm) { nm.focus(); nm.scrollIntoView({ behavior: 'smooth', block: 'center' }); } else er.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
    });
  }
  form.onsubmit = (e) => { e.preventDefault(); save(false, el.querySelector('#pf-save')); };
  el.querySelector('#pf-draft').onclick = (e) => save(true, e.currentTarget);

  /* ganti kata sandi */
  el.querySelector('#pw-save')?.addEventListener('click', (e) => busy(e.currentTarget, async () => {
    const x = el.querySelector('#pw-err'); x.hidden = true; const a = el.querySelector('#cp0').value, n = el.querySelector('#cp1').value, n2 = el.querySelector('#cp2').value;
    try { if (n !== n2) throw new Error('Kata sandi baru dan pengulangannya tidak sama'); await api('/auth/password', { method: 'POST', body: { current: a, next: n } }); ['#cp0', '#cp1', '#cp2'].forEach((s) => { el.querySelector(s).value = ''; }); await refresh(); toast('Kata sandi diganti'); }
    catch (er) { x.hidden = false; x.textContent = er.message; }
  }));
}
