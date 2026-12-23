# Status Pengujian Generator Rapor PDF

| Periksa | Hasil |
|---|---|
| Format A4 depan + belakang | Lulus pada PDF pratinjau: tepat 2 halaman A4 |
| Desain Word depan: identitas Arab | Lulus visual, disusun ulang supaya cukup 1 sisi A4 |
| Desain Word belakang: 26 mata pelajaran | Lulus visual, isi sumber dipertahankan |
| Nilai total dan rata-rata demo | 2276 / 88, sesuai berkas sumber |
| Font Arab Amiri embedded | Lulus pemeriksaan pdffonts |
| Nomor peserta bukan NIS | Lulus PDF sampel; nomor ujian adalah contoh |
| QR bisa discan | Lulus decode QR pada PDF 300% |
| Floor nilai 40, status nonaktif, Ansor kitab malam | Kode dan unit test disertakan; pengujian npm masih menunggu dependensi |
| Tanda tangan Word | Aset PNG sumber Word disertakan untuk demo |
| Scan stempel resmi | Belum disediakan; placeholder saja |
| Logo resmi | Belum disetujui; placeholder kecil sementara |
| Validitas QR server /verify/[hash] | Belum diuji / belum tersedia di modul generator |
| Mapping Supabase dan otorisasi cetak | Belum ada skema aplikasi sehingga belum terintegrasi |
| npm install, npm test, npm run demo | Belum dijalankan penuh karena registry npm tidak tersedia di lingkungan pengerjaan |
| PDF demo visual | Dirender dari HTML/CSS yang sama dengan mesin PDF alternatif WeasyPrint (bukan Puppeteer) |
| Merge PR ke main dan cetak fisik dua sisi | Belum dilakukan |

**Perhatian:** Nama siswa depan dan belakang dalam Word asli berbeda. Contoh output diseragamkan menggunakan nama belakang agar identitas cetak konsisten. Tanggal/tahun ajaran tetap perlu dikonfirmasi oleh sekolah.

## Revisi khusus halaman depan (18 Desember 2026)

- [x] Angka tahun ajaran berformat Arab-Indic (٢٠٢٤ - ٢٠٢٥ م), bukan ASCII.
- [x] Seluruh teks tampak depan tidak mengandung huruf Latin ASCII atau angka ASCII.
- [x] Nomor peserta resmi pada data aplikasi tidak diubah; hanya penulisan tampak depan yang ditransliterasi.
- [x] Gelar Latin di Word tampil sebagai ejaan huruf Arab di halaman depan.
- [x] Halaman belakang tetap mengikuti template Word tanpa perubahan isi atau tata letak.
- [x] PDF contoh 2 halaman A4 diverifikasi dengan render visual.
- [x] Tujuh pengujian aturan termasuk pengujian tampak depan lulus pada JavaScript hasil transpile; `npm test` lengkap perlu dijalankan setelah dependensi terpasang.
