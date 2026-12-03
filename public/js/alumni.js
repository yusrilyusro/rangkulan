import { state, api, esc, icon, modal, avatar, badge, empty, qs, opts, angLabel, photoUrl } from './core.js';

const waLink = (n) => 'https://wa.me/' + String(n).replace(/\D/g, '');

async function detail(no) {
  const m = modal('Profil Alumni', '<div class="skeleton">Memuat…</div>', { size: 'lg' });
  try {
    const d = await api('/alumni/' + encodeURIComponent(no)); const k = d.kontak || {};
    const list = (t, a) => (a && a.length ? `<div class="dsec"><h4>${esc(t)}</h4><ul class="yl">${a.map((x) => `<li><span>${esc(x.t)}</span>${x.y ? `<b>${esc(x.y)}</b>` : ''}</li>`).join('')}</ul></div>` : '');
    const row = (ic, t, href) => `<div class="crow">${icon(ic)}${href ? `<a href="${href}" target="_blank" rel="noopener">${esc(t)}</a>` : `<span>${esc(t)}</span>`}</div>`;
    const contact = [k.whatsapp && row('phone', k.whatsapp, waLink(k.whatsapp)), k.email && row('mail', k.email, 'mailto:' + esc(k.email)), k.instagram && row('instagram', '@' + k.instagram, 'https://instagram.com/' + esc(k.instagram)),
      k.linkedin && row('linkedin', k.linkedin.replace(/^https?:\/\/(www\.)?/, ''), esc(k.linkedin)), k.tiktok && row('tiktok', '@' + k.tiktok, 'https://tiktok.com/@' + esc(k.tiktok))].filter(Boolean).join('');
    m.body.innerHTML = `<div class="dhead">${avatar(d.photo, d.name, 'xl')}<div><h3 style="font-size:18px;margin:0">${esc([d.gelar_depan, d.name].filter(Boolean).join(' ') + (d.gelar_belakang ? ', ' + d.gelar_belakang : ''))}</h3><div class="muted small">${esc(d.member_no || 'Belum bernomor')} · ${esc(angLabel(d.angkatan))}</div><div style="margin-top:6px">${d.status !== 'Alumni' ? badge(d.status) : ''}${d.kota ? ` <span class="badge b-gray">${esc(d.kota)}</span>` : ''}</div></div></div>
      ${d.profil_terisi ? `${list('Pekerjaan', d.pekerjaan)}${list('Pendidikan Lanjut', d.pendidikan)}${list('Organisasi SMA Kebangsaan', d.organisasi_sma)}${list('Organisasi Lain', d.organisasi)}${list('Pencapaian dan penghargaan', d.pencapaian)}${[['Hobi', d.hobi], ['Minat', d.minat]].map(([t, l]) => (l.length ? `<div class="dsec"><h4>${t}</h4><div class="chips ro">${l.map((x) => `<span class="chip-r">${esc(x)}</span>`).join('')}</div></div>` : '')).join('')}${d.karir_impian ? `<div class="dsec"><h4>Karir impian</h4><p style="margin:0">${esc(d.karir_impian)}</p></div>` : ''}`
        : '<p class="muted">Alumni ini belum melengkapi profilnya.</p>'}
      <div class="dsec"><h4>Kontak</h4>${contact ? `<div class="clist">${contact}</div>` : '<p class="muted small" style="margin:0">Belum ada kontak yang dibagikan.</p>'}${d.kontak_disembunyikan ? `<p class="muted small" style="margin:8px 0 0">${d.anda_wa || d.anda_tiktok ? `Anda menyembunyikan ${[d.anda_wa && 'WhatsApp', d.anda_tiktok && 'TikTok'].filter(Boolean).join(' dan ')} sendiri, sehingga kontak tersebut milik alumni lain juga tidak ditampilkan.` : `${[d.wa_disembunyikan && 'WhatsApp', d.tiktok_disembunyikan && 'TikTok'].filter(Boolean).join(' dan ')} disembunyikan oleh alumni ini.`}</p>` : ''}</div>${d.motivasi ? `<footer class="mfoot">“${esc(d.motivasi)}”</footer>` : ''}`;
  } catch (e) { m.body.innerHTML = `<div class="alert err">${esc(e.message)}</div>`; }
}

export default async function (el, { tab } = {}) {
  const openNo = tab && !/^(kab|prov)=/.test(decodeURIComponent(tab)) && /^[A-Za-z0-9][A-Za-z0-9./-]{0,19}$/.test(tab) ? tab : '';
  el.innerHTML = `<div class="pagehead"><div><h2>Direktori Alumni</h2><p>Temukan teman seangkatan dan alumni Ikasbangsa.</p></div></div><div id="pane"></div>`;
  const pane = el.querySelector('#pane');
  async function direktori() {
    const pre = /^kab=([\d.]{2,12})$/.exec(decodeURIComponent(tab || '')), prp = /^prov=(.{2,60})$/.exec(decodeURIComponent(tab || '')); const st = { q: '', angkatan: '', provinsi: '', kab: '', page: 1 }; let timer;
    pane.innerHTML = `<div class="toolbar"><div class="search">${icon('search')}<input class="in" id="q" placeholder="Cari nama, nomor anggota, kota, atau pekerjaan…"></div><div><label class="f">Angkatan</label><select class="in" id="fa"></select></div><div><label class="f">Provinsi</label><select class="in" id="fp"></select></div><div><label class="f">Kota / Kabupaten</label><select class="in" id="fk"></select></div></div><div id="meta" class="small muted" style="margin-bottom:10px"></div><div id="grid"></div><div id="pg"></div>`;
    const load = async () => {
      const d = await api('/alumni?' + qs({ ...st, limit: 24 }));
      const fa = pane.querySelector('#fa'); if (!fa.options.length) fa.innerHTML = `<option value="">Semua</option>` + d.angkatan.map((a) => `<option value="${a}">${esc(angLabel(a))} (${d.counts[a]})</option>`).join('');
      const fp = pane.querySelector('#fp'); if (!fp.options.length) fp.innerHTML = `<option value="">Semua</option>` + d.provinsi_list.map((p) => `<option value="${esc(p.nama)}">${esc(p.nama)} (${p.n})</option>`).join('');
      const fk = pane.querySelector('#fk'), kl = d.kab_list.filter((k) => !st.provinsi || k.provinsi === st.provinsi);
      fk.innerHTML = `<option value="">Semua</option>` + kl.map((k) => `<option value="${esc(k.kode)}">${esc(k.nama)} (${k.n})</option>`).join(''); fk.value = st.kab;
      pane.querySelector('#fp').value = st.provinsi; pane.querySelector('#fa').value = st.angkatan;
      pane.querySelector('#meta').textContent = `${d.total} alumni${st.q || st.angkatan || st.provinsi || st.kab ? ' ditemukan' : ''}`;
      pane.querySelector('#grid').innerHTML = d.rows.length ? `<div class="agrid">${d.rows.map((r) => `<a class="acard" href="#/alumni/${esc(r.key)}" data-no="${esc(r.key)}">${avatar(r.photo, r.name, 'lg')}<div class="acard-t"><b>${esc(r.name)}</b><span class="acard-a">${esc(angLabel(r.angkatan))}</span></div>${r.provinsi ? `<span class="acard-p">${esc(r.provinsi)}</span>` : ''}</a>`).join('')}</div>`
        : empty('Alumni tidak ditemukan', 'Coba kata kunci atau filter yang lain.');
      pane.querySelector('#pg').innerHTML = d.pages > 1 ? `<div class="pager" style="border:0"><span>Hal. ${d.page}/${d.pages}</span><span class="sp"></span><button data-p="${d.page - 1}" ${d.page <= 1 ? 'disabled' : ''}>‹ Sebelumnya</button><button data-p="${d.page + 1}" ${d.page >= d.pages ? 'disabled' : ''}>Berikutnya ›</button></div>` : '';
    };
    pane.querySelector('#q').oninput = (e) => { clearTimeout(timer); timer = setTimeout(() => { st.q = e.target.value.trim(); st.page = 1; load(); }, 300); };
    pane.querySelector('#fp').onchange = (e) => { st.provinsi = e.target.value; st.kab = ''; st.page = 1; load(); }; pane.querySelector('#fk').onchange = (e) => { st.kab = e.target.value; st.page = 1; load(); }; pane.querySelector('#fa').onchange = (e) => { st.angkatan = e.target.value; st.page = 1; load(); };
    pane.onclick = (e) => { const p = e.target.closest('[data-p]'); if (p && !p.disabled) { st.page = +p.dataset.p; load(); window.scrollTo(0, 0); return; } const c = e.target.closest('[data-no]'); if (c) { e.preventDefault(); history.replaceState(null, '', '#/alumni/' + c.dataset.no); detail(c.dataset.no); } };
    if (pre) { const d0 = await api('/alumni?' + qs({ kab: pre[1], limit: 1 })); st.kab = pre[1]; st.provinsi = d0.rows[0]?.provinsi || ''; }
    if (prp) st.provinsi = prp[1];
    await load();
  }
  direktori();
  if (openNo) detail(openNo);
}
