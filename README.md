# Ketersediaan Ruang Kosong Kampus

Website Sistem Informasi Ketersediaan Ruangan Kampus untuk Universitas Alma Ata.
Mahasiswa dapat melihat status ruangan (tersedia / digunakan / maintenance),
mencari dan memfilter ruangan berdasarkan gedung, memesan ruangan dengan
pemeriksaan bentrok jadwal, melihat jadwal pemesanan, menerima notifikasi,
serta mengelola profil dan pengaturan akun.

Versi ini adalah versi **standalone yang siap di-deploy di Vercel**
(Vite + React + TypeScript). Versi aslinya dibuat sebagai Muse web
artifact dengan server actions dan database SQLite bersama; versi repo ini
mengganti lapisan server tersebut dengan penyimpanan lokal di browser.

## ⚠️ Catatan penting: data tersimpan di localStorage

Versi Vercel ini **tidak memakai database server bersama**. Semua data —
akun, sesi, pemesanan, dan notifikasi — disimpan di **localStorage browser
masing-masing pengguna** (kunci `krk-db-v1`), di-seed otomatis saat pertama
kali dibuka. Artinya:

- Akun yang didaftarkan di satu browser/perangkat tidak bisa dipakai masuk
  dari browser/perangkat lain.
- Pemesanan satu pengguna tidak terlihat oleh pengguna lain, dan cek bentrok
  hanya berlaku terhadap pemesanan di browser yang sama.
- Menghapus data browser akan mengembalikan aplikasi ke data awal (seed).

Untuk pemakaian nyata multi-pengguna, lapisan data di `client/src/api.ts`
perlu diganti dengan backend + database sungguhan (mis. Vercel Functions +
Postgres). Antarmuka metodenya sudah dibuat sama seperti versi server,
sehingga penggantian itu tidak mengubah tampilan.

## Fitur

- **Login & daftar akun** — masuk dengan NIM dan password; sesi diverifikasi
  terhadap token yang tersimpan (token di-hash, keluar mencabut sesi, atur
  ulang password meminta password saat ini).
- **Dashboard** — statistik 120 ruangan (78 tersedia, 42 digunakan),
  pencarian ruangan, filter gedung, status ruangan, dan pemesanan mendatang.
- **Daftar Ruangan** — 120 ruangan Gedung A–D dengan pencarian serta filter
  gedung dan status; detail ruangan berisi kapasitas, fasilitas, dan jadwal
  pemesanan hari itu.
- **Pesan Ruangan** — pilih tanggal, waktu mulai/selesai, keperluan, dan
  catatan, lalu konfirmasi pemesanan. Sistem menolak jadwal yang bentrok.
- **Jadwal Saya** — pemesanan mendatang dan riwayat, termasuk pembatalan.
- **Notifikasi & Riwayat** — pemesanan berhasil, pengingat jadwal,
  pembatalan, dan informasi kampus.
- **Profil** — data diri, riwayat pemesanan, pengaturan notifikasi/pengingat/
  mode gelap, dan bantuan.

## Akun demo

- NIM: `240S13006`
- Password: `kampus123`

(di halaman login ada tombol ketuk-untuk-mengisi akun demo ini, atau daftar
akun sendiri.)

## Menjalankan lokal

Butuh Node.js 20+ dan npm:

```bash
npm install
npm run dev      # server pengembangan Vite
npm run build    # typecheck + build produksi ke dist/
npm run preview  # pratinjau hasil build
```

## Deploy di Vercel

Repo ini sudah berisi `vercel.json` (framework Vite, build `npm run build`,
output `dist/`). Cukup impor repo ini di Vercel — atau, bila proyek Vercel
sudah terhubung ke repo GitHub ini, setiap push ke branch `main` akan
memicu redeploy otomatis. Tidak ada environment variable yang diperlukan.

## Teknologi

- **Frontend:** React 19 + TypeScript, Vite, Tailwind CSS v4
  (`@tailwindcss/vite`), TanStack Query, font Plus Jakarta Sans &
  Bricolage Grotesque (Fontsource).
- **Data:** localStorage browser lewat `client/src/api.ts` (lihat catatan di
  atas). Data awal: katalog 120 ruangan Gedung A–D (78 tersedia /
  42 digunakan / 0 maintenance), akun demo, contoh pemesanan dan notifikasi.
- **Foto kampus:** foto gedung Universitas Alma Ata disematkan sebagai data
  URI base64 di `client/src/assets/kampus.ts` (file teks), karena konektor
  GitHub Muse hanya bisa push file teks UTF-8.

## Struktur folder

```
client/
  index.html
  src/
    App.tsx        # seluruh halaman: login, dashboard, ruangan, pemesanan,
                   # jadwal, notifikasi, profil
    api.ts         # lapisan data localStorage (pengganti server actions)
    main.tsx       # entry point React
    theme.css      # token warna, gradasi background, mode gelap, safe-area
    assets/
      kampus.ts    # foto gedung Universitas Alma Ata (data URI base64)
vite.config.ts     # konfigurasi Vite (root client/, output dist/)
vercel.json        # konfigurasi deploy Vercel
```

Folder `server/` dan `drizzle/` serta `client/build.mjs` adalah sisa ekspor
versi Muse yang sudah tidak dipakai (isinya dikosongkan/dijelaskan di
masing-masing file); mereka dibiarkan ada karena snapshot push tidak bisa
menghapus file di remote, dan tidak mengganggu build Vercel.
