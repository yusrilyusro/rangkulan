import { esc, modal, toast, compressImage, MAX_UPLOAD, photoUrl } from './core.js';

/* flyer/poster: pilih foto (dikompres di peramban, maks 3 MB), unggah segera, pratinjau; mengembalikan pembaca nilai: undefined = tidak diubah, '' = dihapus, nama berkas = baru */
export function flyerPicker(host, { foto, untuk }) {
  let val; let cur = foto || '';
  const draw = (busyMsg = '') => {
    host.innerHTML = `<label class="f">Foto / flyer (opsional)</label><div class="fl-pick">${cur ? `<img src="${photoUrl(cur)}" alt="Pratinjau flyer">` : '<div class="fl-empty">Belum ada foto</div>'}
      <div class="fl-act"><label class="btn ghost sm" style="cursor:pointer">${cur ? 'Ganti foto' : 'Pilih foto'}<input type="file" accept="image/*" hidden></label>${cur ? '<button type="button" class="btn ghost sm" data-rm>Hapus foto</button>' : ''}<span class="small muted">${esc(busyMsg || 'JPG, PNG, atau WEBP. Maks 3 MB.')}</span></div></div>`;
    host.querySelector('input').onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try {
        if (f.size > MAX_UPLOAD) throw new Error('Foto terlalu besar');
        draw('Mengunggah…'); const blob = await compressImage(f, 1600); if (blob.size > 3 * 1024 * 1024) throw new Error('Ukuran foto maksimal 3 MB');
        const fd = new FormData(); fd.append('file', blob, 'flyer.jpg');
        const r = await fetch('/api/flyer?untuk=' + untuk, { method: 'POST', body: fd, credentials: 'same-origin' }); const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'Unggah gagal'); val = j.file; cur = j.file; draw();
      } catch (er) { toast(er.message, 'error'); draw(); }
    };
    host.querySelector('[data-rm]')?.addEventListener('click', () => { val = ''; cur = ''; draw(); });
  };
  draw(); return () => val;
}

/* tampilkan flyer besar; klik di mana saja menutup */
export function lightbox(foto, judul = '') {
  const m = modal(judul || 'Flyer', `<div class="fl-big"><img src="${photoUrl(foto)}" alt="${esc(judul)}"></div>`, { size: 'lg' });
  m.el.querySelector('.fl-big').onclick = m.close; return m;
}
