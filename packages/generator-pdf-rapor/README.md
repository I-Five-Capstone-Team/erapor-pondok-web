# Generator PDF Rapor A4 Dua Sisi - Mengikuti Dua Template Word

**Folder utama untuk integrasi:** `src/reports/`. Modul ini membuat **PDF langsung** menggunakan HTML, font Amiri, QR SVG dan Puppeteer/Chromium. **Tidak ada proses ekspor atau konversi ke Excel maupun Word**. Kedua file Word hanya digunakan sebagai **referensi visual**, bukan berkas yang diproses saat aplikasi berjalan.

## Acuan visual yang dipertahankan

- **Depan:** susunan sederhana teks Arab dari `Depan (1).docx`: tahun ajaran, nama, wali kelas, nomor, kelas, dan daerah. Tidak ditambah judul, cover baru, tabel nilai, kolom lain, ataupun ornamen.
- **Belakang:** susunan `Belakang 3 KUI A(1).docx`: basmalah, nama dan kelas, **26 mata pelajaran** dengan Latin dan Arab, angka nilai, terbilang Arab, jumlah, rata-rata, ranking, hafalan Alfiyah, keadaan/sikap, ketidakhadiran, catatan, tanggal serta **3 kolom pengesahan**. Tanda tangan yang terdapat di Word disertakan sebagai aset contoh; untuk data nyata pastikan penggunaannya disetujui.
- **Hanya tambahan dari Trello:** nomor peserta ujian mengganti nomor induk, logo sementara, QR `/verify/<hash>` pada area catatan yang sudah ada, tempat cap stempel resmi yang kosong sampai scan asli ada. Dua sisi A4 disiapkan untuk duplex long-edge.

**Perlu diperhatikan:** Word depan menyebut Luthfi Maulana sementara Word belakang menyebut Diva Muhammad Ilham. Demo sengaja menggunakan **nama dari Word belakang di kedua sisi** agar data satu contoh tidak saling bertentangan. Tahun di Word depan juga berbeda konteks dari tanggal cetak Word belakang. `examNumber` pada demo adalah **nomor peserta contoh dari task Trello**, bukan nomor resmi yang diterbitkan. **Hash QR demo belum terdaftar pada backend** dan belum membuktikan keaslian dokumen.

## Instalasi

1. Tempatkan `src/reports` di aplikasi Node.js atau Next.js Anda (salin juga `rapor.html`).
2. Dari folder paket ini untuk menjalankan sebagai demo mandiri:

   ```bash
   npm install
   npm test
   npm run demo
   ```

3. Lihat `sample/rapor-contoh.pdf` sebagai **pratinjau hasil cetak dua halaman**.

**Windows PowerShell** (gunakan file Chrome yang benar):

```powershell
$env:CHROME_PATH="C:\Program Files\Google\Chrome\Application\chrome.exe"
$env:AMIRI_FONT_PATH=".\node_modules\@fontsource\amiri\files\amiri-arabic-400-normal.woff2"
npm run demo
```

Di Linux, setel `CHROME_PATH=/usr/bin/chromium`. Untuk Vercel, `puppeteer-core` membutuhkan Chromium serverless yang kompatibel dan Node runtime, bukan Edge. Pastikan `rapor.html` dan berkas font dibundel ke deploy.

### API utama

```ts
import { generateRaporPdf } from './src/reports/index.js';

// dataRapor: RaporData, hasil mapping Supabase di server.
const pdf = await generateRaporPdf(dataRapor, {
  chromiumExecutablePath: process.env.CHROME_PATH!,
  amiriFontPath: './node_modules/@fontsource/amiri/files/amiri-arabic-400-normal.woff2',
  templateHtmlPath: './src/reports/rapor.html',
  // officialStampPath: './private/stempel-resmi.png', // hanya scan resmi yang disetujui
  // logoPath: './private/logo.png',                  // setelah disahkan
});
if (pdf === null) throw new Error('Santri tidak aktif, rapor tidak dicetak.');
```

### Integrasi aplikasi yang wajib dikerjakan tim

- `/panitia-rapor` untuk cetak seluruh santri aktif dalam kelas, `/wali-kelas` untuk satu santri. **Otorisasi di route/server** sebelum mengakses data dan generator.
- Backend mengambil nama, **nomor peserta ujian (bukan NIS)**, kelas, kelompok, nilai akhir, absensi, catatan wali kelas, peringkat dan `qr_hash_sha256` dari Supabase, lalu melakukan **mapping ke `RaporData`**. Tidak ada asumsi nama tabel Supabase karena skema asli belum disertakan.
- `scoreCalculator.ts` tersedia sebagai implementasi mandiri aturan minimum 40, rata-rata dan ranking. Jika aplikasi sudah memiliki kalkulator resmi, pertahankan satu sumber perhitungan agar ranking konsisten.
- Tandai `subjects[].isNightKitab` melalui data master mapel yang resmi. **Jangan menebak dari teks nama kitab.** Untuk santri Ansor, nilai kitab malam tercetak `-`, bukan nol.
- `arabicConverter.ts` menghasilkan terbilang Arab 0-100. Jika tersedia kata Arab sah dari sumber, `scoreArabicWords` dipakai selama angka cetaknya tidak berubah akibat floor 40.
- `qrHashSha256` harus unik dan diterbitkan **oleh backend**. Gunakan token bertanda tangan/MAC yang sulit dipalsukan, simpan dan verifikasi melalui `/verify/[hash]`; jangan membuat token hanya dari nomor peserta. Modul PDF hanya **mencetak QR**, bukan memvalidasi keaslian di internet.
- Jangan sertakan NIS ke dalam PDF atau URL. Hindari log data pribadi. Untuk route API gunakan `application/pdf` dan `Cache-Control: private, no-store`.
- Data asli kelas yang terlalu banyak/tulisan yang melebihi A4 harus ditolak oleh pemeriksaan overflow, bukan dipotong ataupun membuat halaman ketiga.

### Pengujian

`npm test` memeriksa aturan status, nilai 40, Ansor, perhitungan nilai 26 mapel, ranking, terbilang Arab, URL QR, layout dua sisi dan ketiadaan NIS. **Contoh PDF** telah diperiksa berjumlah dua halaman A4; font Arab dan visual diperiksa. **Pengujian penuh `npm test` / `npm run demo` di lingkungan pembuatan ini belum dapat dijalankan**, karena akses registry npm gagal; contoh PDF untuk QA dibuat dengan renderer HTML alternatif dari template HTML yang sama. Jalankan perintah ini pada instalasi yang memiliki npm dan Chromium sebelum merger PR.

**Persyaratan selesai Trello yang belum bisa diklaim:** route verifikasi hash aktif di backend, scan stempel resmi, logo yang disetujui, cetak end-to-end Pondok & Ansor dari Supabase, dan PR merge ke `main`.

## Revisi halaman depan: seluruhnya beraksara Arab

Pada halaman **depan**, tahun ajaran, angka dalam nomor peserta, dan singkatan Latin seperti `Gr` dan `S.Pd` sekarang ditampilkan dengan huruf atau angka Arab. Perubahan hanya pada tampilan PDF; `santri.examNumber` tetap berupa nomor resmi asli dari database untuk menjaga konsistensi verifikasi. Apabila nomor peserta mempunyai penulisan Arab resmi, isi kolom opsional `santri.examNumberArabic`; jika tidak, generator mentransliterasi kode hurufnya untuk tampilan halaman depan.

Halaman belakang, termasuk 26 mata pelajaran dan rekap nilai, **tidak diubah** oleh revisi ini.
