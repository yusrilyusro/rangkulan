# Rangkulan — Ikasbangsa

Aplikasi web Ikatan Alumni SMA Kebangsaan (Ikasbangsa): login, direktori alumni, profil lengkap,
struktur kepengurusan, pemantauan kelengkapan profil, dan ulang tahun alumni.

Fondasi teknis diadaptasi dari Rangkulan Ruang Pangan, lalu dirapikan untuk organisasi alumni.

## Fitur

- **Login & kewenangan** — `admin` (semua), `pengurus` (pemantauan kelengkapan profil), `alumni`.
  Masuk dengan username, email, atau Nomor Anggota. Opsional Google OAuth.
- **Pendaftaran mandiri** — alumni mendaftar, admin menyetujui/menolak. Nomor Anggota
  diisi manual oleh admin di Pengaturan. Admin juga bisa menambah satu per satu atau impor massal (maks. 500 baris).
- **Profil lengkap** — pas foto dan foto seremoni (otomatis jadi WebP), identitas (Angkatan I–XI, status perkawinan), riwayat organisasi SMA Kebangsaan, alamat KTP/domisili berjenjang (data wilayah Kepmendagri 2025),
  pendidikan (Ikatan Dinas / Perguruan Tinggi), pekerjaan, organisasi lain, prestasi, kontak darurat, minat. Boleh simpan sebagai draf.
- **Direktori alumni** — cari, filter angkatan/status, detail anggota, ringkasan statistik, ulang tahun per bulan
  (hanya tanggal-bulan). Opsi privasi `sembunyikan kontak` menyembunyikan kontak dari non-admin.
- **Struktur kepengurusan** — per periode `YYYY-YYYY`, dikelola admin, ditautkan ke Nomor Anggota.
- **Pemantauan kelengkapan** — persentase per anggota, filter, ekspor XLSX/PDF/CSV.
- **Pengaturan** — nama organisasi, buka/tutup pendaftaran, kunci profil, jejak audit.

## Menjalankan

Butuh Node ≥ 22.13.

```bash
npm install
ADMIN_PASSWORD=ganti-ini npm start   # http://localhost:3000
npm test
```

Tanpa `DATABASE_URL`, data disimpan lokal (PGlite) di `data/`. Admin awal: `admin` / `ADMIN_PASSWORD`
(default `admin123`, wajib diganti saat login pertama).

## Variabel lingkungan

| Nama | Fungsi |
|---|---|
| `DATABASE_URL` | Postgres produksi (mis. Neon/Supabase). Kosong = PGlite lokal |
| `PGLITE_DIR` | Folder data lokal; `memory` untuk tes |
| `ADMIN_PASSWORD` | Sandi admin awal |
| `JWT_SECRET` | Rahasia token sesi (wajib di produksi) |
| `PORT` | Port server (default 3000) |
| `SMTP_USER`, `SMTP_PASS` | Email lewat Gmail (sandi aplikasi). Alternatif: `RESEND_API_KEY` + `MAIL_FROM` (domain terverifikasi) |
| `APP_URL` | Alamat publik aplikasi untuk tautan di email |
| `BLOB_READ_WRITE_TOKEN` | Penyimpanan foto di Vercel Blob (opsional) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Login Google (opsional) |

## Deploy

Vercel: `api/index.js` dan `vercel.json` sudah disiapkan. Set `DATABASE_URL`, `JWT_SECRET`, `ADMIN_PASSWORD`.

## Belum disalin dari Ruang Pangan

Acara/QR presensi, rapat, kas, dokumen, donasi, mitra, dan notifikasi push — bisa ditambahkan bertahap.
