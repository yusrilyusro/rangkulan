'use strict';
/* Kirim email: SMTP Gmail (SMTP_USER + SMTP_PASS sandi aplikasi) atau Resend (RESEND_API_KEY). Tanpa keduanya: dicatat di log dan outbox (untuk tes). Tidak pernah melempar galat. */
const outbox = [];
const FROM = () => process.env.MAIL_FROM || 'Rangkulan Ikasbangsa <onboarding@resend.dev>';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const wrap = (title, body, btn) => `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#1f2937"><h2 style="color:#132B52">${esc(title)}</h2>${body}${btn ? `<p style="margin:24px 0"><a href="${esc(btn[1])}" style="background:#132B52;color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none;display:inline-block">${esc(btn[0])}</a></p><p style="font-size:12px;color:#6b7280">Jika tombol tidak berfungsi, salin tautan ini:<br>${esc(btn[1])}</p>` : ''}<p style="font-size:12px;color:#6b7280;margin-top:28px">Rangkulan - Ikatan Alumni SMA Kebangsaan (Ikasbangsa)</p></div>`;
let smtp;
async function send(to, subject, html) {
  if (process.env.SMTP_USER && process.env.SMTP_PASS) {
    try {
      smtp ||= require('nodemailer').createTransport({ host: process.env.SMTP_HOST || 'smtp.gmail.com', port: Number(process.env.SMTP_PORT || 465), secure: Number(process.env.SMTP_PORT || 465) === 465, auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } });
      await smtp.sendMail({ from: process.env.MAIL_FROM || `Rangkulan Ikasbangsa <${process.env.SMTP_USER}>`, to, subject, html }); return true;
    } catch (e) { console.error('Gagal kirim email (SMTP):', e.message); return false; }
  }
  const key = process.env.RESEND_API_KEY;
  if (!key) { outbox.push({ to, subject, html }); if (outbox.length > 50) outbox.shift(); console.log(`[email tidak terkirim: SMTP/Resend belum diatur] ${to} - ${subject}`); return false; }
  try {
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: FROM(), to: [to], subject, html }) });
    if (!r.ok) { console.error('Resend menolak:', r.status, (await r.text()).slice(0, 200)); return false; }
    return true;
  } catch (e) { console.error('Gagal kirim email:', e.message); return false; }
}
const tpl = {
  aktivasi: (name, url) => ['Aktivasi akun Rangkulan Ikasbangsa', wrap('Selamat datang, ' + name, '<p>Email Anda terdaftar di data alumni Ikasbangsa. Klik tombol di bawah untuk membuat kata sandi dan mengaktifkan akun. Tautan berlaku 24 jam.</p>', ['Aktifkan akun', url])],
  reset: (name, url) => ['Atur ulang kata sandi Rangkulan', wrap('Halo, ' + name, '<p>Kami menerima permintaan mengatur ulang kata sandi. Abaikan email ini bila bukan Anda. Tautan berlaku 24 jam.</p>', ['Atur kata sandi', url])],
  setuju: (name, url) => ['Pendaftaran Anda disetujui', wrap('Pendaftaran disetujui', `<p>Halo ${esc(name)}, pendaftaran Anda di Rangkulan Ikasbangsa telah disetujui. Silakan masuk dan lengkapi profil Anda.</p>`, ['Masuk ke Rangkulan', url])],
  tolak: (name) => ['Pendaftaran Anda belum dapat disetujui', wrap('Pendaftaran belum disetujui', `<p>Halo ${esc(name)}, mohon maaf, pendaftaran Anda belum dapat disetujui. Silakan hubungi pengurus Ikasbangsa untuk informasi lebih lanjut.</p>`)],
};
module.exports = { send, tpl, outbox };
