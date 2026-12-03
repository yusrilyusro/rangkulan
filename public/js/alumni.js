import { state, api, esc, icon, modal, avatar, badge, empty, qs, opts, angLabel, photoUrl } from './core.js';

const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const TABS = [['direktori', 'Direktori'], ['ringkasan', 'Ringkasan'], ['ulang-tahun', 'Ulang Tahun']];
const waLink = (n) => 'https://wa.me/' + String(n).replace(/\D/g, '');

async function detail(no) {
  const m = modal('Profil Alumni', '<div class="skeleton">Memuat…</div>', { size: 'lg' });
  try {
    const d = await api('/alumni/' + encodeURIComponent(no)); const k = d.kontak || {};
    const list = (t, a) => (a && a.length ? `<div class="dsec"><h4>${esc(t)}</h4><ul>${a.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : '');
    const contact = [k.whatsapp && `<a class="btn ghost sm" href="${waLink(k.whatsapp)}" target="_blank" rel="noopener">WhatsApp</a>`, k.email && `<a class="btn ghost sm" href="mailto:${esc(k.email)}">${icon('mail')} Email</a>`,
      k.instagram && `<a class="btn ghost sm" href="https://instagram.com/${esc(k.instagram)}" target="_blank" rel="noopener">${icon('instagram')} @${esc(k.instagram)}</a>`, k.linkedin && `<a class="btn ghost sm" href="${esc(k.linkedin)}" target="_blank" rel="noopener">${icon('linkedin')} LinkedIn</a>`,
      k.tiktok && `<a class="btn ghost sm" href="https://tiktok.com/@${esc(k.tiktok)}" target="_blank" rel="noopener">${icon('tiktok')} @${esc(k.tiktok)}</a>`].filter(Boolean).join('');
    m.body.innerHTML = `<div class="dhead">${avatar(d.photo, d.name, 'xl')}<div><h3 style="font-size:18px;margin:0">${esc(d.name)}</h3><div class="muted small">${esc(d.member_no || 'Belum bernomor')} · ${esc(angLabel(d.angkatan))}</div><div style="margin-top:6px">${badge(d.status)}${d.jurusan_sma ? ` <span class="badge b-gray">SMA: ${esc(d.jurusan_sma)}</span>` : ''}${d.kota ? ` <span class="badge b-gray">${esc(d.kota)}</span>` : ''}</div></div></div>
      ${d.foto_seremoni ? `<div class="dsec"><h4>Foto Seremoni</h4><img src="${photoUrl(d.foto_seremoni)}" alt="Foto seremoni" style="max-height:360px;max-width:100%;border-radius:12px"></div>` : ''}
      ${d.motivasi ? `<blockquote class="quote">“${esc(d.motivasi)}”</blockquote>` : ''}
      ${d.profil_terisi ? `${list('Pekerjaan', d.pekerjaan)}${list('Pendidikan', d.pendidikan)}${list('Organisasi SMA Kebangsaan', d.organisasi_sma)}${list('Organisasi Lain', d.organisasi)}${list('Pencapaian dan penghargaan', d.pencapaian)}${d.minat.length ? `<div class="dsec"><h4>Minat</h4><div class="chips ro">${d.minat.map((x) => `<span class="chip-r">${esc(x)}</span>`).join('')}</div></div>` : ''}${d.karir_impian ? `<div class="dsec"><h4>Karir impian</h4><p style="margin:0">${esc(d.karir_impian)}</p></div>` : ''}`
        : '<p class="muted">Alumni ini belum melengkapi profilnya.</p>'}
      <div class="dsec"><h4>Kontak</h4>${d.kontak_disembunyikan ? '<p class="muted small" style="margin:0">Alumni ini menyembunyikan kontaknya.</p>' : contact ? `<div class="acts" style="justify-content:flex-start;flex-wrap:wrap">${contact}</div>` : '<p class="muted small" style="margin:0">Belum ada kontak yang dibagikan.</p>'}</div>`;
  } catch (e) { m.body.innerHTML = `<div class="alert err">${esc(e.message)}</div>`; }
}

export default async function (el, { tab } = {}) {
  const openNo = tab && !TABS.some((t) => t[0] === tab) && /^[A-Za-z0-9][A-Za-z0-9./-]{0,19}$/.test(tab) ? tab : ''; let cur = TABS.some((t) => t[0] === tab) ? tab : 'direktori';
  el.innerHTML = `<div class="pagehead"><div><h2>Direktori Alumni</h2><p>Temukan teman seangkatan dan alumni Ikasbangsa.</p></div></div><div class="tabs" id="tabs">${TABS.map(([k, l]) => `<button data-t="${k}" class="${k === cur ? 'on' : ''}">${l}</button>`).join('')}</div><div id="pane"></div>`;
  const pane = el.querySelector('#pane');
  el.querySelector('#tabs').onclick = (e) => { const b = e.target.closest('[data-t]'); if (!b) return; cur = b.dataset.t; el.querySelectorAll('#tabs button').forEach((x) => x.classList.toggle('on', x === b)); show(); };
  function show() { ({ direktori, ringkasan, 'ulang-tahun': ulangTahun })[cur](); }

  async function direktori() {
    const st = { q: '', angkatan: '', status: '', page: 1 }; let timer;
    pane.innerHTML = `<div class="toolbar"><div class="search">${icon('search')}<input class="in" id="q" placeholder="Cari nama, nomor anggota, kota, atau pekerjaan…"></div><div><label class="f">Angkatan</label><select class="in" id="fa"></select></div><div><label class="f">Status</label><select class="in" id="fs">${opts(['Pengurus', 'Alumni', 'Almarhum'], '', 'Semua')}</select></div></div><div id="meta" class="small muted" style="margin-bottom:10px"></div><div id="grid"></div><div id="pg"></div>`;
    const load = async () => {
      const d = await api('/alumni?' + qs({ ...st, limit: 24 }));
      const fa = pane.querySelector('#fa'); if (!fa.options.length) fa.innerHTML = `<option value="">Semua</option>` + d.angkatan.map((a) => `<option value="${a}">${esc(angLabel(a))} (${d.counts[a]})</option>`).join('');
      pane.querySelector('#meta').textContent = `${d.total} alumni${st.q || st.angkatan || st.status ? ' ditemukan' : ''}`;
      pane.querySelector('#grid').innerHTML = d.rows.length ? `<div class="agrid">${d.rows.map((r) => `<a class="acard" href="#/alumni/${esc(r.key)}" data-no="${esc(r.key)}">${avatar(r.photo, r.name, 'lg')}<b>${esc(r.name)}</b><span class="small muted">${esc(r.member_no || "Belum bernomor")}</span><div class="acard-m">${badge(r.status)} <span class="badge b-gray">${esc(angLabel(r.angkatan))}</span></div>${r.pekerjaan ? `<span class="small clip2">${esc(r.pekerjaan)}</span>` : ''}${r.kota ? `<span class="small muted">${esc(r.kota)}</span>` : ''}</a>`).join('')}</div>`
        : empty('Alumni tidak ditemukan', 'Coba kata kunci atau filter yang lain.');
      pane.querySelector('#pg').innerHTML = d.pages > 1 ? `<div class="pager" style="border:0"><span>Hal. ${d.page}/${d.pages}</span><span class="sp"></span><button data-p="${d.page - 1}" ${d.page <= 1 ? 'disabled' : ''}>‹ Sebelumnya</button><button data-p="${d.page + 1}" ${d.page >= d.pages ? 'disabled' : ''}>Berikutnya ›</button></div>` : '';
    };
    pane.querySelector('#q').oninput = (e) => { clearTimeout(timer); timer = setTimeout(() => { st.q = e.target.value.trim(); st.page = 1; load(); }, 300); };
    pane.querySelector('#fa').onchange = (e) => { st.angkatan = e.target.value; st.page = 1; load(); }; pane.querySelector('#fs').onchange = (e) => { st.status = e.target.value; st.page = 1; load(); };
    pane.onclick = (e) => { const p = e.target.closest('[data-p]'); if (p && !p.disabled) { st.page = +p.dataset.p; load(); window.scrollTo(0, 0); return; } const c = e.target.closest('[data-no]'); if (c) { e.preventDefault(); history.replaceState(null, '', '#/alumni/' + c.dataset.no); detail(c.dataset.no); } };
    await load();
  }
  async function ringkasan() {
    let a = ''; pane.innerHTML = '<div class="skeleton">Memuat…</div>';
    const load = async () => {
      const d = await api('/alumni-ringkasan' + (a ? `?angkatan=${a}` : ''));
      pane.innerHTML = `<div class="toolbar"><div><label class="f">Angkatan</label><select class="in" id="ra"><option value="">Semua</option>${d.angkatan.map((x) => `<option value="${x}" ${String(x) === a ? 'selected' : ''}>${esc(angLabel(x))}</option>`).join('')}</select></div><div class="sp"></div><div class="muted small">${d.total} alumni</div></div>
        <div class="grid g3">${d.sections.map((s) => { const max = Math.max(1, ...s.items.map((i) => i.n)); return `<section class="card"><h3>${esc(s.title)}</h3>${s.items.length ? s.items.slice(0, 8).map((i) => `<div class="bar"><div class="bar-l"><span>${esc(i.label)}</span><b>${i.n}</b></div><div class="bar-t"><i style="width:${Math.round((i.n / max) * 100)}%"></i></div></div>`).join('') + (s.items.length > 8 ? `<div class="small muted">+${s.items.length - 8} lainnya</div>` : '') : '<p class="muted small" style="margin:0">Belum ada data.</p>'}</section>`; }).join('')}</div>`;
      pane.querySelector('#ra').onchange = (e) => { a = e.target.value; load(); };
    };
    await load();
  }
  async function ulangTahun() {
    let b = new Date().getMonth() + 1; const load = async () => {
      const d = await api('/ulang-tahun?bulan=' + b);
      pane.innerHTML = `<div class="toolbar"><div><label class="f">Bulan</label><select class="in" id="bm">${BULAN.map((n, i) => `<option value="${i + 1}" ${i + 1 === b ? 'selected' : ''}>${n}</option>`).join('')}</select></div></div>
        ${d.rows.length ? `<div class="card"><div class="bds">${d.rows.map((r) => `<a class="bd" href="#/alumni/${esc(r.key)}" data-no="${esc(r.key)}">${avatar(r.photo, r.name, 'sm')}<span><b>${esc(r.panggilan || r.name)}</b><small>${esc(r.name)} · Angkatan ${esc(r.angkatan)}</small></span><span class="bd-d${r.hari_ini ? ' today' : ''}">${esc(r.tanggal)} ${BULAN[b - 1].slice(0, 3)}</span></a>`).join('')}</div></div>` : empty('Belum ada data', 'Belum ada alumni dengan tanggal lahir tercatat di bulan ini.')}`;
      pane.querySelector('#bm').onchange = (e) => { b = +e.target.value; load(); };
      pane.querySelectorAll('[data-no]').forEach((c) => c.addEventListener('click', (e) => { e.preventDefault(); detail(c.dataset.no); }));
    };
    await load();
  }
  show();
  if (openNo) detail(openNo);
}
