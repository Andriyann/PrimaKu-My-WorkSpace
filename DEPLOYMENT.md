# MY WORKSPACE · Deployment & Setup

> Gunakan akun Google Workspace yang diberi izin perusahaan. Jangan membuat spreadsheet atau folder publik hanya agar API dapat membacanya. Jangan memasukkan token ke source code atau membagikan token di chat.

## A. Siapkan Google OAuth

1. Login ke https://console.cloud.google.com/ dengan akun `andrian.wicaksono@primaku.com`. Buat project baru (contoh `my-workspace-primaku`) bila diperbolehkan admin Google Workspace.
2. APIs & Services → Library: aktifkan **Google Sheets API** dan **Google Calendar API**. Gmail/Drive automation menggunakan Apps Script, bukan token Vercel.
3. Di Google Auth Platform, isi konfigurasi aplikasi dan pilih audience **External** jika admin mencakup akun Gmail pribadi. Gunakan **Internal** jika semua admin berada dalam organisasi Google Workspace yang sama. Jika External masih berstatus Testing, masukkan akun admin ke daftar Test users. Refresh token dengan scope Sheets dan Calendar pada External Testing dapat kedaluwarsa dalam 7 hari.
4. Buat OAuth Client ID tipe **Web application**. Tambahkan Authorized redirect URIs persis:
   - `http://localhost:53682/callback` (mendapatkan refresh token lokal)
   - `http://localhost:3000/api/auth/callback` (pengujian lokal)
   - `https://DOMAIN-VERCEL-KAMU/api/auth/callback` (production; isi setelah tahu domain)
5. Simpan Client ID dan Client Secret secara pribadi. Tidak perlu menyimpan ke GitHub. Scope yang dipakai: `openid email profile`, `https://www.googleapis.com/auth/spreadsheets`, `https://www.googleapis.com/auth/calendar.events`.

## B. Konfigurasi lokal

Install Node.js 22 dari https://nodejs.org/. Ekstrak ZIP, buka terminal di folder yang berisi `package.json`. Jalankan:

```bash
cp .env.example .env.local
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Windows PowerShell: `Copy-Item .env.example .env.local`.

Edit `.env.local`:

```
APP_URL=http://localhost:3000
ADDITIONAL_ADMIN_EMAILS=
GOOGLE_CLIENT_ID=...client id...
GOOGLE_CLIENT_SECRET=...secret...
GOOGLE_REFRESH_TOKEN=
SESSION_SECRET=...random 48 byte hex...
PERSONAL_SHEET_ID=1l_EiRmhEIGGXGk8qbMtMzfTyW9opSUi0zxKIB4Mm5Mg
TEAM_SHEET_ID=1I3qwpHDPSmXOFkb4FnHmBvNiAr6pxcJzD-hZIjV5kis
PKS_ARCHIVE_FOLDER_ID=1q4CUwnd0nIvj9xljSewMAaPLsbTLBfri
GOOGLE_CALENDAR_ID=primary
```

Akun `andrian.wicaksono@primaku.com` adalah admin utama dan pemilik refresh token untuk Sheets dan Calendar. Untuk memberikan akses admin ke akun Google lain, isi `ADDITIONAL_ADMIN_EMAILS` dengan alamat email yang dipisahkan koma. Admin tambahan menggunakan akses data yang sama di aplikasi.

```bash
npm run authorize
```

Buka URL Google di terminal. Login dengan akun admin dan consent scope. Browser akan kembali ke `localhost:53682`. Refresh token ditampilkan **hanya di terminal lokal**; tempel ke `GOOGLE_REFRESH_TOKEN` di `.env.local`. Jangan mengirim token ke orang lain. Jika token tidak terbit, periksa redirect URI, scope, consent dan izin administrator perusahaan. Jalankan:

```bash
npm test
npm run build
npm run dev
```

Buka http://localhost:3000 dan login. Jika sekadar ingin melihat tampilan tanpa kredensial, jalankan `npm run preview` dan buka URL terminal (data sintetis, read-only, tidak tersedia di production).

## C. Deploy Vercel

1. Buat GitHub repository **private**, contoh `my-workspace`. Push isi folder ini. `.gitignore` melarang `.env*` kecuali `.env.example`; pastikan tidak ada secret atau dump data pribadi yang ter-commit.
2. Login ke akun Vercel milikmu → Add New → Project → import repo. Gunakan Vercel team/plan yang diizinkan untuk pekerjaan perusahaan. Hobby Vercel dibatasi untuk nonkomersial.
3. Framework preset `Other` (static frontend + Node serverless), Root Directory folder proyek ini, Node.js 22.x. `vercel.json` telah menyetel `outputDirectory: public` dan build command `npm run build`.
4. Isi Environment Variables di Vercel (Production; preview opsional hanya dengan konfigurasi URL khusus):

| Key | Nilai |
|---|---|
| APP_URL | `https://<domain-production>` (tanpa slash di akhir, tanpa path) |
| GOOGLE_CLIENT_ID | OAuth client ID |
| GOOGLE_CLIENT_SECRET | OAuth client secret |
| GOOGLE_REFRESH_TOKEN | refresh token dari B |
| SESSION_SECRET | random secret ≥32 karakter, gunakan nilai unik production |
| ADDITIONAL_ADMIN_EMAILS | Alamat Google admin tambahan, dipisahkan koma |
| PERSONAL_SHEET_ID | ID workspace personal |
| TEAM_SHEET_ID | ID spreadsheet tim |
| PKS_ARCHIVE_FOLDER_ID | ID folder PDF |
| GOOGLE_CALENDAR_ID | `primary` atau ID kalender admin yang diizinkan |

5. Deploy. Setelah domain production diketahui, pastikan URI `https://<domain-production>/api/auth/callback` sudah ditambahkan di Google OAuth client dan `APP_URL` sama persis. Redeploy setelah perubahan env.
6. Buka domain production dan uji login sebagai tiap admin yang terdaftar. Cek dashboard, menu Calendar, dan Google Sheets personal untuk memastikan angka sumber cocok. Uji bahwa akun Google di luar daftar ditolak. Buat guest link dan tes di incognito; harus hanya menampilkan ringkasan. Jangan bagikan admin cookie/refresh token.

## D. Install otomatisasi Google (sekali saja)

Website membaca/menulis langsung ke sheet personal. Sinkronisasi tim + Gmail + Drive dilakukan oleh Google Apps Script, tidak menggunakan ChatGPT.

1. Buka spreadsheet personal: https://docs.google.com/spreadsheets/d/1l_EiRmhEIGGXGk8qbMtMzfTyW9opSUi0zxKIB4Mm5Mg/edit . Buat backup file personal dan minta persetujuan internal sebelum writeback ke spreadsheet bersama. Pastikan folder Kerjaan dan workspace tidak dibagikan ke orang lain jika catatan bersifat pribadi.
2. Extensions → Apps Script. Buat project bernama `MY WORKSPACE Sync`. Salin **seluruh** `google-apps-script/Code.gs` ke `Code.gs`.
3. Project Settings → centang Show `appsscript.json` manifest; ganti manifest dengan file `google-apps-script/appsscript.json`. Simpan. Pastikan timezone Asia/Jakarta. Script memakai GmailApp (scope Gmail luas), DriveApp, SpreadsheetApp; review sendiri dan minta izin administrator organisasi bila diperlukan. Script tidak memiliki fungsi kirim email atau ubah sharing.
4. Pilih function `dryRun` dan Run. Google akan meminta otorisasi. Pastikan akun yang memberi izin adalah admin yang sama. Dry run membaca data dan menulis log personal (dapat menyiapkan tab teknis); tidak menulis data ke sheet tim. Buka Execution log dan Sync Log untuk menilai kandidat konflik. Jika ada error izin, berhenti dan periksa akses file tim/folder.
5. Pilih function `setup` lalu Run. Baseline dibuat untuk cell yang sama; perbedaan awal masuk Sync Conflict. Function membuat satu installable trigger `syncAll` setiap hari pada jam 08:00–09:00 WIB (Google dapat menggeser waktu dalam jam tersebut). Rerun setup mengganti trigger sejenis pada project ini; jangan install project duplikat.
6. Pilih `syncAll` lalu Run untuk uji awal. Ini sudah dapat menulis perubahan terkontrol ke sheet tim, mengarsipkan PDF, dan mengisi Rekap PKS. Periksa Sync Log dan Sync Conflict. Bila batch Gmail parsial, data disimpan bertahap; jalankan lagi bila masih ada backlog.
7. Uji dengan satu klinik yang identitasnya unik dan satu field operasional yang boleh diubah. Setelah `setup` selesai, ubah nilai personal, jalankan `syncAll`, periksa hasil pada tim. Uji sebaliknya dengan satu perubahan tim yang sah. Jangan menggunakan status palsu untuk pengujian; lakukan pada salinan/test jika perlu. Uji konflik dengan perubahan berbeda pada kedua sisi dan pastikan tercatat, bukan ditimpa.
8. Buka menu PKS website dan cek link PDF dari arsip, termasuk minimal satu PDF lama. Pastikan status Returned tidak dianggap tanda tangan terverifikasi. Pindahkan manual verification/note terbaru dari dashboard PKS lama bila ada. Jangan nonaktifkan automation ChatGPT sampai hasil ini berhasil.
9. Setelah Apps Script teruji, pause automation ChatGPT bernama `Sinkronisasi PKS PrimaKu` di daftar Tasks. Jangan hapus folder atau file monitoring lama. Dengan demikian, Apps Script menjadi satu-satunya worker rutin; downgrade ChatGPT tidak mengendalikan Google trigger atau Vercel.

### Perlindungan sinkronisasi

- Tim: `Data Akuisisi Klinik`, `Rekap PKS`, `Dashboard Data Klinik` saja. Dashboard tim hanya dibaca; snapshot personal diperbarui. Tidak membuka/menulis tab tim lain.
- Identitas klinik = normalisasi nama, alamat, domisili. Jika salah satu sisi memiliki lebih dari satu kandidat, tidak ditimpa. Kolom identitas tidak dipindah otomatis.
- `_SYNC_BASELINE` menyimpan state field yang terakhir sama. Jika hanya satu sisi berbeda dari baseline, coba sinkronkan field tersebut. Bila dua sisi berbeda, log konflik. Jika belum ada baseline dan nilai berbeda, samakan secara manual dahulu. Jangan mengedit tab teknis secara rutin.
- Field sync terbatas pada H:AB dan AE; formula dan validasi yang tidak dikenali dilewati. Catatan `Note Progress` pada Data Akuisisi Klinik adalah catatan tim, dapat tersinkron; **Personal Notes** dan **Daily Task** tidak dikirim ke tim.
- New team clinic dapat ditarik ke personal. New personal clinic tidak ditambahkan ke tim tanpa review. Tidak ada penghapusan otomatis. Rekap PKS append-only dari tim dan PDF terindeks, tidak overwrite metadata lama. File dengan nama sama tetapi ID berbeda masuk konflik.
- Lock hanya melindungi antar-run Apps Script. Sheets API tidak menyediakan transaksi atomik lintas file, sehingga re-read memperkecil tetapi tidak meniadakan race condition dengan edit manusia.
- Jika ingin menghentikan otomatisasi Google, jalankan `removeTriggers`. Script tidak menghapus data. Untuk rollback perubahan tim, gunakan version history dan koordinasikan dengan anggota tim; jangan rollback seluruh file tanpa konfirmasi.

## E. Verifikasi dan troubleshooting

| Gejala | Periksa |
|---|---|
| Login error / redirect_uri_mismatch | OAuth redirect URI dan APP_URL persis sama dengan URL production. |
| Google API 401 / 403 | Refresh token, scope, API aktif, izin file dan Workspace administrator. |
| Token berhenti setelah 7 hari | OAuth External Testing; pindah ke pengaturan Internal/Production yang diizinkan, reauthorize. |
| Website membaca data tetapi tim tidak berubah | Trigger Apps Script belum aktif, Sync Log error, baseline konflik, atau field tidak termasuk allowlist. |
| PDF sudah ada tapi Rekap PKS belum muncul | Periksa konflik filename, folder akses, indeks arsip dan backfill. |
| Data tidak terlihat di guest | Sengaja dibatasi; guest hanya KPI agregat. |
| Guest link ingin dicabut sebelum expiry | Rotasi SESSION_SECRET dan redeploy (semua session ikut kedaluwarsa). |
| Tanggal trigger bergeser | Time-driven Apps Script menjalankan dalam rentang jam yang dipilih. |
| Tim tidak dapat membuka PDF baru | Sharing Drive asli tidak diubah. Minta owner meninjau akses secara resmi. |

## F. Dokumentasi resmi

- Vercel Hobby: https://vercel.com/docs/plans/hobby
- Vercel fair use: https://vercel.com/docs/limits/fair-use-guidelines
- OAuth server-side: https://developers.google.com/identity/protocols/oauth2/web-server
- OAuth refresh token: https://developers.google.com/identity/protocols/oauth2
- Apps Script trigger: https://developers.google.com/apps-script/guides/triggers/installable
- Apps Script quota: https://developers.google.com/apps-script/guides/services/quotas
- Google Sheets API: https://developers.google.com/workspace/sheets/api/reference/rest
- Google Calendar API: https://developers.google.com/workspace/calendar/api/v3/reference/events

### Sinkronisasi langsung Gmail untuk PKS Monitoring

Untuk memasang sinkronisasi PKS saja, jalankan `setupPksMail` satu kali dari editor Apps Script sebagai akun kerja PrimaKu. Izinkan Gmail, Google Drive, dan spreadsheet personal jika Google meminta persetujuan. Fungsi tersebut memasang pemicu harian pada jendela 08.00–09.00 WIB dan menjalankan pembacaan awal. Status dan jumlah thread/rekam yang diproses terlihat di tab `Sync Log`. Untuk menjalankan pembacaan manual, jalankan `syncPksMail`.

Skrip mencatat pengajuan dan balasan PKS dari peserta yang dikonfigurasi, menyimpan PDF balasan di folder arsip, dan memperbarui `PKS Monitoring`. Tanda tangan tetap perlu diverifikasi, dan catatan manual dipertahankan.
