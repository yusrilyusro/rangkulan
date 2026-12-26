import { state, api, esc, icon, toast, modal, confirmBox, busy, field, fmtDate, fmtDT, photoUrl, avatar, badge, empty, compressImage, MAX_UPLOAD, REF, angOpts, angLabel, loadRef, can, opts } from './core.js';

let R; // ref: jenis, status, kategori
const J = (k) => R.jenis.find((x) => x.key === k) || {};
const rp = (n) => 'Rp ' + Number(n).toLocaleString('id-ID');
const today = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
const expired = (x) => !!x.batas_waktu && x.batas_waktu < today();
const BADGES = { Terbuka: 'b-ok', Berjalan: 'b-gold', Selesai: 'b-gray', Menunggu: 'b-gold', Ditolak: 'b-err' };
const sb = (s) => `<span class="badge ${BADGES[s] || 'b-gray'}">${esc(s)}</span>`;

export const kartu = (x) => `<a class="card kb-card" href="#/kolaborasi/${x.id}">${x.foto ? `<img src="${photoUrl(x.foto)}" alt="" loading="lazy">` : ''}
  <div class="kb-b"><div class="kb-t"><span class="small muted">${esc(x.jenis_label)}</span><span>${x.moderasi !== 'Disetujui' ? sb(x.moderasi) : ''}${x.disembunyikan ? badge('Disembunyikan') : ''}${sb(x.status)}</span></div>
  <b class="kb-j">${esc(x.judul)}</b>${x.organisasi ? `<div class="small">${esc(x.organisasi)}</div>` : ''}
  <div class="small muted">${x.kategori ? esc(x.kategori) + ' · ' : ''}${x.lokasi ? esc(x.lokasi) + ' · ' : ''}${x.batas_waktu ? (expired(x) ? 'Berakhir ' : 'Hingga ') + fmtDate(x.batas_waktu) : 'Tanpa batas waktu'}</div>
  <div class="small muted">Oleh ${esc(x.pembuat)} (${esc(angLabel(x.angkatan))}) · ${x.peminat} peminat${x.kuota ? ` · kuota ${x.diterima}/${x.kuota}` : ''}</div></div></a>`;

export default async function (el, { tab: param } = {}) {
  await loadRef(); if (!R) R = await api('/kolaborasi/ref');
  if (/^\d+$/.test(param || '')) return detail(el, +param);
  if (R.jenis.some((x) => x.key === param)) return daftar(el, param);
  return hub(el);
}

/* ---------- kartu utama: 7 jenis ---------- */
async function hub(el) {
  const card = (k, l, ic, ket) => `<a class="card kb-hc" href="#/kolaborasi/${k}"><span class="kb-ic">${icon(ic)}</span><b>${esc(l)}</b><span class="small muted">${esc(ket)}</span><span class="kb-n small" data-n="${k}">&nbsp;</span></a>`;
  el.innerHTML = `<h2 style="margin:0">Ruang Kolaborasi</h2><p class="muted" style="margin:6px 0 14px">Pilih kategori untuk melihat ajakan dari sesama alumni.</p>
    <div class="kb-hub">${R.jenis.map((j) => card(j.key, j.label, j.ikon, j.ket)).join('')}</div>`;
  try {
    const d = await api('/kolaborasi/hitung');
    el.querySelectorAll('[data-n]').forEach((n) => { const k = n.dataset.n, v = k === 'saya' || k === 'ikut' ? d[k] : d.jumlah[k]; n.textContent = k === 'saya' ? (v ? `${v} ajakan` : 'Belum ada') : k === 'ikut' ? (v ? `${v} diikuti` : 'Belum ada') : v ? `${v} ajakan terbuka` : 'Belum ada ajakan'; });
  } catch (_) { el.querySelectorAll('[data-n]').forEach((n) => { n.textContent = ''; }); }
}

/* ---------- daftar ajakan untuk satu jenis (atau tab khusus: saya, ikut, menunggu) ---------- */
async function daftar(el, param) {
  const khusus = ['saya', 'ikut', 'menunggu'].includes(param); const jenis = khusus ? '' : param;
  const st = { jenis, tab: khusus ? param : 'semua', status: '', kategori: '', angkatan: '', q: '', page: 1 }; let timer;
  const adm = can('admin'); const judul = khusus ? { saya: 'Ajakan saya', ikut: 'Yang saya minati', menunggu: 'Galang dana menunggu persetujuan' }[param] : J(jenis).label;
  el.innerHTML = `<p><a href="#/kolaborasi" class="small">← Semua kategori</a></p>
    <div class="an-h"><h2 style="margin:0">${esc(judul)}</h2><span>${adm ? `<button class="btn ghost" id="kb-lap">Laporan</button> <a class="btn ghost" href="#/kolaborasi/menunggu">Galang dana menunggu</a> ` : ''}<button class="btn" id="kb-add">${icon('plus')} Buat ajakan</button></span></div>
    ${khusus ? '' : `<p class="muted small" style="margin:4px 0 0">${esc(J(jenis).ket)}</p><div class="kb-chips" id="kb-tab" style="margin-top:12px"></div>`}
    <div class="card" style="margin:14px 0"><div class="g-filter"><input class="in" id="kb-q" placeholder="Cari judul, lokasi, penyelenggara…" maxlength="80">
      <select class="in" id="kb-st" aria-label="Status">${opts(R.status, '', 'Semua status')}</select><select class="in" id="kb-kt" aria-label="Kategori">${opts(R.kategori, '', 'Semua bidang')}</select><select class="in" id="kb-an" aria-label="Angkatan">${angOpts('', 'Semua angkatan')}</select></div></div>
    <div id="kb-list"></div><div id="kb-pg" class="pager"></div>`;
  const $ = (s) => el.querySelector(s);
  const drawTab = () => { const t = $('#kb-tab'); if (t) t.innerHTML = [['semua', 'Semua'], ['saya', 'Ajakan saya'], ['ikut', 'Yang saya minati']].map(([k, l]) => `<button class="kb-chip sm ${st.tab === k ? 'on' : ''}" data-t="${k}">${l}</button>`).join(''); };
  const load = async () => {
    drawTab(); $('#kb-list').innerHTML = '<div class="skeleton">Memuat…</div>';
    let d; try { d = await api('/kolaborasi?' + new URLSearchParams({ ...st, limit: 12 })); } catch (e) { $('#kb-list').innerHTML = ''; return toast(e.message, 'error'); }
    $('#kb-list').innerHTML = d.rows.length ? `<div class="kb-grid">${d.rows.map(kartu).join('')}</div>` : empty('Belum ada ajakan', 'Belum ada ajakan untuk pilihan ini. Jadilah yang pertama membuatnya.');
    $('#kb-pg').innerHTML = d.pages > 1 ? `<button class="btn ghost" data-p="-1" ${d.page <= 1 ? 'disabled' : ''}>‹</button><span class="small muted">Halaman ${d.page} dari ${d.pages}</span><button class="btn ghost" data-p="1" ${d.page >= d.pages ? 'disabled' : ''}>›</button>` : '';
  };
  el.onclick = (e) => { const p = e.target.closest('[data-p]'); if (p && !p.disabled) { st.page += +p.dataset.p; load(); window.scrollTo(0, 0); } const t = e.target.closest('[data-t]'); if (t) { st.tab = t.dataset.t; st.page = 1; load(); } };
  $('#kb-q').oninput = (e) => { clearTimeout(timer); timer = setTimeout(() => { st.q = e.target.value.trim(); st.page = 1; load(); }, 300); };
  for (const [id, k] of [['#kb-st', 'status'], ['#kb-kt', 'kategori'], ['#kb-an', 'angkatan']]) $(id).onchange = (e) => { st[k] = e.target.value; st.page = 1; load(); };
  $('#kb-add').onclick = () => form(null, jenis, (id) => { location.hash = '#/kolaborasi/' + id; });
  $('#kb-lap')?.addEventListener('click', () => laporan(load));
  await load();
}

/* ---------- formulir buat/ubah ---------- */
function form(x, jenis0, done) {
  let foto = null; const edit = !!x;
  const m = modal(edit ? 'Ubah ajakan' : 'Buat ajakan', `<div id="f-err" class="alert err" hidden></div>
    ${field('Jenis', `<select class="in" id="f-j" ${edit ? 'disabled' : ''}>${opts(R.jenis.map((j) => [j.key, j.label]), x?.jenis || jenis0 || '', 'Pilih jenis…')}</select>`, { req: true })}
    <div id="f-note"></div><div style="height:12px"></div>${field('Judul', `<input class="in" id="f-ju" maxlength="120" value="${esc(x?.judul || '')}">`, { req: true })}
    <div style="height:12px"></div>${field('Deskripsi', `<textarea class="in" id="f-de" rows="6" maxlength="3000">${esc(x?.deskripsi || '')}</textarea>`, { req: true })}
    <div style="height:12px"></div><div id="f-dyn"></div>
    <div style="height:12px"></div>${field('Bidang', `<select class="in" id="f-ka">${opts(R.kategori, x?.kategori || '', 'Tidak ditentukan')}</select>`)}
    <div style="height:12px"></div>${field('Lokasi', `<input class="in" id="f-lo" maxlength="100" placeholder="Kota, atau Daring" value="${esc(x?.lokasi || '')}">`)}
    <div style="height:12px"></div>${field('Kontak', `<input class="in" id="f-ko" maxlength="100" placeholder="WhatsApp/email yang boleh dilihat alumni" value="${esc(x?.kontak || '')}">`)}
    ${edit ? '' : `<div style="height:12px"></div>${field('Foto (opsional)', '<input type="file" id="f-fo" accept="image/*,.heic,.heif">', { hint: 'Dikompres otomatis (maks. 3 MB).' })}`}`,
    { size: 'lg', footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="f-ok">Simpan</button>' });
  const $ = (s) => m.el.querySelector(s), err = (t) => { const e = $('#f-err'); e.hidden = !t; e.textContent = t || ''; if (t) e.scrollIntoView({ block: 'nearest' }); };
  const dyn = () => {
    const j = J($('#f-j').value); $('#f-note').innerHTML = j.moderasi ? '<div class="alert info" style="margin:8px 0 0">Galang dana diperiksa admin dulu sebelum tayang. Jelaskan penyaluran dana secara jujur dan transparan.</div>' : '';
    $('#f-dyn').innerHTML = !j.key ? '' : `${field(j.org || 'Penyelenggara', `<input class="in" id="f-or" maxlength="100" value="${esc(x?.organisasi || '')}">`)}<div style="height:12px"></div>${field(j.batas, `<input class="in" type="date" id="f-ba" min="${today()}" value="${esc(x?.batas_waktu || '')}">`)}
      <div style="height:12px"></div>${field(j.tautanLabel, `<input class="in" id="f-ta" maxlength="300" placeholder="https://" value="${esc(x?.tautan || '')}">`)}
      ${j.kuota ? `<div style="height:12px"></div>${field('Kuota peserta/relawan', `<input class="in" type="number" min="1" id="f-ku" value="${esc(x?.kuota ?? '')}">`, { hint: 'Kosongkan bila tidak dibatasi.' })}` : ''}
      ${j.dana ? `<div style="height:12px"></div>${field('Target dana (Rp)', `<input class="in" type="number" min="1" id="f-td" value="${esc(x?.target_dana ?? '')}">`)}<div style="height:12px"></div>${field('Informasi penyaluran dana', `<textarea class="in" id="f-id" rows="3" maxlength="300" placeholder="Nama penerima, bank/rekening atau tautan penggalangan resmi">${esc(x?.info_dana || '')}</textarea>`, { req: true })}` : ''}`;
  };
  $('#f-j').onchange = dyn; dyn();
  $('#f-fo')?.addEventListener('change', async (e) => { const f = e.target.files[0]; foto = null; if (!f) return; if (f.size > MAX_UPLOAD) { e.target.value = ''; return err('Ukuran foto maksimal 25 MB'); } try { foto = await compressImage(f, 1400); err(); } catch (z) { e.target.value = ''; err(z.message); } });
  $('#f-ok').onclick = (e) => busy(e.currentTarget, async () => {
    err(); const jenis = $('#f-j').value; if (!jenis) return err('Jenis wajib dipilih');
    const v = (s) => $(s)?.value.trim() ?? ''; const b = { jenis, judul: v('#f-ju'), deskripsi: v('#f-de'), kategori: v('#f-ka'), lokasi: v('#f-lo'), kontak: v('#f-ko'), organisasi: v('#f-or'), batas_waktu: v('#f-ba'), tautan: v('#f-ta'), kuota: v('#f-ku'), target_dana: v('#f-td'), info_dana: v('#f-id') };
    if (!b.judul) return err('Judul wajib diisi'); if (!b.deskripsi) return err('Deskripsi wajib diisi');
    try {
      if (edit) { const r = await api('/kolaborasi/' + x.id, { method: 'PUT', body: b }); m.close(); toast(r.moderasi === 'Menunggu' ? 'Tersimpan; menunggu persetujuan admin' : 'Perubahan tersimpan'); return done(x.id); }
      const fd = new FormData(); for (const [k, val] of Object.entries(b)) fd.append(k, val); if (foto) fd.append('foto', foto, 'foto.jpg');
      const r = await fetch('/api/kolaborasi', { method: 'POST', body: fd, credentials: 'same-origin' }); const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'Gagal menyimpan');
      m.close(); toast(d.moderasi === 'Menunggu' ? 'Terkirim; tayang setelah disetujui admin' : 'Ajakan dipublikasikan'); done(d.id);
    } catch (z) { err(z.message); }
  });
}

/* ---------- laporan (admin) ---------- */
async function laporan(after) {
  const d = await api('/kolaborasi-laporan').catch((e) => { toast(e.message, 'error'); return null; }); if (!d) return;
  const m = modal('Laporan penyalahgunaan', d.rows.length ? d.rows.map((l) => `<div class="card" style="margin-bottom:10px"><b>${esc(l.judul || '(dihapus)')}</b>${l.komentar ? `<div class="small">Komentar: “${esc(l.komentar)}”</div>` : ''}
    <div class="small muted">Alasan: ${esc(l.alasan)} · oleh ${esc(l.pelapor)} · ${fmtDT(l.created_at)}</div>
    <div class="gact"><a class="btn ghost" href="#/kolaborasi/${l.post_id}" data-close>Buka</a>${l.judul && !l.disembunyikan ? `<button class="btn danger" data-hide="${l.post_id}" data-l="${l.id}">Sembunyikan ajakan</button>` : ''}<button class="btn" data-done="${l.id}">Tutup laporan</button></div></div>`).join('') : empty('Tidak ada laporan', 'Semua laporan sudah ditangani.'), { footer: '<button class="btn ghost" data-close>Tutup</button>' });
  m.el.addEventListener('click', async (e) => {
    const h = e.target.closest('[data-hide]'), c = e.target.closest('[data-done]'); if (!h && !c) return;
    try { if (h) await api(`/kolaborasi/${h.dataset.hide}/sembunyikan`, { method: 'POST', body: {} }); await api(`/kolaborasi-laporan/${(h || c).dataset.l || c.dataset.done}/selesai`, { method: 'POST', body: {} }); toast('Laporan ditangani'); m.close(); after(); } catch (z) { toast(z.message, 'error'); }
  });
}

/* ---------- detail ---------- */
async function detail(el, id) {
  let x; try { x = await api('/kolaborasi/' + id); } catch (e) { el.innerHTML = `<div class="card">${empty('Ajakan tidak ditemukan', e.message, '<a class="btn" href="#/kolaborasi">Kembali</a>')}</div>`; return; }
  const j = J(x.jenis), again = () => detail(el, id), mine = x.milik, penuh = x.kuota && x.diterima >= x.kuota;
  const bisaMinat = !mine && x.moderasi === 'Disetujui' && !x.disembunyikan && x.status !== 'Selesai' && !expired(x) && !x.saya;
  const row = (l, v) => (v ? `<div class="kb-r"><span class="muted">${l}</span><span>${v}</span></div>` : '');
  const linkify = (u) => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(u)}</a>`;
  el.innerHTML = `<p><a href="#/kolaborasi/${x.jenis}" class="small">← ${esc(x.jenis_label)}</a></p><div class="card gdet">
    ${x.foto ? `<img class="gbig" src="${photoUrl(x.foto)}" alt="">` : ''}
    <div class="an-h" style="margin-top:12px"><div><span class="small muted">${esc(x.jenis_label)}</span><h2 style="margin:2px 0 0">${esc(x.judul)}</h2></div><span>${x.moderasi !== 'Disetujui' ? sb(x.moderasi) : ''}${x.disembunyikan ? badge('Disembunyikan') : ''}${sb(x.status)}</span></div>
    ${x.moderasi === 'Menunggu' ? `<div class="alert info">${x.admin ? 'Menunggu persetujuan Anda.' : 'Menunggu persetujuan admin; belum tampil untuk alumni lain.'}</div>` : ''}
    ${x.moderasi === 'Ditolak' && x.alasan_tolak ? `<div class="alert err"><b>Ditolak:</b> ${esc(x.alasan_tolak)}</div>` : ''}
    <div class="kb-rs">${row(j.org || 'Penyelenggara', esc(x.organisasi))}${row('Bidang', esc(x.kategori))}${row('Lokasi', esc(x.lokasi))}${row(j.batas, x.batas_waktu ? fmtDate(x.batas_waktu) + (expired(x) ? ' (berakhir)' : '') : '')}
      ${row('Kuota', x.kuota ? `${x.diterima} dari ${x.kuota} terisi` : '')}${row('Target dana', x.target_dana ? rp(x.target_dana) : '')}${row('Penyaluran dana', esc(x.info_dana).replace(/\n/g, '<br>'))}
      ${row(j.tautanLabel, x.tautan ? linkify(x.tautan) : '')}${row('Kontak', esc(x.kontak))}${row('Dibuat oleh', `${esc(x.pembuat)} (${esc(angLabel(x.angkatan))}) · ${fmtDT(x.created_at)}`)}</div>
    <p style="white-space:pre-wrap;margin:14px 0">${esc(x.deskripsi)}</p>
    ${x.jenis === 'donasi' ? '<div class="alert info small">Pastikan Anda mengenal penyelenggara sebelum berdonasi. Ikasbangsa tidak menampung dana; transaksi dilakukan langsung antara donatur dan penyelenggara. Laporkan bila ada yang mencurigakan.</div>' : ''}
    <div class="gact">
      ${bisaMinat ? `<button class="btn" id="kb-min" ${penuh ? 'disabled' : ''}>${icon('handshake')} Saya tertarik / Gabung</button>` : ''}
      ${x.saya ? `<span>${sb(x.saya.status)}</span><button class="btn ghost" id="kb-batal">Batalkan minat</button>` : ''}
      ${x.bisa_kelola ? `<button class="btn ghost" id="kb-ubah">Ubah</button><select class="in" id="kb-ganti" style="width:auto">${opts(R.status, x.status)}</select>` : ''}
      ${x.admin && x.moderasi === 'Menunggu' ? '<button class="btn" id="kb-ok">Setujui</button><button class="btn danger" id="kb-no">Tolak</button>' : ''}
      ${x.admin ? `<button class="btn ghost" id="kb-sem">${x.disembunyikan ? 'Tampilkan' : 'Sembunyikan'}</button>` : ''}
      ${x.bisa_kelola ? '<button class="btn ghost" id="kb-del">Hapus</button>' : ''}${!mine ? '<button class="btn ghost" id="kb-lap">Laporkan</button>' : ''}</div>
    <h3 class="hm-t" style="margin:18px 0 8px">${icon('users')} ${x.bisa_kelola ? `Peminat (${x.peminat_daftar.length})` : `Bergabung (${x.peminat_daftar.length})`}</h3>
    ${x.peminat_daftar.length ? x.peminat_daftar.map((p) => `<div class="kb-p">${avatar(p.photo, p.name)}<div style="flex:1;min-width:0"><b>${esc(p.name)}</b> <small class="muted">${esc(angLabel(p.angkatan))}</small>${p.pesan ? `<div class="small">${esc(p.pesan)}</div>` : ''}</div>${sb(p.status)}
      ${x.bisa_kelola ? `<select class="in" data-pu="${p.user_id}" style="width:auto">${opts(['Menunggu', 'Diterima', 'Ditolak'], p.status)}</select>` : ''}</div>`).join('') : '<p class="muted small">Belum ada.</p>'}
    <h3 class="hm-t" style="margin:18px 0 8px">Komentar (${x.komentar.length})</h3>
    ${x.komentar.map((c) => `<div class="kb-p">${avatar(c.photo, c.name)}<div style="flex:1;min-width:0"><b>${esc(c.name)}</b> <small class="muted">${esc(angLabel(c.angkatan))} · ${fmtDT(c.created_at)}</small><div style="white-space:pre-wrap">${esc(c.isi)}</div></div>
      ${c.bisa_hapus ? `<button class="btn ghost" data-cd="${c.id}" aria-label="Hapus komentar">×</button>` : `<button class="btn ghost" data-cl="${c.id}" title="Laporkan komentar">!</button>`}</div>`).join('') || '<p class="muted small">Belum ada komentar.</p>'}
    ${x.moderasi === 'Disetujui' && !x.disembunyikan ? '<div class="kb-cf"><textarea class="in" id="kb-ci" rows="2" maxlength="500" placeholder="Tulis komentar…"></textarea><button class="btn" id="kb-cs">Kirim</button></div>' : ''}</div>`;
  const $ = (s) => el.querySelector(s); const call = async (path, opt, msg) => { try { await api(`/kolaborasi/${id}${path}`, opt); if (msg) toast(msg); again(); } catch (e) { toast(e.message, 'error'); } };
  $('#kb-min')?.addEventListener('click', () => { const mm = modal('Saya tertarik', field('Pesan singkat (opsional)', '<textarea class="in" id="m-p" rows="4" maxlength="300" placeholder="Perkenalkan diri atau keahlian Anda"></textarea>'), { footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="m-ok">Kirim</button>' }); mm.el.querySelector('#m-ok').onclick = (e) => busy(e.currentTarget, async () => { mm.close(); await call('/minat', { method: 'POST', body: { pesan: mm.el.querySelector('#m-p').value } }, 'Minat Anda terkirim'); }); });
  $('#kb-batal')?.addEventListener('click', () => call('/minat', { method: 'DELETE' }, 'Minat dibatalkan'));
  $('#kb-ubah')?.addEventListener('click', () => form(x, '', again));
  $('#kb-ganti')?.addEventListener('change', (e) => call('/status', { method: 'POST', body: { status: e.target.value } }, 'Status diperbarui'));
  el.querySelectorAll('[data-pu]').forEach((s) => { s.onchange = () => call(`/minat/${s.dataset.pu}/putusan`, { method: 'POST', body: { status: s.value } }); });
  $('#kb-ok')?.addEventListener('click', (e) => busy(e.currentTarget, () => call('/approve', { method: 'POST', body: {} }, 'Ajakan disetujui')));
  $('#kb-no')?.addEventListener('click', async () => { const a = await confirmBox({ title: 'Tolak ajakan', message: 'Pembuat akan melihat alasan penolakan.', confirmText: 'Tolak', danger: true, reasonLabel: 'Alasan penolakan' }); if (a) call('/reject', { method: 'POST', body: { alasan: a.reason ?? a } }, 'Ajakan ditolak'); });
  $('#kb-sem')?.addEventListener('click', () => call('/sembunyikan', { method: 'POST', body: { sembunyikan: !x.disembunyikan } }, x.disembunyikan ? 'Ajakan ditampilkan' : 'Ajakan disembunyikan'));
  $('#kb-del')?.addEventListener('click', async () => { if (!(await confirmBox({ title: 'Hapus ajakan', message: 'Ajakan, peminat, dan komentarnya dihapus permanen.', confirmText: 'Hapus', danger: true }))) return; try { await api('/kolaborasi/' + id, { method: 'DELETE' }); toast('Ajakan dihapus'); location.hash = '#/kolaborasi'; } catch (e) { toast(e.message, 'error'); } });
  const lapor = (cid) => { const mm = modal('Laporkan', field('Alasan', '<textarea class="in" id="l-a" rows="3" maxlength="300" placeholder="Mengapa konten ini bermasalah?"></textarea>', { req: true }), { footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="l-ok">Kirim laporan</button>' }); mm.el.querySelector('#l-ok').onclick = (e) => busy(e.currentTarget, async () => { try { await api(`/kolaborasi/${id}/lapor`, { method: 'POST', body: { alasan: mm.el.querySelector('#l-a').value, komentar_id: cid } }); mm.close(); toast('Laporan terkirim ke admin'); } catch (z) { toast(z.message, 'error'); } }); };
  $('#kb-lap')?.addEventListener('click', () => lapor(null)); el.querySelectorAll('[data-cl]').forEach((b) => { b.onclick = () => lapor(+b.dataset.cl); });
  el.querySelectorAll('[data-cd]').forEach((b) => { b.onclick = () => call('/komentar/' + b.dataset.cd, { method: 'DELETE' }, 'Komentar dihapus'); });
  $('#kb-cs')?.addEventListener('click', (e) => busy(e.currentTarget, () => call('/komentar', { method: 'POST', body: { isi: $('#kb-ci').value } })));
}
