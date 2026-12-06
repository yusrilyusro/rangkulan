import { state, api, esc, icon, toast, modal, busy, confirmBox, field, empty, fmtDate, angLabel, angOpts } from './core.js';

const HR = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const hari = (t) => `${HR[new Date(t + 'T00:00:00').getDay()]}, ${fmtDate(t)}`;
const jamTxt = (x) => (x.jam ? `${x.jam}${x.jam_selesai ? '–' + x.jam_selesai : ''} WIB` : '');

export default async function (el) {
  let when = 'mendatang';
  async function load() {
    el.innerHTML = '<div class="skeleton">Memuat agenda…</div>';
    const d = await api('/agenda?when=' + (when === 'lampau' ? 'lampau' : 'mendatang'));
    const past = when === 'lampau';
    el.innerHTML = `<div class="pagehead"><div><h2>Agenda</h2><p>Kegiatan Ikasbangsa. Konfirmasi kehadiran Anda agar panitia dapat menyiapkan acara.</p></div></div>
      <div class="toolbar"><div class="tabs" id="tg" style="margin:0;border:0"><button data-w="mendatang" class="${past ? '' : 'on'}">Mendatang</button><button data-w="lampau" class="${past ? 'on' : ''}">Sudah lewat</button></div><div class="sp"></div>${d.boleh ? `<button class="btn" id="add">${icon('plus')} Tambah agenda</button>` : ''}</div>
      ${d.rows.length ? d.rows.map(card(past)).join('') : empty(past ? 'Belum ada agenda yang lewat' : 'Belum ada agenda mendatang', d.boleh ? 'Klik “Tambah agenda” untuk membuat agenda pertama.' : 'Agenda akan tampil di sini setelah dibuat pengelola.')}`;
    el.querySelector('#tg').onclick = (e) => { const b = e.target.closest('[data-w]'); if (b) { when = b.dataset.w; load(); } };
    el.querySelector('#add')?.addEventListener('click', () => form(null));
    el.querySelectorAll('[data-rv]').forEach((b) => { b.onclick = () => busy(b, async () => { try { await api(`/agenda/${b.dataset.id}/rsvp`, b.dataset.rv === 'batal' ? { method: 'DELETE' } : { method: 'PUT', body: { status: b.dataset.rv } }); toast('Kehadiran disimpan'); load(); } catch (er) { toast(er.message, 'err'); } }); });
    el.querySelectorAll('[data-ed]').forEach((b) => { b.onclick = () => form(d.rows.find((x) => String(x.id) === b.dataset.ed)); });
    el.querySelectorAll('[data-dl]').forEach((b) => { b.onclick = async () => { if (!(await confirmBox({ title: 'Hapus agenda', message: 'Hapus agenda ini beserta data kehadirannya?', confirmText: 'Hapus', danger: true }))) return; await api('/agenda/' + b.dataset.dl, { method: 'DELETE' }); toast('Agenda dihapus'); load(); }; });
    el.querySelectorAll('[data-pt]').forEach((b) => { b.onclick = async () => { const x = await api(`/agenda/${b.dataset.pt}/peserta`); modal('Daftar kehadiran', x.rows.length ? `<table class="t"><thead><tr><th>Nama</th><th>Angkatan</th><th>Status</th></tr></thead><tbody>${x.rows.map((r) => `<tr><td>${esc(r.name)}</td><td>${esc(angLabel(r.angkatan))}</td><td>${r.status === 'hadir' ? 'Hadir' : 'Tidak hadir'}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">Belum ada yang mengisi.</p>'); }; });
  }
  const card = (past) => (x) => {
    const penuh = x.kuota && x.hadir >= x.kuota && x.saya !== 'hadir';
    const rv = past ? (x.saya ? `<span class="small muted">Anda: ${x.saya === 'hadir' ? 'hadir' : 'tidak hadir'}</span>` : '') : `<button class="btn ${x.saya === 'hadir' ? '' : 'ghost'} sm" data-rv="hadir" data-id="${x.id}" ${penuh ? 'disabled title="Kuota penuh"' : ''}>${x.saya === 'hadir' ? '✓ ' : ''}Hadir</button> <button class="btn ${x.saya === 'tidak' ? '' : 'ghost'} sm" data-rv="tidak" data-id="${x.id}">${x.saya === 'tidak' ? '✓ ' : ''}Tidak hadir</button>${x.saya ? ` <button class="btn ghost sm" data-rv="batal" data-id="${x.id}">Batalkan</button>` : ''}`;
    return `<div class="card" style="margin-bottom:12px"><div style="display:flex;gap:12px;flex-wrap:wrap;align-items:flex-start"><div style="flex:1;min-width:220px"><h3 style="margin:0 0 4px">${esc(x.judul)}</h3>
      <div class="small muted">${icon('calendar')} ${esc(hari(x.tanggal))}${x.jam ? ' · ' + esc(jamTxt(x)) : ''}${x.tempat ? ' · ' + esc(x.tempat) : ''}${x.angkatan ? ` · <b>Khusus ${esc(angLabel(x.angkatan))}</b>` : ''}</div>
      ${x.tautan ? `<div class="small" style="margin-top:4px"><a href="${esc(x.tautan)}" target="_blank" rel="noopener noreferrer">${esc(x.tautan)}</a></div>` : ''}
      ${x.deskripsi ? `<p style="margin:8px 0 0;white-space:pre-line">${esc(x.deskripsi)}</p>` : ''}</div>
      ${x.milikku ? `<div style="white-space:nowrap"><button class="btn ghost sm" data-pt="${x.id}">Peserta</button> <button class="btn ghost sm" data-ed="${x.id}">Ubah</button> <button class="btn ghost sm" data-dl="${x.id}">Hapus</button></div>` : ''}</div>
      <div style="display:flex;gap:12px;flex-wrap:wrap;align-items:center;margin-top:12px"><span class="small muted"><b>${x.hadir}</b> hadir${x.kuota ? ` dari kuota ${x.kuota}` : ''} · <b>${x.tidak}</b> tidak hadir</span><div class="sp"></div>${rv}</div></div>`;
  };
  function form(r) {
    const m = modal(r ? 'Ubah agenda' : 'Tambah agenda', `<div class="alert err" id="ae" hidden></div>${field('Judul', `<input class="in" id="aj" maxlength="120" value="${esc(r?.judul || '')}">`, { req: true })}
      <div class="grid g2" style="margin-top:12px">${field('Tanggal', `<input class="in" type="date" id="at" value="${esc(r?.tanggal || '')}">`, { req: true })}${field('Untuk angkatan', `<select class="in" id="aa">${angOpts(r?.angkatan, 'Semua angkatan')}</select>`)}
      ${field('Jam mulai', `<input class="in" type="time" id="am" value="${esc(r?.jam || '')}">`)}${field('Jam selesai', `<input class="in" type="time" id="as" value="${esc(r?.jam_selesai || '')}">`)}</div>
      <div style="height:12px"></div>${field('Tempat', `<input class="in" id="ap" maxlength="150" value="${esc(r?.tempat || '')}">`)}<div style="height:12px"></div>${field('Tautan daring', `<input class="in" id="al" maxlength="300" placeholder="https://" value="${esc(r?.tautan || '')}">`)}
      <div style="height:12px"></div>${field('Kuota hadir', `<input class="in" type="number" min="1" id="ak" value="${esc(r?.kuota ?? '')}">`, { hint: 'Kosongkan bila tanpa batas.' })}<div style="height:12px"></div>${field('Deskripsi', `<textarea class="in" id="ad" rows="4" maxlength="3000">${esc(r?.deskripsi || '')}</textarea>`)}`,
      { footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="aok">Simpan</button>' });
    m.el.querySelector('#aok').onclick = (e) => busy(e.currentTarget, async () => { const v = (i) => m.el.querySelector(i).value;
      try { await api(r ? '/agenda/' + r.id : '/agenda', { method: r ? 'PUT' : 'POST', body: { judul: v('#aj'), tanggal: v('#at'), angkatan: v('#aa'), jam: v('#am'), jam_selesai: v('#as'), tempat: v('#ap'), tautan: v('#al'), kuota: v('#ak'), deskripsi: v('#ad') } }); m.close(); toast('Agenda disimpan'); load(); }
      catch (er) { const x = m.el.querySelector('#ae'); x.hidden = false; x.textContent = er.message; } });
  }
  await load();
}
