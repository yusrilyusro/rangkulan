import { state, api, esc, icon, toast, modal, busy, confirmBox, opts, field, avatar, empty, formValues, angLabel, photoUrl } from './core.js';

const TIERS = [['Dewan', ['Dewan Pembina', 'Dewan Penasihat', 'Dewan Pengawas']], ['Pimpinan', ['Ketua Umum', 'Wakil Ketua Umum']], ['Sekretariat', ['Sekretaris Umum', 'Wakil Sekretaris']], ['Bendahara', ['Bendahara Umum', 'Wakil Bendahara']]];
const BIDANG = ['Ketua Bidang', 'Wakil Ketua Bidang', 'Anggota Bidang'];

export default async function (el, { tab } = {}) {
  el.innerHTML = `<div class="pagehead"><div><h2>Struktur Organisasi dan Angkatan</h2><p>Susunan pengurus Ikasbangsa dan penanggung jawab tiap angkatan.</p></div></div><div class="tabs" id="stabs"><button data-t="org">Organisasi</button><button data-t="angkatan">Angkatan</button></div><div id="spane"></div>`;
  const pane = el.querySelector('#spane'); const show = (t) => { el.querySelectorAll('#stabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === t)); (t === 'angkatan' ? angkatan : organisasi)(pane); };
  el.querySelector('#stabs').onclick = (e) => { const b = e.target.closest('[data-t]'); if (b) show(b.dataset.t); };
  show(tab === 'angkatan' ? 'angkatan' : 'org');
}

async function angkatan(el) {
  const admin = state.user.role === 'admin';
  async function load() {
    const d = await api('/angkatan');
    el.innerHTML = `<div class="agr">${d.rows.map((a) => `<section class="card agc"><div class="agh"><div class="aglogo">${a.logo ? `<img src="${photoUrl(a.logo)}" alt="Logo ${esc(a.nama)}">` : `<span>${esc(a.nama.split(' ').pop())}</span>`}${admin ? `<label class="aglu" title="Unggah logo">${icon('edit')}<input type="file" accept="image/png,image/jpeg,image/webp" hidden data-l="${a.angkatan}"></label>` : ''}</div><div style="flex:1"><h3 style="margin:0">${esc(a.nama)}</h3><div class="small muted">Angkatan ${a.angkatan} · ${a.jumlah == null ? 'Total belum diisi' : a.jumlah + ' alumni'}</div></div><div class="agpie" style="--p:${a.persen}" title="${a.lengkap} profil 100% dari ${a.jumlah ?? 0}"><b>${a.persen}%</b></div></div><div style="margin-bottom:8px"><a class="btn sm" href="#/alumni/angkatan=${a.angkatan}">Lihat alumni</a></div>
      ${d.jabatan.map((j) => { const xs = a.pj.filter((x) => x.jabatan === j); return `<div class="agj"><span class="small muted">${esc(j)}</span>${xs.length ? xs.map((x) => `<div class="orgc">${avatar(x.photo, x.name)}<div><b>${esc(x.name)}</b><div class="small muted">${esc(x.member_no)}</div></div>${admin ? `<span class="orga"><button class="iconbtn" data-d="${x.id}" aria-label="Hapus">${icon('x')}</button></span>` : ''}</div>`).join('') : '<div class="small muted">Belum ditetapkan</div>'}</div>`; }).join('')}
      ${admin ? `<button class="btn ghost sm" data-a="${a.angkatan}">${icon('plus')} Tetapkan</button>` : ''}</section>`).join('')}</div>`;
    el.querySelectorAll('[data-l]').forEach((i) => i.addEventListener('change', async () => { const f = i.files[0]; if (!f) return; const fd = new FormData(); fd.append('file', f); const x = await fetch('/api/angkatan/' + i.dataset.l + '/logo', { method: 'POST', body: fd, credentials: 'same-origin' }); if (x.ok) { toast('Logo tersimpan'); load(); } else toast((await x.json().catch(() => ({}))).error || 'Unggah gagal'); }));
    el.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => {
      const m = modal('Tetapkan penanggung jawab', `<div class="alert err" id="ae" hidden></div><div class="fgrid">${field('Jabatan', `<select class="in" name="jabatan">${opts(d.jabatan, d.jabatan[0])}</select>`, { req: true })}${field('Nomor Anggota', '<input class="in" name="member_no" maxlength="20">', { req: true })}</div>`, { footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="as">Simpan</button>' });
      m.el.querySelector('#as').onclick = (e) => busy(e.currentTarget, async () => { try { await api('/angkatan/pj', { method: 'POST', body: { ...formValues(m.el), angkatan: +b.dataset.a } }); m.close(); toast('Tersimpan'); load(); } catch (er) { const x = m.el.querySelector('#ae'); x.hidden = false; x.textContent = er.message; } });
    }));
    el.querySelectorAll('[data-d]').forEach((b) => b.addEventListener('click', async () => { if (!(await confirmBox({ title: 'Hapus penanggung jawab', message: 'Hapus penetapan ini?', confirmText: 'Hapus', danger: true }))) return; await api('/angkatan/pj/' + b.dataset.d, { method: 'DELETE' }); toast('Dihapus'); load(); }));
  }
  await load();
}

async function organisasi(el) {
  const admin = state.user.role === 'admin'; let period = '';
  async function load() {
    const d = await api('/struktur' + (period ? `?period=${encodeURIComponent(period)}` : '')); period = d.period;
    const node = (r) => `<div class="orgn${r.status === 'Nonaktif' ? ' off' : ''}">${avatar(r.photo, r.name, 'lg')}<b>${esc(r.name)}</b><span class="small muted">${esc(r.position)}${r.angkatan ? ` · Angk. ${esc(r.angkatan)}` : ''}</span>${admin ? `<span class="orga"><button class="iconbtn" data-e="${r.id}" aria-label="Ubah">${icon('edit')}</button><button class="iconbtn" data-d="${r.id}" aria-label="Hapus">${icon('x')}</button></span>` : ''}</div>`;
    const known = new Set([...TIERS.flatMap((t) => t[1]), ...BIDANG]); const used = new Set();
    const tiers = TIERS.map(([n, ps]) => [n, d.rows.filter((r) => !r.division && ps.includes(r.position) && used.add(r.id)).sort((a, b) => ps.indexOf(a.position) - ps.indexOf(b.position) || a.sort_no - b.sort_no)]);
    const bid = new Map(); for (const r of d.rows) if (r.division) { if (!bid.has(r.division)) bid.set(r.division, []); bid.get(r.division).push(r); used.add(r.id); }
    const lain = d.rows.filter((r) => !used.has(r.id));
    const chart = `<div class="orgtree">${tiers.filter((t) => t[1].length).map(([n, rs]) => `<div class="orgtier"><div class="orgtl">${n}</div><div class="orgrow">${rs.map(node).join('')}</div></div>`).join('')}
      ${bid.size ? `<div class="orgtier"><div class="orgtl">Bidang</div><div class="orgrow top">${[...bid].map(([g, rs]) => `<div class="orgbid"><h4>${esc(g)}</h4>${rs.sort((a, b) => BIDANG.indexOf(a.position) - BIDANG.indexOf(b.position) || a.sort_no - b.sort_no).map(node).join('')}</div>`).join('')}</div></div>` : ''}
      ${lain.length ? `<div class="orgtier"><div class="orgtl">Lainnya</div><div class="orgrow">${lain.map(node).join('')}</div></div>` : ''}</div>`;
    el.innerHTML = `<div class="toolbar">${d.periods.length ? `<div><label class="f">Periode</label><select class="in" id="sp">${opts(d.periods, period)}</select></div>` : ''}<div class="sp"></div>${admin ? `<button class="btn" id="add">${icon('plus')} Tambah pengurus</button>` : ''}</div>
      ${d.rows.length ? chart
        : empty('Belum ada data kepengurusan', admin ? 'Klik “Tambah pengurus” untuk mengisi susunan pengurus periode pertama.' : 'Susunan pengurus akan tampil di sini setelah diisi administrator.')}`;
    el.querySelector('#sp')?.addEventListener('change', (e) => { period = e.target.value; load(); });
    el.querySelector('#add')?.addEventListener('click', () => form(null, d));
    el.querySelectorAll('[data-e]').forEach((b) => b.addEventListener('click', () => form(d.rows.find((x) => x.id === +b.dataset.e), d)));
    el.querySelectorAll('[data-d]').forEach((b) => b.addEventListener('click', async () => { const r = d.rows.find((x) => x.id === +b.dataset.d); if (!(await confirmBox({ title: 'Hapus pengurus', message: `Hapus <b>${esc(r.name)}</b> (${esc(r.position)}) dari periode ${esc(r.period)}?`, confirmText: 'Hapus', danger: true }))) return; await api('/struktur/' + r.id, { method: 'DELETE' }); toast('Pengurus dihapus'); load(); }));
  }
  function form(r, d) {
    const m = modal(r ? 'Ubah pengurus' : 'Tambah pengurus', `<div class="alert err" id="se" hidden></div><div class="fgrid">
      ${field('Periode', `<input class="in" name="period" value="${esc(r?.period || period || '')}" placeholder="mis. 2024-2027" maxlength="12">`, { req: true })}
      ${field('Jabatan', `<input class="in" name="position" list="pos" value="${esc(r?.position || '')}" maxlength="80"><datalist id="pos">${d.positions.map((p) => `<option value="${esc(p)}">`).join('')}</datalist>`, { req: true })}
      ${field('Nomor Anggota', `<input class="in" name="member_no" value="${esc(r?.member_no || '')}" placeholder="Nomor Anggota" maxlength="20">`, { hint: 'Isi bila pengurus sudah terdaftar; nama dan foto diambil otomatis.' })}
      ${field('Nama', `<input class="in" name="name" value="${esc(r?.name || '')}" maxlength="100">`, { hint: 'Wajib bila Nomor Anggota kosong.' })}
      ${field('Bidang / Divisi', `<input class="in" name="division" value="${esc(r?.division || '')}" maxlength="80" placeholder="kosongkan untuk pimpinan">`)}
      ${field('Urutan tampil', `<input class="in" type="number" name="sort_no" min="0" max="9999" value="${esc(r?.sort_no ?? 0)}">`)}
      ${field('Status', `<select class="in" name="status">${opts(['Aktif', 'Nonaktif'], r?.status || 'Aktif')}</select>`)}</div>`,
      { footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="ss">Simpan</button>' });
    m.el.querySelector('#ss').onclick = (e) => busy(e.currentTarget, async () => {
      try { await api(r ? '/struktur/' + r.id : '/struktur', { method: r ? 'PUT' : 'POST', body: formValues(m.el) }); m.close(); toast('Data kepengurusan disimpan'); load(); }
      catch (er) { const x = m.el.querySelector('#se'); x.hidden = false; x.textContent = er.message; }
    });
  }
  await load();
}
