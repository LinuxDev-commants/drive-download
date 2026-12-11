# Driver Download — Panduan 2.0

## Arsitektur
- `index.html`: homepage, detail aplikasi, dialog ulasan, formulir bertahap, dan pengaturan.
- `js/app-v2.js`: Firebase Authentication, katalog, publikasi, rilis, komentar, dan pengaturan.
- `css/v2.css`: gaya formulir bertahap, status proses, versi, tema terang, dan reduced-motion.
- `firestore.rules`: aturan baca/tulis dengan kepemilikan konten.

Website menggunakan Firebase Web SDK 10.14.1. File APK, ikon, dan gambar tidak diunggah ke Firebase; file tetap disimpan di Google Drive, sedangkan Firestore menyimpan metadata serta URL-nya.

## Wajib dilakukan di Firebase Console
Kode website tidak dapat mengaktifkan provider atau menerbitkan Firestore Rules pada proyek Firebase milik pengguna. Lakukan langkah berikut:

1. Buka Firebase Console → Authentication → Sign-in method.
2. Aktifkan provider **Anonymous**.
3. Buka Authentication → Settings → Authorized domains dan pastikan `linuxdev-commants.github.io` tersedia.
4. Buka Firestore Database → Rules.
5. Ganti rules lama dengan isi file `firestore.rules` setelah meninjau isinya, lalu klik Publish.

Jangan menambahkan rules baru sebagai blok tambahan tanpa memeriksa rules lama. Firestore menggabungkan izin dari semua blok `match` yang cocok; rules lama yang terlalu longgar dapat tetap membuka akses.

## Model data
### `game_catalog/{appId}`
Menyimpan metadata aplikasi:
- `name`, `category`, `description`
- `iconDriveUrl`, `imageDriveUrl`
- `apkDriveUrl`: tautan rilis aktif untuk kompatibilitas tampilan lama
- `currentVersion`, `currentReleaseId`, `latestNotes`
- `ownerUid`, `schemaVersion`, `createdAt`, `updatedAt`

### `game_catalog/{appId}/releases/{releaseId}`
Setiap rilis menyimpan:
- `version`
- `apkDriveUrl`
- `notes`
- `ownerUid`, `status`, `createdAt`

Menambah versi baru membuat dokumen rilis baru, lalu memperbarui pointer versi aktif pada dokumen aplikasi. Riwayat versi lama tetap disimpan.

### Ulasan
- Ulasan aplikasi baru berada pada `game_catalog/{appId}/reviews/{reviewId}`.
- Ulasan Minecraft lama tetap dibaca dari `minecraft_patch_reviews` agar data lama tidak hilang.
- Ulasan baru mempunyai `ownerUid`; tombol edit/hapus hanya muncul bagi pemiliknya. Ulasan lama tanpa `ownerUid` tetap tampil tetapi tidak dapat diedit dari website.

## Alur publikasi
1. Pengguna mengisi informasi.
2. Pengguna mengisi nomor versi, link file Google Drive, dan catatan rilis.
3. Pengguna melihat pratinjau.
4. Saat terbitkan, website menampilkan **sedang diproses** dan membiarkan pengguna kembali menjelajah katalog.
5. Data hanya disebut berhasil terbit setelah Promise penulisan Firestore selesai dengan konfirmasi server.
6. Jika penulisan gagal, formulir tidak dihapus dan pengguna dapat mencoba lagi.

Tidak ada timer 12, 18, atau 20 detik yang mengganti status menjadi gagal. Firestore dapat membiarkan Promise penulisan tetap tertunda selama koneksi terputus; status tetap pending sampai server menjawab. Jangan memuat ulang halaman ketika proses masih berjalan karena status pekerjaan di antarmuka belum disimpan sebagai antrean pemulihan lintas sesi.

Katalog dan ulasan memakai snapshot dengan `includeMetadataChanges` dan menyembunyikan dokumen yang masih memiliki `hasPendingWrites`, sehingga data lokal yang belum dikonfirmasi tidak langsung ditampilkan sebagai konten publik.

## Pengaturan
- Bahasa antarmuka dasar: Indonesia / English.
- Tema: gelap / terang.
- Pengurangan animasi.
- Tombol terjemahan membuka Google Translate dengan teks deskripsi asli dan bahasa tujuan yang dipilih. Penerjemahan otomatis di dalam website belum tersedia karena belum ada API/provider yang dikonfigurasi.

## Keamanan dan batasan
- Identitas anonim Firebase dibuat otomatis ketika halaman dibuka. Identitas ini bukan akun permanen; menghapus data browser dapat membuat pengguna kehilangan kemampuan mengelola konten lama.
- Rules membatasi edit/hapus berdasarkan `ownerUid`.
- Pengunjung tetap dapat membaca katalog dan ulasan publik.
- Anonymous Authentication tidak menggantikan sistem moderasi atau rate limit. Untuk publikasi publik berskala besar, tambahkan Firebase App Check, pembatasan laju, dan mekanisme moderasi sebelum mengizinkan kontribusi bebas.
- Link Google Drive hanya divalidasi dari format dan domain; website tidak dapat menjamin file benar-benar ada atau bisa diakses. Setel file Drive ke akses yang sesuai.
- Status "berhasil" berarti Firestore menerima penyimpanan metadata. Status tersebut tidak berarti file APK berhasil diunduh atau dipasang oleh pengunjung.

## Pengujian sebelum dipakai
1. Pastikan katalog lama masih terbaca.
2. Aktifkan Anonymous Auth dan publish Rules.
3. Buat item uji dengan versi, link Drive, dan catatan rilis.
4. Pastikan status berubah dari sedang diproses menjadi berhasil hanya setelah server mengonfirmasi.
5. Refresh halaman dan cek item/versi.
6. Tambah versi baru; pastikan versi lama tetap ada di riwayat.
7. Uji edit/hapus dengan identitas pemilik.
8. Buka dari browser/perangkat lain; pastikan kontrol edit tidak muncul.
9. Kirim ulasan, lalu uji edit/hapus ulasan milik sendiri.
