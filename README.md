# Ketersediaan Ruang Kosong Kampus

Website Sistem Informasi Ketersediaan Ruangan Kampus untuk Universitas Alma Ata.
Mahasiswa dapat melihat status ruangan (tersedia / digunakan / maintenance),
mencari dan memfilter ruangan berdasarkan gedung, memesan ruangan dengan
pemeriksaan bentrok jadwal, melihat jadwal pemesanan, menerima notifikasi,
serta mengelola profil dan pengaturan akun.

## Fitur

- **Login & daftar akun** — masuk dengan NIM dan password; sesi diverifikasi
  di server (token sesi di-hash, keluar mencabut sesi, atur ulang password
  meminta password saat ini).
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

## Teknologi

- **Frontend:** React 19 + TypeScript, Tailwind CSS v4,
  TanStack Query, font Plus Jakarta Sans & Bricolage Grotesque (Fontsource).
- **Backend:** server actions TypeScript (`server/src/actions.ts`) dengan
  validasi Zod.
- **Database:** SQLite dengan Drizzle ORM — skema di `server/src/schema.ts`,
  migrasi SQL di folder `drizzle/`. Tabel: `users`, `sessions`, `rooms`,
  `bookings`, `notifications`.
- **Data awal:** katalog 120 ruangan, akun demo, dan contoh
  pemesanan/notifikasi diisi sekali oleh action `seedDatabase` saat database
  masih kosong.

## Struktur folder

```
client/
  index.html
  src/
    App.tsx        # seluruh halaman: login, dashboard, ruangan, pemesanan,
                   # jadwal, notifikasi, profil
    api.ts         # klien RPC bertipe ke server actions
    main.tsx       # entry point React
    theme.css      # token warna, gradasi background, mode gelap
    assets/        # foto gedung Universitas Alma Ata (lihat README di sana)
server/
  src/
    actions.ts     # logika backend: auth, ruangan, pemesanan, notifikasi
    schema.ts      # skema database (Drizzle)
drizzle/           # migrasi SQL database
```

## Akun demo

- NIM: `240S13006`
- Password: `kampus123`

## Catatan menjalankan di luar Muse

Aplikasi ini dibangun sebagai Muse web artifact dan memakai paket
`@hatch/space-sdk` (runtime Muse) untuk server actions, database, dan
klien RPC, sehingga tidak bisa langsung di-`bun install` dan dijalankan
mandiri dari repositori ini. Untuk menjalankannya di luar Muse, bagian
`server/src/actions.ts` perlu diadaptasi ke framework backend pilihan
(misalnya Express/Hono + Drizzle) dan `client/src/api.ts` diarahkan ke
endpoint tersebut. Foto gedung `client/src/assets/universitas-alma-ata.jpeg`
juga perlu ditambahkan manual (lihat `client/src/assets/README.md`).
