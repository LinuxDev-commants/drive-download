# Minecraft Patch — Panduan Lengkap

Website memakai HTML, CSS, dan JavaScript biasa tanpa framework frontend. Website statis dapat dipasang di GitHub Pages. Komentar memakai GitHub Discussions melalui Cloudflare Worker agar token GitHub tidak pernah dikirim ke browser.

## Struktur

```
index.html
minecraft.html
css/styles.css
js/config.js
js/main.js
js/minecraft.js
worker/src/index.js
worker/wrangler.toml
worker/package.json
PANDUAN-LENGKAP.md
```

## Tes alur website

1. Buka `index.html` atau sajikan folder melalui server lokal.
2. Tekan **UNDUH MINECRAFT PATCH** untuk membuka halaman katalog.
3. Tekan gambar atau **LIHAT DETAIL** untuk membuka panel informasi.
4. Tekan **UNDUH MINECRAFT**. Link Google Drive dibuka di tab baru; panel detail mengecil dan area rating/komentar ditampilkan.
5. Pilih rating, tulis komentar, lalu kirim setelah backend diaktifkan.

Website tidak dapat membaca apakah file Google Drive sudah selesai diunduh. Ia hanya mengetahui bahwa tautan telah dibuka.

## Google Drive

Link yang disediakan telah dimasukkan ke `js/config.js`. File ID: `1FkyTTyPg881rIC90db9f-4jxf2dVyTTR`. Pastikan izin berbagi file Google Drive mengizinkan pengunjung membuka file.

## Aktifkan GitHub Pages

1. Pastikan seluruh isi proyek berada di root repository `LinuxDev-commants/drive-download`.
2. Buka repository → **Settings** → **Pages**.
3. Pilih **Deploy from a branch**, branch `main`, folder `/(root)`, lalu simpan.
4. Tunggu deployment selesai. URL proyek biasanya `https://linuxdev-commants.github.io/drive-download/`.

## Aktifkan GitHub Discussions

1. Repository → **Settings** → **General** → **Features** → aktifkan **Discussions**.
2. Buka tab **Discussions**, buat satu diskusi misalnya `Komentar Pengguna — Minecraft Patch`.
3. Catat nomor diskusi dari URL, misalnya `/discussions/1`.

## Token GitHub untuk Worker

1. Buat fine-grained personal access token yang dibatasi ke repository ini.
2. Berikan izin yang dibutuhkan untuk membaca dan menulis Discussions.
3. Jangan pernah memasukkan token ke file frontend, mengirimnya ke chat, atau menyimpannya di repository.

## Deploy Cloudflare Worker

Di terminal pada folder `worker`:

```bash
npm install
npx wrangler login
npx wrangler secret put GITHUB_TOKEN
npx wrangler deploy
```

Saat perintah secret meminta nilai token, tempel token secara langsung pada prompt rahasia. Jangan masukkan token ke `wrangler.toml`.

Konfigurasi `worker/wrangler.toml` telah diisi dengan repository:
- `GITHUB_OWNER = "LinuxDev-commants"`
- `GITHUB_REPO = "drive-download"`
- `GITHUB_DISCUSSION_NUMBER = "1"` — ubah bila nomor diskusi yang dibuat berbeda.
- `ALLOWED_ORIGIN = "https://linuxdev-commants.github.io"`

Setelah deploy, salin URL Worker dan isi `commentsApiBaseUrl` di `js/config.js` (tanpa garis miring terakhir), lalu commit file itu. Komentar online baru aktif setelah langkah ini selesai.

## Batasan dan keamanan

- Komentar ditulis oleh akun GitHub yang tokennya dipakai Worker; situs ini belum memiliki login pengunjung.
- Endpoint publik dapat menerima spam. Untuk penggunaan publik yang ramai, tambahkan rate limit/CAPTCHA.
- Token tidak boleh ada di HTML, CSS, atau JavaScript publik.
- Rating dikirim bersama komentar ke Discussion; rating belum dihitung menjadi statistik rata-rata.
- Website tidak mengklaim unduhan berhasil, hanya tautannya dibuka.
