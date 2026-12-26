import { ROLE, state, api, esc, icon, field, toast, busy, eyeify } from './core.js';
import { refreshMe } from './main.js';

/* Akun: data masuk dan kata sandi (terpisah dari Profil) */
export default async function (el) {
  const u = state.user, awal = !!u.must_change_password; const row = (l, v) => `<div class="ak-r"><span class="muted">${l}</span><b>${esc(v || '–')}</b></div>`;
  el.innerHTML = `<div class="ak">${awal ? '<div class="alert warn">Anda masih memakai kata sandi awal. Demi keamanan, ganti sekarang.</div>' : ''}
    <section class="card"><h3>${icon('user')} Data Akun</h3>${row('Username', u.username)}${row('Email', u.email)}${row('Nomor Anggota', u.member_no)}${row('Peran', ROLE[u.role])}
      <p class="small muted" style="margin:12px 0 0">Anda dapat masuk dengan username atau email. Email diubah di <a href="#/profile/identitas">Profil, bagian Identitas</a>.</p></section>
    <form class="card" id="pw"><h3>${icon('lock')} Ganti Kata Sandi</h3><div class="alert err" id="pw-err" role="alert" hidden></div><input type="text" autocomplete="username" value="${esc(u.username)}" hidden>
      ${field('Kata sandi saat ini', '<input class="in" type="password" id="cp0" autocomplete="current-password" required>')}${field('Kata sandi baru', '<input class="in" type="password" id="cp1" autocomplete="new-password" minlength="8" required><div class="hint">Minimal 8 karakter</div>')}${field('Ulangi kata sandi baru', '<input class="in" type="password" id="cp2" autocomplete="new-password" required>')}
      <button class="btn" id="pw-save">Ganti Kata Sandi</button><p class="small muted" style="margin:14px 0 0">Lupa kata sandi saat ini? Keluar, lalu pilih “Kirim tautan atur ulang” di halaman masuk.</p></form></div>`;
  eyeify(el); const $ = (q) => el.querySelector(q);
  $('#pw').onsubmit = (e) => { e.preventDefault(); busy($('#pw-save'), async () => {
    const x = $('#pw-err'); x.hidden = true;
    try { if ($('#cp1').value !== $('#cp2').value) throw new Error('Kata sandi baru dan pengulangannya tidak sama'); await api('/auth/password', { method: 'POST', body: { current: $('#cp0').value, next: $('#cp1').value } }); $('#pw').reset(); await refreshMe(); toast('Kata sandi diganti'); if (awal) location.hash = '#/home'; }
    catch (er) { x.hidden = false; x.textContent = er.message; }
  }); };
}
