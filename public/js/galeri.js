import { state, api, esc, icon, toast, modal, confirmBox, busy, field, fmtDate, photoUrl, avatar, badge, empty, compressImage, MAX_UPLOAD, REF, angOpts, angLabel, loadRef, can, opts } from './core.js';

const MAX_HADIR = 100;
const tempat = (x) => [x.tempat, x.kota, x.provinsi].filter(Boolean).join(', ');

export const kartu = (x, href = '#/galeri/' + x.id) => `<a class="gcard" href="${href}" data-id="${x.id}"><div class="gimg"><img src="${photoUrl(x.thumb)}" alt="${esc(x.nama_aktivitas)}" loading="lazy">${x.status && x.status !== 'Disetujui' ? `<span class="gst">${badge(x.status)}</span>` : ''}</div>
  <div class="gb"><b>${esc(x.nama_aktivitas)}</b><span class="small muted">${icon('calendar')} ${fmtDate(x.tanggal)}</span><span class="small muted">${esc(tempat(x))}</span><span class="small muted">${icon('users')} ${x.jumlah_hadir} alumni hadir</span></div></a>`;

export default async function (el, { tab: param } = {}) {
  await loadRef();
  if (/^\d+$/.test(param || '')) return detail(el, +param);
  const st = { tab: 'semua', q: '', dari: '', sampai: '', page: 1 }; let timer;
  el.innerHTML = `<div class="an-h"><h2 style="margin:0">Galeri</h2><button class="btn" id="g-add">${icon('plus')} Unggah momen</button></div>
    <div class="card" style="margin-bottom:14px"><div class="tabs" id="g-tab"></div>
      <div class="g-filter"><input class="in" id="g-q" placeholder="Cari nama aktivitas, tempat, kota…" maxlength="80"><label class="small muted">Dari <input class="in" type="date" id="g-d"></label><label class="small muted">Sampai <input class="in" type="date" id="g-s"></label></div></div>
    <div id="g-grid"></div><div id="g-pg" class="pager"></div>`;
  const $ = (s) => el.querySelector(s);
  const load = async () => {
    $('#g-grid').innerHTML = '<div class="skeleton">Memuat…</div>';
    let d; try { d = await api('/galeri?' + new URLSearchParams({ ...st, limit: 12 })); } catch (e) { $('#g-grid').innerHTML = ''; return toast(e.message, 'error'); }
    const tabs = [['semua', 'Galeri'], ['saya', 'Unggahan saya'], ...(can('admin') ? [['menunggu', `Menunggu verifikasi${d.menunggu ? ` (${d.menunggu})` : ''}`]] : [])];
    $('#g-tab').innerHTML = tabs.map(([k, l]) => `<button class="tab ${st.tab === k ? 'on' : ''}" data-t="${k}">${esc(l)}</button>`).join('');
    $('#g-grid').innerHTML = d.rows.length ? `<div class="ggrid">${d.rows.map((x) => kartu(x)).join('')}</div>` : empty('Belum ada momen', st.tab === 'semua' ? 'Belum ada momen yang disetujui untuk filter ini.' : 'Tidak ada data.');
    $('#g-pg').innerHTML = d.pages > 1 ? `<button class="btn ghost" data-p="-1" ${d.page <= 1 ? 'disabled' : ''}>‹</button><span class="small muted">Halaman ${d.page} dari ${d.pages}</span><button class="btn ghost" data-p="1" ${d.page >= d.pages ? 'disabled' : ''}>›</button>` : '';
  };
  el.onclick = (e) => { const t = e.target.closest('[data-t]'); if (t) { st.tab = t.dataset.t; st.page = 1; load(); } const p = e.target.closest('[data-p]'); if (p && !p.disabled) { st.page += +p.dataset.p; load(); window.scrollTo(0, 0); } };
  $('#g-q').oninput = (e) => { clearTimeout(timer); timer = setTimeout(() => { st.q = e.target.value.trim(); st.page = 1; load(); }, 300); };
  $('#g-d').onchange = (e) => { st.dari = e.target.value; st.page = 1; load(); }; $('#g-s').onchange = (e) => { st.sampai = e.target.value; st.page = 1; load(); };
  $('#g-add').onclick = () => unggah(() => { st.tab = 'saya'; st.page = 1; load(); });
  await load();
}

/* ---------- formulir unggah ---------- */
function unggah(done) {
  const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); let foto = null, preview = '', hadir = new Map(), prov = [], kab = new Map();
  const m = modal('Unggah momen', `<div class="alert info" style="margin:0 0 12px">Momen akan diperiksa admin sebelum tampil di galeri.</div>
    <div id="u-err" class="alert err" hidden></div>
    ${field('Foto', `<input type="file" id="u-f" accept="image/*,.heic,.heif"><div id="u-prev" style="margin-top:8px"></div>`, { req: true, hint: 'Satu foto; dikompres otomatis (maks. 3 MB).' })}
    <div style="height:12px"></div>${field('Nama aktivitas', '<input class="in" id="u-n" maxlength="120">', { req: true })}
    <div style="height:12px"></div>${field('Tanggal aktivitas', `<input class="in" type="date" id="u-t" max="${today}">`, { req: true })}
    <div style="height:12px"></div>${field('Provinsi', '<select class="in" id="u-p"><option value="">Memuat…</option></select>', { req: true })}
    <div style="height:12px"></div>${field('Kota/Kabupaten', '<select class="in" id="u-k" disabled><option value="">Pilih provinsi dahulu</option></select>', { req: true })}
    <div style="height:12px"></div>${field('Tempat aktivitas', '<input class="in" id="u-l" maxlength="150" placeholder="Contoh: Aula Kampus">', { req: true })}
    <div style="height:12px"></div>${field('Alumni yang hadir', `<div class="u-pick"><div class="g-filter"><input class="in" id="u-q" placeholder="Cari nama…" autocomplete="off"><select class="in" id="u-a">${angOpts('', 'Semua angkatan')}</select></div><div id="u-res" class="u-res"></div></div><div id="u-sel" class="u-sel"></div>`, { hint: `Opsional, maksimal ${MAX_HADIR} orang.` })}`,
    { size: 'lg', footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="u-ok">Simpan</button>' });
  const $ = (s) => m.el.querySelector(s), err = (t) => { const e = $('#u-err'); e.hidden = !t; e.textContent = t || ''; if (t) e.scrollIntoView({ block: 'nearest' }); };
  api('/wilayah').then((r) => { prov = r; $('#u-p').innerHTML = opts(r.map((x) => [x.kode, x.nama]), '', 'Pilih provinsi…'); });
  $('#u-p').onchange = async (e) => { const k = e.target.value, s = $('#u-k'); s.disabled = true; s.innerHTML = '<option value="">Memuat…</option>'; if (!k) { s.innerHTML = '<option value="">Pilih provinsi dahulu</option>'; return; } if (!kab.has(k)) kab.set(k, await api('/wilayah?parent=' + k)); s.innerHTML = opts(kab.get(k).map((x) => [x.kode, x.nama]), '', 'Pilih kota/kabupaten…'); s.disabled = false; };
  $('#u-f').onchange = async (e) => {
    const f = e.target.files[0]; foto = null; $('#u-prev').innerHTML = ''; if (!f) return;
    if (f.size > MAX_UPLOAD) { e.target.value = ''; return err('Ukuran foto maksimal 25 MB'); }
    try { foto = await compressImage(f, 1600); err(); if (preview) URL.revokeObjectURL(preview); preview = URL.createObjectURL(foto); $('#u-prev').innerHTML = `<img src="${preview}" alt="" style="max-width:100%;max-height:220px;border-radius:8px">`; } catch (x) { e.target.value = ''; err(x.message); }
  };
  const drawSel = () => { $('#u-sel').innerHTML = [...hadir.values()].map((u) => `<span class="chip">${esc(u.name)} <small>${esc(angLabel(u.angkatan))}</small><button type="button" data-rm="${u.id}" aria-label="Hapus ${esc(u.name)}">×</button></span>`).join(''); };
  const search = async () => {
    const r = (await api('/galeri/alumni?' + new URLSearchParams({ q: $('#u-q').value.trim(), angkatan: $('#u-a').value }))).rows;
    $('#u-res').innerHTML = r.length ? r.map((u) => `<button type="button" class="u-it" data-add="${u.id}" ${hadir.has(u.id) ? 'disabled' : ''}>${avatar(u.photo, u.name)}<span><b>${esc(u.name)}</b><br><small class="muted">${esc(angLabel(u.angkatan))}</small></span></button>`).join('') : '<div class="small muted" style="padding:8px">Tidak ditemukan</div>';
    $('#u-res')._rows = new Map(r.map((u) => [u.id, u]));
  };
  let tm; $('#u-q').oninput = () => { clearTimeout(tm); tm = setTimeout(() => search().catch(() => {}), 250); }; $('#u-a').onchange = () => search().catch(() => {}); search().catch(() => {});
  m.el.addEventListener('click', (e) => {
    const a = e.target.closest('[data-add]'); if (a && !a.disabled) { if (hadir.size >= MAX_HADIR) return toast(`Maksimal ${MAX_HADIR} alumni`, 'warn'); const u = $('#u-res')._rows.get(+a.dataset.add); if (u) { hadir.set(u.id, u); a.disabled = true; drawSel(); } }
    const x = e.target.closest('[data-rm]'); if (x) { hadir.delete(+x.dataset.rm); drawSel(); search().catch(() => {}); }
  });
  $('#u-ok').onclick = (e) => busy(e.currentTarget, async () => {
    err(); const n = $('#u-n').value.trim(), t = $('#u-t').value, p = $('#u-p').value, k = $('#u-k').value, l = $('#u-l').value.trim();
    if (!foto) return err('Foto wajib diunggah'); if (!n) return err('Nama aktivitas wajib diisi'); if (!t) return err('Tanggal aktivitas wajib diisi'); if (t > today) return err('Tanggal aktivitas tidak boleh di masa depan');
    if (!p) return err('Provinsi wajib dipilih'); if (!k) return err('Kota/Kabupaten wajib dipilih'); if (!l) return err('Tempat aktivitas wajib diisi');
    if (foto.size > 3 * 1024 * 1024) return err('Ukuran foto maksimal 3 MB');
    const fd = new FormData(); fd.append('nama_aktivitas', n); fd.append('tanggal', t); fd.append('prov_kode', p); fd.append('kab_kode', k); fd.append('tempat', l); fd.append('hadir', JSON.stringify([...hadir.keys()])); fd.append('foto', foto, 'momen.jpg');
    try {
      const r = await fetch('/api/galeri', { method: 'POST', body: fd, credentials: 'same-origin' }); const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'Unggah gagal');
      m.close(); toast('Momen tersimpan dan menunggu verifikasi admin'); done();
    } catch (x) { err(x.message); }
  });
  m.el.addEventListener('close', () => { if (preview) URL.revokeObjectURL(preview); });
}

/* ---------- detail ---------- */
async function detail(el, id) {
  let x; try { x = await api('/galeri/' + id); } catch (e) { el.innerHTML = `<div class="card">${empty('Momen tidak ditemukan', e.message, '<a class="btn" href="#/galeri">Kembali ke Galeri</a>')}</div>`; return; }
  const adm = can('admin');
  el.innerHTML = `<p><a href="#/galeri" class="small">← Kembali ke Galeri</a></p><div class="card gdet">
    <img class="gbig" src="${photoUrl(x.file)}" alt="${esc(x.nama_aktivitas)}">
    <div class="an-h" style="margin-top:14px"><h2 style="margin:0">${esc(x.nama_aktivitas)}</h2>${x.status !== 'Disetujui' ? badge(x.status) : ''}</div>
    <p class="muted" style="margin:6px 0">${icon('calendar')} ${fmtDate(x.tanggal)} · ${esc(tempat(x))}</p><p class="small muted">Diunggah oleh ${esc(x.pengunggah)}</p>
    ${x.status === 'Ditolak' && x.alasan_tolak ? `<div class="alert err"><b>Ditolak:</b> ${esc(x.alasan_tolak)}</div>` : ''}
    ${x.status === 'Menunggu' ? `<div class="alert info">${adm ? 'Momen ini menunggu verifikasi Anda.' : 'Menunggu verifikasi admin; belum tampil di galeri.'}</div>` : ''}
    <div class="gact">${adm && x.status === 'Menunggu' ? `<button class="btn" id="g-ok">${icon('check')} Setujui</button><button class="btn danger" id="g-no">Tolak</button>` : ''}${x.bisa_hapus ? '<button class="btn ghost" id="g-del">Hapus</button>' : ''}</div>
    <h3 class="hm-t" style="margin:16px 0 8px">${icon('users')} Alumni yang hadir (${x.hadir.length})</h3>
    ${x.hadir.length ? `<div class="agrid">${x.hadir.map((h) => `<a class="acard" href="#/alumni/${esc(h.key)}">${avatar(h.photo, h.name, 'lg')}<div class="acard-t"><b>${esc(h.name)}</b><span class="acard-a small muted">${esc(angLabel(h.angkatan))}</span></div></a>`).join('')}</div>` : '<p class="muted small">Belum ada alumni yang ditandai.</p>'}</div>`;
  const $ = (s) => el.querySelector(s);
  $('#g-ok')?.addEventListener('click', (e) => busy(e.currentTarget, async () => { try { await api(`/galeri/${id}/approve`, { method: 'POST', body: {} }); toast('Momen disetujui'); detail(el, id); } catch (er) { toast(er.message, 'error'); } }));
  $('#g-no')?.addEventListener('click', async () => { const a = await confirmBox({ title: 'Tolak momen', message: 'Pengunggah akan melihat alasan penolakan.', confirmText: 'Tolak', danger: true, reasonLabel: 'Alasan penolakan' }); if (!a) return; try { await api(`/galeri/${id}/reject`, { method: 'POST', body: { alasan: a } }); toast('Momen ditolak'); detail(el, id); } catch (er) { toast(er.message, 'error'); } });
  $('#g-del')?.addEventListener('click', async () => { if (!(await confirmBox({ title: 'Hapus momen', message: 'Foto dan data momen ini dihapus permanen.', confirmText: 'Hapus', danger: true }))) return; try { await api('/galeri/' + id, { method: 'DELETE' }); toast('Momen dihapus'); location.hash = '#/galeri'; } catch (er) { toast(er.message, 'error'); } });
}
