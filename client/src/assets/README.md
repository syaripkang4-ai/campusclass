# Assets

Foto gedung Universitas Alma Ata disematkan sebagai data URI base64 di
`kampus.ts` (file teks), karena konektor GitHub Muse hanya bisa push
file teks UTF-8 — file foto biner tidak bisa ikut ter-push. `App.tsx`
mengimpornya dari `./assets/kampus`.
