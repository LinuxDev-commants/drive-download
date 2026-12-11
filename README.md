# Driver Download

Katalog web ringan berbasis HTML, CSS, JavaScript, Firebase Authentication, dan Cloud Firestore. Website memuat daftar aplikasi/file, detail, galeri Google Drive, riwayat versi, rating, dan komentar.

## Fitur
- Katalog dan halaman detail dalam satu website.
- Pengelolaan aplikasi/file dengan alur informasi → versi/file → pratinjau → terbitkan.
- Riwayat versi di subkoleksi `releases`; rilis baru tidak menimpa versi lama.
- Status publikasi menunggu konfirmasi Firestore tanpa batas waktu buatan.
- Komentar dan rating; pemilik ulasan bisa mengedit atau menghapus miliknya.
- Pemilik aplikasi dapat mengedit informasi, menambah rilis, dan menghapus kontennya.
- Preferensi bahasa dasar, tema gelap/terang, dan pengurangan animasi.
- File tetap berada di Google Drive; website menyimpan metadata dan tautannya.

## Menjalankan
Aktifkan GitHub Pages dari branch `main` dan folder root:
https://linuxdev-commants.github.io/drive-download/

## Konfigurasi Firebase
1. Pada Firebase Authentication, aktifkan provider **Anonymous**.
2. Buka Firestore Database → Rules.
3. Tinjau lalu terapkan isi file [firestore.rules](firestore.rules).
4. Pastikan domain GitHub Pages diizinkan pada Authentication → Settings → Authorized domains.

Detail skema data, aturan keamanan, dan pengujian ada di [PANDUAN-LENGKAP.md](PANDUAN-LENGKAP.md).

Catatan: API key konfigurasi Firebase web adalah konfigurasi publik, bukan service-account key. Jangan pernah menaruh token admin atau private key di frontend.
