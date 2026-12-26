import { api, esc, icon, badge, listPage, empty, qs, angLabel, state, REF, modal, toast, busy } from './core.js';

export default async function (el, { embedded = false } = {}) {
  const d0 = await api('/profile-progress'); const s = d0.summary; const avg = d0.rows.length ? Math.round(d0.rows.reduce((a, r) => a + r.pct, 0) / d0.rows.length) : 0;
  const pct = (n) => (s.total ? Math.round((n / s.total) * 100) : 0);
  el.innerHTML = `${embedded ? '' : '<div class="pagehead"><div><h2>Kelengkapan Profil</h2><p>Pantau siapa yang sudah dan belum melengkapi profil.</p></div></div>'}
    <div class="card" style="margin-bottom:16px"><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><h3 style="margin:0;flex:1">Tahapan alumni</h3>${state.user.role === 'admin' ? '<button class="btn ghost sm" id="jt">Atur total alumni per angkatan</button>' : ''}</div><div id="jf" style="margin-top:12px"></div><details style="margin-top:10px"><summary class="small muted" style="cursor:pointer">Rincian per angkatan</summary><div id="jp" style="overflow:auto;margin-top:8px"></div></details></div>
    <div class="dstat" style="margin-bottom:16px"><div class="card stat"><div class="small muted">Alumni berakun</div><div class="statv">${s.total}</div><div class="small muted sb">rata-rata kelengkapan ${avg}%</div></div>
      <div class="card stat"><div class="small muted">Lengkap</div><div class="statv">${s.lengkap}</div><div class="small muted sb">${pct(s.lengkap)}% dari total</div></div>
      <div class="card stat"><div class="small muted">Belum lengkap</div><div class="statv">${s.belum_lengkap}</div></div>
      <div class="card stat"><div class="small muted">Belum mulai</div><div class="statv">${s.belum_mulai}</div></div></div>
    <div class="toolbar"><div><label class="f">Angkatan</label><select class="in" id="ak"><option value="">Semua</option></select></div><div><label class="f">Status</label><select class="in" id="st"><option value="">Semua</option>${['Lengkap', 'Belum lengkap', 'Belum mulai'].map((x) => `<option>${x}</option>`).join('')}</select></div><div class="sp"></div>
      <div class="menu-wrap"><button class="btn ghost" id="ex">${icon('download')} Ekspor</button><div class="menu" id="exm"></div></div></div>
    <div class="card flush"><div class="table-wrap" id="tb"></div></div>`;
  const all = d0.rows; const years = [...new Set(all.map((r) => r.angkatan).filter(Boolean))].sort((a, b) => a - b);
  el.querySelector('#ak').insertAdjacentHTML('beforeend', years.map((y) => `<option value="${y}">${esc(angLabel(y))}</option>`).join(''));
  /* persentase dari total angkatan; warna lembut: merah (rendah) → biru (tinggi) */
  const cell = (n, tot) => { if (!tot) return `<td>${n}</td>`; const p = Math.round((n / tot) * 100), t = Math.min(1, n / tot);
    const bg = t < 0.5 ? `rgba(214,92,92,${(0.06 + 0.16 * (1 - t * 2)).toFixed(2)})` : `rgba(59,130,246,${(0.06 + 0.16 * ((t - 0.5) * 2)).toFixed(2)})`;
    return `<td><span style="background:${bg};padding:2px 10px;border-radius:999px;display:inline-block;white-space:nowrap">${n} <span class="muted small">(${p}%)</span></span></td>`; };
  const journey = async () => {
    const a = el.querySelector('#ak').value, j = await api('/kelengkapan-journey?' + qs({ angkatan: a })), top = j.tahap[0].n || 0;
    el.querySelector('#jf').innerHTML = j.tahap.map((t, i) => { const w = top && t.n != null ? Math.min(100, Math.round((t.n / top) * 100)) : 0; return `<div style="margin-bottom:8px"><div style="display:flex;justify-content:space-between;font-size:13px"><span>${i + 1}. ${esc(t.label)}</span><b>${t.n == null ? '<span class="muted">belum diisi</span>' : t.n}${t.n != null && top ? ` <span class="muted small">(${Math.round((t.n / top) * 100)}%)</span>` : ''}</b></div><div class="pf-bar"><i style="width:${w}%"></i></div></div>`; }).join('');
    el.querySelector('#jp').innerHTML = `<table class="t"><thead><tr><th>Angkatan</th><th>Total</th><th>Di database</th><th>Akun</th><th>Masuk</th><th>Lengkap</th></tr></thead><tbody>${j.per.map((p) => `<tr><td>${esc(angLabel(p.angkatan))}</td><td>${p.total ?? '–'}</td>${['database', 'akun', 'login', 'lengkap'].map((k) => cell(p[k], p.total)).join('')}</tr>`).join('')}</tbody></table>`;
  };
  const jt = el.querySelector('#jt'); if (jt) jt.onclick = async () => {
    const { totals } = await api('/kelengkapan-total');
    const m = modal('Total alumni per angkatan', `<p class="small muted">Isi jumlah seluruh alumni tiap angkatan (termasuk yang belum terdaftar). Kosongkan bila belum diketahui.</p><div class="fgrid">${REF.ANGKATAN.map((l, i) => `<div class="field"><label class="f">${esc(l)}</label><input class="in" data-a="${i + 1}" inputmode="numeric" maxlength="5" value="${esc(totals[i + 1] ?? '')}"></div>`).join('')}</div>`, { footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="jok">Simpan</button>' });
    m.el.querySelector('#jok').onclick = (e) => busy(e.currentTarget, async () => { const t = {}; m.el.querySelectorAll('[data-a]').forEach((x) => { t[x.dataset.a] = x.value; }); try { await api('/kelengkapan-total', { method: 'PUT', body: { totals: t } }); m.close(); toast('Total tersimpan'); journey(); } catch (x) { toast(x.message, 'error'); } });
  };
  const draw = () => {
    const a = el.querySelector('#ak').value, st = el.querySelector('#st').value; const rows = all.filter((r) => (!a || String(r.angkatan) === a) && (!st || r.status === st));
    el.querySelector('#tb').innerHTML = rows.length ? `<table class="t"><thead><tr><th>Nama</th><th>Angkatan</th><th>Status</th><th>Kelengkapan</th><th>Yang belum diisi</th><th></th></tr></thead><tbody>${rows.map((r) => `<tr><td><b>${esc(r.name)}</b><div class="small muted">${esc(r.member_no)}</div></td><td>${esc(angLabel(r.angkatan))}</td><td>${badge(r.status)}</td>
      <td style="min-width:120px"><div class="pf-bar"><i style="width:${r.pct}%"></i></div><div class="small muted">${r.pct}%</div></td><td class="small">${esc(r.missing.slice(0, 3).join(', '))}${r.missing.length > 3 ? ` <span class="muted">+${r.missing.length - 3}</span>` : ''}</td>
      <td><a class="btn ghost sm" href="#/alumni/${esc(r.member_no || "ID" + r.id)}">Lihat</a></td></tr>`).join('')}</tbody></table>` : empty('Tidak ada data', 'Ubah filter untuk melihat alumni lain.');
    el.querySelector('#exm').innerHTML = [['xlsx', 'Excel (.xlsx)'], ['pdf', 'PDF (.pdf)'], ['csv', 'CSV (.csv)']].map(([f, l]) => `<a href="/api/profile-progress/export?${qs({ angkatan: a, format: f })}" download>${icon('file')} ${l}</a>`).join('');
  };
  el.querySelector('#ak').addEventListener('change', journey); el.querySelectorAll('#ak,#st').forEach((x) => x.addEventListener('change', draw)); journey(); el.querySelector('#ex').onclick = (e) => { e.stopPropagation(); el.querySelector('#exm').classList.toggle('open'); };
  document.addEventListener('click', () => el.querySelector('#exm')?.classList.remove('open'), { once: false }); draw();
}
