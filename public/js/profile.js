import { ROLE, state, api, esc, icon, toast, busy, opts, eyeify, photoUrl, confirmBox, compressImage, MAX_UPLOAD, avatar } from './core.js';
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
const addrHtml = (id, title, a, { depth = 4, extra = '', req = false, detail = true } = {}) => `<fieldset class="addr" data-addr="${id}" data-depth="${depth}"><legend>${esc(title)}</legend>${extra}
  <div class="fgrid">${LV.slice(0, depth).map((lv) => f(LBL[lv] + (req && lv !== 'kec' && lv !== 'kel' ? ' *' : ''), `<select class="in" data-lv="${lv}"><option value="">Pilih ${LBL[lv].toLowerCase()}…</option></select>`)).join('')}
  ${detail ? `${f('Kode Pos', inp('', a?.kode_pos || '', { d: 'kode_pos', max: 5, mode: 'numeric', ph: '5 digit' }))}${f('Alamat Lengkap', `<textarea class="in" data-f="alamat" maxlength="300" placeholder="Nama jalan, nomor, RT/RW, patokan">${esc(a?.alamat || '')}</textarea>`, 'full')}` : ''}</div></fieldset>`;
async function fillLevel(root, lv, parent, val) {
  const s = root.querySelector(`[data-lv=${lv}]`); if (!s) return; s.disabled = true; s.innerHTML = '<option value="">Memuat…</option>';
  const list = await wil(parent); s.innerHTML = `<option value="">Pilih ${LBL[lv].toLowerCase()}…</option>` + list.map((x) => `<option value="${x.kode}">${esc(x.nama)}</option>`).join(''); s.disabled = false; if (val) s.value = val;
}
function resetFrom(root, i) { for (let j = i; j < 4; j++) { const s = root.querySelector(`[data-lv=${LV[j]}]`); if (!s) continue; s.innerHTML = `<option value="">Pilih ${LBL[LV[j]].toLowerCase()}…</option>`; s.disabled = true; } }
async function setAddr(root, a) {
  const depth = +root.dataset.depth || 4;
  await fillLevel(root, 'prov', '', a?.prov?.kode);
  for (let i = 1; i < depth; i++) { const par = a?.[LV[i - 1]]?.kode; if (par) await fillLevel(root, LV[i], par, a?.[LV[i]]?.kode); else resetFrom(root, i); }
  const kp = root.querySelector('[data-f=kode_pos]'), al = root.querySelector('[data-f=alamat]'); if (kp) kp.value = a?.kode_pos || ''; if (al) al.value = a?.alamat || '';
}
function wireAddr(root) {
  const depth = +root.dataset.depth || 4;
  LV.slice(0, depth).forEach((lv, i) => root.querySelector(`[data-lv=${lv}]`).addEventListener('change', async (e) => { resetFrom(root, i + 1); if (e.target.value && i < depth - 1) await fillLevel(root, LV[i + 1], e.target.value); }));
}
const getAddr = (root) => ({ ...Object.fromEntries(LV.map((lv) => { const v = root.querySelector(`[data-lv=${lv}]`)?.value; return [lv, v ? { kode: v } : null]; })), kode_pos: root.querySelector('[data-f=kode_pos]')?.value.trim() || '', alamat: root.querySelector('[data-f=alamat]')?.value.trim() || '' });

/* ----- daftar berulang (pendidikan, pekerjaan, organisasi, pencapaian) ----- */
function repeater(box, addBtn, items, { max, html, read, after }) {
  const draw = (list) => { box.innerHTML = list.map((it, i) => `<div class="edu" data-row="${i}"><div class="edu-h"><b>#${i + 1}</b><button type="button" class="btn ghost sm" data-rm="${i}">${icon('x')} Hapus</button></div>${html(it, i)}</div>`).join(''); after?.(box, list); };
  const cur = () => [...box.querySelectorAll('[data-row]')].map((r) => read(r));
  draw(items);
  addBtn.onclick = () => { const l = cur(); if (l.length >= max) return toast(`Maksimal ${max} entri`, 'warn'); l.push({}); draw(l); };
  box.onclick = (e) => { const b = e.target.closest('[data-rm]'); if (!b) return; const l = cur(); l.splice(+b.dataset.rm, 1); draw(l); };
  return { get: cur };
}
const rv = (r, d) => r.querySelector(`[data-f=${d}]`)?.value.trim() || '';
const rc = (r, d) => !!r.querySelector(`[data-f=${d}]`)?.checked;
const period = (it, flag, lbl) => `<div class="per full">${f('Mulai', inp('', it.mulai || '', { d: 'mulai', type: 'month' }))}${f('Selesai', inp('', it.selesai || '', { d: 'selesai', type: 'month' }))}<label class="chk"><input type="checkbox" data-f="${flag}" ${it[flag] ? 'checked' : ''}> ${lbl}</label></div>`;
const wirePeriod = (r, flag) => { const c = r.querySelector(`[data-f=${flag}]`), s = r.querySelector('[data-f=selesai]'); const sync = () => { s.disabled = c.checked; if (c.checked) s.value = ''; }; c.addEventListener('change', sync); sync(); };

export default async function (el, { tab } = {}) {
  const uid = state.user.role === 'admin' && /^\d+$/.test(tab || '') && Number(tab) !== state.user.id ? Number(tab) : 0; const Q = uid ? `?uid=${uid}` : '';
  const d = await api('/profile' + Q); const O = d.options; const P = d.profile || {}; let photo = d.photo; const val = (p, x = '') => get(P, p, x) || x; const own = !uid;
  const sec = (title, body, id = '') => `<section class="card pf-sec" ${id ? `id="${id}"` : ''}><h3>${esc(title)}</h3>${body}</section>`;
  const uni = `<datalist id="dl-uni">${O.universitas.map((u) => `<option value="${esc(u)}">`).join('')}</datalist>`;

  el.innerHTML = `${uid ? `<div class="alert info" style="margin-bottom:14px">Anda (administrator) sedang mengubah profil <b>${esc(d.account.name)}</b>. <a href="#/settings">← Kembali ke Pengaturan</a></div>` : ''}
  <div class="pagehead"><div><h2>Profil</h2><p>Lengkapi profil agar teman seangkatan dapat menemukan Anda. Isian bertanda <span style="color:var(--error)">*</span> wajib diisi.</p></div></div>
  <div class="card pf-top"><div class="pf-avatar" id="pf-av"></div><div class="pf-who"><div class="pf-name">${esc(d.account.name)}</div><div class="muted small">${esc(d.account.member_no || 'Belum bernomor')} · Angkatan ${esc(d.account.angkatan || '–')} · ${esc(ROLE[d.account.role])}</div></div>
    <div class="pf-prog"><div class="small muted">Kelengkapan profil</div><div class="pf-bar"><i id="pf-bar" style="width:${d.progress.pct}%"></i></div><div class="small" id="pf-pct">${d.progress.pct}%</div></div></div>
  <div class="card pf-photo" style="margin-bottom:16px"><h3>Foto Profil <span style="color:var(--error)">*</span></h3><div class="pf-prev" id="pf-prev"></div><div class="small muted" style="margin:8px 0 12px">Foto wajah yang jelas, disarankan rasio 4:5. Maksimal 5 MB.</div>
    <div class="acts" style="justify-content:flex-start"><label class="btn ghost sm" style="cursor:pointer">${icon('upload')} Unggah foto<input type="file" accept="image/*,.heic,.heif" hidden id="pf-file"></label><button type="button" class="btn ghost sm" id="pf-del">${icon('x')} Hapus</button></div><div class="small" id="pf-perr" style="color:var(--error);margin-top:6px"></div></div>
  <form id="pf" novalidate><div class="alert err" id="pf-err" hidden></div>${uni}
  ${sec('Identitas', `<div class="fgrid">${f('Nama Lengkap *', inp('full_name', d.account.name, { max: 100 }))}${f('Nama Panggilan', inp('identity.nama_panggilan', val('identity.nama_panggilan'), { max: 50 }))}
    ${f('Nomor Anggota', `<input class="in" value="${esc(d.account.member_no || '')}" disabled>`)}${f('Angkatan (tahun lulus)', `<input class="in" value="${esc(d.account.angkatan || '')}" disabled>`, '', 'Hubungi administrator bila angkatan salah.')}
    ${f('Jenis Kelamin *', radios('identity.jenis_kelamin', O.jenis_kelamin.map((x) => [x, x]), val('identity.jenis_kelamin')))}${f('Agama', sel('identity.agama', O.agama, val('identity.agama'), 'Pilih agama…'))}
    ${f('Tempat Lahir *', inp('identity.tempat_lahir', val('identity.tempat_lahir'), { ph: 'Kota/kabupaten tempat lahir' }))}${f('Tanggal Lahir *', `<input class="in" type="date" name="identity.tanggal_lahir" value="${esc(val('identity.tanggal_lahir'))}" min="1930-01-01" max="${today()}">`, '', 'Hanya tanggal dan bulan yang tampil untuk anggota lain.')}
    ${f('Nomor WhatsApp *', inp('identity.whatsapp', val('identity.whatsapp'), { type: 'tel', ph: '0812xxxxxxxx', max: 20 }))}${f('Jurusan di SMA *', sel('identity.jurusan_sma', O.jurusan_sma, val('identity.jurusan_sma'), 'Pilih jurusan…'))}</div>`)}
  ${sec('Pendidikan Lanjutan', `<label class="f">Apakah melanjutkan pendidikan setelah SMA (D3–S3)? <span class="req">*</span></label>${radios('edu_ada', YN, P.edu_ada || '')}<div id="edu-w" hidden style="margin-top:14px"><div id="edus"></div><button type="button" class="btn ghost sm" id="edu-add" style="margin-top:12px">${icon('plus')} Tambah pendidikan</button></div>`)}
  ${sec('Pekerjaan', `<p class="small muted" style="margin:0 0 10px">Boleh dikosongkan. Tambahkan pekerjaan terkini dan sebelumnya.</p><div id="jobs"></div><button type="button" class="btn ghost sm" id="job-add" style="margin-top:12px">${icon('plus')} Tambah pekerjaan</button>`)}
  ${sec('Organisasi Lain', `<label class="f">Apakah aktif di organisasi lain?</label>${radios('orgs_ada', YN, P.orgs_ada || '')}<div id="org-w" hidden style="margin-top:14px"><div id="orgs"></div><button type="button" class="btn ghost sm" id="org-add" style="margin-top:12px">${icon('plus')} Tambah organisasi</button></div>`)}
  ${sec('Pencapaian dan Penghargaan', `<p class="small muted" style="margin:0 0 10px">Boleh dikosongkan (maksimal 5).</p><div id="ach"></div><button type="button" class="btn ghost sm" id="ach-add" style="margin-top:12px">${icon('plus')} Tambah pencapaian</button>`)}
  ${sec('Alamat', `${addrHtml('dom', 'Domisili saat ini', val('address.domisili', null), { req: true, extra: `<label class="chk" style="margin:0 0 12px"><input type="checkbox" id="pf-same" ${get(P, 'address.same_as_ktp', false) ? 'checked' : ''}> Sama dengan alamat asal</label>` })}${addrHtml('ktp', 'Alamat asal / sesuai KTP (opsional)', val('address.ktp', null))}`)}
  ${sec('Media Sosial', `<div class="fgrid">${f('Email *', inp('social.email', val('social.email', d.account.email || ''), { type: 'email', max: 120 }))}${f('Instagram *', inp('social.instagram', val('social.instagram') ? '@' + val('social.instagram') : '', { ph: '@namaanda', max: 80 }))}${f('LinkedIn', inp('social.linkedin', val('social.linkedin'), { ph: 'https://www.linkedin.com/in/namaanda', max: 250 }))}${f('TikTok', inp('social.tiktok', val('social.tiktok') ? '@' + val('social.tiktok') : '', { ph: '@namaanda', max: 80 }))}</div>`)}
  ${sec('Kontak Darurat', `<div class="fgrid">${f('Nama Kontak', inp('emergency.nama', val('emergency.nama')))}${f('Hubungan', sel('emergency.hubungan', O.hubungan, val('emergency.hubungan'), 'Pilih hubungan…'))}${f('Nomor WhatsApp', inp('emergency.whatsapp', val('emergency.whatsapp'), { type: 'tel', max: 20 }))}</div><p class="small muted" style="margin:10px 0 0">Kontak darurat tidak ditampilkan di direktori.</p>`)}
  ${sec('Minat', `<label class="f">Hobi <span class="req">*</span></label><div class="chips" id="hobi">${O.hobi.map((h) => `<label class="chip-c"><input type="checkbox" value="${esc(h)}" ${(P.interests?.hobi || []).includes(h) ? 'checked' : ''}><span>${esc(h)}</span></label>`).join('')}</div>
    <div id="hobi-lain" style="margin-top:12px" ${(P.interests?.hobi || []).includes('Lainnya') ? '' : 'hidden'}>${f('Hobi Lainnya *', inp('interests.hobi_lain', val('interests.hobi_lain'), { max: 100 }))}</div>
    <div class="fgrid" style="margin-top:16px">${f('Karir Impian', inp('interests.karir_impian', val('interests.karir_impian'), { max: 100 }))}${f('Kalimat Motivasi *', inp('interests.motivasi', val('interests.motivasi'), { max: 200, ph: 'Tampil di kartu profil Anda' }))}</div>`)}
  ${sec('Privasi', `<label class="chk"><input type="checkbox" name="identity.sembunyikan_kontak" ${val('identity.sembunyikan_kontak', false) ? 'checked' : ''}> Sembunyikan WhatsApp, email, dan media sosial saya dari direktori alumni</label>`)}
  <div class="pf-save"><span class="small muted">${d.updated_at ? 'Terakhir disimpan ' + esc(d.updated_at.slice(8, 10) + '/' + d.updated_at.slice(5, 7) + '/' + d.updated_at.slice(0, 4) + ' ' + d.updated_at.slice(11, 16)) : 'Belum pernah disimpan'}</span><button class="btn ghost" id="pf-draft" type="button">Simpan Sementara</button><button class="btn" id="pf-save" type="submit">Simpan Profil</button></div></form>
  ${own ? `<section class="card pf-sec" style="margin-top:20px"><h3>${icon('shield')} Keamanan: Ganti Kata Sandi</h3><div class="alert err" id="pw-err" hidden></div><div class="fgrid">${f('Kata sandi saat ini', '<input class="in" type="password" id="cp0" autocomplete="current-password">', 'full')}${f('Kata sandi baru', '<input class="in" type="password" id="cp1" autocomplete="new-password">', '', 'Minimal 8 karakter')}${f('Ulangi kata sandi baru', '<input class="in" type="password" id="cp2" autocomplete="new-password">')}</div><div style="margin-top:14px"><button class="btn" id="pw-save" type="button">Ganti Kata Sandi</button></div></section>` : ''}`;

  const form = el.querySelector('#pf'); eyeify(el);
  /* foto */
  const drawPhoto = () => { el.querySelector('#pf-av').innerHTML = photo ? `<img src="${photoUrl(photo)}" alt="">` : esc(d.account.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()); el.querySelector('#pf-prev').innerHTML = photo ? `<img src="${photoUrl(photo)}" alt="Foto profil">` : '<div class="pf-none">Belum ada foto</div>'; el.querySelector('#pf-del').hidden = !photo; };
  drawPhoto();
  el.querySelector('#pf-file').onchange = async (e) => {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return; const err = el.querySelector('#pf-perr'); err.textContent = '';
    if (file.size > MAX_UPLOAD) { err.textContent = 'Ukuran foto maksimal 5 MB'; return; }
    try { const blob = await compressImage(file, 1400); const fd = new FormData(); fd.append('file', blob, 'foto.jpg'); const r = await fetch('/api/profile/photo' + Q, { method: 'POST', body: fd, credentials: 'same-origin' }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Unggah gagal'); photo = j.file; drawPhoto(); if (own) { state.photo = photo; const av = document.getElementById('av'); if (av) av.innerHTML = `<img src="${photoUrl(photo)}" alt="">`; } toast('Foto profil diperbarui'); }
    catch (er) { err.textContent = er.message; }
  };
  el.querySelector('#pf-del').onclick = async () => { if (!(await confirmBox({ title: 'Hapus foto', message: 'Hapus foto profil Anda?', confirmText: 'Hapus', danger: true }))) return; await api('/profile/photo' + Q, { method: 'DELETE' }); photo = null; if (own) state.photo = null; drawPhoto(); };

  /* daftar berulang */
  const EDU = repeater(form.querySelector('#edus'), form.querySelector('#edu-add'), P.education || [], { max: 5,
    html: (it) => `<div class="fgrid">${f('Jenjang *', sel('', O.jenjang, it.jenjang, 'Pilih…', 'jenjang'))}${f('Kampus *', inp('', it.universitas || '', { d: 'universitas', list: 'dl-uni', max: 120, ph: 'Ketik atau pilih kampus' }))}${f('Fakultas', inp('', it.fakultas || '', { d: 'fakultas', max: 100 }))}${f('Jurusan / Program Studi *', inp('', it.jurusan || '', { d: 'jurusan', max: 100 }))}${period(it, 'saat_ini', 'Masih berkuliah')}</div>`,
    read: (r) => ({ jenjang: rv(r, 'jenjang'), universitas: rv(r, 'universitas'), fakultas: rv(r, 'fakultas'), jurusan: rv(r, 'jurusan'), mulai: rv(r, 'mulai'), selesai: rv(r, 'selesai'), saat_ini: rc(r, 'saat_ini') }),
    after: (b) => b.querySelectorAll('[data-row]').forEach((r) => wirePeriod(r, 'saat_ini')) });
  const JOBS = repeater(form.querySelector('#jobs'), form.querySelector('#job-add'), P.jobs || [], { max: 6,
    html: (it) => `<div class="fgrid">${f('Jabatan', inp('', it.jabatan || '', { d: 'jabatan', max: 100 }))}${f('Perusahaan / Instansi', inp('', it.perusahaan || '', { d: 'perusahaan', max: 150 }))}${f('Tipe', sel('', O.tipe_kerja, it.tipe, 'Pilih…', 'tipe'))}${period(it, 'masih', 'Masih bekerja di sini')}</div>${addrHtml('job', 'Lokasi kerja', it, { depth: 2, detail: false })}`,
    read: (r) => ({ jabatan: rv(r, 'jabatan'), perusahaan: rv(r, 'perusahaan'), tipe: rv(r, 'tipe'), mulai: rv(r, 'mulai'), selesai: rv(r, 'selesai'), masih: rc(r, 'masih'), ...getAddr(r.querySelector('[data-addr]')) }),
    after: (b, list) => b.querySelectorAll('[data-row]').forEach((r, i) => { wirePeriod(r, 'masih'); const a = r.querySelector('[data-addr]'); wireAddr(a); setAddr(a, list[i]); }) });
  const ORGS = repeater(form.querySelector('#orgs'), form.querySelector('#org-add'), P.orgs || [], { max: 6,
    html: (it) => `<div class="fgrid">${f('Nama Organisasi', inp('', it.nama || '', { d: 'nama', max: 150 }))}${f('Posisi', inp('', it.posisi || '', { d: 'posisi', max: 100 }))}${period(it, 'masih', 'Masih aktif')}</div>`,
    read: (r) => ({ nama: rv(r, 'nama'), posisi: rv(r, 'posisi'), mulai: rv(r, 'mulai'), selesai: rv(r, 'selesai'), masih: rc(r, 'masih') }),
    after: (b) => b.querySelectorAll('[data-row]').forEach((r) => wirePeriod(r, 'masih')) });
  const ACH = repeater(form.querySelector('#ach'), form.querySelector('#ach-add'), P.achievements || [], { max: 5,
    html: (it) => `<div class="fgrid">${f('Detail pencapaian / penghargaan', inp('', it.detail || '', { d: 'detail', max: 200 }), 'full')}${f('Tahun', inp('', it.tahun || '', { d: 'tahun', max: 4, mode: 'numeric', ph: 'mis. 2020' }))}</div>`,
    read: (r) => ({ detail: rv(r, 'detail'), tahun: rv(r, 'tahun') }) });

  /* alamat: domisili (wajib) dan alamat asal (opsional) */
  const dom = form.querySelector('[data-addr=dom]'), ktp = form.querySelector('[data-addr=ktp]'), same = form.querySelector('#pf-same');
  wireAddr(dom); wireAddr(ktp);
  const toggleSame = () => { dom.querySelectorAll('select,input,textarea').forEach((x) => { x.disabled = same.checked; }); };
  await setAddr(ktp, val('address.ktp', null)); await setAddr(dom, val('address.domisili', null)); toggleSame(); same.addEventListener('change', async () => { toggleSame(); if (same.checked) await setAddr(dom, getAddr(ktp)); });

  /* tampilkan/sembunyikan bagian bersyarat */
  const yn = (name, wrap) => { const sync = () => { form.querySelector(wrap).hidden = form.querySelector(`[name=${name}]:checked`)?.value !== 'ya'; }; form.querySelectorAll(`[name=${name}]`).forEach((r) => r.addEventListener('change', sync)); sync(); };
  yn('edu_ada', '#edu-w'); yn('orgs_ada', '#org-w');
  const hobi = form.querySelector('#hobi'); hobi.addEventListener('change', () => { form.querySelector('#hobi-lain').hidden = !hobi.querySelector('[value=Lainnya]').checked; });

  /* kumpulkan isian → payload */
  function collect(draft) {
    const b = { draft, identity: {}, social: {}, emergency: {}, interests: {} };
    form.querySelectorAll('[name]').forEach((x) => {
      if ((x.type === 'radio' && !x.checked) || x.disabled) return; const v = x.type === 'checkbox' ? x.checked : x.value.trim(); const path = x.name.split('.'); let o = b; path.slice(0, -1).forEach((k) => { o = o[k] = o[k] || {}; }); o[path.at(-1)] = v;
    });
    b.interests.hobi = [...hobi.querySelectorAll('input:checked')].map((x) => x.value);
    b.education = EDU.get(); b.jobs = JOBS.get(); b.orgs = ORGS.get(); b.achievements = ACH.get();
    b.address = { same_as_ktp: same.checked, ktp: getAddr(ktp), domisili: same.checked ? getAddr(ktp) : getAddr(dom) };
    return b;
  }
  const refresh = async () => { if (!own) return; await refreshMe(); };
  async function save(draft, btn) {
    const er = el.querySelector('#pf-err'); er.hidden = true;
    return busy(btn, async () => {
      try { const r = await api('/profile' + Q, { method: 'PUT', body: collect(draft) }); el.querySelector('#pf-bar').style.width = r.progress.pct + '%'; el.querySelector('#pf-pct').textContent = r.progress.pct + '%'; await refresh(); toast(draft ? 'Draf profil disimpan' : 'Profil disimpan'); if (!draft && own && !state.lock) location.hash = '#/home'; }
      catch (e) { er.hidden = false; er.textContent = e.message; er.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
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
