import { state, api, esc, icon, avatar, angLabel, modal, toast, busy, confirmBox, fmtDate } from './core.js';

const BLN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const HARI = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const CAKE = '<svg class="cal-i cake" viewBox="0 0 24 24" aria-label="Ulang tahun"><path d="M12 3c.9 1 .9 1.8 0 2.6-.9-.8-.9-1.6 0-2.6z" fill="#E8A33D"/><rect x="11.2" y="5.4" width="1.6" height="3" fill="#8A6D3B"/><rect x="5" y="9" width="14" height="4" rx="1.5" fill="#D71920"/><path d="M5 13h14v6a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19z" fill="#F4C7C3"/><path d="M5 15.2c1.5 1.2 2.5 1.2 3.5 0s2-1.2 3.5 0 2.5 1.2 3.5 0 2-1.2 3.5 0" stroke="#D71920" stroke-width="1.2" fill="none"/></svg>';
const STAR = '<svg class="cal-i star" viewBox="0 0 24 24" aria-label="Kegiatan Ikasbangsa"><path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9z" fill="#E8B923" stroke="#B8860B" stroke-width="1"/></svg>';
const pad = (n) => String(n).padStart(2, '0');

const HR = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
export default async function (el) {
  const p = state.progress || { pct: 0, complete: false }; const n = new Date();
  el.innerHTML = `<div class="hm-hero"><div class="hm-d">${HR[n.getDay()]}, ${n.getDate()} ${BLN[n.getMonth()]} ${n.getFullYear()}</div><h2>Selamat Datang, ${esc(state.user.name)}!</h2><p>Saling asah, asih, dan asuh dalam satu rangkulan</p></div>
    ${p.complete ? '' : `<div class="card hm-prog"><div><b>Lengkapi profil Anda</b><div class="small muted">Profil Anda ${p.pct}% lengkap. Profil yang lengkap membantu teman seangkatan menemukan Anda.</div><div class="pf-bar" style="margin-top:8px"><i style="width:${p.pct}%"></i></div></div><a class="btn" href="#/profile">${icon('edit')} Lengkapi sekarang</a></div>`}
    <section id="an" style="margin-bottom:20px"></section><section id="kal"></section>`;
  pengumuman(el.querySelector('#an'));
  kalender(el.querySelector('#kal'));
}

/* ---------- pengumuman ---------- */
async function pengumuman(box) {
  let all = false;
  const load = async () => {
    let d; try { d = await api('/pengumuman'); } catch (e) { box.innerHTML = ''; return; }
    const rows = all ? d.rows : d.rows.slice(0, 3);
    box.innerHTML = `<div class="card"><div class="an-h"><h3 class="hm-t">${icon('megaphone')} Pengumuman</h3>${d.boleh ? `<button class="btn" id="an-add">${icon('plus')} Tambah pengumuman</button>` : ''}</div>
      ${rows.length ? rows.map((x) => `<article class="an-i ${x.sematkan ? 'pin' : ''}"><div class="an-t"><b>${esc(x.judul)}</b>${x.sematkan ? '<span class="badge b-gold">Disematkan</span>' : ''}</div>
        <div class="small muted">${esc(x.author_name || '')} · ${esc(fmtDate(x.created_at))}</div><p class="an-b">${esc(x.isi)}</p>
        ${x.milikku ? `<div class="an-a"><button class="btn ghost sm" data-ed="${x.id}">Ubah</button><button class="btn ghost sm" data-dl="${x.id}">Hapus</button></div>` : ''}</article>`).join('') : '<p class="muted" style="margin:12px 0 0">Belum ada pengumuman.</p>'}
      ${d.rows.length > 3 ? `<button class="btn ghost" id="an-all" style="margin-top:12px">${all ? 'Tampilkan lebih sedikit' : `Lihat semua (${d.rows.length})`}</button>` : ''}</div>`;
    const form = (x) => { const m = modal(x ? 'Ubah pengumuman' : 'Tambah pengumuman', `<div class="alert err" id="ae" hidden></div><label class="f">Judul</label><input class="in" id="aj" maxlength="120" value="${esc(x?.judul || '')}" placeholder="mis. Lowongan: Analis Data di ..."><label class="f" style="margin-top:12px">Isi</label><textarea class="in" id="ai" rows="7" maxlength="3000">${esc(x?.isi || '')}</textarea><label style="display:flex;gap:8px;align-items:center;margin-top:12px"><input type="checkbox" id="as" ${x?.sematkan ? 'checked' : ''}> Sematkan di atas</label>`, { footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="aok">Simpan</button>' });
      m.el.querySelector('#aok').onclick = (e) => busy(e.currentTarget, async () => { try { await api(x ? '/pengumuman/' + x.id : '/pengumuman', { method: x ? 'PUT' : 'POST', body: { judul: m.el.querySelector('#aj').value, isi: m.el.querySelector('#ai').value, sematkan: m.el.querySelector('#as').checked } }); m.close(); toast('Pengumuman disimpan'); load(); } catch (er) { const z = m.el.querySelector('#ae'); z.hidden = false; z.textContent = er.message; } }); };
    box.querySelector('#an-add')?.addEventListener('click', () => form(null));
    box.querySelector('#an-all')?.addEventListener('click', () => { all = !all; load(); });
    box.querySelectorAll('[data-ed]').forEach((b) => { b.onclick = () => form(d.rows.find((x) => String(x.id) === b.dataset.ed)); });
    box.querySelectorAll('[data-dl]').forEach((b) => { b.onclick = async () => { if (!(await confirmBox({ title: 'Hapus pengumuman', message: 'Hapus pengumuman ini?', confirmText: 'Hapus', danger: true }))) return; try { await api('/pengumuman/' + b.dataset.dl, { method: 'DELETE' }); toast('Pengumuman dihapus'); load(); } catch (er) { toast(er.message, 'error'); } }; });
  };
  load();
}

/* ---------- kalender ---------- */
async function kalender(box) {
  const now = new Date(); let y = now.getFullYear(), m = now.getMonth() + 1; const todayKey = `${y}-${pad(m)}-${pad(now.getDate())}`; let sel = now.getDate();
  const draw = async () => {
    box.innerHTML = '<div class="card"><div class="skeleton">Memuat kalender…</div></div>';
    let ul, kg; try { [ul, kg] = await Promise.all([api('/ulang-tahun?bulan=' + m), api(`/kegiatan?bulan=${y}-${pad(m)}`)]); } catch (e) { box.innerHTML = ''; return; }
    const ulBy = {}, kgBy = {}; ul.rows.forEach((r) => { (ulBy[Number(r.tanggal)] ||= []).push(r); }); kg.rows.forEach((r) => { (kgBy[Number(r.tanggal.slice(8))] ||= []).push(r); });
    const first = (new Date(y, m - 1, 1).getDay() + 6) % 7, days = new Date(y, m, 0).getDate(); let cells = '';
    for (let i = 0; i < first; i++) cells += '<div class="cal-c off"></div>';
    for (let d = 1; d <= days; d++) { const key = `${y}-${pad(m)}-${pad(d)}`;
      cells += `<button class="cal-c ${key === todayKey ? 'today' : ''} ${d === sel ? 'sel' : ''}" data-d="${d}" aria-label="${d} ${BLN[m - 1]}"><span class="cal-n">${d}</span><span class="cal-ic">${ulBy[d] ? CAKE : ''}${kgBy[d] ? STAR : ''}</span></button>`; }
    box.innerHTML = `<div class="card"><div class="an-h"><h3 class="hm-t">${icon('calendar')} Kalender</h3></div>
      <div class="cal-nav"><button class="cal-b" id="cp" aria-label="Bulan sebelumnya">‹</button><b>${BLN[m - 1]} ${y}</b><span><button class="cal-b txt" id="ct">Hari ini</button><button class="cal-b" id="cn" aria-label="Bulan berikutnya">›</button></span></div>
      <div class="cal-g">${HARI.map((h) => `<div class="cal-h">${h}</div>`).join('')}${cells}</div>
      <div class="cal-lg small muted"><span>${CAKE} Ulang tahun</span><span>${STAR} Kegiatan Ikasbangsa</span></div><div id="cal-dt"></div></div>`;
    box.querySelector('#cp').onclick = () => { m--; if (m < 1) { m = 12; y--; } sel = 1; draw(); };
    box.querySelector('#cn').onclick = () => { m++; if (m > 12) { m = 1; y++; } sel = 1; draw(); };
    box.querySelector('#ct').onclick = () => { y = now.getFullYear(); m = now.getMonth() + 1; sel = now.getDate(); draw(); };
    box.querySelectorAll('[data-d]').forEach((b) => { b.onclick = () => { sel = Number(b.dataset.d); box.querySelectorAll('.cal-c.sel').forEach((x) => x.classList.remove('sel')); b.classList.add('sel'); hari(); }; });
    const hari = () => { const lahir = ulBy[sel] || [], giat = kgBy[sel] || [];
      const body = `${giat.map((k) => `<div class="cal-r">${STAR}<div><b>${esc(k.judul)}</b><div class="small muted">${esc([k.jam, k.tempat].filter(Boolean).join(' · ') || 'Waktu dan tempat menyusul')}</div>${k.keterangan ? `<div class="small">${esc(k.keterangan)}</div>` : ''}</div></div>`).join('')}
        ${lahir.map((r) => `<div class="cal-r">${avatar(r.photo, r.name, 'sm')}<div style="flex:1;min-width:0"><b>${esc(r.name)}</b><div class="small muted">${esc(angLabel(r.angkatan))} · berulang tahun${r.perayaan ? ` · <span data-n="${r.id}">${r.perayaan}</span> alumni merayakan` : ` <span data-n="${r.id}"></span>`}</div></div>${r.diri ? '<span class="badge b-gray">Anda</span>' : `<button class="btn sm" data-ry="${r.id}" ${r.sudah ? 'disabled' : ''}>${r.sudah ? 'Dirayakan' : 'Rayakan'}</button>`}</div>`).join('')}`;
      const dt = box.querySelector('#cal-dt'); dt.innerHTML = `<h4 class="cal-t">${HR[new Date(y, m - 1, sel).getDay()]}, ${sel} ${BLN[m - 1]} ${y}</h4>${body.trim() ? body : '<p class="muted small" style="margin:8px 0 0">Tidak ada ulang tahun atau kegiatan pada tanggal ini.</p>'}`; dt.style.position = 'relative';
      dt.querySelectorAll('[data-ry]').forEach((b) => { b.onclick = () => busy(b, async () => { try { const r = await api('/rayakan', { method: 'POST', body: { id: Number(b.dataset.ry) } }); const o = lahir.find((x) => String(x.id) === b.dataset.ry); o.sudah = true; o.perayaan = r.jumlah; b.textContent = 'Dirayakan'; b.disabled = true; const n = dt.querySelector(`[data-n="${b.dataset.ry}"]`); if (n) { n.textContent = r.jumlah; n.parentElement.innerHTML = `${esc(angLabel(o.angkatan))} · berulang tahun · <span>${r.jumlah}</span> alumni merayakan`; } confetti(dt); } catch (er) { toast(er.message, 'error'); } }); }); };
    hari();
  };
  draw();
}
function confetti(host) {
  const c = document.createElement('div'); c.className = 'confetti'; const col = ['#D71920', '#E8B923', '#8FA8DA', '#C4B975', '#fff'];
  for (let i = 0; i < 36; i++) { const s = document.createElement('i'); s.style.cssText = `left:${Math.random() * 100}%;background:${col[i % 5]};animation-delay:${Math.random() * 0.3}s;animation-duration:${1.2 + Math.random()}s`; c.append(s); }
  host.append(c); setTimeout(() => c.remove(), 2600);
}
