import { ROLE, state, api, esc, icon, rkLogo, setFavicon, toast, busy, field, eyeify, avatar, can, loadRef, angOpts } from './core.js';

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

/* ---------- halaman publik: landing, masuk, daftar ---------- */
async function publicView(mode = 'landing', msg = '') {
  document.title = `${mode === 'daftar' ? 'Daftar' : mode === 'masuk' ? 'Masuk' : 'Rangkulan'} – Ikasbangsa`; setFavicon('/favicon-32x32.png');
  const want = mode === 'landing' ? '/' : '/login'; if (location.pathname !== want) history.pushState(null, '', want + (mode === 'daftar' ? '#/daftar' : ''));
  const cfg = await fetch('/api/auth/config').then((r) => r.json()).catch(() => ({}));
  if (mode === 'landing') {
    const L = await fetch('/api/public/landing').then((r) => r.json()).catch(() => ({ org: {}, stats: {} }));
    app.innerHTML = `<div class="land"><header class="land-top">${rkLogo(40)}<b>RANGKULAN</b><span class="sp"></span><button class="btn ghost" id="go-login">Masuk</button>${cfg.registration ? '<button class="btn" id="go-reg">Daftar</button>' : ''}</header>
      <section class="land-hero"><div class="land-in"><div class="land-tag">${esc(L.org.school || 'SMA Kebangsaan')}</div><h1>${esc(L.org.full || 'Ikatan Alumni SMA Kebangsaan')}</h1>
        <p>Rangkulan adalah rumah digital alumni: temukan teman seangkatan, perbarui profil, kenali pengurus, dan tetap terhubung dengan almamater.</p>
        <div class="land-cta"><button class="btn" id="go-login2">Masuk ke Rangkulan</button>${cfg.registration ? '<button class="btn ghost" id="go-reg2">Daftar sebagai alumni</button>' : ''}</div>
        <div class="land-stats"><div><b>${esc(L.stats.anggota ?? 0)}</b><span>alumni terdaftar</span></div><div><b>${esc(L.stats.angkatan ?? 0)}</b><span>angkatan</span></div></div></div></section>
      <footer class="land-foot">${esc(L.org.full || '')} · ${esc(L.org.city || '')}</footer></div>`;
    for (const id of ['go-login', 'go-login2']) document.getElementById(id).onclick = () => publicView('masuk');
    for (const id of ['go-reg', 'go-reg2']) document.getElementById(id)?.addEventListener('click', () => publicView('daftar'));
    return;
  }
  const sp = new URLSearchParams(location.search); if (sp.get('login_error')) { msg = sp.get('login_error'); history.replaceState(null, '', '/login'); }
  const G = cfg.google ? `<div class="or"><span>atau</span></div><a class="btn ghost gbtn" href="/api/auth/google">Masuk dengan Google</a>` : '';
  const head = `<div class="brand">${rkLogo(110)}<div><b>RANGKULAN</b><span>${esc(full())}</span></div></div>`;
  if (mode === 'masuk') {
    app.innerHTML = `<div class="login"><form class="card" id="lf" autocomplete="on">${head}<h2 style="font-size:18px;margin-bottom:4px">Masuk ke Rangkulan</h2><p class="muted small" style="margin:0 0 18px">Gunakan email, username, atau Nomor Anggota Anda.</p>
      ${msg ? `<div class="alert err" role="alert">${esc(msg)}</div>` : ''}<div id="le" class="alert err" hidden></div>
      ${field('Email, username, atau Nomor Anggota', '<input class="in" name="username" autocomplete="username" placeholder="mis. nama@email.com atau IKB-2015-0001" required autofocus>', { req: true })}<div style="height:12px"></div>
      ${field('Kata sandi', '<input class="in" type="password" name="password" autocomplete="current-password" required>', { req: true })}
      <button class="btn" style="width:100%;justify-content:center;margin-top:20px">Masuk</button>${G}
      <p class="small muted" style="text-align:center;margin:18px 0 0">${cfg.registration ? 'Belum terdaftar? <a href="#" id="to-reg">Daftar sebagai alumni</a> · ' : ''}<a href="#" id="to-home">Beranda</a></p></form></div>`;
    eyeify(app); const f = document.getElementById('lf');
    document.getElementById('to-home').onclick = (e) => { e.preventDefault(); publicView('landing'); };
    document.getElementById('to-reg')?.addEventListener('click', (e) => { e.preventDefault(); publicView('daftar'); });
    f.onsubmit = (e) => { e.preventDefault(); busy(f.querySelector('button:not(.pw-eye)'), async () => {
      try { await api('/auth/login', { method: 'POST', body: { username: f.username.value, password: f.password.value } }); await start(); }
      catch (er) { const x = document.getElementById('le'); x.hidden = false; x.textContent = er.message; }
    }); };
    return;
  }
  /* daftar mandiri → menunggu persetujuan admin */
  const yr = new Date().getFullYear();
  app.innerHTML = `<div class="login"><form class="card" id="rf" autocomplete="off" style="width:min(460px,100%)">${head}<h2 style="font-size:18px;margin-bottom:4px">Daftar sebagai alumni</h2>
    <p class="muted small" style="margin:0 0 16px">Data Anda diperiksa administrator sebelum akun aktif. Nomor Anggota dibuat setelah disetujui.</p><div id="re" class="alert err" hidden></div>
    <div class="grid" style="gap:12px">${field('Nama lengkap', '<input class="in" name="name" maxlength="100" required autofocus>', { req: true })}
      ${field('Email', '<input class="in" type="email" name="email" maxlength="120" required autocomplete="email">', { req: true })}
      ${field('Angkatan', `<select class="in" name="angkatan" required>${angOpts('', 'Pilih angkatan…')}</select>`, { req: true })}
      ${field('Kata sandi', '<input class="in" type="password" name="password" minlength="8" autocomplete="new-password" required>', { req: true, hint: 'Minimal 8 karakter' })}</div>
    <button class="btn" style="width:100%;justify-content:center;margin-top:20px">Kirim pendaftaran</button><p class="small muted" style="text-align:center;margin:18px 0 0">Sudah punya akun? <a href="#" id="to-login">Masuk</a></p></form></div>`;
  eyeify(app); const f = document.getElementById('rf');
  document.getElementById('to-login').onclick = (e) => { e.preventDefault(); publicView('masuk'); };
  f.onsubmit = (e) => { e.preventDefault(); busy(f.querySelector('button:not(.pw-eye)'), async () => {
    try {
      const r = await api('/auth/register', { method: 'POST', body: { name: f.name.value, email: f.email.value, angkatan: f.angkatan.value, password: f.password.value } });
      app.innerHTML = `<div class="login"><div class="card" style="text-align:center">${head}<h2 style="font-size:18px">Pendaftaran terkirim</h2><p class="muted">${esc(r.message)}</p><button class="btn" id="back">Kembali ke halaman masuk</button></div></div>`;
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
