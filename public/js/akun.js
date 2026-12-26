import { ROLE, state, api, esc, icon, field, toast, busy, eyeify } from './core.js';
import { refreshMe } from './main.js';

/* Akun: data masuk dan kata sandi (terpisah dari Profil) */
export default async function (el) {
  const u = state.user, awal = !!u.must_change_password; const row = (l, v) => `<div class="ak-r"><span class="muted">${l}</span><b>${esc(v || '–')}</b></div>`;
  el.innerHTML = `<div class="ak">${awal ? '<div class="alert warn">Anda masih memakai kata sandi awal. Demi keamanan, ganti sekarang.</div>' : ''}
    <section class="card"><h3>${icon('user')} Data Akun</h3>${row('Username', u.username)}<div class="ak-r"><span class="muted">Email</span><span class="ak-e"><b>${esc(u.email || 'Belum ada')}</b><button type="button" class="btn ghost sm" id="em-btn">${u.email ? 'Ubah email' : 'Tambahkan email'}</button></span></div>${row('Nomor Anggota', u.member_no)}${row('Peran', ROLE[u.role])}
      <p class="small muted" style="margin:12px 0 0">Anda dapat masuk dengan username atau email. Email juga menerima tautan atur ulang kata sandi dan tampil di Direktori Alumni.</p>
      <form id="em" hidden><div class="alert err" id="em-err" role="alert" hidden></div><input type="text" autocomplete="username" value="${esc(u.username)}" hidden>
        ${field('Email baru', '<input class="in" type="email" id="em1" autocomplete="email" maxlength="120" required>')}${field('Ulangi email baru', '<input class="in" type="email" id="em2" autocomplete="off" maxlength="120" required>')}${field('Kata sandi saat ini', '<input class="in" type="password" id="em0" autocomplete="current-password" required><div class="hint">Biasa masuk lewat Google dan belum punya kata sandi? Keluar, lalu buat lewat “Kirim tautan atur ulang” di halaman masuk.</div>')}
        <div class="ak-b"><button class="btn" id="em-save">Simpan Email</button><button type="button" class="btn ghost" id="em-x">Batal</button></div></form></section>
    <form class="card" id="pw"><h3>${icon('lock')} Ganti Kata Sandi</h3><div class="alert err" id="pw-err" role="alert" hidden></div><input type="text" autocomplete="username" value="${esc(u.username)}" hidden>
      ${field('Kata sandi saat ini', '<input class="in" type="password" id="cp0" autocomplete="current-password" required>')}${field('Kata sandi baru', '<input class="in" type="password" id="cp1" autocomplete="new-password" minlength="8" required><div class="hint">Minimal 8 karakter</div>')}${field('Ulangi kata sandi baru', '<input class="in" type="password" id="cp2" autocomplete="new-password" required>')}
      <button class="btn" id="pw-save">Ganti Kata Sandi</button><p class="small muted" style="margin:14px 0 0">Lupa kata sandi saat ini? Keluar, lalu pilih “Kirim tautan atur ulang” di halaman masuk.</p></form></div>`;
  eyeify(el); const $ = (q) => el.querySelector(q);
  const buka = (v) => { $('#em').hidden = !v; $('#em-btn').hidden = v; if (v) $('#em1').focus(); else { $('#em').reset(); $('#em-err').hidden = true; } };
  $('#em-btn').onclick = () => buka(true); $('#em-x').onclick = () => buka(false);
  $('#em').onsubmit = (e) => { e.preventDefault(); busy($('#em-save'), async () => {
    const x = $('#em-err'), a = $('#em1').value.trim(); x.hidden = true;
    try { if (a.toLowerCase() !== $('#em2').value.trim().toLowerCase()) throw new Error('Email baru dan pengulangannya tidak sama'); const r = await api('/auth/email', { method: 'POST', body: { email: a, current: $('#em0').value } }); await refreshMe(); $('.ak-e b').textContent = r.email; $('#em-btn').textContent = 'Ubah email'; buka(false); toast('Email disimpan'); }
    catch (er) { x.hidden = false; x.textContent = er.message; }
  }); };
  $('#pw').onsubmit = (e) => { e.preventDefault(); busy($('#pw-save'), async () => {
    const x = $('#pw-err'); x.hidden = true;
    try { if ($('#cp1').value !== $('#cp2').value) throw new Error('Kata sandi baru dan pengulangannya tidak sama'); await api('/auth/password', { method: 'POST', body: { current: $('#cp0').value, next: $('#cp1').value } }); $('#pw').reset(); await refreshMe(); toast('Kata sandi diganti'); if (awal) location.hash = '#/home'; }
    catch (er) { x.hidden = false; x.textContent = er.message; }
  }); };
}
