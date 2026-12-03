import { ROLE, state, api, esc, icon, rkLogo, setFavicon, toast, busy, field, eyeify, avatar, can, loadRef, angOpts, REF } from './core.js';

const app = document.getElementById('app');
/* [id, label, ikon, kewenangan yang boleh melihat (kosong = semua)] */
const NAV = [['home', 'Homepage', 'home'], ['alumni', 'Direktori Alumni', 'users'], ['struktur', 'Struktur Kepengurusan', 'sitemap'], ['kelengkapan', 'Kelengkapan Profil', 'check', ['admin', 'pengurus']], ['verifikasi', 'Verifikasi Pendaftaran', 'shield', null, true]];
const HIDDEN = [['profile', 'Profil', 'user'], ['settings', 'Pengaturan', 'sliders', ['admin']]]; // dibuka dari menu pengguna
const PAGES = {
  home: () => import('./home.js'), alumni: () => import('./alumni.js'), struktur: () => import('./struktur.js'),
  kelengkapan: () => import('./kelengkapan.js'), profile: () => import('./profile.js'), settings: () => import('./settings.js'), verifikasi: () => import('./verifikasi.js'),
};
const allowed = (id) => { const e = [...NAV, ...HIDDEN].find((x) => x[0] === id); return !!e && (!e[3] || e[3].includes(state.user.role)) && (!e[4] || !!state.user.verif_angkatan); };
const brand = () => state.settings.org_name || 'Ikasbangsa';
const full = () => state.settings.org_full || 'Ikatan Alumni SMA Kebangsaan';

/* ---------- halaman publik: layar terbelah (panel merek + formulir masuk/daftar) ---------- */
const RINGS = `<svg class="sp-rings" viewBox="0 0 360 360" aria-hidden="true"><g class="spin"><circle cx="130" cy="130" r="100" stroke="#C4B975"/><circle cx="230" cy="130" r="100" stroke="#8FA8DA"/><circle cx="130" cy="230" r="100" stroke="#FFFFFF" stroke-opacity=".7"/><circle cx="230" cy="230" r="100" stroke="#D71920"/><circle cx="180" cy="180" r="26" fill="#C4B975" stroke="none"/></g></svg>`;
function split(form, L) {
  return `<div class="split"><aside class="sp-l"><div class="sp-brand">${rkLogo(46)}<b>rangkulan</b></div>
    <div class="sp-hero"><h1>Satu almamater.<br>Satu rangkulan.</h1><p>Rumah digital alumni SMA Kebangsaan: temukan sahabat seangkatan, kenali pengurus, dan tetap terikat dalam satu keluarga besar.</p>
      <div class="sp-chips"><span class="c1">direktori</span><span class="c2">angkatan</span><span class="c3">pengurus</span><span class="c4">kebersamaan</span></div>
      <div class="sp-stats"><div><b>${esc(L.stats.anggota ?? 0)}</b><span>alumni terdaftar</span></div><div><b>${esc(REF.ANGKATAN.length || 11)}</b><span>angkatan</span></div></div></div>
    ${RINGS}<div class="sp-foot">${esc(L.org.full || 'Ikatan Alumni SMA Kebangsaan')} · <i>Adhigana Nusantara</i></div></aside>
    <main class="sp-r"><div class="sp-form">${form}</div></main></div>`;
}
async function publicView(mode = 'landing', msg = '') {
  const want = mode === 'landing' ? '/' : '/login'; if (mode === 'landing') mode = 'masuk';
  document.title = `${mode === 'daftar' ? 'Daftar' : 'Masuk'} – Rangkulan Ikasbangsa`; setFavicon('/favicon-32x32.png');
  if (location.pathname !== want) history.pushState(null, '', want + (mode === 'daftar' ? '#/daftar' : ''));
  const [cfg, L] = await Promise.all([fetch('/api/auth/config').then((r) => r.json()).catch(() => ({})), fetch('/api/public/landing').then((r) => r.json()).catch(() => ({ org: {}, stats: {} }))]);
  const sp = new URLSearchParams(location.search); if (sp.get('login_error')) { msg = sp.get('login_error'); history.replaceState(null, '', '/login'); }
  const G = cfg.google ? `<div class="or"><span>atau</span></div><a class="btn ghost gbtn" href="/api/auth/google">Masuk dengan Google</a>` : '';
  if (mode === 'masuk') {
    app.innerHTML = split(`<form id="lf" autocomplete="on"><h2>Masuk</h2><p class="muted sp-sub">Gunakan email, username, atau Nomor Anggota dan kata sandi Anda.</p>
      ${msg ? `<div class="alert err" role="alert">${esc(msg)}</div>` : ''}<div id="le" class="alert err" hidden></div>
      ${field('Email, username, atau Nomor Anggota', '<input class="in" name="username" autocomplete="username" placeholder="mis. nama@email.com" required autofocus>', { req: true })}<div style="height:12px"></div>
      ${field('Kata sandi', '<input class="in" type="password" name="password" autocomplete="current-password" required>', { req: true })}
      <button class="btn sp-go">Masuk</button>${G}
      <p class="small muted" style="margin:20px 0 0">${cfg.registration ? 'Belum terdaftar? <a href="#" id="to-reg">Daftar sebagai alumni</a><br>' : ''}Lupa kata sandi? Hubungi administrator Ikasbangsa.</p></form>`, L);
    eyeify(app); const f = document.getElementById('lf');
    document.getElementById('to-reg')?.addEventListener('click', (e) => { e.preventDefault(); publicView('daftar'); });
    f.onsubmit = (e) => { e.preventDefault(); busy(f.querySelector('button:not(.pw-eye)'), async () => {
      try { await api('/auth/login', { method: 'POST', body: { username: f.username.value, password: f.password.value } }); await start(); }
      catch (er) { const x = document.getElementById('le'); x.hidden = false; x.textContent = er.message; }
    }); };
    return;
  }
  /* daftar mandiri → menunggu persetujuan admin */
  app.innerHTML = split(`<form id="rf" autocomplete="off"><h2>Daftar sebagai alumni</h2>
    <p class="muted sp-sub">Data Anda diperiksa verifikator sebelum akun aktif. Nomor Anggota diberikan oleh administrator.</p><div id="re" class="alert err" hidden></div>
    <div class="grid" style="gap:12px">${field('Nama lengkap', '<input class="in" name="name" maxlength="100" required autofocus>', { req: true })}
      ${field('Email', '<input class="in" type="email" name="email" maxlength="120" required autocomplete="email">', { req: true })}
      ${field('Angkatan', `<select class="in" name="angkatan" required>${angOpts('', 'Pilih angkatan…')}</select>`, { req: true })}
      ${field('Kata sandi', '<input class="in" type="password" name="password" minlength="8" autocomplete="new-password" required>', { req: true, hint: 'Minimal 8 karakter' })}</div>
    <button class="btn sp-go">Kirim pendaftaran</button><p class="small muted" style="margin:20px 0 0">Sudah punya akun? <a href="#" id="to-login">Masuk</a></p></form>`, L);
  eyeify(app); const f = document.getElementById('rf');
  document.getElementById('to-login').onclick = (e) => { e.preventDefault(); publicView('masuk'); };
  f.onsubmit = (e) => { e.preventDefault(); busy(f.querySelector('button:not(.pw-eye)'), async () => {
    try {
      const r = await api('/auth/register', { method: 'POST', body: { name: f.name.value, email: f.email.value, angkatan: f.angkatan.value, password: f.password.value } });
      document.querySelector('.sp-form').innerHTML = `<h2>Pendaftaran terkirim</h2><p class="muted">${esc(r.message)}</p><button class="btn sp-go" id="back">Kembali ke halaman masuk</button>`;
      document.getElementById('back').onclick = () => publicView('masuk');
    } catch (er) { const x = document.getElementById('re'); x.hidden = false; x.textContent = er.message; }
  }); };
}
function entry() {
  const sp = new URLSearchParams(location.search);
  if (location.pathname === '/login' || sp.has('login_error') || /^#\/[a-z]/.test(location.hash)) return publicView(location.hash === '#/daftar' ? 'daftar' : 'masuk');
  return publicView('landing');
}

/* ---------- kerangka aplikasi ---------- */
function layout() {
  const u = state.user; const link = ([id, l, ic]) => (allowed(id) ? `<a href="#/${id}" data-nav="${id}">${icon(ic)}<span>${l}</span></a>` : '');
  const ini = u.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  app.innerHTML = `<div class="shell"><aside class="sidebar" id="sb"><div class="brand">${rkLogo(46)}<div><b>RANGKULAN</b><span>${esc(brand())}</span></div></div>
    <nav class="nav" aria-label="Navigasi utama">${state.lock ? `<a href="#/profile" data-nav="profile">${icon('user')}<span>Lengkapi Profil</span></a>` : NAV.map(link).join('')}</nav>
    <div class="side-foot">${esc(full())}</div></aside><div class="scrim" id="scrim"></div>
    <div class="main"><header class="topbar"><button class="iconbtn burger" id="burger" aria-label="Menu">${icon('menu')}</button><h1 id="title"></h1>
      <div class="menu-wrap"><button class="userchip" id="uc"><span class="avatar" id="av">${esc(ini)}</span><span class="who"><b>${esc(u.name)}</b><span>${esc(ROLE[u.role])}</span></span></button>
        <div class="menu" id="um"><div class="mh">${esc(u.member_no || u.username)}</div><a href="#/profile">${icon('user')} Profil</a>${u.role === 'admin' ? `<a href="#/settings">${icon('sliders')} Pengaturan</a>` : ''}<button class="mi" id="lo">${icon('logout')} Keluar</button></div></div></header>
      <main class="content" id="view" tabindex="-1"></main></div></div>`;
  const sb = document.getElementById('sb'), sc = document.getElementById('scrim'); const tog = (o) => { sb.classList.toggle('open', o); sc.classList.toggle('open', o); };
  document.getElementById('burger').onclick = () => tog(true); sc.onclick = () => tog(false); sb.onclick = (e) => e.target.closest('a') && tog(false);
  const um = document.getElementById('um'); document.getElementById('uc').onclick = (e) => { e.stopPropagation(); um.classList.toggle('open'); };
  document.addEventListener('click', () => um.classList.remove('open')); um.onclick = (e) => e.target.closest('a') && um.classList.remove('open');
  document.getElementById('lo').onclick = async () => { await api('/auth/logout', { method: 'POST' }).catch(() => {}); state.user = null; publicView('landing'); };
  if (state.photo) { const av = document.getElementById('av'); av.innerHTML = `<img src="/uploads/${encodeURIComponent(state.photo)}" alt="">`; }
}

let seq = 0;
async function route() {
  if (!state.user) return;
  const [, rawId = 'home', tab] = (location.hash.match(/^#\/([a-z]+)(?:\/(.+))?$/) || []);
  let id = rawId in PAGES ? rawId : 'home'; if (state.lock && id !== 'profile') id = 'profile'; if (!allowed(id)) id = 'home';
  const view = document.getElementById('view'); const mine = ++seq; const label = [...NAV, ...HIDDEN].find((x) => x[0] === id)[1];
  document.getElementById('title').textContent = label; document.title = `${label} – Rangkulan Ikasbangsa`;
  document.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === id));
  view.innerHTML = '<div class="skeleton">Memuat…</div>';
  try {
    const mod = await PAGES[id](); if (mine !== seq) return; view.innerHTML = '';
    if (state.lock && id === 'profile') view.insertAdjacentHTML('afterbegin', `<div class="alert warn">Lengkapi profil Anda hingga 100% untuk membuka menu lain. Belum terisi: ${esc((state.lock.contoh || []).join(', '))}${state.lock.kosong > 4 ? ' dan lainnya' : ''}.</div>`);
    const host = document.createElement('div'); view.append(host); await mod.default(host, { tab });
  } catch (e) { if (mine === seq) view.innerHTML = `<div class="empty"><b>Gagal memuat halaman</b>${esc(e.message)}</div>`; }
  window.scrollTo(0, 0);
}

export async function refreshMe() {
  const d = await api('/auth/me'); state.user = d.user; state.settings = d.settings; state.lock = d.profile_lock; state.progress = d.progress; return d;
}
async function start() {
  await loadRef();
  try { await refreshMe(); } catch { return entry(); }
  try { const p = await api('/profile'); state.photo = p.photo; } catch { /* abaikan */ }
  if (location.pathname !== '/') history.replaceState(null, '', '/' + (/^#\/[a-z]/.test(location.hash) ? location.hash : '#/home'));
  layout(); setFavicon('/favicon-32x32.png');
  if (state.user.must_change_password) { location.hash = '#/profile'; toast('Demi keamanan, ganti kata sandi awal Anda di bagian bawah halaman Profil.', 'warn'); }
  else if (!/^#\/[a-z]/.test(location.hash)) location.hash = '#/home';
  route();
}
window.addEventListener('hashchange', route);
window.addEventListener('popstate', () => { if (!state.user) entry(); });
window.addEventListener('unauth', () => { if (state.user) { state.user = null; publicView('masuk', 'Sesi Anda berakhir. Silakan masuk kembali.'); } });
export { route };
start();
