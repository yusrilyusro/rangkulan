import { cropCircle } from './profile.js';
import { state, api, esc, icon, modal, avatar, acardMati, badge, empty, qs, opts, angLabel, photoUrl, toast, busy, confirmBox, angOpts, compressImage, MAX_UPLOAD } from './core.js';

const waLink = (n) => 'https://wa.me/' + String(n).replace(/\D/g, '');

/* detail punya alamat sendiri: Kembali menutup detail dan direktori di belakangnya (saringan, posisi gulir) tetap.
   dariKartu = alamat detail ditambahkan ke riwayat; bila dibuka langsung lewat tautan, menutupnya cukup mengganti alamat. */
async function detail(no, dariKartu = false) {
  const ke = location.href; if (dariKartu) history.pushState(null, '', '#/alumni/' + encodeURIComponent(no)); const dari = location.href;
  if (dariKartu) state.tetap = { dari, ke };
  const m = modal('Profil Alumni', '<div class="skeleton">Memuat…</div>', { size: 'lg', onClose: () => { if (location.href !== dari) return; if (dariKartu) history.back(); else history.replaceState(null, '', '#/alumni'); } });
  try {
    const d = await api('/alumni/' + encodeURIComponent(no)); const k = d.kontak || {};
    const list = (t, a) => (a && a.length ? `<div class="dsec"><h4>${esc(t)}</h4><ul class="yl">${a.map((x) => `<li><span>${esc(x.t)}</span>${x.y ? `<b>${esc(x.y)}</b>` : ''}</li>`).join('')}</ul></div>` : '');
    const row = (ic, t, href) => `<div class="crow">${icon(ic)}${href ? `<a href="${href}" target="_blank" rel="noopener">${esc(t)}</a>` : `<span>${esc(t)}</span>`}</div>`;
    const contact = [k.whatsapp && row('phone', k.whatsapp, waLink(k.whatsapp)), k.email && row('mail', k.email, 'mailto:' + esc(k.email)), k.instagram && row('instagram', '@' + k.instagram, 'https://instagram.com/' + esc(k.instagram)),
      k.linkedin && row('linkedin', k.linkedin.replace(/^https?:\/\/(www\.)?/, ''), esc(k.linkedin)), k.tiktok && row('tiktok', '@' + k.tiktok, 'https://tiktok.com/@' + esc(k.tiktok)),
      k.facebook && (/^https:/.test(k.facebook) ? row('facebook', k.facebook.replace(/^https:\/\/(www\.)?/, ''), esc(k.facebook)) : row('facebook', '@' + k.facebook, 'https://facebook.com/' + esc(k.facebook))), k.twitter && row('twitter', '@' + k.twitter, 'https://x.com/' + esc(k.twitter)), k.threads && row('threads', '@' + k.threads, 'https://www.threads.net/@' + esc(k.threads)),
      ...(k.lainnya || []).map((x) => row('external', `${x.nama}: ${x.akun.replace(/^https?:\/\/(www\.)?/, '')}`, /^https?:\/\//i.test(x.akun) ? esc(x.akun) : ''))].filter(Boolean).join('');
    m.body.innerHTML = `<div class="dhead">${avatar(d.photo, d.name, 'xl')}<div><h3 style="font-size:18px;margin:0">${esc([d.gelar_depan, d.name].filter(Boolean).join(' ') + (d.gelar_belakang ? ', ' + d.gelar_belakang : ''))}</h3><div class="muted small">${esc(d.member_no || 'Belum bernomor')} · ${esc(angLabel(d.angkatan))}</div><div style="margin-top:6px">${d.status !== 'Alumni' ? badge(d.status) : ''}${d.kota ? ` <span class="badge b-gray">${esc(d.kota)}</span>` : ''}</div></div></div>
      ${d.profil_terisi ? `${list('Pekerjaan', d.pekerjaan)}${list('Pendidikan Lanjut', d.pendidikan)}${list('Organisasi SMA Kebangsaan', d.organisasi_sma)}${list('Organisasi Lain', d.organisasi)}${list('Pencapaian dan penghargaan', d.pencapaian)}${[['Hobi', d.hobi], ['Minat', d.minat]].map(([t, l]) => (l.length ? `<div class="dsec"><h4>${t}</h4><div class="chips ro">${l.map((x) => `<span class="chip-r">${esc(x)}</span>`).join('')}</div></div>` : '')).join('')}${d.karir_impian ? `<div class="dsec"><h4>Karier impian</h4><p style="margin:0">${esc(d.karir_impian)}</p></div>` : ''}`
        : '<p class="muted">Alumni ini belum melengkapi profilnya.</p>'}
      <div class="dsec"><h4>Kontak</h4>${contact ? `<div class="clist">${contact}</div>` : '<p class="muted small" style="margin:0">Belum ada kontak yang dibagikan.</p>'}${d.kontak_disembunyikan ? `<p class="muted small" style="margin:8px 0 0">${d.anda_wa || d.anda_tiktok ? `Anda menyembunyikan ${[d.anda_wa && 'WhatsApp', d.anda_tiktok && 'TikTok'].filter(Boolean).join(' dan ')} sendiri, sehingga kontak tersebut milik alumni lain juga tidak ditampilkan.` : `${[d.wa_disembunyikan && 'WhatsApp', d.tiktok_disembunyikan && 'TikTok'].filter(Boolean).join(' dan ')} disembunyikan oleh alumni ini.`}</p>` : ''}</div>${d.motivasi ? `<footer class="mfoot">“${esc(d.motivasi)}”</footer>` : ''}`;
  } catch (e) { m.body.innerHTML = `<div class="alert err">${esc(e.message)}</div>`; }
}

export default async function (el, { tab } = {}) {
  const openNo = tab && !/^(kab|prov|negara|angkatan)=/.test(decodeURIComponent(tab)) && /^[A-Za-z0-9][A-Za-z0-9./-]{0,19}$/.test(tab) ? tab : '';
  el.innerHTML = `<div class="pagehead"><div><h2>Direktori Alumni</h2><p>Temukan teman seangkatan dan alumni Ikasbangsa.</p></div></div><div class="tabs" id="dtabs"><button data-t="aktif" class="on">Aktif</button><button data-t="berpulang">Berpulang</button></div><div id="pane"></div>`;
  const pane = el.querySelector('#pane');
  async function direktori() {
    const pre = /^kab=([\d.]{2,12})$/.exec(decodeURIComponent(tab || '')), prp = /^prov=(.{2,60})$/.exec(decodeURIComponent(tab || '')), prn = /^negara=([A-Za-z]{2})$/.exec(tab || ''), pra = /^angkatan=(\d{1,2})$/.exec(tab || ''); const st = { q: '', angkatan: pra ? pra[1] : '', provinsi: '', kab: '', negara: prn ? prn[1].toUpperCase() : '', lengkap: '', page: 1 }; let timer;
    pane.innerHTML = `<div class="toolbar"><div class="search">${icon('search')}<input class="in" id="q" placeholder="Cari nama, nomor anggota, kota, atau pekerjaan…"></div><button type="button" class="btn ghost sm" id="fl" aria-pressed="false" title="Tampilkan hanya profil yang lengkap" style="align-self:flex-end;height:38px">${icon('filter')} Profil lengkap</button><div><label class="f">Angkatan</label><select class="in" id="fa"></select></div><div><label class="f">Provinsi</label><select class="in" id="fp"></select></div><div><label class="f">Kota / Kabupaten</label><select class="in" id="fk"></select></div></div><div id="meta" class="small muted" style="margin-bottom:10px"></div><div id="grid"></div><div id="pg"></div>`;
    const load = async () => {
      const d = await api('/alumni?' + qs({ ...st, limit: 24 }));
      const fa = pane.querySelector('#fa'); if (!fa.options.length) fa.innerHTML = `<option value="">Semua</option>` + d.angkatan.map((a) => `<option value="${a}">${esc(angLabel(a))} (${d.counts[a]})</option>`).join('');
      const fp = pane.querySelector('#fp'); if (!fp.options.length) fp.innerHTML = `<option value="">Semua</option>` + d.provinsi_list.map((p) => `<option value="${esc(p.nama)}">${esc(p.nama)} (${p.n})</option>`).join('');
      const fk = pane.querySelector('#fk'), kl = d.kab_list.filter((k) => !st.provinsi || k.provinsi === st.provinsi);
      fk.innerHTML = `<option value="">Semua</option>` + kl.map((k) => `<option value="${esc(k.kode)}">${esc(k.nama)} (${k.n})</option>`).join(''); fk.value = st.kab;
      pane.querySelector('#fp').value = st.provinsi; pane.querySelector('#fa').value = st.angkatan;
      pane.querySelector('#meta').textContent = `${d.total} alumni${st.q || st.angkatan || st.provinsi || st.kab || st.negara || st.lengkap ? ' ditemukan' : ''}`;
      pane.querySelector('#grid').innerHTML = d.rows.length ? `<div class="agrid">${d.rows.map((r) => (!r.key ? acardMati(r) : `<a class="acard" href="#/alumni/${esc(r.key)}" data-no="${esc(r.key)}">${avatar(r.photo, r.name, 'lg')}<div class="acard-t"><b>${esc(r.name)}</b><span class="acard-a">${esc(angLabel(r.angkatan))}</span></div>${r.provinsi ? `<span class="acard-p">${esc(r.provinsi)}</span>` : ''}</a>`)).join('')}</div>`
        : empty('Alumni tidak ditemukan', 'Coba kata kunci atau filter yang lain.');
      pane.querySelector('#pg').innerHTML = d.pages > 1 ? `<div class="pager" style="border:0"><span>Hal. ${d.page}/${d.pages}</span><span class="sp"></span><button data-p="${d.page - 1}" ${d.page <= 1 ? 'disabled' : ''}>‹ Sebelumnya</button><button data-p="${d.page + 1}" ${d.page >= d.pages ? 'disabled' : ''}>Berikutnya ›</button></div>` : '';
    };
    const fl = pane.querySelector('#fl'); fl.onclick = () => { st.lengkap = st.lengkap ? '' : '1'; st.page = 1; fl.classList.toggle('on', !!st.lengkap); fl.setAttribute('aria-pressed', !!st.lengkap); load(); };
    pane.querySelector('#q').oninput = (e) => { clearTimeout(timer); timer = setTimeout(() => { st.q = e.target.value.trim(); st.page = 1; load(); }, 300); };
    pane.querySelector('#fp').onchange = (e) => { st.provinsi = e.target.value; st.kab = ''; st.page = 1; load(); }; pane.querySelector('#fk').onchange = (e) => { st.kab = e.target.value; st.page = 1; load(); }; pane.querySelector('#fa').onchange = (e) => { st.angkatan = e.target.value; st.page = 1; load(); };
    pane.onclick = (e) => { const p = e.target.closest('[data-p]'); if (p && !p.disabled) { st.page = +p.dataset.p; load(); window.scrollTo(0, 0); return; } const c = e.target.closest('[data-no]'); if (c) { e.preventDefault(); detail(c.dataset.no, true); } };
    if (pre) { const d0 = await api('/alumni?' + qs({ kab: pre[1], limit: 1 })); st.kab = pre[1]; st.provinsi = d0.rows[0]?.provinsi || ''; }
    if (prp) st.provinsi = prp[1];
    await load();
  }
  const tglID = (t) => new Date(t + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
  async function berpulang() {
    const adm = state.user.role === 'admin'; pane.onclick = null;
    pane.innerHTML = `${adm ? '<div class="acts" style="justify-content:flex-end;margin-bottom:12px"><button class="btn" id="bp-add">' + icon('plus') + ' Tambah Alumni</button></div>' : ''}<div id="bp"><div class="skeleton">Memuat…</div></div>`;
    const load = async () => {
      const d = await api('/berpulang');
      pane.querySelector('#bp').innerHTML = d.rows.length ? `<div class="bgrid">${d.rows.map((r) => `<div class="bcard" data-id="${r.id}"><div class="bph">${r.photo ? `<img src="${photoUrl(r.photo)}" alt="${esc(r.nama)}" loading="lazy">` : `<span>${esc(r.nama.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase())}</span>`}<button type="button" class="bdoa ${r.saya ? 'on' : ''}" data-doa="${r.id}" title="Doakan almarhum" aria-pressed="${r.saya}">🤲🏻 <span>${r.n}</span></button></div>
        <div class="bin"><b>${esc(r.nama)}</b><span>${esc(angLabel(r.angkatan))}</span><span>Berpulang ${esc(tglID(r.tanggal))}</span></div>${adm ? `<span class="badm"><button type="button" class="btn sm" data-edit="${r.id}">Ubah</button><button type="button" class="btn sm" data-del="${r.id}">Hapus</button></span>` : ''}</div>`).join('')}</div>` : empty('Belum ada data', adm ? 'Tambahkan alumni yang telah berpulang lewat tombol Tambah Alumni.' : 'Belum ada alumni yang tercatat berpulang.');
      pane._rows = d.rows;
    };
    const form = async (r) => {
      const cand = r ? [] : (await api('/berpulang/kandidat')).rows; let pick = null;
      const m = modal(r ? 'Ubah data alumni berpulang' : 'Tambah alumni berpulang', `<div class="alert err" id="be" hidden></div><div class="fgrid">
        <div class="full"><label class="f">Foto</label><input class="in" type="file" id="bf" accept="image/*,.heic,.heif"><div class="small muted">Maksimal 3 MB (foto lebih besar dikompres otomatis).</div></div>
        <div class="full"><label class="f">Nama Alumni <span class="req">*</span></label>${r ? `<input class="in" value="${esc(r.nama)}" disabled>` : `<input class="in" id="bn" list="bnl" placeholder="Ketik lalu pilih nama dari daftar" autocomplete="off"><datalist id="bnl">${cand.map((u) => `<option value="${esc(u.name + (u.member_no ? ' (' + u.member_no + ')' : ''))}"></option>`).join('')}</datalist><div class="small muted">Alumni yang dipilih akan dipindah ke tab Berpulang dan akunnya dinonaktifkan.</div>`}</div>
        <div><label class="f">Angkatan <span class="req">*</span></label><select class="in" id="ba">${angOpts(r?.angkatan || '', 'Pilih angkatan…')}</select></div>
        <div><label class="f">Tanggal Berpulang <span class="req">*</span></label><input class="in" type="date" id="bt" value="${esc(r?.tanggal || '')}" max="${new Date().toISOString().slice(0, 10)}"></div></div>`,
        { footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="bs">Simpan</button>' });
      const bn = m.el.querySelector('#bn'); if (bn) bn.oninput = () => { pick = cand.find((u) => u.name + (u.member_no ? ' (' + u.member_no + ')' : '') === bn.value) || null; if (pick && pick.angkatan) m.el.querySelector('#ba').value = pick.angkatan; };
      m.el.querySelector('#bs').onclick = (e) => busy(e.currentTarget, async () => {
        const er = m.el.querySelector('#be'); er.hidden = true;
        try {
          const file = m.el.querySelector('#bf').files[0]; if (file && file.size > MAX_UPLOAD) throw new Error('Foto terlalu besar (maksimal 25 MB sebelum dikompres)');
          if (!r && !pick) throw new Error('Pilih nama alumni dari daftar'); const body = { angkatan: m.el.querySelector('#ba').value, tanggal: m.el.querySelector('#bt').value };
          if (!body.angkatan) throw new Error('Pilih angkatan'); if (!body.tanggal) throw new Error('Isi tanggal berpulang');
          const id = r ? r.id : (await api('/berpulang', { method: 'POST', body: { ...body, user_id: pick.id } })).id; if (r) await api('/berpulang/' + id, { method: 'PUT', body });
          if (file) { const fd = new FormData(); const cr = await cropCircle(await compressImage(file, 1600), true); if (!cr) return; fd.append('file', cr, 'foto.jpg'); const x = await fetch('/api/berpulang/' + id + '/foto', { method: 'POST', body: fd, credentials: 'same-origin' }); if (!x.ok) throw new Error((await x.json().catch(() => ({}))).error || 'Unggah foto gagal; data tersimpan, coba unggah ulang lewat Ubah'); }
          m.close(); toast('Data disimpan'); load();
        } catch (ex) { er.hidden = false; er.textContent = ex.message; }
      });
    };
    pane.onclick = async (e) => {
      const d = e.target.closest('[data-doa]'); if (d) { try { const x = await api('/berpulang/' + d.dataset.doa + '/doa', { method: 'POST', body: {} }); d.classList.toggle('on', x.saya); d.setAttribute('aria-pressed', x.saya); d.querySelector('span').textContent = x.n; } catch (ex) { toast(ex.message, 'error'); } return; }
      const ed = e.target.closest('[data-edit]'); if (ed) { form(pane._rows.find((r) => r.id == ed.dataset.edit)); return; }
      const dl = e.target.closest('[data-del]'); if (dl && await confirmBox({ title: 'Hapus data', message: 'Hapus alumni ini dari daftar Berpulang? Akunnya diaktifkan kembali.', confirmText: 'Hapus', danger: true })) { try { await api('/berpulang/' + dl.dataset.del, { method: 'DELETE' }); toast('Data dihapus'); load(); } catch (ex) { toast(ex.message, 'error'); } }
    };
    pane.querySelector('#bp-add')?.addEventListener('click', () => form(null)); await load();
  }
  el.querySelector('#dtabs').onclick = (e) => { const b = e.target.closest('[data-t]'); if (!b) return; el.querySelectorAll('#dtabs button').forEach((x) => x.classList.toggle('on', x === b)); b.dataset.t === 'berpulang' ? berpulang() : direktori(); };
  direktori();
  if (openNo) detail(openNo);
}
