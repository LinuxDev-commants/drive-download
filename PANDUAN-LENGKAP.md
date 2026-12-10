# Minecraft Patch — Panduan pemasangan

Website ini menggunakan HTML, CSS, dan JavaScript biasa. Tidak ada framework frontend. Semua file publik berada di root repository agar bisa disajikan oleh GitHub Pages.

## Isi website

- `index.html`: halaman awal dan tombol **UNDUH MINECRAFT PATCH**.
- `minecraft.html`: artwork, panel detail liquid-glass, tombol Google Drive, rating, dan komentar.
- `css/styles.css`: tampilan responsif, animasi ringan, dan dukungan reduced-motion.
- `js/config.js`: URL Google Drive dan URL backend publik.
- `js/main.js`: interaksi halaman awal.
- `js/minecraft.js`: dialog, redirect Drive, rating, dan komentar.
- `worker/`: backend komentar Cloudflare Worker.

## Link Google Drive

Website memakai link berbagi yang diberikan:
https://drive.google.com/file/d/1FkyTTyPg881rIC90db9f-4jxf2dVyTTR/view?usp=drivesdk

Pastikan pengaturan berbagi file Drive mengizinkan pengunjung yang dituju untuk membukanya. Website hanya dapat membuka link; website tidak dapat memastikan unduhan selesai.

## Aktifkan GitHub Pages

1. Buka repository `LinuxDev-commants/drive-download`.
2. Masuk ke **Settings → Pages**.
3. Pilih **Deploy from a branch**.
4. Pilih branch `main`, folder `/(root)`, lalu simpan.
5. Tunggu GitHub menyelesaikan deployment. URL Pages untuk repository ini seharusnya:
   https://linuxdev-commants.github.io/drive-download/

Jika memakai URL Pages lain atau domain sendiri, gunakan origin domain tersebut pada konfigurasi Worker (hanya origin, tanpa path).

## Aktifkan komentar online

Komentar tidak akan aktif hanya dengan mengunggah file website. Backend Cloudflare dan GitHub Discussions perlu dikonfigurasi terlebih dahulu.

### 1. Buat GitHub Discussion

1. Di repository, buka **Settings → General → Features** dan aktifkan **Discussions**.
2. Buka tab **Discussions** dan buat satu diskusi untuk menampung komentar.
3. Catat nomor diskusinya dari URL diskusi, misalnya bagian `/discussions/3` berarti nomor `3`.

### 2. Siapkan Cloudflare Worker

Dari folder `worker` pada komputer atau lingkungan yang memiliki Node.js:

```bash
npm install
npx wrangler login
npx wrangler secret put GITHUB_TOKEN
npx wrangler deploy
```

Masukkan token saat prompt rahasia Wrangler muncul. Jangan menaruh token di HTML, JavaScript, file konfigurasi publik, atau chat.

Sebelum deploy, edit `worker/wrangler.toml`:
- `GITHUB_DISCUSSION_NUMBER`: ganti nilai kosong dengan nomor Discussion yang benar.
- `ALLOWED_ORIGIN`: gunakan origin GitHub Pages, yaitu `https://linuxdev-commants.github.io` untuk alamat Pages di atas. Jangan tambahkan `/drive-download/`.

Token harus memiliki akses yang diperlukan untuk membaca repository Discussions dan membuat komentar. Jika GitHub menolak permintaan GraphQL, periksa jenis token dan izin Discussions pada akun/repository.

### 3. Sambungkan frontend

Setelah deploy, salin alamat Worker, misalnya `https://nama-worker.nama-akun.workers.dev`. Buka `js/config.js` dan isi `commentsApiBaseUrl` dengan alamat tersebut tanpa garis miring terakhir. Commit perubahan.

### 4. Uji

- Buka halaman `minecraft.html`.
- Buka detail dan klik tombol Google Drive.
- Pastikan tab Drive terbuka.
- Area rating dan komentar akan muncul setelah tombol diklik.
- Kirim komentar uji, lalu refresh daftar komentar.
- Pastikan komentar yang sama terlihat di GitHub Discussions.

## Batasan yang perlu diketahui

- Saat `commentsApiBaseUrl` masih kosong, komentar online sengaja dinonaktifkan. Rating belum disimpan ke server.
- Komentar yang dikirim tampil atas nama akun GitHub yang dipakai token Worker; website ini belum menyediakan akun/login pengunjung.
- Backend membatasi ukuran dan panjang komentar, memeriksa origin, dan tidak pernah mengirim token ke browser. Untuk situs publik yang ramai, tambahkan rate limiting atau CAPTCHA di Cloudflare.
- Tampilan “link dibuka” hanya menandakan tombol telah ditekan. Browser/Google Drive yang menangani unduhan; website tidak menerima status selesai/gagal dari Drive.
