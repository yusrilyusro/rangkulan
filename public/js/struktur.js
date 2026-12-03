import { state, api, esc, icon, toast, modal, busy, confirmBox, opts, field, avatar, empty, formValues } from './core.js';

export default async function (el) {
  const admin = state.user.role === 'admin'; let period = '';
  async function load() {
    const d = await api('/struktur' + (period ? `?period=${encodeURIComponent(period)}` : '')); period = d.period;
    const groups = new Map(); for (const r of d.rows) { const k = r.division || 'Pimpinan'; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
    el.innerHTML = `<div class="pagehead"><div><h2>Struktur Kepengurusan</h2><p>Susunan pengurus Ikasbangsa per periode.</p></div></div>
      <div class="toolbar">${d.periods.length ? `<div><label class="f">Periode</label><select class="in" id="sp">${opts(d.periods, period)}</select></div>` : ''}<div class="sp"></div>${admin ? `<button class="btn" id="add">${icon('plus')} Tambah pengurus</button>` : ''}</div>
      ${d.rows.length ? [...groups].map(([g, rows]) => `<section class="card" style="margin-bottom:16px"><h3>${esc(g)}</h3><div class="org">${rows.map((r) => `<div class="orgc${r.status === 'Nonaktif' ? ' off' : ''}">${avatar(r.photo, r.name)}<div><b>${esc(r.name)}</b><div class="small muted">${esc(r.position)}${r.angkatan ? ` · Angkatan ${esc(r.angkatan)}` : ''}</div></div>${admin ? `<span class="orga"><button class="iconbtn" data-e="${r.id}" aria-label="Ubah">${icon('edit')}</button><button class="iconbtn" data-d="${r.id}" aria-label="Hapus">${icon('x')}</button></span>` : ''}</div>`).join('')}</div></section>`).join('')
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
      ${field('Nomor Anggota', `<input class="in" name="member_no" value="${esc(r?.member_no || '')}" placeholder="IKB-2015-0001" maxlength="20">`, { hint: 'Isi bila pengurus sudah terdaftar; nama dan foto diambil otomatis.' })}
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
