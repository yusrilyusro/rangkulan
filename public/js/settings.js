import { state, api, esc, icon, toast, modal, busy, confirmBox, opts, field, avatar, badge, listPage, formValues, fmtDT, ROLE, angLabel, angOpts, REF } from './core.js';
import { refreshMe, menus } from './main.js';
import kelengkapan from './kelengkapan.js';
import { IC, ICS, svg } from './home-sec.js';

const TABS = [['pengguna', 'Pengguna'], ['verifikator', 'Verifikator'], ['master', 'Data Master'], ['kelengkapan', 'Kelengkapan'], ['pengumuman', 'Pengumuman'], ['kegiatan', 'Kegiatan'], ['agenda', 'Agenda'], ['rumpun', 'Rumpun Jurusan'], ['sektor', 'Sektor Industri'], ['angkatan', 'Nama Angkatan'], ['isian', 'Isian Field'], ['logo', 'Logo'], ['merge', 'Merge & Edit'], ['aplikasi', 'Aplikasi'], ['audit', 'Jejak Audit']];
const yr = new Date().getFullYear();
const JN = { reuni: 'Perkumpulan Besar', rapat: 'Rapat dan Diskusi', olahraga: 'Kegiatan Olahraga' };

export default async function (el, { tab } = {}) {
  let cur = TABS.some((t) => t[0] === tab) ? tab : 'pengguna';
  el.innerHTML = `<div class="pagehead"><div><h2>Pengaturan</h2><p>Kelola anggota, pendaftaran, dan pengaturan aplikasi.</p></div></div><div class="tabs" id="tabs">${TABS.map(([k, l]) => `<button data-t="${k}" class="${k === cur ? 'on' : ''}">${l}</button>`).join('')}</div><div id="pane"></div>`;
  const pane = el.querySelector('#pane');
  el.querySelector('#tabs').onclick = (e) => { const b = e.target.closest('[data-t]'); if (!b) return; cur = b.dataset.t; el.querySelectorAll('#tabs button').forEach((x) => x.classList.toggle('on', x === b)); show(); };
  const show = () => ({ pengguna, verifikator, master, kelengkapan: () => kelengkapan(pane, { embedded: true }), pengumuman, kegiatan, agenda, rumpun, sektor, angkatan, isian, logo, merge, aplikasi, audit })[cur]();

  async function master() {
    const d = await api('/master');
    pane.innerHTML = `<div class="card"><h3 style="margin:0">Data Master Alumni</h3><p class="small muted" style="margin:4px 0 12px">Unggah Excel alumni (format Rangkulan). Email yang ada di data ini otomatis mendapat tautan aktivasi akun tanpa verifikasi; email yang belum ada masuk antrean verifikasi. Impor ulang menggantikan data yang belum diaktifkan.</p>
      <p style="margin:0 0 14px"><b>${d.total}</b> alumni di data master, <b>${d.beremail}</b> punya email, <b>${d.terklaim}</b> sudah aktivasi akun.</p>
      <div class="alert err" id="mie" hidden></div><div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center"><input type="file" id="mf" accept=".xlsx"><button class="btn" id="mgo">${icon('plus')} Impor Excel (ganti)</button></div>
      <div style="margin-top:14px;padding-top:14px;border-top:1px solid var(--line,#e5e7eb)"><b>Tambah Excel</b><p class="small muted" style="margin:4px 0 10px">Menambahkan alumni dari Excel baru <u>tanpa menghapus</u> data master yang sudah ada. Baris yang emailnya (atau nama dan angkatannya, bila tanpa email) sudah ada dilewati.</p><div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center"><input type="file" id="mf2" accept=".xlsx"><button class="btn" id="mgo2">${icon('plus')} Tambah Excel</button></div></div></div>
      <div class="card" style="margin-top:16px"><h3 style="margin:0">Rapikan huruf nama</h3><p class="small muted" style="margin:4px 0 12px">Mengubah nama lengkap yang ditulis huruf kecil semua atau besar semua menjadi Huruf Kapital Tiap Kata (akun dan data master). Lihat pratinjau dulu sebelum diterapkan.</p><div class="alert err" id="rne" hidden></div><div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn" id="rnp">Lihat pratinjau</button><button class="btn" id="rna" hidden>Terapkan</button></div><div id="rnl" class="small" style="margin-top:10px;max-height:320px;overflow:auto"></div></div>
      <div class="card" style="margin-top:16px"><h3 style="margin:0">Buat akun dari data master</h3><p class="small muted" style="margin:4px 0 12px">Membuat akun pengguna untuk semua alumni di data master yang belum punya akun, sehingga langsung tampil di Direktori Alumni. Semua akun memakai sandi awal yang sama dan wajib menggantinya saat masuk pertama. Alumni tanpa email hanya bisa masuk dengan username yang Anda bagikan.</p><div class="alert err" id="bae" hidden></div><div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end"><div><label class="f">Sandi awal (min. 8 karakter)</label><input class="in" id="bap" type="text" autocomplete="off" minlength="8"></div><button class="btn" id="bago">${icon('plus')} Buat akun</button></div></div>
      <div class="card" style="margin-top:16px"><h3 style="margin:0">Daftar data master</h3><p class="small muted" style="margin:4px 0 10px">Pilih alumni tertentu agar tampil di Direktori Alumni. Secara bawaan tanpa sandi; hilangkan centang "Tanpa sandi" bila ingin memberi sandi awal yang sama (wajib diganti saat login pertama).</p>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:10px"><input class="in" id="dq" placeholder="Cari nama atau email…" style="max-width:260px"><select class="in" id="da" style="max-width:240px"><option value="">Semua angkatan</option>${REF.ANGKATAN.map((l, i) => `<option value="${i + 1}">${esc(l)}</option>`).join('')}</select><select class="in" id="ds" style="max-width:180px"><option value="belum">Belum punya akun</option><option value="sudah">Sudah punya akun</option><option value="">Semua</option></select></div>
        <div class="alert err" id="de" hidden></div><div id="dl"></div>
        <label class="chk" style="display:flex;gap:8px;margin-top:12px"><input type="checkbox" id="dtp" checked> Tanpa sandi: cukup tampilkan di Direktori Alumni. Alumni masuk nanti lewat Google (email sama) atau tautan atur sandi lewat email.</label><div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-top:8px"><input class="in" id="dp" type="text" autocomplete="off" placeholder="Sandi awal (min. 8 karakter)" style="max-width:240px" hidden><button class="btn" id="dgo">Tampilkan yang dicentang (0)</button><button class="btn ghost" id="dall">Tampilkan semua hasil filter</button></div></div>`;
    pane.querySelector('#bago').onclick = (e) => busy(e.currentTarget, async () => {
      const er = pane.querySelector('#bae'); er.hidden = true; const pw = pane.querySelector('#bap').value;
      if (!(await confirmBox({ title: 'Buat akun massal', message: `Buat akun untuk ${d.total - d.terklaim} alumni dengan sandi awal yang sama?`, confirmText: 'Buat akun' }))) return;
      try { const r = await api('/master/buat-akun', { method: 'POST', body: { password: pw } }); toast(`${r.dibuat} akun dibuat, ${r.tertaut} ditautkan ke akun yang sudah ada`); master(); } catch (x) { er.hidden = false; er.textContent = x.message; }
    });

    /* daftar master: cari, filter angkatan/status, centang, buat akun untuk yang dipilih */
    let dpg = 1, dtot = 0; const dsel = new Set(); const dl = pane.querySelector('#dl'), dgo = pane.querySelector('#dgo'), dall = pane.querySelector('#dall'), de = pane.querySelector('#de'); let dt;
    const dfil = () => ({ q: pane.querySelector('#dq').value.trim(), angkatan: pane.querySelector('#da').value, status: pane.querySelector('#ds').value });
    const dcount = () => { dgo.textContent = `Tampilkan yang dicentang (${dsel.size})`; };
    const dmuat = async () => { const x = await api('/master/daftar?' + new URLSearchParams({ ...dfil(), page: dpg })); dtot = x.total;
      dl.innerHTML = `${x.rows.length ? `<table class="t"><thead><tr><th></th><th>Nama</th><th>Email</th><th>Angkatan</th><th>Akun</th></tr></thead><tbody>${x.rows.map((r) => `<tr><td>${r.user_id ? '' : `<input type="checkbox" data-d="${r.id}" ${dsel.has(r.id) ? 'checked' : ''}>`}</td><td>${esc(r.name)}</td><td>${esc(r.email || '–')}</td><td>${esc(angLabel(r.angkatan))}</td><td>${r.user_id ? badge('Aktif') : '<span class="muted small">Belum</span>'}</td></tr>`).join('')}</tbody></table>` : '<p class="muted small">Tidak ada data.</p>'}<div style="display:flex;gap:10px;align-items:center;margin-top:8px"><button class="btn ghost sm" data-dp="-1" ${dpg <= 1 ? 'disabled' : ''}>‹</button><span class="small muted">${dpg}/${x.pages} · ${x.total} alumni</span><button class="btn ghost sm" data-dp="1" ${dpg >= x.pages ? 'disabled' : ''}>›</button><button class="btn ghost sm" data-pg>Centang semua di halaman ini</button></div>`; };
    const tp = pane.querySelector('#dtp'); tp.onchange = () => { pane.querySelector('#dp').hidden = tp.checked; };
    const bikin = (btn, body, n) => busy(btn, async () => { de.hidden = true; const pw = pane.querySelector('#dp').value, tanpa = tp.checked;
      try { if (!tanpa && pw.length < 8) throw new Error('Sandi awal minimal 8 karakter'); if (!(await confirmBox({ title: tanpa ? 'Tampilkan di direktori' : 'Buat akun', message: tanpa ? `Tampilkan ${n} alumni di Direktori Alumni tanpa sandi?` : `Buat akun untuk ${n} alumni dengan sandi awal yang sama?`, confirmText: tanpa ? 'Tampilkan' : 'Buat akun' }))) return;
        const r = await api('/master/buat-akun', { method: 'POST', body: { ...body, password: pw, tanpa_sandi: tanpa } }); toast(`${r.dibuat} akun dibuat, ${r.tertaut} ditautkan ke akun yang sudah ada`); dsel.clear(); dcount(); master(); } catch (x) { de.hidden = false; de.textContent = x.message; } });
    dl.onclick = (e) => { const p = e.target.closest('[data-dp]'); if (p && !p.disabled) { dpg += +p.dataset.dp; dmuat(); return; } if (e.target.closest('[data-pg]')) { dl.querySelectorAll('[data-d]').forEach((c) => { c.checked = true; dsel.add(+c.dataset.d); }); dcount(); } };
    dl.onchange = (e) => { const c = e.target.closest('[data-d]'); if (!c) return; c.checked ? dsel.add(+c.dataset.d) : dsel.delete(+c.dataset.d); dcount(); };
    pane.querySelector('#dq').oninput = () => { clearTimeout(dt); dt = setTimeout(() => { dpg = 1; dmuat(); }, 300); }; pane.querySelector('#da').onchange = pane.querySelector('#ds').onchange = () => { dpg = 1; dmuat(); };
    dgo.onclick = (e) => { if (!dsel.size) { de.hidden = false; de.textContent = 'Centang alumni terlebih dahulu'; return; } bikin(e.currentTarget, { ids: [...dsel] }, dsel.size); };
    dall.onclick = (e) => bikin(e.currentTarget, { filter: { q: dfil().q, angkatan: dfil().angkatan } }, 'semua alumni hasil filter yang belum punya akun'); dmuat();
    const rapi = (btn, apply) => busy(btn, async () => {
      const er = pane.querySelector('#rne'); er.hidden = true;
      try { const r = await api('/master/rapikan-nama', { method: 'POST', body: { apply } }); const esc = (x) => String(x).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
        if (apply) { toast(`${r.diubah} nama dirapikan`); pane.querySelector('#rnl').innerHTML = ''; pane.querySelector('#rna').hidden = true; return; }
        pane.querySelector('#rnl').innerHTML = r.diubah ? `<p><b>${r.diubah}</b> nama akan diubah${r.diubah > r.daftar.length ? ` (menampilkan ${r.daftar.length})` : ''}:</p>` + r.daftar.map((c) => `<div>${esc(c.lama)} &rarr; <b>${esc(c.baru)}</b></div>`).join('') : 'Semua nama sudah rapi.';
        pane.querySelector('#rna').hidden = !r.diubah; }
      catch (x) { er.hidden = false; er.textContent = x.message; }
    });
    pane.querySelector('#rnp').onclick = (e) => rapi(e.currentTarget, false); pane.querySelector('#rna').onclick = (e) => rapi(e.currentTarget, true);
    const kirim = (btn, inputId, mode) => busy(btn, async () => {
      const er = pane.querySelector('#mie'); er.hidden = true; const f = pane.querySelector(inputId).files[0]; if (!f) { er.hidden = false; er.textContent = 'Pilih berkas Excel (.xlsx) dulu'; return; }
      try { const fd = new FormData(); fd.append('mode', mode); fd.append('file', f); const r = await fetch('/api/master/import', { method: 'POST', body: fd, credentials: 'same-origin' }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Impor gagal');
        toast(mode === 'tambah' ? `${j.ditambah} alumni ditambahkan (${j.dilewati} baris dilewati), total ${j.total}` : `${j.total} alumni diimpor (${j.dilewati} baris dilewati)`); master(); }
      catch (x) { er.hidden = false; er.textContent = x.message; }
    });
    pane.querySelector('#mgo').onclick = (e) => kirim(e.currentTarget, '#mf', 'ganti');
    pane.querySelector('#mgo2').onclick = (e) => kirim(e.currentTarget, '#mf2', 'tambah');
  }

  async function verifikator() {
    const d = await api('/verifikator');
    pane.innerHTML = `<div class="card"><div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap"><div style="flex:1"><h3 style="margin:0">Verifikator Pendaftaran</h3><p class="small muted" style="margin:4px 0 0">Anggota yang ditunjuk dapat menyetujui atau menolak pendaftar dari satu angkatan. Admin tetap dapat memverifikasi semua angkatan.</p></div><button class="btn" id="vadd">${icon('plus')} Tambah verifikator</button></div>
      ${d.rows.length ? `<table class="t" style="margin-top:14px"><thead><tr><th>Anggota</th><th>Angkatan anggota</th><th>Memverifikasi</th><th></th></tr></thead><tbody>${d.rows.map((r) => `<tr><td><b>${esc(r.name)}</b><div class="small muted">${esc(r.member_no || r.email || r.username)}</div></td><td>${esc(angLabel(r.angkatan))}</td><td><span class="badge b-gray">${esc(angLabel(r.verif_angkatan))}</span></td><td class="acts"><button class="btn ghost sm" data-vedit="${r.id}">Ubah</button><button class="btn ghost sm" data-vdel="${r.id}">Cabut</button></td></tr>`).join('')}</tbody></table>` : '<div style="margin-top:14px" class="muted">Belum ada verifikator. Saat ini hanya admin yang dapat memverifikasi.</div>'}</div>`;
    const form = (title, r) => { const m = modal(title, `<div class="alert err" id="ve" hidden></div>${r ? `<p><b>${esc(r.name)}</b></p>` : `${field('Cari anggota', '<input class="in" id="vq" placeholder="Ketik nama atau nomor anggota…" autocomplete="off">', { req: true })}<div style="height:10px"></div>${field('Pilih anggota', '<select class="in" id="vu"><option value="">Ketik untuk mencari…</option></select>', { req: true })}<div style="height:10px"></div>`}${field('Angkatan yang diverifikasi', `<select class="in" id="va">${angOpts(r?.verif_angkatan, 'Pilih angkatan…')}</select>`, { req: true })}`,
        { footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="vs">Simpan</button>' });
      let t; const q = m.el.querySelector('#vq'); if (q) q.oninput = () => { clearTimeout(t); t = setTimeout(async () => { const x = await api('/users?' + new URLSearchParams({ q: q.value, approval: 'Disetujui', limit: 20 })); m.el.querySelector('#vu').innerHTML = '<option value="">Pilih anggota…</option>' + x.rows.map((u) => `<option value="${u.id}">${esc(u.name)} · ${esc(angLabel(u.angkatan))}</option>`).join(''); }, 250); };
      m.el.querySelector('#vs').onclick = (e) => busy(e.currentTarget, async () => { const id = r ? r.id : m.el.querySelector('#vu').value, a = m.el.querySelector('#va').value; try { if (!id) throw new Error('Pilih anggota'); await api(`/verifikator/${id}`, { method: 'PUT', body: { angkatan: a } }); m.close(); toast('Verifikator disimpan'); verifikator(); } catch (er) { const x = m.el.querySelector('#ve'); x.hidden = false; x.textContent = er.message; } }); };
    pane.querySelector('#vadd').onclick = () => form('Tambah verifikator', null);
    pane.onclick = async (e) => { const ed = e.target.closest('[data-vedit]'), dl = e.target.closest('[data-vdel]'); if (ed) form('Ubah verifikator', d.rows.find((x) => String(x.id) === ed.dataset.vedit));
      if (dl && (await confirmBox({ title: 'Cabut verifikator', message: 'Cabut hak verifikasi anggota ini?', confirmText: 'Cabut', danger: true }))) { await api(`/verifikator/${dl.dataset.vdel}`, { method: 'DELETE' }); toast('Hak verifikasi dicabut'); verifikator(); } };
  }

  function pengguna() {
    pane.innerHTML = `<div id="pending"></div><div id="lp"></div>`; let lp;
    const toolbar = `<button class="btn ghost" id="imp">${icon('upload')} Impor</button><button class="btn" id="add">${icon('plus')} Tambah anggota</button>`;
    lp = listPage(pane.querySelector('#lp'), { endpoint: '/users', limit: 20, searchPlaceholder: 'Cari nama, email, atau nomor anggota…', toolbar,
      filters: [{ key: 'angkatan', label: 'Angkatan', options: REF.ANGKATAN.map((l, i) => [i + 1, l]) }, { key: 'approval', label: 'Pendaftaran', options: ['Disetujui', 'Menunggu', 'Ditolak'] }],
      onData: (d) => { pane.querySelector('#pending').innerHTML = d.pending ? `<div class="alert warn">${d.pending} pendaftaran menunggu persetujuan.</div>` : ''; },
      columns: [
        { label: 'Anggota', render: (r) => `<div class="ucell">${avatar(r.photo, r.name, 'sm')}<div><b>${esc(r.name)}</b><div class="small muted">${esc(r.member_no || 'Belum bernomor')} · ${esc(r.email || r.username)}</div></div></div>` },
        { label: 'Angkatan', render: (r) => esc(angLabel(r.angkatan)) },
        { label: 'Kewenangan', render: (r) => esc(ROLE[r.role]) + (r.dir_label ? ` <span class="badge b-gray">${esc(r.dir_label)}</span>` : '') },
        { label: 'Mode', render: (r) => `<span class="badge ${r.mode === 'shadow' ? 'b-gray' : ''}">${r.mode === 'shadow' ? 'Shadow' : 'Show'}</span>${r.mode_override ? '' : ' <span class="small muted">otomatis</span>'}` },
        { label: 'Terakhir login', cls: 'nowrap', render: (r) => (r.last_login ? esc(fmtDT(r.last_login)) : '<span class="muted small">Belum tercatat</span>') },
        { label: 'Status', render: (r) => badge(r.approval === 'Disetujui' ? (r.active ? 'Aktif' : 'Nonaktif') : r.approval) },
        { label: '', cls: 'n', render: (r) => `<div class="acts">${r.approval === 'Menunggu' ? `<button class="btn sm" data-act="ok">Setujui</button><button class="btn ghost sm" data-act="no">Tolak</button>` : `<a class="btn ghost sm" href="#/profile/${r.id}">Profil</a><button class="btn ghost sm" data-act="edit">Ubah</button>`}${r.id !== state.user.id ? `<button class="btn ghost sm" data-act="del" style="color:var(--danger,#b42318)">Hapus</button>` : ''}</div>` },
      ],
      empty: () => `<div class="empty"><b>Belum ada anggota</b>Tambahkan anggota satu per satu atau impor daftar alumni.</div>`,
      onAction: async (a, r, reload) => {
        if (a === 'edit') return edit(r, reload);
        if (a === 'del') { if (await confirmBox({ title: 'Hapus akun', message: `Hapus akun <b>${esc(r.name)}</b> beserta profil dan fotonya? Tindakan ini tidak dapat dibatalkan.`, confirmText: 'Hapus', danger: true })) { await api(`/users/${r.id}`, { method: 'DELETE' }); toast(`${r.name} dihapus`); reload(); } return; }
        if (a === 'ok') { await api(`/users/${r.id}/approve`, { method: 'POST' }); toast(`${r.name} disetujui`); reload(); }
        if (a === 'no') { if (await confirmBox({ title: 'Tolak pendaftaran', message: `Tolak pendaftaran <b>${esc(r.name)}</b>?`, confirmText: 'Tolak', danger: true })) { await api(`/users/${r.id}/reject`, { method: 'POST' }); toast('Pendaftaran ditolak'); reload(); } }
      } });
    pane.querySelector('#add').onclick = () => add(lp.reload); pane.querySelector('#imp').onclick = () => imp(lp.reload);
  }

  function add(reload) {
    const m = modal('Tambah anggota', `<div class="alert err" id="ae" hidden></div><div class="fgrid">${field('Nama lengkap', '<input class="in" name="name" maxlength="100">', { req: true })}${field('Angkatan', `<select class="in" name="angkatan">${angOpts('', 'Pilih angkatan…')}</select>`, { req: true })}${field('Nomor Anggota', '<input class="in" name="member_no" maxlength="20">', { hint: 'Opsional; dapat diisi nanti.' })}
      ${field('Email', '<input class="in" type="email" name="email" maxlength="120">', { hint: 'Wajib bila tanpa kata sandi (login Google).' })}${field('Kata sandi awal', '<input class="in" type="text" name="password" autocomplete="off">', { hint: 'Minimal 8 karakter; wajib diganti saat login pertama.' })}
      ${field('Kewenangan', `<select class="in" name="role">${opts(Object.entries(ROLE), 'alumni')}</select>`)}</div>`, { footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="as">Simpan</button>' });
    m.el.querySelector('#as').onclick = (e) => busy(e.currentTarget, async () => {
      try { const r = await api('/users', { method: 'POST', body: formValues(m.el) }); m.close(); toast(`Anggota dibuat: ${r.username}`); reload(); } catch (er) { const x = m.el.querySelector('#ae'); x.hidden = false; x.textContent = er.message; }
    });
  }
  function edit(r, reload) {
    const m = modal('Ubah anggota', `<div class="alert err" id="ee" hidden></div><div class="fgrid">${field('Nama lengkap', `<input class="in" name="name" value="${esc(r.name)}" maxlength="100">`, { req: true })}${field('Email', `<input class="in" type="email" name="email" value="${esc(r.email || '')}" maxlength="120">`)}
      ${field('Angkatan', `<select class="in" name="angkatan">${angOpts(r.angkatan, 'Pilih angkatan…')}</select>`)}${field('Nomor Anggota', `<input class="in" name="member_no" value="${esc(r.member_no || '')}" maxlength="20" placeholder="Diisi admin">`)}
      ${field('Kewenangan', `<select class="in" name="role">${opts(Object.entries(ROLE), r.role)}</select>`)}${field('Label di direktori', `<select class="in" name="dir_label">${opts(['Pengurus', 'Alumni', 'Almarhum'], r.dir_label || '', 'Otomatis')}</select>`, { hint: 'Otomatis: Pengurus bila tercantum di struktur, selain itu Alumni.' })}
      ${field('Mode', `<select class="in" name="mode">${opts([['shadow', 'Shadow'], ['show', 'Show']], r.mode_override || '', 'Otomatis')}</select>`, { hint: 'Shadow: di direktori hanya nama dan domisili yang tampil. Otomatis: Shadow bila pendidikan atau pekerjaan menyebut STIN, BIN, atau intelijen.' })}
      ${field('Atur ulang kata sandi', '<input class="in" type="text" name="password" autocomplete="off" placeholder="kosongkan bila tidak diubah">')}<label class="chk" style="align-self:end"><input type="checkbox" name="active" ${r.active ? 'checked' : ''}> Akun aktif</label></div>`, { footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="es">Simpan</button>' });
    m.el.querySelector('#es').onclick = (e) => busy(e.currentTarget, async () => {
      try { const b = formValues(m.el); if (!b.password) delete b.password; await api('/users/' + r.id, { method: 'PUT', body: b }); m.close(); toast('Data anggota disimpan'); reload(); } catch (er) { const x = m.el.querySelector('#ee'); x.hidden = false; x.textContent = er.message; }
    });
  }
  function imp(reload) {
    const m = modal('Impor daftar alumni', `<div class="alert err" id="ie" hidden></div><p class="small muted" style="margin-top:0">Satu alumni per baris, dipisah koma atau tab: <b>Nama, Angkatan (nomor 1–11), Email, Nomor Anggota</b> (dua terakhir opsional). Maksimal 500 baris. Anggota dapat masuk dengan kata sandi awal di bawah dan wajib menggantinya.</p>
      ${field('Daftar alumni', '<textarea class="in" id="rows" rows="9" placeholder="Budi Santoso, 3, budi@email.com, 0123\nCitra Lestari, 5"></textarea>', { req: true })}<div style="height:12px"></div>${field('Kata sandi awal (sama untuk semua)', '<input class="in" id="ipw" autocomplete="off">', { req: true, hint: 'Minimal 8 karakter.' })}<div id="ires"></div>`,
      { footer: '<button class="btn ghost" data-close>Tutup</button><button class="btn" id="is">Impor</button>' });
    m.el.querySelector('#is').onclick = (e) => busy(e.currentTarget, async () => {
      const rows = m.el.querySelector('#rows').value.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const [name, angkatan, email, member_no] = l.split(/[,\t;]/).map((x) => x.trim()); return { name, angkatan, email, member_no }; });
      const x = m.el.querySelector('#ie'); x.hidden = true;
      try { const r = await api('/users/import', { method: 'POST', body: { rows, password: m.el.querySelector('#ipw').value } }); toast(`${r.created} anggota dibuat`); reload();
        m.el.querySelector('#ires').innerHTML = `<div class="alert ${r.skipped.length ? 'warn' : 'info'}" style="margin-top:12px"><b>${r.created}</b> dibuat, <b>${r.skipped.length}</b> dilewati.${r.skipped.length ? `<ul style="margin:6px 0 0;padding-left:18px">${r.skipped.slice(0, 15).map((s) => `<li>Baris ${s.baris}${s.name ? ` (${esc(s.name)})` : ''}: ${esc(s.alasan)}</li>`).join('')}</ul>` : ''}</div>`; }
      catch (er) { x.hidden = false; x.textContent = er.message; }
    });
  }

  async function pengumuman() {
    const d = await api('/pengumuman-penulis');
    pane.innerHTML = `<div class="card"><div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap"><div style="flex:1"><h3 style="margin:0">Penulis Pengumuman</h3><p class="small muted" style="margin:4px 0 0">Anggota yang ditunjuk dapat membuat pengumuman (mis. lowongan kerja) di Homepage. Admin selalu berhak. Pembuat hanya dapat mengubah atau menghapus pengumumannya sendiri.</p></div><button class="btn" id="pw-add">${icon('plus')} Tambah penulis</button></div>
      ${d.rows.length ? `<table class="t" style="margin-top:14px"><thead><tr><th>Anggota</th><th>Angkatan</th><th></th></tr></thead><tbody>${d.rows.map((r) => `<tr><td><b>${esc(r.name)}</b><div class="small muted">${esc(r.member_no || r.username)}</div></td><td>${esc(angLabel(r.angkatan))}</td><td style="text-align:right"><button class="btn ghost sm" data-pdel="${r.id}">Cabut</button></td></tr>`).join('')}</tbody></table>` : '<p class="muted" style="margin:14px 0 0">Belum ada penulis selain admin.</p>'}</div>`;
    pane.querySelector('#pw-add').onclick = () => { const m = modal('Tambah penulis pengumuman', `<div class="alert err" id="pe" hidden></div>${field('Cari anggota', '<input class="in" id="pq" placeholder="Ketik nama atau nomor anggota…" autocomplete="off">', { req: true })}<div style="height:10px"></div>${field('Pilih anggota', '<select class="in" id="pu"><option value="">Ketik untuk mencari…</option></select>', { req: true })}`, { footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="ps">Simpan</button>' });
      let t; const qi = m.el.querySelector('#pq'); qi.oninput = () => { clearTimeout(t); t = setTimeout(async () => { const x = await api('/users?' + new URLSearchParams({ q: qi.value, approval: 'Disetujui', limit: 20 })); m.el.querySelector('#pu').innerHTML = '<option value="">Pilih anggota…</option>' + x.rows.map((u) => `<option value="${u.id}">${esc(u.name)} · ${esc(angLabel(u.angkatan))}</option>`).join(''); }, 250); };
      m.el.querySelector('#ps').onclick = (e) => busy(e.currentTarget, async () => { const id = m.el.querySelector('#pu').value; try { if (!id) throw new Error('Pilih anggota'); await api('/pengumuman-penulis/' + id, { method: 'PUT' }); m.close(); toast('Penulis ditambahkan'); pengumuman(); } catch (er) { const z = m.el.querySelector('#pe'); z.hidden = false; z.textContent = er.message; } }); };
    pane.querySelectorAll('[data-pdel]').forEach((b) => { b.onclick = async () => { if (!(await confirmBox({ title: 'Cabut hak', message: 'Cabut hak membuat pengumuman?', confirmText: 'Cabut', danger: true }))) return; await api('/pengumuman-penulis/' + b.dataset.pdel, { method: 'DELETE' }); toast('Hak dicabut'); pengumuman(); }; });
  }

  async function agenda() {
    const d = await api('/agenda-penulis');
    pane.innerHTML = `<div class="card"><div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap"><div style="flex:1"><h3 style="margin:0">Pengelola Agenda</h3><p class="small muted" style="margin:4px 0 0">Anggota yang ditunjuk dapat menambah agenda di menu Agenda. Admin selalu berhak. Pengelola hanya dapat mengubah atau menghapus agendanya sendiri.</p></div><button class="btn" id="ag-add">${icon('plus')} Tambah pengelola</button></div>
      ${d.rows.length ? `<table class="t" style="margin-top:14px"><thead><tr><th>Anggota</th><th>Angkatan</th><th></th></tr></thead><tbody>${d.rows.map((r) => `<tr><td><b>${esc(r.name)}</b><div class="small muted">${esc(r.member_no || r.username)}</div></td><td>${esc(angLabel(r.angkatan))}</td><td style="text-align:right"><button class="btn ghost sm" data-adel="${r.id}">Cabut</button></td></tr>`).join('')}</tbody></table>` : '<p class="muted" style="margin:14px 0 0">Belum ada pengelola selain admin.</p>'}</div>`;
    pane.querySelector('#ag-add').onclick = () => { const m = modal('Tambah pengelola agenda', `<div class="alert err" id="pe" hidden></div>${field('Cari anggota', '<input class="in" id="pq" placeholder="Ketik nama atau nomor anggota…" autocomplete="off">', { req: true })}<div style="height:10px"></div>${field('Pilih anggota', '<select class="in" id="pu"><option value="">Ketik untuk mencari…</option></select>', { req: true })}`, { footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="ps">Simpan</button>' });
      let t; const qi = m.el.querySelector('#pq'); qi.oninput = () => { clearTimeout(t); t = setTimeout(async () => { const x = await api('/users?' + new URLSearchParams({ q: qi.value, approval: 'Disetujui', limit: 20 })); m.el.querySelector('#pu').innerHTML = '<option value="">Pilih anggota…</option>' + x.rows.map((u) => `<option value="${u.id}">${esc(u.name)} · ${esc(angLabel(u.angkatan))}</option>`).join(''); }, 250); };
      m.el.querySelector('#ps').onclick = (e) => busy(e.currentTarget, async () => { const id = m.el.querySelector('#pu').value; try { if (!id) throw new Error('Pilih anggota'); await api('/agenda-penulis/' + id, { method: 'PUT' }); m.close(); toast('Pengelola ditambahkan'); agenda(); } catch (er) { const z = m.el.querySelector('#pe'); z.hidden = false; z.textContent = er.message; } }); };
    pane.querySelectorAll('[data-adel]').forEach((b) => { b.onclick = async () => { if (!(await confirmBox({ title: 'Cabut hak', message: 'Cabut hak mengelola agenda?', confirmText: 'Cabut', danger: true }))) return; await api('/agenda-penulis/' + b.dataset.adel, { method: 'DELETE' }); toast('Hak dicabut'); agenda(); }; });
  }

  async function kegiatan() {
    const d = await api('/kegiatan');
    pane.innerHTML = `<div class="card"><div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap"><div style="flex:1"><h3 style="margin:0">Kegiatan Ikasbangsa</h3><p class="small muted" style="margin:4px 0 0">Tampil sebagai bintang emas di kalender Homepage, dan nanti di halaman Agenda.</p></div><button class="btn" id="kg-add">${icon('plus')} Tambah kegiatan</button></div>
      ${d.rows.length ? `<table class="t" style="margin-top:14px"><thead><tr><th>Kegiatan</th><th>Tanggal</th><th>Tempat</th><th></th></tr></thead><tbody>${d.rows.map((r) => `<tr><td><b>${esc(r.judul)}</b><div class="small muted">${esc(JN[r.jenis] || JN.reuni)}</div></td><td>${esc(r.tanggal.slice(8, 10) + '/' + r.tanggal.slice(5, 7) + '/' + r.tanggal.slice(0, 4))}${r.jam ? ' ' + esc(r.jam) : ''}</td><td>${esc(r.tempat || '–')}</td><td style="text-align:right;white-space:nowrap"><button class="btn ghost sm" data-ked="${r.id}">Ubah</button> <button class="btn ghost sm" data-kdl="${r.id}">Hapus</button></td></tr>`).join('')}</tbody></table>` : '<p class="muted" style="margin:14px 0 0">Belum ada kegiatan.</p>'}</div>`;
    const form = (r) => { const m = modal(r ? 'Ubah kegiatan' : 'Tambah kegiatan', `<div class="alert err" id="ke" hidden></div>${field('Jenis', `<select class="in" id="kjn">${Object.entries(JN).map(([k, l]) => `<option value="${k}" ${(r?.jenis || 'reuni') === k ? 'selected' : ''}>${l}</option>`).join('')}</select>`)}<div style="height:12px"></div>${field('Judul', `<input class="in" id="kj" maxlength="120" value="${esc(r?.judul || '')}">`, { req: true })}<div class="grid g2" style="margin-top:12px">${field('Tanggal', `<input class="in" type="date" id="kt" value="${esc(r?.tanggal || '')}">`, { req: true })}${field('Jam', `<input class="in" type="time" id="kjm" value="${esc(r?.jam || '')}">`)}</div><div style="height:12px"></div>${field('Tempat', `<input class="in" id="kp" maxlength="120" value="${esc(r?.tempat || '')}">`)}<div style="height:12px"></div>${field('Keterangan', `<textarea class="in" id="kk" rows="3" maxlength="1000">${esc(r?.keterangan || '')}</textarea>`)}`, { footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="kok">Simpan</button>' });
      m.el.querySelector('#kok').onclick = (e) => busy(e.currentTarget, async () => { const v = (i) => m.el.querySelector(i).value; try { await api(r ? '/kegiatan/' + r.id : '/kegiatan', { method: r ? 'PUT' : 'POST', body: { jenis: v('#kjn'), judul: v('#kj'), tanggal: v('#kt'), jam: v('#kjm'), tempat: v('#kp'), keterangan: v('#kk') } }); m.close(); toast('Kegiatan disimpan'); kegiatan(); } catch (er) { const z = m.el.querySelector('#ke'); z.hidden = false; z.textContent = er.message; } }); };
    pane.querySelector('#kg-add').onclick = () => form(null);
    pane.querySelectorAll('[data-ked]').forEach((b) => { b.onclick = () => form(d.rows.find((x) => String(x.id) === b.dataset.ked)); });
    pane.querySelectorAll('[data-kdl]').forEach((b) => { b.onclick = async () => { if (!(await confirmBox({ title: 'Hapus kegiatan', message: 'Hapus kegiatan ini?', confirmText: 'Hapus', danger: true }))) return; await api('/kegiatan/' + b.dataset.kdl, { method: 'DELETE' }); toast('Kegiatan dihapus'); kegiatan(); }; });
  }

  async function kelompok(C) {
    let q = '', rf = '', pg = 0; const PER = 25; let d;
    const load = async () => { d = await api(C.adm); draw(); };
    const draw = () => {
      const rows = d.jurusan.filter((j) => (!q || j.jurusan.toLowerCase().includes(q)) && (!rf || j.rumpun === rf)); const pages = Math.max(1, Math.ceil(rows.length / PER)); pg = Math.min(pg, pages - 1);
      const ro = (sel) => d.rumpun.map((r) => `<option ${r.nama === sel ? 'selected' : ''}>${esc(r.nama)}</option>`).join('');
      pane.innerHTML = `<div class="card"><div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap"><div style="flex:1"><h3 style="margin:0">${C.t}</h3><p class="small muted" style="margin:4px 0 0">${C.d}</p></div><button class="btn" id="rn">${icon('plus')} Buat ${C.k.toLowerCase()}</button></div>
        <div style="margin-top:14px">${d.rumpun.map((r) => `<span class="rp-c"><span class="rp-i">${svg(C.ic[r.ikon] || C.ic.Lainnya)}</span>${esc(r.nama)}${r.kustom ? `<button data-rdel="${esc(r.nama)}" title="Hapus rumpun" aria-label="Hapus">✕</button>` : ''}</span>`).join('')}</div></div>
        <div class="card" style="margin-top:16px"><div class="toolbar" style="margin-bottom:10px"><div class="search">${icon('search')}<input class="in" id="rq" placeholder="Cari ${C.u.toLowerCase()}…" value="${esc(q)}"></div><div><label class="f">${C.k}</label><select class="in" id="rf"><option value="">Semua</option>${ro(rf)}</select></div></div>
        <table class="t"><thead><tr><th>${C.u}</th><th>Alumni</th><th>${C.k}</th></tr></thead><tbody>${rows.slice(pg * PER, pg * PER + PER).map((j) => `<tr><td>${esc(j.jurusan)}${j.dipindah ? ' <span class="badge b-gray">dipindah</span>' : ''}</td><td>${j.n}</td><td><select class="in" data-j="${esc(j.jurusan)}">${ro(j.rumpun)}</select></td></tr>`).join('') || '<tr><td colspan="3" class="muted">Tidak ada jurusan.</td></tr>'}</tbody></table>
        ${pages > 1 ? `<div class="pager" style="border:0"><span>Hal. ${pg + 1}/${pages} · ${rows.length} jurusan</span><span class="sp"></span><button data-pg="-1" ${pg <= 0 ? 'disabled' : ''}>‹ Sebelumnya</button><button data-pg="1" ${pg >= pages - 1 ? 'disabled' : ''}>Berikutnya ›</button></div>` : ''}</div>`;
      const rq = pane.querySelector('#rq'); rq.oninput = (e) => { q = e.target.value.trim().toLowerCase(); pg = 0; const p = e.target.selectionStart; draw(); const n = pane.querySelector('#rq'); n.focus(); n.setSelectionRange(p, p); };
      pane.querySelector('#rf').onchange = (e) => { rf = e.target.value; pg = 0; draw(); };
      pane.querySelectorAll('[data-j]').forEach((s) => { s.onchange = async () => { try { await api(C.mv, { method: 'PUT', body: { jurusan: s.dataset.j, rumpun: s.value } }); toast('Dipindahkan'); await load(); } catch (er) { toast(er.message, 'error'); } }; });
      pane.querySelectorAll('[data-rdel]').forEach((b) => { b.onclick = async () => { if (!(await confirmBox({ title: 'Hapus ' + C.k.toLowerCase(), message: `Hapus ${C.k.toLowerCase()} <b>${esc(b.dataset.rdel)}</b>? ${C.u} di dalamnya kembali ke pengelompokan otomatis.`, confirmText: 'Hapus', danger: true }))) return; try { await api(C.ep + '?nama=' + encodeURIComponent(b.dataset.rdel), { method: 'DELETE' }); toast('Dihapus'); await load(); } catch (er) { toast(er.message, 'error'); } }; });
      pane.querySelectorAll('[data-pg]').forEach((b) => { b.onclick = () => { pg += +b.dataset.pg; draw(); }; });
      pane.querySelector('#rn').onclick = () => {
        const ik = Object.keys(C.ic); const m = modal('Buat ' + C.k.toLowerCase(), `<div class="alert err" id="re" hidden></div><label class="f">Nama ${C.k.toLowerCase()}</label><input class="in" id="rnm" maxlength="40" ><label class="f" style="margin-top:12px">Ikon</label><div class="rp-ic">${ik.map((k, i) => `<label title="${esc(k)}"><input type="radio" name="rik" value="${esc(k)}" ${i === 0 ? 'checked' : ''}><span class="rp-i">${svg(C.ic[k])}</span></label>`).join('')}</div>`, { footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="rok">Simpan</button>' });
        m.el.querySelector('#rok').onclick = (e) => busy(e.currentTarget, async () => { try { await api(C.ep, { method: 'POST', body: { nama: m.el.querySelector('#rnm').value, ikon: m.el.querySelector('[name=rik]:checked').value } }); m.close(); toast('Dibuat'); await load(); } catch (er) { const x = m.el.querySelector('#re'); x.hidden = false; x.textContent = er.message; } });
      };
    };
    pane.innerHTML = '<div class="skeleton">Memuat…</div>'; await load();
  }
  function rumpun() { return kelompok({ ep: '/rumpun', adm: '/rumpun-admin', mv: '/rumpun-jurusan', t: 'Rumpun Jurusan', k: 'Rumpun', u: 'Jurusan', ic: IC, d: 'Pengelompokan jurusan kuliah pada treemap Dashboard. Buat rumpun baru, lalu pindahkan jurusan ke rumpun yang diinginkan.' }); }
  function sektor() { return kelompok({ ep: '/sektor', adm: '/sektor-admin', mv: '/sektor-instansi', t: 'Sektor Industri', k: 'Sektor', u: 'Instansi', ic: ICS, d: 'Pengelompokan instansi tempat alumni bekerja pada treemap Sektor Industri di Dashboard. Pengelompokan awal otomatis dari nama instansi; buat sektor baru atau pindahkan instansi sesuai kebutuhan.' }); }

  /* ---- Nama Angkatan: admin mengganti nama tiap angkatan (nomor tetap, data anggota tidak berubah) ---- */
  async function angkatan() {
    const d = await api('/angkatan-admin');
    pane.innerHTML = `<div class="card" style="max-width:720px"><h3 style="margin:0">Nama Angkatan</h3><p class="small muted" style="margin:4px 0 12px">Ganti nama tampilan tiap angkatan. Nomor angkatan dan data anggota tidak berubah; nama baru langsung tampil di seluruh aplikasi. Kosongkan kolom untuk kembali ke nama bawaan.</p><div class="alert err" id="ae2" hidden></div><div style="display:grid;gap:8px">${d.rows.map((r) => `<div style="display:flex;gap:10px;align-items:center"><b style="width:28px;text-align:right">${r.no}</b><input class="in" data-n="${r.no}" maxlength="80" value="${esc(r.nama)}" placeholder="${esc(r.bawaan)}" style="flex:1"></div>`).join('')}</div><div style="margin-top:16px"><button class="btn" id="asv">Simpan</button></div></div>`;
    pane.querySelector('#asv').onclick = (e) => busy(e.currentTarget, async () => { const names = {}; pane.querySelectorAll('[data-n]').forEach((x) => { names[x.dataset.n] = x.value; }); const er = pane.querySelector('#ae2'); er.hidden = true;
      try { const r = await api('/angkatan-nama', { method: 'PUT', body: { names } }); REF.ANGKATAN.splice(0, REF.ANGKATAN.length, ...r.names); toast('Nama angkatan disimpan'); angkatan(); } catch (x) { er.hidden = false; er.textContent = x.message; } });
  }

  /* ---- Isian Field: tambah pilihan pada isian profil (bawaan tidak dapat dihapus) ---- */
  async function isian() {
    const d = await api('/opsi-admin'); const chip = (t, x) => `<span class="badge ${x ? 'b-gray' : ''}" style="margin:2px 4px 2px 0;display:inline-flex;gap:6px;align-items:center">${esc(t)}${x ? `<button type="button" data-del="${esc(t)}" aria-label="Hapus" style="border:0;background:none;cursor:pointer;padding:0">×</button>` : ''}</span>`;
    pane.innerHTML = `<div class="card" style="margin-bottom:16px"><h3 style="margin:0">Isian Field</h3><p class="small muted" style="margin:4px 0 0">Atur pilihan pada isian profil. Pilihan yang kurang bisa ditambahkan di sini dan langsung muncul di formulir profil semua anggota. Pilihan bawaan tidak dapat dihapus; pilihan tambahan hanya dapat dihapus bila belum dipakai profil mana pun.</p></div>${d.fields.map((f) => `<div class="card" style="margin-bottom:12px" data-k="${f.kunci}"><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><b style="flex:1">${esc(f.label)} <span class="muted small">(${f.bawaan.length + f.tambahan.length} pilihan)</span></b><input class="in" data-new maxlength="${f.max}" placeholder="Tambah pilihan…" style="max-width:280px"><button class="btn sm" data-add>${icon('plus')} Tambah</button></div>${f.tambahan.length ? `<div style="margin-top:8px"><span class="small muted">Tambahan:</span> ${f.tambahan.map((t) => chip(t, true)).join('')}</div>` : ''}<details style="margin-top:6px"><summary class="small muted" style="cursor:pointer">Pilihan bawaan (${f.bawaan.length})</summary><div style="margin-top:6px">${f.bawaan.map((t) => chip(t, false)).join('')}</div></details></div>`).join('')}`;
    pane.onclick = (e) => {
      const card = e.target.closest('[data-k]'); if (!card) return; const kunci = card.dataset.k;
      const add = e.target.closest('[data-add]'), del = e.target.closest('[data-del]');
      if (add) busy(add, async () => { const inp = card.querySelector('[data-new]'); try { await api('/opsi', { method: 'POST', body: { kunci, nilai: inp.value } }); toast('Pilihan ditambahkan'); isian(); } catch (x) { toast(x.message); } });
      if (del) confirmBox({ title: 'Hapus pilihan', message: `Hapus pilihan <b>${esc(del.dataset.del)}</b>?`, confirmText: 'Hapus', danger: true }).then(async (ok) => { if (!ok) return; try { await api('/opsi?' + new URLSearchParams({ kunci, nilai: del.dataset.del }), { method: 'DELETE' }); toast('Pilihan dihapus'); isian(); } catch (x) { toast(x.message); } });
    };
  }

  /* ---- Logo kampus dan perusahaan/instansi: unggah satu per satu, dikompres di browser (maks. 256 px, WebP) ---- */
  const MAXLOGO = 3 * 1024 * 1024;
  async function kecilkan(file) {
    const img = await new Promise((ok, no) => { const u = URL.createObjectURL(file), i = new Image(); i.onload = () => { URL.revokeObjectURL(u); ok(i); }; i.onerror = () => no(new Error('Berkas bukan gambar yang valid')); i.src = u; });
    const k = Math.min(1, 256 / Math.max(img.width, img.height)), cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(img.width * k)); cv.height = Math.max(1, Math.round(img.height * k));
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    return new Promise((ok, no) => cv.toBlob((b) => (b ? ok(b) : no(new Error('Gagal mengompres gambar'))), 'image/webp', 0.85));
  }
  function logo() {
    const JN2 = [['kampus', 'Kampus'], ['instansi', 'Perusahaan / Instansi']];
    pane.innerHTML = `<div class="card" style="margin-bottom:16px;display:flex;gap:10px;align-items:center;flex-wrap:wrap"><b style="flex:1">Ekspor daftar kampus dan perusahaan/instansi beserta jumlah alumni (terbanyak lebih dulu)</b>${[['xlsx', 'Excel'], ['csv', 'CSV'], ['pdf', 'PDF']].map(([f, l]) => `<a class="btn ghost sm" href="/api/kampus-instansi/export?format=${f}" download>${icon('download')} ${l}</a>`).join('')}</div>` + '<div style="margin-bottom:12px"><a class="btn" href="/api/logo-zip?jenis=kampus" download>Unduh logo kampus (ZIP)</a> <a class="btn" href="/api/logo-zip?jenis=instansi" download>Unduh logo instansi (ZIP)</a> <button class="btn" data-fz="profil" type="button">Unduh foto profil (ZIP)</button> <button class="btn" data-fz="seremoni" type="button">Unduh foto seremoni (ZIP)</button> <span class="small muted" id="fzs"></span></div>' + JN2.map(([k, l]) => `<div class="card" style="margin-bottom:16px" data-j="${k}"><h3 style="margin:0">${l}</h3><p class="small muted" style="margin:4px 0 10px">Unggah logo satu per satu (JPG, PNG, WebP, GIF; maks. 3 MB; otomatis dikompres). Tampil di Dashboard.</p><input class="in" data-q placeholder="Cari nama…" style="max-width:320px;margin-bottom:10px"><div data-box><p class="muted small">Memuat…</p></div></div>`).join('');
    pane.querySelectorAll('[data-fz]').forEach((bt) => bt.onclick = (e) => busy(e.currentTarget, async () => { const kind = bt.dataset.fz;
      const st = pane.querySelector('#fzs'); try {
        if (!window.JSZip) await new Promise((ok, no) => { const sc = document.createElement('script'); sc.src = '/vendor/jszip.min.js'; sc.onload = ok; sc.onerror = () => no(new Error('Gagal memuat pustaka ZIP')); document.head.append(sc); });
        const { rows } = await api('/foto-daftar'), zip = new window.JSZip(), pakai = new Set(), jobs = [];
        for (const r of rows) { const f = r[kind]; if (f) jobs.push({ r, f, dir: 'foto-' + kind }); }
        if (!jobs.length) { st.textContent = 'Belum ada foto yang diunggah.'; return; }
        let done = 0, gagal = 0; const next = async () => { while (jobs.length) { const { r, f, dir } = jobs.shift(); try { const res = await fetch('/uploads/' + encodeURIComponent(f), { credentials: 'same-origin' }); if (!res.ok) throw 0; const ext = f.split('.').pop(); const base = `${r.angkatan ? 'angkatan-' + r.angkatan + ' ' : ''}${r.nama}${r.no ? ' (' + r.no + ')' : ''}`.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120); let n = `${dir}/${base}.${ext}`, i = 2; while (pakai.has(n.toLowerCase())) n = `${dir}/${base} (${i++}).${ext}`; pakai.add(n.toLowerCase()); zip.file(n, await res.blob()); } catch (_) { gagal++; } st.textContent = `Mengunduh ${++done} foto…`; } };
        const total = jobs.length; await Promise.all([next(), next(), next(), next(), next(), next()]);
        st.textContent = 'Menyusun ZIP…'; const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `foto-${kind}.zip`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
        st.textContent = `Selesai: ${total - gagal} foto${gagal ? `, ${gagal} gagal` : ''}.`;
      } catch (x) { st.textContent = ''; toast(x.message || 'Gagal mengunduh foto'); }
    }));
    JN2.forEach(([jenis]) => {
      const card = pane.querySelector(`[data-j="${jenis}"]`), box = card.querySelector('[data-box]'); let rows = [], q = '';
      const draw = () => {
        const f = rows.filter((r) => r.nama.toLowerCase().includes(q)), tampil = f.slice(0, 100);
        box.innerHTML = !f.length ? '<p class="muted small">Tidak ada data.</p>' : `<table class="t"><thead><tr><th>Nama</th><th>Alumni</th><th>Logo</th><th></th></tr></thead><tbody>${tampil.map((r) => `<tr><td>${esc(r.nama)}</td><td>${r.n}</td><td>${r.slug ? `<img src="${r.logo === 'unggah' ? `/uploads/logo-${r.slug}.webp?v=${r.v}` : r.logo === 'bawaan' ? `/logos/${r.slug}.png` : jenis === 'instansi' ? '/logos/default-instansi.png' : ''}" alt="" style="height:32px;max-width:64px;object-fit:contain;${r.logo || jenis === 'instansi' ? '' : 'display:none'}">` : ''}<span class="small muted">${r.logo === 'unggah' ? '' : r.logo === 'bawaan' ? ' bawaan' : jenis === 'instansi' ? ' default' : 'belum ada'}</span></td><td class="n">${r.slug ? `<button class="btn ghost sm" data-up="${esc(r.nama)}">Unggah</button>${r.logo === 'unggah' ? ` <button class="btn ghost sm" data-rm="${esc(r.nama)}">Hapus</button>` : ''}` : ''}</td></tr>`).join('')}</tbody></table>${f.length > 100 ? `<p class="small muted">Menampilkan 100 dari ${f.length}; gunakan pencarian.</p>` : ''}`;
      };
      const load = async () => { rows = (await api('/logo-admin?jenis=' + jenis)).rows; draw(); };
      card.querySelector('[data-q]').oninput = (e) => { q = e.target.value.trim().toLowerCase(); draw(); };
      card.onclick = (e) => {
        const up = e.target.closest('[data-up]'), rm = e.target.closest('[data-rm]');
        if (up) { const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.onchange = () => busy(up, async () => {
          const f = inp.files[0]; if (!f) return; try { if (f.size > MAXLOGO) throw new Error('Ukuran logo maksimal 3 MB'); const fd = new FormData(); fd.append('nama', up.dataset.up); fd.append('file', await kecilkan(f), 'logo.webp');
            const r = await fetch('/api/logo', { method: 'POST', body: fd, credentials: 'same-origin' }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Unggah gagal'); toast('Logo disimpan'); await load(); } catch (x) { toast(x.message); } }); inp.click(); }
        if (rm) confirmBox({ title: 'Hapus logo', message: `Hapus logo <b>${esc(rm.dataset.rm)}</b>?`, confirmText: 'Hapus', danger: true }).then(async (ok) => { if (ok) { await api('/logo?' + new URLSearchParams({ nama: rm.dataset.rm }), { method: 'DELETE' }); toast('Logo dihapus'); load(); } });
      };
      load();
    });
  }

  /* ---- Merge nama kampus, jurusan, dan perusahaan/instansi yang mirip ---- */
  function merge() {
    const JM = [['kampus', 'Kampus'], ['jurusan', 'Jurusan'], ['instansi', 'Perusahaan / Instansi'], ['pengguna', 'Pengguna']]; let jenis = 'kampus', q = '', uq = '', ua = '', up = 1, d = { rows: [], saran: [] }; const sel = new Map();
    pane.innerHTML = `<div class="card"><h3 style="margin:0">Merge dan edit nama</h3><p class="small muted" style="margin:4px 0 12px">Edit: klik Edit pada sebuah nama untuk mengganti namanya (untuk perusahaan/instansi bisa sekaligus mengisi Bagian). Merge: pilih beberapa nama yang sebenarnya sama, lalu pilih satu nama yang dipakai. Semua profil alumni yang memakai nama lain akan diganti. Tindakan ini permanen dan tercatat di Jejak Audit.</p><div class="tabs" id="mj">${JM.map(([k, l]) => `<button data-k="${k}" class="${k === jenis ? 'on' : ''}">${l}</button>`).join('')}</div><div id="mb" style="margin-top:14px"></div></div>`;
    const mb = pane.querySelector('#mb');
    const drawUsers = () => {
      mb.innerHTML = `<p class="small muted" style="margin-top:0">Akun yang kemungkinan duplikat (email sama, nomor anggota sama, atau nama mirip). Periksa <b>terakhir login</b> dan kelengkapan profil sebelum menghapus, pertahankan akun yang dipakai pengguna.</p>${d.pengguna.length ? d.pengguna.map((g, gi) => `<div class="card" style="margin-bottom:10px;padding:10px 14px"><div class="small muted" style="margin-bottom:6px">${g.alasan.map(esc).join(' · ')}</div><table class="t"><thead><tr><th>Akun</th><th>Angkatan</th><th>Terakhir login</th><th>Profil</th><th>Status</th><th></th></tr></thead><tbody>${g.akun.map((u) => `<tr><td><b>${esc(u.name)}</b><div class="small muted">${esc(u.username)}${u.email ? ' · ' + esc(u.email) : ''}${u.member_no ? ' · ' + esc(u.member_no) : ''}</div></td><td>${esc(angLabel(u.angkatan))}</td><td>${u.last_login ? esc(fmtDT(u.last_login)) : '<span class="muted small">Belum tercatat</span>'}</td><td>${u.profil_terisi ? 'Ada isi' : '<span class="muted small">Kosong</span>'}</td><td>${badge(u.approval === 'Disetujui' ? (u.active ? 'Aktif' : 'Nonaktif') : u.approval)}</td><td class="n"><a class="btn ghost sm" href="#/profile/${u.id}">Profil</a> <button class="btn ghost sm" data-ud="${u.id}" data-un="${esc(u.name)}">Hapus</button></td></tr>`).join('')}</tbody></table></div>`).join('') : '<p class="muted small">Tidak ada pengguna duplikat terdeteksi.</p>'}<h4 style="margin:18px 0 8px">Semua pengguna</h4><div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:8px"><input class="in" id="uq" value="${esc(uq)}" placeholder="Cari nama, email, atau nomor anggota…" style="max-width:320px"><select class="in" id="ua" style="max-width:260px"><option value="">Semua angkatan</option>${REF.ANGKATAN.map((l, i) => `<option value="${i + 1}" ${String(i + 1) === ua ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div><div id="ul"></div>`;
      const ul = mb.querySelector('#ul'); let tm;
      const muatU = async () => { const x = await api('/users?' + new URLSearchParams({ q: uq, angkatan: ua, limit: 20, page: up }));
        ul.innerHTML = `${x.rows.length ? `<table class="t"><thead><tr><th>Akun</th><th>Angkatan</th><th>Terakhir login</th><th>Profil</th><th>Status</th><th></th></tr></thead><tbody>${x.rows.map((u) => `<tr><td><b>${esc(u.name)}</b><div class="small muted">${esc(u.username)}${u.email ? ' · ' + esc(u.email) : ''}${u.member_no ? ' · ' + esc(u.member_no) : ''}</div></td><td>${esc(angLabel(u.angkatan))}</td><td>${u.last_login ? esc(fmtDT(u.last_login)) : '<span class="muted small">Belum tercatat</span>'}</td><td>${u.profil_terisi ? 'Ada isi' : '<span class="muted small">Kosong</span>'}</td><td>${badge(u.approval === 'Disetujui' ? (u.active ? 'Aktif' : 'Nonaktif') : u.approval)}</td><td class="n"><a class="btn ghost sm" href="#/profile/${u.id}">Profil</a> <button class="btn ghost sm" data-ud="${u.id}" data-un="${esc(u.name)}">Hapus</button></td></tr>`).join('')}</tbody></table>` : '<p class="muted small">Tidak ada pengguna.</p>'}${x.pages > 1 ? `<div style="display:flex;gap:10px;align-items:center;margin-top:8px"><button class="btn ghost sm" data-up="-1" ${up <= 1 ? 'disabled' : ''}>‹</button><span class="small muted">${up}/${x.pages} · ${x.total} pengguna</span><button class="btn ghost sm" data-up="1" ${up >= x.pages ? 'disabled' : ''}>›</button></div>` : `<p class="small muted">${x.total} pengguna</p>`}`; };
      mb.querySelector('#uq').oninput = (e) => { clearTimeout(tm); tm = setTimeout(() => { uq = e.target.value.trim(); up = 1; muatU(); }, 300); };
      mb.querySelector('#ua').onchange = (e) => { ua = e.target.value; up = 1; muatU(); };
      ul.onclick = (e) => { const b = e.target.closest('[data-up]'); if (b && !b.disabled) { up += +b.dataset.up; muatU(); } };
      muatU();
    };
    const draw = () => {
      if (jenis === 'pengguna') return drawUsers();
      const f = d.rows.filter((r) => r.nama.toLowerCase().includes(q)).slice(0, 150), chk = (r) => `<label class="chk" style="display:flex;gap:8px;padding:3px 0"><input type="checkbox" data-n="${esc(r.nama)}" ${sel.has(r.nama.toLowerCase()) ? 'checked' : ''}> <span style="flex:1">${jenis === 'jurusan' ? esc(r.nama) : `<button type="button" class="btn ghost sm" data-r="${esc(r.nama)}" title="Lihat ${jenis === 'kampus' ? 'jurusan' : 'bagian'}" style="padding:0 6px;font-weight:600">${esc(r.nama)}</button>`} <span class="muted small">(${r.n})</span></span><button class="btn ghost sm" data-e="${esc(r.nama)}" type="button">Edit</button><button class="btn ghost sm" data-h="${esc(r.nama)}" type="button">Hapus</button></label>`;
      mb.innerHTML = `${d.saran.length ? `<h4 style="margin:0 0 8px">Saran nama mirip (${d.saran.length})</h4>${d.saran.map((g, i) => `<div class="card" style="margin-bottom:8px;padding:10px 14px">${g.map(chk).join('')}<button class="btn sm" data-g="${i}" style="margin-top:6px">Gabungkan</button></div>`).join('')}` : '<p class="muted small">Tidak ada saran nama mirip.</p>'}
        <h4 style="margin:18px 0 8px">Semua nama</h4><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:8px"><input class="in" id="mq" value="${esc(q)}" placeholder="Cari nama…" style="max-width:320px"><button class="btn" id="mgo2" ${sel.size < 1 ? 'disabled' : ''}>Gabungkan terpilih (${sel.size})</button></div>${f.map(chk).join('') || '<p class="muted small">Tidak ada data.</p>'}`;
      const mq = mb.querySelector('#mq'); mq.oninput = () => { q = mq.value.trim().toLowerCase(); const p = mq.selectionStart; draw(); const n = mb.querySelector('#mq'); n.focus(); n.setSelectionRange(p, p); };
    };
    const load = async () => { mb.innerHTML = '<p class="muted small">Memuat…</p>'; d = await api('/merge-admin?jenis=' + jenis); draw(); };
    const edit = (nama) => {
      const ins = jenis === 'instansi'; const m = modal('Edit nama', `<div class="alert err" id="me" hidden></div><p class="small muted">Nama saat ini: <b>${esc(nama)}</b>. Perubahan berlaku untuk semua alumni yang memakai nama ini.</p>${field(ins ? 'Nama perusahaan / instansi' : jenis === 'jurusan' ? 'Nama jurusan' : 'Nama kampus', `<input class="in" id="en" value="${esc(nama)}" maxlength="${ins ? 150 : jenis === 'jurusan' ? 100 : 120}">`)}${jenis === 'jurusan' ? field('Nama kampus (opsional)', '<input class="in" id="ek" maxlength="120" placeholder="Mis. Universitas Indonesia">', { hint: 'Untuk jurusan yang ditulis bersama nama kampus, mis. "Teknik Sipil UGM" → jurusan "Teknik Sipil", kampus "Universitas Gadjah Mada". Kosongkan bila kampus tidak diubah.' }) : ''}${ins ? field('Bagian / unit (opsional)', '<input class="in" id="eb" maxlength="150" placeholder="Mis. Direktorat Jenderal Pajak">', { hint: 'Contoh: "Kemenkeu - DJP" → nama "Kementerian Keuangan", bagian "Direktorat Jenderal Pajak". Kosongkan bila bagian tidak diubah.' }) : ''}`, { footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="eok">Simpan</button>' });
      m.el.querySelector('#eok').onclick = (e) => busy(e.currentTarget, async () => { const er = m.el.querySelector('#me'); er.hidden = true; const baru = m.el.querySelector('#en').value.trim(), bg = ins ? m.el.querySelector('#eb').value.trim() : '', kp = jenis === 'jurusan' ? m.el.querySelector('#ek').value.trim() : '';
        try { if (!baru) throw new Error('Nama wajib diisi'); const r = await api('/merge', { method: 'POST', body: { jenis, sumber: [nama], tujuan: baru, bagian: bg, kampus: kp } }); m.close(); sel.clear(); toast(`${r.entri} isian di ${r.profil} profil diperbarui`); load(); } catch (x) { er.hidden = false; er.textContent = x.message; } });
    };
    const hapus = async (j, nama, induk, after) => {
      const lb = { kampus: 'kampus', jurusan: 'jurusan', instansi: 'perusahaan/instansi', bagian: 'bagian' }[j];
      if (!(await confirmBox({ title: `Hapus ${lb}`, message: `Hapus <b>${esc(nama)}</b>${induk ? ` pada <b>${esc(induk)}</b>` : ''}? Isian ini dikosongkan di semua profil alumni yang memakainya (entri pendidikan/pekerjaannya tetap ada, tapi alumni perlu mengisi ulang). Tidak dapat dibatalkan.`, confirmText: 'Hapus', danger: true }))) return;
      try { const r = await api('/merge-hapus', { method: 'POST', body: { jenis: j, nama, induk } }); toast(`${r.entri} isian di ${r.profil} profil dikosongkan`); sel.clear(); after(); } catch (x) { toast(x.message); }
    };
    const rincian = (induk) => {
      const kam = jenis === 'kampus', lbl = kam ? 'Jurusan' : 'Bagian';
      const m = modal(induk, '<div id="rb"><p class="muted small">Memuat…</p></div>', { footer: '<button class="btn ghost" data-close>Tutup</button>' }); const rb = m.el.querySelector('#rb');
      const muat = async () => { const x = await api('/merge-rincian?' + new URLSearchParams({ jenis, nama: induk }));
        rb.innerHTML = `<p class="small muted" style="margin-top:0">${lbl} yang diisi alumni pada ${kam ? 'kampus' : 'instansi'} ini:</p>${x.rows.length ? `<table class="t"><thead><tr><th>${lbl}</th><th>Alumni</th><th></th></tr></thead><tbody>${x.rows.map((r) => `<tr><td>${esc(r.nama)}</td><td>${r.n}</td><td class="n"><button class="btn ghost sm" data-se="${esc(r.nama)}">Edit</button> <button class="btn ghost sm" data-sh="${esc(r.nama)}">Hapus</button></td></tr>`).join('')}</tbody></table>` : `<p class="muted small">Belum ada ${lbl.toLowerCase()} yang diisi.</p>`}${x.kosong ? `<p class="small muted">${x.kosong} entri tanpa ${lbl.toLowerCase()}.</p>` : ''}`; };
      rb.onclick = (e) => { const h = e.target.closest('[data-sh]'); if (h) { hapus(kam ? 'jurusan' : 'bagian', h.dataset.sh, induk, muat); return; } const b = e.target.closest('[data-se]'); if (!b) return; const dari = b.dataset.se;
        const m2 = modal(`Edit ${lbl.toLowerCase()}`, `<div class="alert err" id="se2" hidden></div><p class="small muted">Berlaku hanya untuk alumni pada ${esc(induk)}. Nama yang sama dengan ${lbl.toLowerCase()} lain otomatis tergabung.</p><input class="in" id="sn" value="${esc(dari)}" maxlength="${kam ? 100 : 150}">`, { footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="sok">Simpan</button>' });
        m2.el.querySelector('#sok').onclick = (ev) => busy(ev.currentTarget, async () => { const er = m2.el.querySelector('#se2'); er.hidden = true; try { const r = await api('/merge-sub', { method: 'POST', body: { jenis, induk, dari, ke: m2.el.querySelector('#sn').value } }); m2.close(); toast(`${r.entri} isian di ${r.profil} profil diperbarui`); muat(); } catch (x) { er.hidden = false; er.textContent = x.message; } }); };
      muat();
    };
    const dialog = (names) => {
      const list = names.map((n) => d.rows.find((r) => r.nama.toLowerCase() === n.toLowerCase())).filter(Boolean).sort((a, b) => b.n - a.n);
      const m = modal('Gabungkan nama', `<div class="alert err" id="me" hidden></div><p class="small muted">Pilih nama yang dipakai setelah digabung:</p>${list.map((r, i) => `<label class="chk" style="display:flex;gap:8px;padding:3px 0"><input type="radio" name="mt" value="${esc(r.nama)}" ${i === 0 ? 'checked' : ''}> ${esc(r.nama)} <span class="muted small">(${r.n})</span></label>`).join('')}<label class="chk" style="display:flex;gap:8px;padding:3px 0"><input type="radio" name="mt" value=""> Nama lain:</label><input class="in" id="mo" placeholder="Ketik nama baru" maxlength="150">`, { footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="mok">Gabungkan</button>' });
      m.el.querySelector('#mo').oninput = () => { m.el.querySelector('input[name=mt][value=""]').checked = true; };
      m.el.querySelector('#mok').onclick = (e) => busy(e.currentTarget, async () => {
        const rd = m.el.querySelector('input[name=mt]:checked'), tujuan = rd && rd.value ? rd.value : m.el.querySelector('#mo').value.trim(), er = m.el.querySelector('#me'); er.hidden = true;
        try { if (!tujuan) throw new Error('Tentukan nama tujuan'); const r = await api('/merge', { method: 'POST', body: { jenis, sumber: list.map((x) => x.nama), tujuan } }); m.close(); sel.clear(); toast(`${r.entri} isian di ${r.profil} profil diperbarui`); load(); } catch (x) { er.hidden = false; er.textContent = x.message; }
      });
    };
    pane.querySelector('#mj').onclick = (e) => { const b = e.target.closest('[data-k]'); if (!b) return; jenis = b.dataset.k; q = ''; sel.clear(); pane.querySelectorAll('#mj button').forEach((x) => x.classList.toggle('on', x === b)); load(); };
    mb.onchange = (e) => { const c = e.target.closest('[data-n]'); if (!c) return; const k = c.dataset.n.toLowerCase(); c.checked ? sel.set(k, c.dataset.n) : sel.delete(k); mb.querySelectorAll('[data-n]').forEach((x) => { if (x.dataset.n.toLowerCase() === k) x.checked = c.checked; }); const g = mb.querySelector('#mgo2'); g.disabled = !sel.size; g.textContent = `Gabungkan terpilih (${sel.size})`; };
    mb.onclick = async (e) => { const ud = e.target.closest('[data-ud]'); if (ud) { if (await confirmBox({ title: 'Hapus akun', message: `Hapus akun <b>${esc(ud.dataset.un)}</b> beserta profil dan fotonya? Tindakan ini tidak dapat dibatalkan.`, confirmText: 'Hapus', danger: true })) { try { await api(`/users/${ud.dataset.ud}`, { method: 'DELETE' }); toast('Akun dihapus'); load(); } catch (x) { toast(x.message); } } return; } const hp = e.target.closest('[data-h]'); if (hp) { e.preventDefault(); return hapus(jenis, hp.dataset.h, '', load); } const rc = e.target.closest('[data-r]'); if (rc) { e.preventDefault(); return rincian(rc.dataset.r); } const ed = e.target.closest('[data-e]'); if (ed) { e.preventDefault(); return edit(ed.dataset.e); } const g = e.target.closest('[data-g]'), a = e.target.closest('#mgo2'); if (g) dialog(d.saran[+g.dataset.g].map((x) => x.nama)); else if (a && sel.size) { dialog([...sel.values()]); } };
    load();
  }

  async function aplikasi() {
    const [s] = await Promise.all([api('/settings'), refreshMe()]);
    pane.innerHTML = `<form class="card" id="sf" style="max-width:760px"><div class="alert err" id="se" hidden></div><div class="fgrid">
      ${field('Nama singkat organisasi', `<input class="in" name="org_name" value="${esc(s.org_name)}" maxlength="150">`)}${field('Nama lengkap organisasi', `<input class="in" name="org_full" value="${esc(s.org_full)}" maxlength="150">`)}
      ${field('Nama sekolah', `<input class="in" name="school_name" value="${esc(s.school_name)}" maxlength="150">`)}${field('Kota / wilayah', `<input class="in" name="org_city" value="${esc(s.org_city)}" maxlength="150">`)}
      ${field('Alumni keseluruhan (jumlah total, tampil di Homepage)', `<input class="in" name="alumni_total" inputmode="numeric" value="${esc(s.alumni_total || '')}" maxlength="7">`)}
      ${field('Catatan kaki laporan', `<input class="in" name="report_footer" value="${esc(s.report_footer)}" maxlength="150">`, { cls: 'full' })}
      </div>
      <div style="margin-top:16px;display:grid;gap:10px"><label class="chk"><input type="checkbox" name="open_registration" ${s.open_registration === '1' ? 'checked' : ''}> Izinkan alumni mendaftar sendiri (menunggu persetujuan admin)</label></div>
      <h3 style="margin:24px 0 4px">Syarat Akses Menu</h3><p class="small muted" style="margin:0 0 14px">Menu yang syaratnya belum terpenuhi tetap terlihat, tetapi isinya kabur dan anggota diajak melengkapi profil. Administrator bebas syarat. Profil dan Akun selalu terbuka.</p>
      <div class="fgrid" id="ak">${menus(true).map((m) => field(m.label, `<select class="in" data-menu="${m.id}">${[['buka', 'Terbuka'], ['dasar', 'Identitas, Foto, dan Alamat'], ['penuh', 'Profil 100%']].map(([v, l]) => `<option value="${v}" ${m.syarat === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`)).join('')}</div>
      <div style="margin-top:20px"><button class="btn" id="ss">Simpan pengaturan</button></div></form>`;
    const f = pane.querySelector('#sf');
    f.onsubmit = (e) => { e.preventDefault(); busy(f.querySelector('#ss'), async () => {
      try { await api('/settings', { method: 'PUT', body: { ...formValues(f), akses_menu: Object.fromEntries([...f.querySelectorAll('[data-menu]')].map((x) => [x.dataset.menu, x.value])) } }); await refreshMe(); toast('Pengaturan disimpan'); } catch (er) { const x = f.querySelector('#se'); x.hidden = false; x.textContent = er.message; }
    }); };
  }
  function audit() {
    pane.innerHTML = '<div id="la"></div>';
    listPage(pane.querySelector('#la'), { endpoint: '/audit', limit: 20, searchPlaceholder: 'Cari pengguna atau detail…', filters: [],
      columns: [{ label: 'Waktu', cls: 'nowrap', render: (r) => esc(fmtDT(r.created_at)) }, { label: 'Pengguna', render: (r) => esc(r.username || '–') }, { label: 'Aksi', render: (r) => `<span class="badge b-gray">${esc(r.action)}</span>` }, { label: 'Objek', render: (r) => esc([r.entity, r.entity_id].filter(Boolean).join(' · ')) }, { label: 'Detail', render: (r) => `<span class="small clip" title="${esc(r.detail || '')}">${esc(r.detail || '')}</span>` }] });
  }
  show();
}
