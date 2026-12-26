import { ROLE, state, api, esc, icon, rkLogo, setFavicon, toast, busy, field, eyeify, avatar, can, loadRef, angOpts, REF } from './core.js';

const app = document.getElementById('app');
/* [id, label, ikon, kewenangan yang boleh melihat (kosong = semua)] */
const NAV = [['home', 'Beranda', 'home'], ['dashboard', 'Statistik', 'grid'], ['agenda', 'Agenda', 'calendar'], ['kolaborasi', 'Ruang Kolaborasi', 'handshake'], ['alumni', 'Direktori Alumni', 'users'], ['galeri', 'Galeri', 'image'], ['struktur', 'Struktur Organisasi dan Angkatan', 'sitemap'], ['kelengkapan', 'Kelengkapan Profil', 'check', ['admin', 'pengurus']], ['verifikasi', 'Verifikasi Pendaftaran', 'shield', null, true]];
const HIDDEN = [['profile', 'Profil', 'user'], ['akun', 'Akun', 'lock'], ['settings', 'Pengaturan', 'sliders', ['admin']]]; // dibuka dari menu pengguna
const SOON = new Set();
const soon = async () => ({ default: (el) => { el.innerHTML = `<div class="card" style="text-align:center;padding:48px 20px"><h3 style="margin:0 0 8px">Segera hadir</h3><p class="muted" style="margin:0">Fitur ini sedang disiapkan dan akan tersedia dalam waktu dekat.</p></div>`; } });
const PAGES = {
  home: () => import('./home.js'), dashboard: () => import('./dashboard.js'), kolaborasi: () => import('./kolaborasi.js'), alumni: () => import('./alumni.js'), agenda: () => import('./agenda.js'), galeri: () => import('./galeri.js'), struktur: () => import('./struktur.js'),
  kelengkapan: () => import('./kelengkapan.js'), profile: () => import('./profile.js'), akun: () => import('./akun.js'), settings: () => import('./settings.js'), verifikasi: () => import('./verifikasi.js'),
};
/* menu yang boleh dilihat pengguna ini beserta syaratnya, untuk Profil dan Pengaturan */
export const menus = (semua) => NAV.filter(([id]) => semua || allowed(id)).map(([id, label]) => ({ id, label, syarat: state.akses?.[id]?.syarat }));
const terkunci = (id) => state.akses?.[id]?.ok === false;
const allowed = (id) => { const e = [...NAV, ...HIDDEN].find((x) => x[0] === id); return !!e && (!e[3] || e[3].includes(state.user.role)) && (!e[4] || !!state.user.verif_angkatan); };
const brand = () => state.settings.org_name || 'Ikasbangsa';
const full = () => state.settings.org_full || 'Ikatan Keluarga Alumni SMA Kebangsaan';

/* ---------- halaman publik: layar terbelah (panel merek + formulir masuk/daftar) ---------- */
const RINGS = `<svg class="sp-rings" viewBox="0 0 360 360" aria-hidden="true"><g class="spin"><circle cx="130" cy="130" r="100" stroke="#C4B975"/><circle cx="230" cy="130" r="100" stroke="#8FA8DA"/><circle cx="130" cy="230" r="100" stroke="#FFFFFF" stroke-opacity=".7"/><circle cx="230" cy="230" r="100" stroke="#D71920"/><circle cx="180" cy="180" r="26" fill="#C4B975" stroke="none"/></g></svg>`;
const ROT = ['tujuan', 'jejaring', 'harmoni', 'keluarga', 'rangkulan', 'genggaman']; let rotI = 0;
setInterval(() => { const e = document.querySelector('.sp-rot'); if (!e) return; e.classList.add('off');
  setTimeout(() => { rotI = (rotI + 1) % ROT.length; e.textContent = ROT[rotI]; e.classList.remove('off'); }, 350); }, 2600);
function split(form, L) {
  return `<div class="split"><aside class="sp-l"><div class="sp-brand">${rkLogo(46)}<b>Rangkulan</b></div>
    <div class="sp-hero"><h1>Satu almamater.<br>Satu <span class="sp-rot">tujuan</span>.</h1><p>Rumah digital alumni SMA Kebangsaan: terus asah, asih, asuh dalam satu keluarga besar</p>
      <div class="sp-stats"><div><b>${esc(L.stats.anggota ?? 0)}</b><span>alumni terdaftar</span></div><div><b>${esc(REF.ANGKATAN.length || 11)}</b><span>angkatan</span></div></div></div>
    ${RINGS}<div class="sp-foot">${esc(L.org.full || 'Ikatan Keluarga Alumni SMA Kebangsaan')} · <i>Lampung</i></div></aside>
    <main class="sp-r"><div class="sp-form">${form}</div></main></div>`;
}
async function publicView(mode = 'landing', msg = '', email = '') {
  const want = mode === 'landing' ? '/' : '/login' + (['daftar', 'lupa'].includes(mode) ? '#/' + mode : ''), kini = location.pathname + (/^#\/(daftar|lupa)$/.test(location.hash) ? location.hash : ''); if (mode === 'landing') mode = 'masuk';
  document.title = `${{ daftar: 'Daftar', lupa: 'Atur ulang kata sandi' }[mode] || 'Masuk'} – Rangkulan Ikasbangsa`; setFavicon('/favicon-32x32.png');
  if (kini !== want) history.pushState(null, '', want);
  const [cfg, L] = await Promise.all([fetch('/api/auth/config').then((r) => r.json()).catch(() => ({})), fetch('/api/public/landing').then((r) => r.json()).catch(() => ({ org: {}, stats: {} }))]);
  const sp = new URLSearchParams(location.search); if (sp.get('login_error')) { msg = sp.get('login_error'); history.replaceState(null, '', '/login'); }
  const G = cfg.google ? `<div class="or"><span>atau</span></div><a class="btn ghost gbtn" href="/api/auth/google">Masuk dengan Google</a>` : '';
  if (mode === 'masuk') {
    app.innerHTML = split(`<form id="lf" autocomplete="on"><h2>Masuk</h2><p class="muted sp-sub">Gunakan email atau username dan kata sandi Anda.</p>
      ${msg ? `<div class="alert err" role="alert">${esc(msg)}</div>` : ''}<div id="le" class="alert err" role="alert" hidden></div>
      ${field('Email atau username', '<input class="in" name="username" autocomplete="username" placeholder="mis. nama@email.com" required autofocus>', { req: true })}<div style="height:12px"></div>
      ${field('Kata sandi', '<input class="in" type="password" name="password" autocomplete="current-password" required>', { req: true })}
      <button class="btn sp-go">Masuk</button>${G}
      <p class="small muted sp-lk">Belum punya akun? <a href="#" id="to-reg">Daftar / aktivasi dengan email</a><br><a href="#" id="to-lupa">Lupa kata sandi?</a></p></form>`, L);
    eyeify(app); const f = document.getElementById('lf');
    document.getElementById('to-reg')?.addEventListener('click', (e) => { e.preventDefault(); publicView('daftar'); }); document.getElementById('to-lupa').onclick = (e) => { e.preventDefault(); const v = f.username.value.trim(); publicView('lupa', '', /@/.test(v) ? v : ''); };
    f.onsubmit = (e) => { e.preventDefault(); busy(f.querySelector('button:not(.pw-eye)'), async () => {
      try { await api('/auth/login', { method: 'POST', body: { username: f.username.value, password: f.password.value } }); await start(); }
      catch (er) { const x = document.getElementById('le'); x.hidden = false; x.textContent = er.message; }
    }); };
    return;
  }
  if (mode === 'lupa') {
    app.innerHTML = split(`<form id="rs" autocomplete="on"><h2>Atur ulang kata sandi</h2><p class="muted sp-sub">Masukkan email akun Anda. Kami kirim tautan untuk membuat kata sandi baru.</p><div id="rse" class="alert err" role="alert" hidden></div>
      ${field('Email', `<input class="in" type="email" name="email" maxlength="120" required autofocus autocomplete="email" placeholder="nama@email.com" value="${esc(email)}">`, { req: true })}
      <button class="btn sp-go">Kirim tautan</button><p class="small muted sp-lk"><a href="#" id="to-login">Kembali ke halaman masuk</a></p></form>`, L);
    document.getElementById('to-login').onclick = (e) => { e.preventDefault(); publicView('masuk'); };
    const rs = document.getElementById('rs');
    rs.onsubmit = (e) => { e.preventDefault(); busy(rs.querySelector('button'), async () => {
      try {
        const x = await api('/auth/lupa', { method: 'POST', body: { email: rs.email.value } });
        document.querySelector('.sp-form').innerHTML = `<h2>Periksa email Anda</h2><p class="muted">${esc(x.message)}</p><button class="btn sp-go" id="back">Kembali ke halaman masuk</button><p class="small muted sp-lk">Belum pernah mengaktifkan akun? <a href="#" id="to-reg">Daftar atau aktivasi</a></p>`;
        document.getElementById('back').onclick = () => publicView('masuk'); document.getElementById('to-reg').onclick = (ev) => { ev.preventDefault(); publicView('daftar'); };
      } catch (er) { const x = document.getElementById('rse'); x.hidden = false; x.textContent = er.message; }
    }); };
    return;
  }
  /* langkah 1: cek email. Terdaftar di data alumni → tautan aktivasi dikirim; belum → form pendaftaran (diverifikasi) */
  if (mode === 'daftar' && !publicView.email) {
    app.innerHTML = split(`<form id="cf" autocomplete="on"><h2>Daftar atau aktivasi akun</h2><p class="muted sp-sub">Masukkan email Anda. Jika sudah ada di data alumni, kami kirim tautan untuk membuat kata sandi. Jika belum, Anda mengisi pendaftaran untuk diverifikasi.</p><div id="ce" class="alert err" role="alert" hidden></div>
      ${field('Email', '<input class="in" type="email" name="email" maxlength="120" required autofocus autocomplete="email" placeholder="nama@email.com">', { req: true })}
      <button class="btn sp-go">Lanjut</button><p class="small muted sp-lk">Sudah punya akun? <a href="#" id="to-login">Masuk</a></p></form>`, L);
    document.getElementById('to-login').onclick = (e) => { e.preventDefault(); publicView('masuk'); };
    const cf = document.getElementById('cf');
    cf.onsubmit = (e) => { e.preventDefault(); busy(cf.querySelector('button'), async () => {
      try {
        const r = await api('/auth/cek-email', { method: 'POST', body: { email: cf.email.value } });
        if (r.status === 'daftar') { publicView.email = cf.email.value.trim().toLowerCase(); return publicView('daftar'); }
        if (r.status === 'sudah_ada') {
          const em = cf.email.value.trim().toLowerCase();
          document.querySelector('.sp-form').innerHTML = `<h2>Anda sudah punya akun</h2><p class="muted">${esc(r.message)}</p><button class="btn sp-go" id="go-login">Masuk</button><p class="small muted sp-lk"><a href="#" id="go-lupa">Lupa kata sandi?</a></p>`;
          document.getElementById('go-login').onclick = () => publicView('masuk');
          document.getElementById('go-lupa').onclick = (ev) => { ev.preventDefault(); publicView('lupa', '', em); };
          return;
        }
        document.querySelector('.sp-form').innerHTML = `<h2>${r.status === 'kirim' ? 'Periksa email Anda' : 'Menunggu verifikasi'}</h2><p class="muted">${esc(r.message)}</p><button class="btn sp-go" id="back">Kembali ke halaman masuk</button>`;
        document.getElementById('back').onclick = () => publicView('masuk');
      } catch (er) { const x = document.getElementById('ce'); x.hidden = false; x.textContent = er.message; }
    }); };
    return;
  }
  const regEmail = publicView.email || ''; publicView.email = '';
  app.innerHTML = split(`<form id="rf" autocomplete="off"><h2>Daftar sebagai alumni</h2>
    <p class="muted sp-sub">Email Anda belum ada di data alumni, jadi data Anda diperiksa verifikator dulu. Anda akan menerima email setelah disetujui.</p><div id="re" class="alert err" role="alert" hidden></div>
    <div class="grid" style="gap:12px">${field('Nama lengkap', '<input class="in" name="name" maxlength="100" required autofocus>', { req: true })}
      ${field('Email', `<input class="in" type="email" name="email" maxlength="120" required autocomplete="email" value="${esc(regEmail)}">`, { req: true })}
      ${field('Angkatan', `<select class="in" name="angkatan" required>${angOpts('', 'Pilih angkatan…')}</select>`, { req: true })}
      ${field('Kata sandi', '<input class="in" type="password" name="password" minlength="8" autocomplete="new-password" required>', { req: true, hint: 'Minimal 8 karakter' })}</div>
    <button class="btn sp-go">Kirim pendaftaran</button><p class="small muted sp-lk">Sudah punya akun? <a href="#" id="to-login">Masuk</a></p></form>`, L);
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
async function aktivasiView() {
  document.title = 'Aktivasi – Rangkulan Ikasbangsa'; setFavicon('/favicon-32x32.png');
  const token = new URLSearchParams(location.search).get('token') || ''; const L = await fetch('/api/public/landing').then((r) => r.json()).catch(() => ({ org: {}, stats: {} }));
  let info; try { info = await api('/auth/aktivasi?token=' + encodeURIComponent(token)); } catch (er) { app.innerHTML = split(`<div><h2>Tautan tidak valid</h2><p class="muted">${esc(er.message)}</p><button class="btn sp-go" id="back">Ke halaman masuk</button></div>`, L); document.getElementById('back').onclick = () => { history.pushState(null, '', '/login'); publicView('masuk'); }; return; }
  const reset = info.purpose === 'reset';
  app.innerHTML = split(`<form id="af" autocomplete="off"><h2>${reset ? 'Atur kata sandi baru' : 'Aktifkan akun Anda'}</h2><p class="muted sp-sub">${reset ? '' : `Halo <b>${esc(info.name)}</b>. `}Buat kata sandi untuk <b>${esc(info.email)}</b>.</p><div id="ae" class="alert err" role="alert" hidden></div>
    ${field('Kata sandi', '<input class="in" type="password" name="password" minlength="8" autocomplete="new-password" required autofocus>', { req: true, hint: 'Minimal 8 karakter' })}<div style="height:12px"></div>
    ${field('Ulangi kata sandi', '<input class="in" type="password" name="password2" minlength="8" autocomplete="new-password" required>', { req: true })}
    <button class="btn sp-go">${reset ? 'Simpan dan masuk' : 'Aktifkan dan masuk'}</button></form>`, L);
  eyeify(app); const f = document.getElementById('af');
  f.onsubmit = (e) => { e.preventDefault(); busy(f.querySelector('button:not(.pw-eye)'), async () => {
    try { if (f.password.value !== f.password2.value) throw new Error('Kata sandi tidak sama'); await api('/auth/aktivasi', { method: 'POST', body: { token, password: f.password.value } }); history.replaceState(null, '', '/'); await start(); }
    catch (er) { const x = document.getElementById('ae'); x.hidden = false; x.textContent = er.message; }
  }); };
}
function entry() {
  if (location.pathname === '/aktivasi') return aktivasiView();
  const sp = new URLSearchParams(location.search);
  if (location.pathname === '/login' || sp.has('login_error') || /^#\/[a-z]/.test(location.hash)) return publicView({ '#/daftar': 'daftar', '#/lupa': 'lupa' }[location.hash] || 'masuk');
  return publicView('landing');
}

/* ---------- kerangka aplikasi ---------- */
function layout() {
  const u = state.user; const link = ([id, l, ic]) => (allowed(id) ? `<a href="#/${id}" data-nav="${id}">${icon(ic)}<span>${l}</span>${SOON.has(id) ? '<small class="soon">Segera hadir</small>' : ''}<i class="nav-lk" title="Terkunci sampai profil dilengkapi">${icon('lock')}</i></a>` : '');
  const ini = u.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  app.innerHTML = `<div class="shell"><aside class="sidebar" id="sb"><div class="brand">${rkLogo(46)}<div><b>RANGKULAN</b><span>${esc(brand())}</span></div><button class="iconbtn sb-x" id="sb-x" aria-label="Tutup menu">${icon('x')}</button></div>
    <nav class="nav" aria-label="Navigasi utama"><a href="#/profile" data-nav="profile" id="nav-pf" hidden>${icon('user')}<span>Lengkapi Profil</span></a>${NAV.map(link).join('')}</nav>
    <div class="side-foot">Rangkulan Ikasbangsa<small class="side-by">designed by Ahmad Yusril Yusro</small></div></aside><div class="scrim" id="scrim"></div>
    <div class="main"><header class="topbar"><button class="iconbtn burger" id="burger" aria-label="Buka menu" aria-controls="sb" aria-expanded="false">${icon('menu')}</button><h1 id="title"></h1>
      <div class="menu-wrap"><button class="iconbtn" id="bl" aria-label="Notifikasi">${icon('bell')}<span class="bdot" id="bc" hidden></span></button><div class="menu" id="bm"><div class="mh">Notifikasi</div><div id="bl-list"></div></div></div>
      <div class="menu-wrap"><button class="userchip" id="uc"><span class="avatar" id="av">${esc(ini)}</span><span class="who"><b>${esc(u.name)}</b><span>${esc(ROLE[u.role])}</span></span></button>
        <div class="menu" id="um"><div class="mh">${esc(u.member_no || u.username)}</div><a href="#/profile">${icon('user')} Profil</a><a href="#/akun">${icon('lock')} Akun</a>${u.role === 'admin' ? `<a href="#/settings">${icon('sliders')} Pengaturan</a>` : ''}<button class="mi" id="lo">${icon('logout')} Keluar</button></div></div></header>
      <main class="content" id="view" tabindex="-1"></main></div></div>`;
  const sb = document.getElementById('sb'), sc = document.getElementById('scrim'); const bg = document.getElementById('burger'), mn = document.querySelector('.main');
  /* laci menu di HP: isi halaman nonaktif selama terbuka; fokus masuk ke laci lalu kembali ke tombolnya */
  const tog = (o, fokus = true) => { if (sb.classList.contains('open') === o) return; sb.classList.toggle('open', o); sc.classList.toggle('open', o); mn.inert = o; bg.setAttribute('aria-expanded', String(o)); if (fokus) (o ? document.getElementById('sb-x') : bg).focus(); };
  bg.onclick = () => tog(true); sc.onclick = document.getElementById('sb-x').onclick = () => tog(false); matchMedia('(min-width:901px)').addEventListener('change', () => tog(false, false));
  layout.esc?.abort(); layout.esc = new AbortController(); document.addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; tog(false); document.querySelectorAll('.topbar .menu.open').forEach((x) => { x.classList.remove('open'); x.previousElementSibling.focus(); }); }, { signal: layout.esc.signal }); sb.onclick = (e) => e.target.closest('a') && tog(false);
  const um = document.getElementById('um'); document.getElementById('uc').onclick = (e) => { e.stopPropagation(); um.classList.toggle('open'); };
  document.addEventListener('click', () => um.classList.remove('open')); um.onclick = (e) => e.target.closest('a') && um.classList.remove('open');
  const bm = document.getElementById('bm'); document.getElementById('bl').onclick = (e) => { e.stopPropagation(); um.classList.remove('open'); bm.classList.toggle('open'); }; bm.onclick = (e) => e.target.closest('a') && bm.classList.remove('open'); document.addEventListener('click', () => bm.classList.remove('open'));
  refreshNotif(); navLocks();
  document.getElementById('lo').onclick = async () => { await api('/auth/logout', { method: 'POST' }).catch(() => {}); state.user = null; publicView('landing'); };
  if (state.photo) { const av = document.getElementById('av'); av.innerHTML = `<img src="/uploads/${encodeURIComponent(state.photo)}" alt="">`; }
}

/* lonceng: ajakan konfirmasi kehadiran agenda mendatang */
export async function refreshNotif() {
  const c = document.getElementById('bc'), l = document.getElementById('bl-list'); if (!c || !l) return;
  if (terkunci('agenda')) { c.hidden = true; l.innerHTML = '<div class="small muted" style="padding:14px">Notifikasi agenda tampil setelah menu Agenda terbuka.</div>'; return; }
  try { const d = await api('/agenda-notif'); c.hidden = !d.rows.length; c.textContent = d.rows.length;
    l.innerHTML = d.rows.length ? d.rows.map((x) => `<a href="#/agenda"><span style="color:var(--primary)">${icon('calendar')}</span><span><b class="small">${x.aksi === 'transport' ? 'Lengkapi transportasi' : 'Konfirmasi kehadiran'}: ${esc(x.judul)}</b><br><span class="small muted">${x.tanggal.slice(8, 10)}/${x.tanggal.slice(5, 7)}/${x.tanggal.slice(0, 4)}${x.jam ? ' · ' + esc(x.jam) : ''} · ${x.aksi === 'transport' ? 'Pilih bus atau kendaraan pribadi' : 'Hadir atau tidak?'}</span></span></a>`).join('') : '<div class="small muted" style="padding:14px">Tidak ada notifikasi.</div>'; } catch (_) { /* abaikan */ }
}

/* gembok di sidebar mengikuti syarat yang sudah terpenuhi */
function navLocks() {
  document.querySelectorAll('.nav [data-nav]').forEach((a) => a.classList.toggle('lk', terkunci(a.dataset.nav)));
  const p = document.getElementById('nav-pf'); if (p) p.hidden = !NAV.some(([id]) => allowed(id) && terkunci(id));
}
/* halaman terkunci: bentuk kabur (tiruan, bukan data) di belakang ajakan melengkapi profil */
function lockHtml(id, label) {
  const dasar = state.akses[id].syarat === 'dasar'; const kurang = state.progress.bagian.filter((b) => b.kosong && (!dasar || ['identitas', 'foto', 'alamat'].includes(b.key)));
  const n = (k) => Array.from({ length: k }); const bar = (w) => `<i style="width:${w}%"></i>`;
  const isi = id === 'dashboard' ? `<div class="lk-g s">${n(4).map(() => `<div class="card">${bar(50)}${bar(30)}</div>`).join('')}</div><div class="card lk-ch">${[40, 65, 50, 85, 70, 95, 60].map((h) => `<b style="height:${h}%"></b>`).join('')}</div>`
    : ['home', 'agenda', 'kelengkapan', 'verifikasi'].includes(id) ? n(5).map((_, i) => `<div class="card lk-row"><em></em><div>${bar(45 + i * 7)}${bar(80 - i * 6)}</div></div>`).join('') : `<div class="lk-g">${n(9).map((_, i) => `<div class="card"><em></em>${bar(75 - (i % 3) * 10)}${bar(50)}</div>`).join('')}</div>`;
  return `<div class="lk-w"><div class="lk-bg" aria-hidden="true">${isi}</div><section class="card lk-c"><span class="lk-ic">${icon('lock')}</span><h2>${esc(label)} masih terkunci</h2>
    <p class="muted">${dasar ? 'Lengkapi bagian Identitas, Foto, dan Alamat pada profil Anda untuk membuka menu ini.' : `Lengkapi profil Anda hingga 100% untuk membuka menu ini. Saat ini ${state.progress.pct}%.`}</p>
    <a class="btn" href="#/profile/${kurang[0]?.key || ''}">Lengkapi profil ${icon('chevright')}</a>
    <div class="lk-k"><span class="small muted">Yang belum lengkap:</span>${kurang.map((b) => `<a href="#/profile/${b.key}">${esc(b.label)} <b>${b.kosong}</b></a>`).join('')}</div></section></div>`;
}

let seq = 0;
async function route() {
  if (!state.user) return;
  const [, rawId = 'home', tab] = (location.hash.match(/^#\/([a-z]+)(?:\/(.+))?$/) || []);
  let id = rawId in PAGES ? rawId : 'home'; if (!allowed(id)) id = 'home';
  state.tetap = null; const view = document.getElementById('view'); const mine = ++seq; refreshNotif(); const label = [...NAV, ...HIDDEN].find((x) => x[0] === id)[1];
  document.getElementById('title').textContent = label; document.title = `${label} – Rangkulan Ikasbangsa`;
  document.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === id));
  view.innerHTML = '<div class="skeleton">Memuat…</div>';
  try {
    if (terkunci(id)) { await refreshMe().catch(() => {}); if (mine !== seq) return; if (terkunci(id)) { view.innerHTML = lockHtml(id, label); window.scrollTo(0, 0); return; } refreshNotif(); }
    const mod = await PAGES[id](); if (mine !== seq) return; view.innerHTML = '';
    const host = document.createElement('div'); view.append(host); await mod.default(host, { tab });
  } catch (e) { if (mine === seq) view.innerHTML = `<div class="empty"><b>Gagal memuat halaman</b>${esc(e.message)}</div>`; }
  window.scrollTo(0, 0);
}

export async function refreshMe() {
  const d = await api('/auth/me'); state.user = d.user; state.photo = d.photo; state.settings = d.settings; state.akses = d.akses; state.progress = d.progress; navLocks(); return d;
}
async function start() {
  /* bersamaan, bukan berantai: data rujukan, sesi, dan modul halaman tujuan */
  const [, tuju = 'home'] = location.hash.match(/^#\/([a-z]+)/) || []; if (location.pathname === '/' && Object.hasOwn(PAGES, tuju)) PAGES[tuju]().catch(() => {});
  const ref = loadRef(), me = refreshMe().then(() => true, () => false); await ref;
  if (!(await me)) return entry();
  if (location.pathname !== '/') history.replaceState(null, '', '/' + (/^#\/[a-z]/.test(location.hash) ? location.hash : '#/home'));
  layout(); setFavicon('/favicon-32x32.png');
  if (state.user.must_change_password) location.hash = '#/akun'; // peringatannya tampil di halaman Akun
  else if (!/^#\/[a-z]/.test(location.hash)) location.hash = '#/home';
  route();
}
window.addEventListener('hashchange', (e) => { const t = state.tetap; if (t && e.oldURL === t.dari && e.newURL === t.ke) return; route(); }); // menutup detail alumni tidak memuat ulang direktori
window.addEventListener('popstate', () => { if (!state.user) entry(); });
window.addEventListener('unauth', () => { if (state.user) { state.user = null; publicView('masuk', 'Sesi Anda berakhir. Silakan masuk kembali.'); } });
export { route };
start();
