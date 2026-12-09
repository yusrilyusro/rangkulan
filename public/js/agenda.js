import { refreshNotif } from './main.js';
import { flyerPicker, lightbox } from './flyer.js';
import { KI } from './home.js';
import { state, api, esc, icon, toast, modal, busy, confirmBox, field, empty, fmtDate, angLabel, angOpts, photoUrl } from './core.js';

const HR = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const hari = (t) => `${HR[new Date(t + 'T00:00:00').getDay()]}, ${fmtDate(t)}`;
export const JN = { reuni: 'Perkumpulan Besar', rapat: 'Rapat dan Diskusi', olahraga: 'Kegiatan Olahraga' };
export const bar = (x) => { const t = x.total || 0, pc = (n) => (t ? (n / t) * 100 : 0); return `<div class="ag-bar" role="img" aria-label="${x.hadir} hadir, ${x.tidak} tidak hadir, ${x.belum} belum konfirmasi dari ${t}"><i class="y" style="width:${pc(x.hadir)}%"></i><i class="n" style="width:${pc(x.tidak)}%"></i></div><div class="small muted ag-leg"><span><b class="ag-y">●</b> Hadir ${x.hadir}</span><span><b class="ag-n">●</b> Tidak hadir ${x.tidak}</span><span><b class="ag-b">●</b> Belum ${x.belum}</span><span>dari ${t} anggota</span></div>`; };
export const TM = { bus_bakauheni: 'Bus dari Pelabuhan Bakauheni', bus_bandar_lampung: 'Bus dari Bandar Lampung', pribadi: 'Kendaraan pribadi', menumpang: 'Menumpang teman' };
const jamTxt = (x) => (x.jam ? `${x.jam}${x.jam_selesai ? '–' + x.jam_selesai : ''} WIB` : '');

export default async function (el) {
  let when = 'mendatang', prompted = false, today = '';
  async function load() {
    el.innerHTML = '<div class="skeleton">Memuat agenda…</div>';
    const d = await api('/agenda?when=' + (when === 'lampau' ? 'lampau' : 'mendatang'));
    const past = when === 'lampau'; today = d.hari_ini;
    el.innerHTML = `<div class="pagehead"><div><h2>Agenda</h2><p>Kegiatan Ikasbangsa. Konfirmasi kehadiran Anda agar panitia dapat menyiapkan acara.</p></div></div>
      <div class="toolbar"><div class="tabs" id="tg" style="margin:0;border:0"><button data-w="mendatang" class="${past ? '' : 'on'}">Mendatang</button><button data-w="lampau" class="${past ? 'on' : ''}">Sudah lewat</button></div><div class="sp"></div>${d.boleh ? `<button class="btn" id="add">${icon('plus')} Tambah agenda</button>` : ''}</div>
      ${d.rows.length ? `<div class="ag-grid">${d.rows.map(card(past)).join('')}</div>` : empty(past ? 'Belum ada agenda yang lewat' : 'Belum ada agenda mendatang', d.boleh ? 'Klik “Tambah agenda” untuk membuat agenda pertama.' : 'Agenda akan tampil di sini setelah dibuat pengelola.')}`;
    el.querySelector('#tg').onclick = (e) => { const b = e.target.closest('[data-w]'); if (b) { when = b.dataset.w; load(); } };
    el.querySelector('#add')?.addEventListener('click', () => form(null));
    el.querySelectorAll('[data-rv]').forEach((b) => { b.onclick = async () => { if (b.dataset.rv === 'hadir' && !(await confirmBox({ title: 'Konfirmasi kehadiran', message: `Anda akan hadir di <b>${b.dataset.j}</b>? Kehadiran yang sudah dikonfirmasi tidak dapat dibatalkan atau diubah.`, confirmText: 'Ya, saya hadir' }))) return; busy(b, async () => { try { await api(`/agenda/${b.dataset.id}/rsvp`, { method: 'PUT', body: { status: b.dataset.rv } }); toast('Kehadiran disimpan'); refreshNotif(); if (b.dataset.rv === 'hadir' && b.dataset.k === 'reuni') await transport(+b.dataset.id, b.dataset.j, true); load(); } catch (er) { toast(er.message, 'err'); } }); }; });
    el.querySelectorAll('[data-ed]').forEach((b) => { b.onclick = () => form(d.rows.find((x) => String(x.id) === b.dataset.ed)); });
    el.querySelectorAll('[data-dl]').forEach((b) => { b.onclick = async () => { if (!(await confirmBox({ title: 'Hapus agenda', message: 'Hapus agenda ini beserta data kehadirannya?', confirmText: 'Hapus', danger: true }))) return; await api('/agenda/' + b.dataset.dl, { method: 'DELETE' }); toast('Agenda dihapus'); load(); }; });
    el.querySelectorAll('[data-tr]').forEach((b) => { b.onclick = async () => { await transport(+b.dataset.tr, b.dataset.j, !!b.dataset.new); load(); }; });
    if (!past && !prompted) { const w = d.rows.find((x) => x.butuh_transport); if (w) { prompted = true; transport(w.id, w.judul, true).then(load); } }
    el.querySelectorAll('[data-qr]').forEach((b) => { b.onclick = () => showQr(+b.dataset.qr, b.dataset.j); });
    el.querySelectorAll('[data-sc]').forEach((b) => { b.onclick = async () => { await scan(+b.dataset.sc, b.dataset.j); load(); }; });
    el.querySelectorAll('[data-open]').forEach((c) => { c.onclick = (e) => { if (!e.target.closest('button,a')) detail(+c.dataset.open, load); }; });
  }
  const presBtn = (x) => `${x.pic ? `<button class="btn sm ag-hadir" data-qr="${x.id}" data-j="${esc(x.judul)}">${icon('grid')} Tampilkan QR Presensi</button>` : ''}${x.presensi_at ? `<span class="badge b-ok">✓ Presensi ${esc(x.presensi_at.slice(11, 16))}</span>` : x.saya === 'hadir' ? `<button class="btn sm ag-hadir" data-sc="${x.id}" data-j="${esc(x.judul)}">Presensi</button>` : ''}`;
  const card = (past) => (x) => {
    const penuh = x.kuota && x.hadir >= x.kuota && x.saya !== 'hadir';
    const rv = past ? (x.saya ? `<span class="small muted">Anda: ${x.saya === 'hadir' ? 'hadir' : 'tidak hadir'}</span>` : '') : x.saya === 'hadir' ? `<span class="badge b-ok">✓ Anda hadir</span>${x.jenis === 'reuni' ? (x.butuh_transport ? ` <button class="btn sm ag-hadir" data-tr="${x.id}" data-j="${esc(x.judul)}" data-new="1">Isi kebutuhan transportasi</button>` : ` <span class="small muted">${esc(TM[x.t_moda] || '')}</span> <button class="btn ghost sm" data-tr="${x.id}" data-j="${esc(x.judul)}">Ubah transportasi</button>`) : ''}` : `<button class="btn sm ag-hadir" data-rv="hadir" data-id="${x.id}" data-j="${esc(x.judul)}" data-k="${x.jenis}" ${penuh ? 'disabled title="Kuota penuh"' : ''}>Hadir</button>${x.saya === 'tidak' ? '<span class="badge b-gray">Anda: tidak hadir</span>' : `<button class="btn ghost sm" data-rv="tidak" data-id="${x.id}">Tidak hadir</button>`}`;
    const poster = x.foto ? `<img src="${photoUrl(x.foto)}" alt="Poster ${esc(x.judul)}" loading="lazy">` : `<div class="ag-ph">${KI[x.jenis] || KI.reuni}<b>${esc(x.judul)}</b></div>`;
    return `<div class="card ag-card" data-open="${x.id}"><div class="ag-poster">${poster}</div><div class="ag-body"><span class="badge b-gray">${esc(JN[x.jenis] || JN.reuni)}</span>${x.angkatan ? ` <span class="badge b-gold">Khusus ${esc(angLabel(x.angkatan))}</span>` : ''}<h3 class="ag-t">${esc(x.judul)}</h3>
      <div class="small muted">${icon('calendar')} ${esc(hari(x.tanggal))}${x.jam ? ' · ' + esc(jamTxt(x)) : ''}</div>${x.tempat ? `<div class="small muted ag-tp">${esc(x.tempat)}</div>` : ''}
      <div style="margin-top:8px">${bar(x)}${x.kuota ? `<div class="small muted">Kuota hadir ${x.kuota}</div>` : ''}</div><div class="ag-rv">${x.tanggal === today ? presBtn(x) : ""}${rv}</div>
      ${x.milikku ? `<div class="ag-own"><button class="btn ghost sm" data-ed="${x.id}">Ubah</button> <button class="btn ghost sm" data-dl="${x.id}">Hapus</button></div>` : ''}</div></div>`;
  };
  function form(r) {
    const m = modal(r ? 'Ubah agenda' : 'Tambah agenda', `<div class="alert err" id="ae" hidden></div>${field('Jenis agenda', `<select class="in" id="aje">${Object.entries(JN).map(([k, l]) => `<option value="${k}" ${(r?.jenis || 'reuni') === k ? 'selected' : ''}>${l}</option>`).join('')}</select>`)}<div style="height:12px"></div>${field('Judul', `<input class="in" id="aj" maxlength="120" value="${esc(r?.judul || '')}">`, { req: true })}
      <div class="grid g2" style="margin-top:12px">${field('Tanggal', `<input class="in" type="date" id="at" value="${esc(r?.tanggal || '')}">`, { req: true })}${field('Untuk angkatan', `<select class="in" id="aa">${angOpts(r?.angkatan, 'Semua angkatan')}</select>`)}
      ${field('Jam mulai', `<input class="in" type="time" id="am" value="${esc(r?.jam || '')}">`)}${field('Jam selesai', `<input class="in" type="time" id="as" value="${esc(r?.jam_selesai || '')}">`)}</div>
      <div style="height:12px"></div>${field('Tempat', `<input class="in" id="ap" maxlength="150" value="${esc(r?.tempat || '')}">`)}<div style="height:12px"></div>${field('Tautan daring', `<input class="in" id="al" maxlength="300" placeholder="https://" value="${esc(r?.tautan || '')}">`)}
      <div style="height:12px"></div>${field('Kuota hadir', `<input class="in" type="number" min="1" id="ak" value="${esc(r?.kuota ?? '')}">`, { hint: 'Kosongkan bila tanpa batas.' })}<div style="height:12px"></div><div id="afl"></div><div style="height:12px"></div>${field('Deskripsi', `<textarea class="in" id="ad" rows="4" maxlength="3000">${esc(r?.deskripsi || '')}</textarea>`)}`,
      { footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="aok">Simpan</button>' });
    const getFoto = flyerPicker(m.el.querySelector('#afl'), { foto: r?.foto, untuk: 'agenda' });
    m.el.querySelector('#aok').onclick = (e) => busy(e.currentTarget, async () => { const v = (i) => m.el.querySelector(i).value;
      try { await api(r ? '/agenda/' + r.id : '/agenda', { method: r ? 'PUT' : 'POST', body: { foto: getFoto(), jenis: v('#aje'), judul: v('#aj'), tanggal: v('#at'), angkatan: v('#aa'), jam: v('#am'), jam_selesai: v('#as'), tempat: v('#ap'), tautan: v('#al'), kuota: v('#ak'), deskripsi: v('#ad') } }); m.close(); toast('Agenda disimpan'); load(); }
      catch (er) { const x = m.el.querySelector('#ae'); x.hidden = false; x.textContent = er.message; } });
  }
  function impor(x, done) {
    const m = modal('Impor konfirmasi: ' + x.judul, `<div class="alert err" id="ie" hidden></div><p class="small muted" style="margin-top:0">Tempel nama dipisah koma atau baris baru. Nama dicocokkan dengan data anggota (tanpa peka huruf/tanda baca). Kehadiran yang sudah “hadir” tidak diturunkan.</p>${field('Hadir', '<textarea class="in" id="ih" rows="5"></textarea>')}<div style="height:10px"></div>${field('Tidak hadir', '<textarea class="in" id="it" rows="5"></textarea>')}<div id="ir" class="small" style="margin-top:10px"></div>`, { footer: '<button class="btn ghost" data-close>Tutup</button><button class="btn ghost" id="ik">Periksa</button><button class="btn" id="is" disabled>Simpan</button>' });
    const run = async (simpan) => { const z = m.el.querySelector('#ie'); z.hidden = true; try { const r = await api(`/agenda/${x.id}/impor`, { method: 'POST', body: { hadir: m.el.querySelector('#ih').value, tidak: m.el.querySelector('#it').value, simpan } });
      const L = (t, o) => `<b>${t}</b>: ${o.cocok} cocok${o.tidak_ditemukan.length ? `<br>Tidak ditemukan (${o.tidak_ditemukan.length}): ${o.tidak_ditemukan.map((n) => esc(n) + (r.saran?.[n]?.length ? ` <i>(mungkin: ${r.saran[n].map(esc).join(' / ')})</i>` : ' <i>(tidak ada nama mirip)</i>')).join(', ')}` : ''}${o.ganda.length ? `<br>Nama ganda, dilewati (${o.ganda.length}): ${o.ganda.map(esc).join(', ')}` : ''}${o.konflik?.length ? `<br>Sudah hadir, dilewati (${o.konflik.length}): ${o.konflik.map(esc).join(', ')}` : ''}`;
      m.el.querySelector('#ir').innerHTML = (r.disimpan ? '<b>Tersimpan.</b><br>' : '') + L('Hadir', r.hadir) + '<br>' + L('Tidak hadir', r.tidak); m.el.querySelector('#is').disabled = r.disimpan; if (r.disimpan) { toast('Konfirmasi diimpor'); done(); } } catch (er) { z.hidden = false; z.textContent = er.message; } };
    m.el.querySelector('#ik').onclick = (e) => busy(e.currentTarget, async () => { await run(false); m.el.querySelector('#is').disabled = false; });
    m.el.querySelector('#is').onclick = (e) => busy(e.currentTarget, () => run(true));
  }
  /* layar PIC/admin: QR berganti tiap 8 detik */
  function showQr(id, judul) {
    let t, stop = false; const m = modal('QR Presensi', `<p class="small muted" style="margin-top:0">${esc(judul)}. Tunjukkan layar ini kepada tamu. QR berganti otomatis tiap 8 detik.</p><div id="qb" style="max-width:340px;margin:0 auto"><div class="skeleton">Memuat QR…</div></div><p class="small" id="qc" style="text-align:center;margin:10px 0 0"></p>`, { onClose: () => { stop = true; clearTimeout(t); } });
    const tick = async () => { if (stop) return; try { const r = await api(`/agenda/${id}/qr`); m.el.querySelector('#qb').innerHTML = r.svg; m.el.querySelector('#qb svg').style.cssText = 'width:100%;height:auto;display:block'; m.el.querySelector('#qc').innerHTML = `<b>${r.jumlah}</b> orang sudah presensi`; t = setTimeout(tick, Math.max(500, r.ms_next)); } catch (er) { m.el.querySelector('#qb').innerHTML = `<div class="alert err">${esc(er.message)}</div>`; } };
    tick();
  }
  /* layar anggota: pindai QR lewat kamera, lalu tampilkan hasil presensi */
  async function scan(id, judul) {
    if (state.user.role !== 'admin' && state.progress && !state.progress.complete) { const m = modal('Lengkapi profil dahulu', '<p>Presensi hanya dapat dilakukan setelah profil Anda 100% lengkap.</p>', { footer: '<button class="btn ghost" data-close>Tutup</button><a class="btn" href="#/profile" data-close>Lengkapi profil</a>' }); return new Promise((r) => { m.el.addEventListener('close', r); }); }
    return new Promise((resolve) => {
      let stream, stop = false; const m = modal('Presensi: ' + judul, `<div id="sb"><p class="small muted" style="margin-top:0">Arahkan kamera ke QR yang ditampilkan panitia.</p><video id="sv" playsinline muted style="width:100%;border-radius:12px;background:#000;min-height:220px"></video><canvas id="sc" hidden></canvas><div class="alert err" id="se" hidden style="margin-top:10px"></div></div>`, { onClose: () => { stop = true; stream?.getTracks().forEach((x) => x.stop()); resolve(); } });
      const $ = (i) => m.el.querySelector(i), err = (t) => { $('#se').hidden = false; $('#se').textContent = t; };
      const done = (r) => { stop = true; stream?.getTracks().forEach((x) => x.stop()); $('#sb').innerHTML = `<div style="text-align:center"><div style="font-size:44px;color:#2E9E5B">✓</div><h3 style="margin:4px 0">${r.sudah ? 'Anda sudah presensi' : 'Berhasil presensi'}</h3><table class="t" style="text-align:left;margin-top:10px"><tbody><tr><td class="muted">Nama</td><td><b>${esc(r.nama)}</b></td></tr><tr><td class="muted">Angkatan</td><td>${esc(r.angkatan)}</td></tr><tr><td class="muted">Acara</td><td>${esc(r.acara)}</td></tr><tr><td class="muted">Jam presensi</td><td>${esc(r.jam)} WIB</td></tr></tbody></table></div>`; m.el.querySelector('.mf')?.remove(); };
      (async () => {
        try {
          if (!window.jsQR) await new Promise((ok, no) => { const sc = document.createElement('script'); sc.src = '/vendor/jsQR.js'; sc.onload = ok; sc.onerror = () => no(new Error('Pemindai gagal dimuat')); document.head.append(sc); });
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }); const v = $('#sv'); v.srcObject = stream; await v.play(); const cv = $('#sc'), cx = cv.getContext('2d', { willReadFrequently: true });
          let busyPost = false; const loop = async () => { if (stop) return; if (!busyPost && v.videoWidth) { cv.width = v.videoWidth; cv.height = v.videoHeight; cx.drawImage(v, 0, 0); const c = window.jsQR(cx.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height); if (c && c.data.startsWith('RP1.')) { busyPost = true; try { done(await api(`/agenda/${id}/presensi`, { method: 'POST', body: { token: c.data } })); return; } catch (er) { err(er.message); setTimeout(() => { busyPost = false; }, 2500); } } } requestAnimationFrame(loop); };
          loop();
        } catch (er) { err(er.name === 'NotAllowedError' ? 'Izin kamera ditolak. Aktifkan izin kamera pada browser lalu coba lagi.' : (er.message || 'Kamera tidak tersedia. Gunakan HP dengan kamera dan koneksi HTTPS.')); }
      })();
    });
  }
  /* form kebutuhan transportasi; wajib (tidak bisa ditutup) sampai tersimpan bila belum pernah diisi */
  async function transport(id, judul, wajib) {
    const cur = (await api(`/agenda/${id}/transport`)).transport; if (cur) wajib = false;
    return new Promise((resolve) => {
      const sel = (i, l, o, v, ph = 'Pilih…') => field(l, `<select class="in" id="${i}"><option value="">${ph}</option>${o.map(([k, t]) => `<option value="${esc(k)}" ${String(v) === String(k) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`, { req: true });
      const m = modal('Kebutuhan transportasi', `<p class="small muted" style="margin-top:0">${esc(judul)}. Panitia menyediakan bus dari Pelabuhan Bakauheni dan Bandar Lampung. ${wajib ? 'Mohon lengkapi untuk menyelesaikan konfirmasi.' : ''}</p><div class="alert err" id="te" hidden></div>
        ${sel('tm', 'Transportasi menuju lokasi', Object.entries(TM), cur?.moda)}
        <div id="tmn" hidden><div style="height:12px"></div>${field('Menumpang pada', '<div style="position:relative"><input class="in" id="tq" placeholder="Ketik nama teman…" autocomplete="off"><div id="tls" class="ag-ls" hidden></div></div>', { req: true, hint: 'Pilih dari teman yang sudah hadir. Jika tidak ada, pilih “Lainnya” untuk memakai nama yang Anda ketik.' })}</div>
        <div id="tp" hidden><div style="height:12px"></div>${sel('tk', 'Jenis kendaraan', [['motor', 'Motor'], ['mobil', 'Mobil']], cur?.kendaraan)}<div style="height:12px"></div>${sel('tt', 'Bersedia kendaraannya ditumpangi orang lain?', [['ya', 'Bersedia'], ['tidak', 'Tidak bersedia']], cur ? (cur.tumpangan ? 'ya' : 'tidak') : '')}
        <div id="tc" hidden><div style="height:12px"></div>${field('Kapasitas penumpang tambahan', `<input class="in" type="number" min="1" id="tn" value="${esc(cur?.kapasitas ?? '')}">`, { req: true, hint: 'Jumlah orang tambahan yang bisa ikut, di luar Anda.' })}<div style="margin-top:16px;padding:14px;border:1px solid var(--border);border-radius:var(--r);background:var(--bg)"><b>Titik Keberangkatan</b><p class="small muted" style="margin:2px 0 12px">Dari mana Anda berangkat dan di mana teman yang menumpang bisa menemui Anda.</p>${sel('tkb', 'Kota/Kabupaten (Lampung)', [], '', 'Memuat…')}<div style="height:12px"></div>${sel('tkc', 'Kecamatan', [], '', 'Pilih kota/kabupaten dahulu')}<div style="height:12px"></div>${field('Titik kumpul', `<input class="in" id="ttk" maxlength="120" placeholder="mis. Depan Indomaret Jl. Raya" value="${esc(cur?.titik_kumpul || '')}">`, { req: true })}</div></div></div>`,
        { dismiss: !wajib, footer: `${wajib ? '' : '<button class="btn ghost" data-close>Batal</button>'}<button class="btn" id="tok">Simpan</button>`, onClose: resolve });
      const $ = (i) => m.el.querySelector(i), v = (i) => $(i).value, opt = (list, ph, val) => `<option value="">${ph}</option>` + list.map((o) => `<option value="${esc(o.kode ?? o.id)}" ${String(val) === String(o.kode ?? o.id) ? 'selected' : ''}>${esc(o.nama ?? o.name)}</option>`).join('');
      const sync = () => { const pr = v('#tm') === 'pribadi', ya = pr && v('#tt') === 'ya'; $('#tmn').hidden = v('#tm') !== 'menumpang'; $('#tp').hidden = !pr; $('#tc').hidden = !ya; $('#tn').max = v('#tk') === 'motor' ? 1 : 12; };
      m.el.addEventListener('change', sync);
      let kab; const loadKab = async () => { kab ||= await api('/wilayah?level=kab&prov=18'); $('#tkb').innerHTML = opt(kab, 'Pilih kota/kabupaten…', cur?.kota_kode); };
      const loadKec = async (kode, val) => { $('#tkc').innerHTML = kode ? opt(await api('/wilayah?parent=' + kode), 'Pilih kecamatan…', val) : '<option value="">Pilih kota/kabupaten dahulu</option>'; };
      $('#tkb').addEventListener('change', () => loadKec(v('#tkb'))); loadKab().then(() => cur?.kota_kode && loadKec(cur.kota_kode, cur.kec_kode));
      let pick = cur?.moda === 'menumpang' ? (cur.teman_id ? { id: cur.teman_id } : { lain: cur.teman_lain }) : null, tm; $('#tq').value = pick ? (cur.teman_nama || cur.teman_lain || '') : '';
      const ls = $('#tls'), cari = async () => { const t = v('#tq').trim(), r = (await api(`/agenda/${id}/teman?q=${encodeURIComponent(t)}`)).rows;
        ls.innerHTML = r.map((x) => `<div class="ag-o" data-id="${x.id}" data-n="${esc(x.name)}">${esc(x.name)} <span class="muted small">· ${esc(angLabel(x.angkatan))}</span></div>`).join('') + (t ? `<div class="ag-o" data-lain="${esc(t)}">Lainnya: “${esc(t)}”</div>` : '') || '<div class="ag-o muted">Ketik nama teman…</div>'; ls.hidden = false; };
      $('#tq').oninput = () => { pick = null; clearTimeout(tm); tm = setTimeout(cari, 200); }; $('#tq').onfocus = cari; $('#tq').onblur = () => { ls.hidden = true; };
      ls.onmousedown = (e) => { e.preventDefault(); const o = e.target.closest('.ag-o'); if (!o) return; if (o.dataset.id) { pick = { id: +o.dataset.id }; $('#tq').value = o.dataset.n; } else if (o.dataset.lain) { pick = { lain: o.dataset.lain }; $('#tq').value = o.dataset.lain; } else return; ls.hidden = true; }; sync();
      $('#tok').onclick = (e) => busy(e.currentTarget, async () => {
        const body = { moda: v('#tm'), kendaraan: v('#tk'), tumpangan: v('#tt') === 'ya' ? true : v('#tt') === 'tidak' ? false : undefined, kapasitas: v('#tn'), kota_kode: v('#tkb'), kec_kode: v('#tkc'), titik_kumpul: v('#ttk') };
        if (body.moda === 'menumpang') { if (!pick && v('#tq').trim()) pick = { lain: v('#tq').trim() }; if (pick?.id) body.teman_id = pick.id; else body.teman_lain = pick?.lain; }
        try { await api(`/agenda/${id}/transport`, { method: 'PUT', body }); m.close(); toast('Transportasi disimpan'); refreshNotif(); }
        catch (er) { const z = $('#te'); z.hidden = false; z.textContent = er.message; }
      });
    });
  }
  /* detail agenda: hadir / tidak hadir / belum konfirmasi, per angkatan, berhalaman (data dari database) */
  async function detail(id, after) {
    const x = await api('/agenda/' + id), adm = state.user.role === 'admin'; let st = 'hadir', ang = '', page = 1;
    const m = modal(x.judul, '<div id="dt"></div>', { size: 'lg', onClose: after });
    const box = m.el.querySelector('#dt');
    async function draw() {
      const rk = adm && x.jenis === 'reuni' ? await api(`/agenda/${id}/transport-rekap`) : null;
      const rekap = rk ? `<div class="card" style="margin:12px 0;background:var(--bg)"><b>Kebutuhan transportasi</b><div class="small" style="margin-top:6px;display:flex;gap:16px;flex-wrap:wrap"><span>Bus Bakauheni: <b>${rk.bakauheni}</b></span><span>Bus Bandar Lampung: <b>${rk.bandar_lampung}</b></span><span>Menumpang teman: <b>${rk.menumpang}</b></span><span>Kendaraan pribadi: <b>${rk.pribadi}</b> (motor ${rk.motor}, mobil ${rk.mobil})</span><span>Bersedia ditumpangi: <b>${rk.bersedia}</b> (kapasitas ${rk.kapasitas})</span><span>Hadir belum mengisi: <b>${rk.belum_mengisi}</b></span></div></div>` : '';
      const pics = adm ? (await api(`/agenda/${id}/pic`)).rows : null;
      const picBox = pics ? `<div class="card" style="margin:12px 0;background:var(--bg)"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><b style="flex:1">PIC Presensi (penampil QR)</b><button class="btn ghost sm" id="pic-add">${icon('plus')} Tambah PIC</button></div>${pics.length ? `<div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap">${pics.map((p) => `<span class="badge b-gray">${esc(p.name)} <a href="#" data-pd="${p.id}" aria-label="Hapus" style="margin-left:4px">✕</a></span>`).join('')}</div>` : '<div class="small muted" style="margin-top:6px">Belum ada PIC. Admin selalu dapat menampilkan QR.</div>'}</div>` : '';
      const o = await api(`/agenda/${id}/orang?` + new URLSearchParams({ status: st, angkatan: ang, page, limit: 10 }));
      const T = [['hadir', 'Hadir', x.hadir], ['tidak', 'Tidak hadir', x.tidak], ['belum', 'Belum konfirmasi', x.belum], ['presensi', 'Presensi (scan QR)', st === 'presensi' ? o.total : '']];
      box.innerHTML = `${x.foto ? `<button class="ag-dposter" id="dpo" aria-label="Perbesar poster"><img src="${photoUrl(x.foto)}" alt="Poster ${esc(x.judul)}"></button>` : ''}<div class="small muted">${esc(JN[x.jenis] || JN.reuni)} · ${esc(hari(x.tanggal))}${x.jam ? ' · ' + esc(jamTxt(x)) : ''}${x.tempat ? ' · ' + esc(x.tempat) : ''}${x.angkatan ? ` · Khusus ${esc(angLabel(x.angkatan))}` : ''}</div>
        ${x.tautan ? `<div class="small"><a href="${esc(x.tautan)}" target="_blank" rel="noopener noreferrer">${esc(x.tautan)}</a></div>` : ''}${x.deskripsi ? `<p style="white-space:pre-line;margin:8px 0">${esc(x.deskripsi)}</p>` : ''}
        <div style="margin:12px 0">${bar(x)}</div>${rekap}${picBox}${adm ? `<button class="btn ghost sm" id="imp">Impor konfirmasi</button> <a class="btn ghost sm" href="/api/agenda/${id}/ekspor" download>${icon('download')} Ekspor Excel</a>` : ''}
        <div class="tabs" id="dtab">${T.map(([k, l, n]) => `<button data-s="${k}" class="${k === st ? 'on' : ''}">${l}${n === '' ? '' : ` (${n})`}</button>`).join('')}</div>
        <div style="margin-top:10px;max-width:320px"><select class="in" id="fa" aria-label="Filter angkatan"><option value="">Semua angkatan (${o.per_angkatan.reduce((t, p) => t + p.n, 0)})</option>${o.per_angkatan.map((p) => `<option value="${p.angkatan}" ${String(p.angkatan) === String(ang) ? 'selected' : ''}>${esc(angLabel(p.angkatan))} (${p.n})</option>`).join('')}</select></div>
        ${o.rows.length ? `<table class="t" style="margin-top:10px"><thead><tr><th>Nama</th><th>Angkatan</th>${st === 'presensi' ? '<th>Jam</th>' : ''}${adm && st !== 'presensi' ? '<th>Konfirmasi</th>' : ''}</tr></thead><tbody>${o.rows.map((r) => `<tr><td>${esc(r.name)}</td><td>${esc(angLabel(r.angkatan))}</td>${st === 'presensi' ? `<td>${esc(String(r.scan_at).slice(11, 16))}</td>` : ''}${adm && st !== 'presensi' ? `<td><select class="in" data-u="${r.id}" style="min-width:130px">${[['hadir', 'Hadir'], ['tidak', 'Tidak hadir'], ['belum', 'Belum']].map(([k, l]) => `<option value="${k}" ${k === st ? 'selected' : ''}>${l}</option>`).join('')}</select></td>` : ''}</tr>`).join('')}</tbody></table>` : '<p class="muted" style="margin:14px 0">Tidak ada data.</p>'}
        <div class="ag-pg"><button class="btn ghost sm" data-p="-1" ${page <= 1 ? 'disabled' : ''}>‹ Sebelumnya</button><span class="small muted">Halaman ${o.page} dari ${o.pages} · ${o.total} orang</span><button class="btn ghost sm" data-p="1" ${page >= o.pages ? 'disabled' : ''}>Berikutnya ›</button></div>`;
      box.querySelector('#dpo')?.addEventListener('click', () => lightbox(x.foto, x.judul));
      box.querySelector('#pic-add')?.addEventListener('click', () => { const pm = modal('Tambah PIC presensi', `<div class="alert err" id="pe" hidden></div>${field('Cari anggota', '<input class="in" id="pq" placeholder="Ketik nama atau nomor anggota…" autocomplete="off">', { req: true })}<div style="height:10px"></div>${field('Pilih anggota', '<select class="in" id="pu"><option value="">Ketik untuk mencari…</option></select>', { req: true })}`, { footer: '<button class="btn ghost" data-close>Batal</button><button class="btn" id="ps">Simpan</button>' });
        let tt; const qi = pm.el.querySelector('#pq'); qi.oninput = () => { clearTimeout(tt); tt = setTimeout(async () => { const r = await api('/users?' + new URLSearchParams({ q: qi.value, approval: 'Disetujui', limit: 20 })); pm.el.querySelector('#pu').innerHTML = '<option value="">Pilih anggota…</option>' + r.rows.map((u) => `<option value="${u.id}">${esc(u.name)} · ${esc(angLabel(u.angkatan))}</option>`).join(''); }, 250); };
        pm.el.querySelector('#ps').onclick = (e) => busy(e.currentTarget, async () => { const u = pm.el.querySelector('#pu').value; try { if (!u) throw new Error('Pilih anggota'); await api(`/agenda/${id}/pic/${u}`, { method: 'PUT' }); pm.close(); toast('PIC ditambahkan'); draw(); } catch (er) { const z = pm.el.querySelector('#pe'); z.hidden = false; z.textContent = er.message; } }); });
      box.querySelectorAll('[data-pd]').forEach((a) => { a.onclick = async (e) => { e.preventDefault(); await api(`/agenda/${id}/pic/${a.dataset.pd}`, { method: 'DELETE' }); toast('PIC dicabut'); draw(); }; });
      box.querySelector('#imp')?.addEventListener('click', () => impor(x, async () => { Object.assign(x, await api('/agenda/' + id)); draw(); }));
      box.querySelector('#dtab').onclick = (e) => { const b = e.target.closest('[data-s]'); if (b) { st = b.dataset.s; ang = ''; page = 1; draw(); } };
      box.querySelector('#fa').onchange = (e) => { ang = e.target.value; page = 1; draw(); };
      box.querySelectorAll('[data-u]').forEach((sel) => { sel.onchange = async () => { try { await api(`/agenda/${id}/rsvp/${sel.dataset.u}`, { method: 'PUT', body: { status: sel.value } }); toast('Konfirmasi diperbarui'); Object.assign(x, await api('/agenda/' + id)); draw(); } catch (er) { toast(er.message, 'err'); draw(); } }; });
      box.querySelectorAll('[data-p]').forEach((b) => { b.onclick = () => { page += +b.dataset.p; draw(); }; });
    }
    draw();
  }
  await load();
}
