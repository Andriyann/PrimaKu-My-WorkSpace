# MY WORKSPACE — PrimaKu

Website personal acquisition & PKS dashboard. Source code untuk deployment ke **Vercel milik admin**, menggunakan Google Sheets sebagai database, Google Calendar untuk agenda, dan Google Apps Script untuk sinkronisasi harian yang independen dari ChatGPT.

## Fitur

- Dashboard KPI akuisisi, target 200 klinik, pipeline status aktual, area, dan live layanan.
- Task hari ini, overdue, backlog, prioritas, deadline dan perubahan status.
- Database klinik dengan pencarian, filter, pagination, dan editor field yang diizinkan.
- Monitoring PKS internal: Returned, Pending, Need Review, Signed Verified, PDF Drive dan sumber email; verifikasi manual dan catatan.
- Rekap arsip PKS.
- Agenda Google Calendar 7 hari; membuat event baru langsung pada kalender admin (tanpa mengirim undangan).
- Catatan pribadi, Sync Log dan Sync Conflict.
- Login Google OAuth untuk **andrian.wicaksono@primaku.com** dan akun tambahan yang dikonfigurasi lewat `ADDITIONAL_ADMIN_EMAILS`. Google harus memverifikasi email setiap admin.
- Mode meeting dan guest read-only dengan link bertanda tangan, kedaluwarsa maksimal 2 jam. Guest hanya menerima KPI agregat dan kategori yang diizinkan; tanpa nama/alamat klinik, task, jadwal, link dokumen, atau catatan.
- Apps Script: Gmail backfill, arsip PDF, sinkronisasi field klinik dua arah dengan baseline dan log konflik, Rekap PKS append-only, dan pembaruan snapshot dashboard tim.

## Source data yang sudah disiapkan

| Sumber | Link |
|---|---|
| Personal workspace | https://docs.google.com/spreadsheets/d/1l_EiRmhEIGGXGk8qbMtMzfTyW9opSUi0zxKIB4Mm5Mg/edit |
| Spreadsheet tim | https://docs.google.com/spreadsheets/d/1I3qwpHDPSmXOFkb4FnHmBvNiAr6pxcJzD-hZIjV5kis/edit |
| Arsip PDF PKS | https://drive.google.com/drive/folders/1q4CUwnd0nIvj9xljSewMAaPLsbTLBfri |
| Folder Kerjaan | https://drive.google.com/drive/folders/107Chq9qKVtn8oXKs1c6F4s7NSfLdu9Dl |
| Monitoring PKS lama | https://docs.google.com/spreadsheets/d/19agLgEOYpMD3NcqHimDbgJvk4SCD3wQlJeshDlBgiOg/edit |

ZIP berisi kode, bukan salinan data klinik atau PDF, dan tidak memuat token/kredensial. File Google yang sudah ada tetap di Drive. `TEAM_SHEET_ID`, `PERSONAL_SHEET_ID`, dan `PKS_ARCHIVE_FOLDER_ID` telah diisi pada `.env.example`.

## Stack

Frontend HTML/CSS/JavaScript responsif + Vercel Node.js serverless API. Tidak ada dependency runtime eksternal atau database lain. Sengaja dibuat lebih ringan daripada Next.js karena workspace ini tidak memerlukan framework berat; seluruh data pribadi tetap diproses di sisi server. Google OAuth menggunakan authorization code + PKCE, state, cookie HttpOnly, HMAC session; pemeriksaan role dan origin dilakukan pada API, bukan hanya UI.

## Quick start

1. Baca **DEPLOYMENT.md**. Gunakan Node.js 22.
2. Buat OAuth client Google Cloud dan aktifkan Sheets API + Calendar API.
3. Salin `.env.example` menjadi `.env.local` (jangan commit), isi client ID/secret, session secret.
4. `npm run authorize` untuk mendapatkan refresh token admin secara lokal; isi `GOOGLE_REFRESH_TOKEN` di `.env.local`.
5. `npm test` dan `npm run build`, lalu `npm run dev` untuk mencoba di `http://localhost:3000`.
6. Push repo private ke GitHub, import di Vercel, isi environment variables, dan gunakan production URL sebagai `APP_URL`.
7. Install `google-apps-script/Code.gs` pada spreadsheet personal mengikuti panduan, jalankan `dryRun`, `setup`, lalu `syncAll` untuk uji dan membuat trigger harian.
8. Setelah log Apps Script menunjukkan hasil sukses dan fungsi PKS teruji, nonaktifkan automation PKS lama di ChatGPT untuk menghindari dua penulis paralel.

## Batasan v1

- ZIP siap dikonfigurasi/deploy, **belum dideploy**, belum terotorisasi Google, dan belum memasang trigger pada akunmu. Tidak ada kredensial admin yang bisa atau seharusnya aku buat atas namamu. Uji lokal di paket ini menggunakan fixture, bukan transaksi live pada data PrimaKu.
- Website menulis langsung ke spreadsheet personal. Perubahan dari Google Sheets terbaca saat refresh. Pengiriman/pengambilan perubahan dari spreadsheet tim dilakukan pada jadwal Apps Script (bukan realtime); bisa menjalankan `syncAll` secara manual setelah instalasi.
- Sync klinik hanya untuk field operasional H:AB dan AE yang diizinkan, pada identitas unik nama + alamat + domisili. Formula, kolom identitas, kolom turunan, data dengan error, konflik, dan validasi yang tidak bisa diperiksa tidak ditimpa. Baris tim baru ditambahkan ke personal; baris personal baru **tidak ditambahkan ke tim secara otomatis** sebelum review. Tidak ada penghapusan otomatis. Website tidak menyediakan edit bebas semua kolom atau bulk delete. Ini mengurangi risiko mengubah database bersama secara keliru.
- Rekap PKS ditarik dari tim, dan PDF yang diindeks dari folder arsip boleh ditambahkan ke tim jika link/nama tidak konflik. Tidak menimpa metadata lama atau mengubah sharing Drive. Link pada sheet tim tetap mengikuti izin file.
- Gmail scan menggunakan pengirim yang ditentukan dan subjek PKS yang dapat dinormalisasi; dokumen ambigu, nama yang berubah, dan beberapa lampiran masuk review. Tidak ada klaim tanda tangan valid dari email semata. Deduplikasi menggunakan message ID + indeks lampiran + SHA256, dan membandingkan hash file arsip dengan nama yang sama. Pengembalian berbeda nama dapat memerlukan review.
- Apps Script memakai GmailApp dan DriveApp; persetujuan Google Workspace mungkin diperlukan. Script tidak mengirim email, tidak menghapus/memindahkan dokumen, tidak mengubah sharing. Google Apps Script memiliki kuota waktu dan trigger; backfill bertahap memungkinkan beberapa run. Jadwal pukul 08:00 diproses dalam jendela 08:00–09:00 WIB sesuai mekanisme Google.
- Tidak ada transaksi atomik lintas dua file Sheets. Script menggunakan lock internal dan re-read sebelum setiap penulisan; perubahan Google Sheets yang persis bersamaan masih memiliki residual race condition. Untuk migrasi awal, lakukan dry-run, backup, dan uji dengan satu perubahan terkontrol.
- File lama PKS Monitoring Dashboard tidak lagi menjadi pusat setelah migrasi. Pindahkan catatan manual terbaru yang ada di file lama ke workspace personal sebelum menonaktifkan automation lama. Tidak menghapus file lama.
- Vercel/Google Workspace dan kebijakan data perusahaan tetap berlaku. Vercel Hobby dibatasi untuk penggunaan nonkomersial. Gunakan plan yang sesuai; Vercel dan Google memiliki kuota/biaya sendiri. ChatGPT tidak diperlukan setelah website dan Apps Script aktif.

## File

```
public/                 UI website
api/                    Vercel functions: login, session, data, calendar
lib/                    API Google, keamanan, validasi, domain model
scripts/authorize.mjs    Otorisasi OAuth lokal admin
scripts/dev.mjs          Server pengujian lokal
scripts/check.mjs        Pemeriksaan sintaks
scripts/preview.mjs      Preview lokal data sintetis (tidak dideploy)
google-apps-script/      Source automation + manifest
tests/                   Uji keamanan, data, dan routing
.env.example             Template environment tanpa rahasia
vercel.json              Konfigurasi deployment dan security headers
```
