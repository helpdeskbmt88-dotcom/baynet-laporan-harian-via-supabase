# Laporan Harian BAYNET

Aplikasi lokal berbahasa Indonesia untuk pelaporan 10 divisi. Delapan divisi operasional mengirim laporan ke Supervisor, lalu ke Manajer. Peninjau membuka ringkasan hasil, kendala, dan tindak lanjut berdasarkan tanggal serta shift. Data, bukti, dan riwayat persetujuan tersimpan di SQLite pada komputer yang menjalankan server.

## Menjalankan aplikasi

Gunakan Node.js 22.13 atau lebih baru dan npm. Dari PowerShell, buka folder proyek ini, lalu jalankan langkah berikut untuk pemasangan pertama.

```powershell
npm.cmd ci
Copy-Item .env.example .env
npm.cmd run build
npm.cmd start
```

Buka [Laporan Harian BAYNET](http://baynet.localhost:3001). Alamat ini berlaku di komputer yang menjalankan server. Pada startup pertama server membuat database dan skema. Untuk menambahkan akun dan laporan contoh pada database lokal yang masih kosong, isi `BAYNET_DEMO_PASSWORD` di lingkungan server dengan kata sandi pribadi sepanjang 10–200 karakter sebelum memulai server. Startup berikutnya memakai data yang sama. Untuk menjalankan kembali hasil build, cukup jalankan `npm.cmd start`. Tekan Ctrl+C di terminal server untuk menghentikannya.

Untuk mengembangkan frontend dan API bersamaan, jalankan `npm.cmd run dev` dan buka [server pengembangan](http://baynet.localhost:5173). Perintah ini menggunakan port API yang sama dengan `npm.cmd start`, jadi jalankan salah satunya. Untuk terminal terpisah gunakan `npm.cmd run dev:api` dan `npm.cmd run dev:web`. Aset foto, logo, ikon, dan font disajikan secara lokal.

## Mencoba tiga peran

Pada layar masuk, klik **Coba akun demo**, tentukan pengguna, lalu klik **Pilih akun**. Masukkan kata sandi yang ditetapkan saat akun demo dibuat dan klik **Masuk**. Pengaturan `BAYNET_DEMO_PASSWORD` berlaku saat pembuatan akun baru.

| Akun contoh | Akses |
| --- | --- |
| `noc`, `helpdesk`, `customer-service`, `teknisi`, `gudang`, `cleaning-service`, `finance`, `accounting` | Membuat dan melihat laporan pribadi sesuai divisi |
| `supervisor`, `manajer` | Meninjau enam divisi operasional umum sesuai tahap masing-masing |
| `supervisor-keuangan`, `manajer-keuangan` | Meninjau Finance dan Accounting sesuai tahap masing-masing |

Untuk mencoba satu siklus penuh, masuk sebagai **NOC**, pilih shift siang pada tanggal contoh, isi aktivitas dan hasil kerja, lalu kirim laporan. Keluar dan masuk sebagai **Supervisor** untuk membaca ringkasan dan memilih **Setujui & teruskan**. Masuk sebagai **Manajer** untuk persetujuan akhir. Peninjau juga dapat meminta revisi dengan catatan. Laporan operasional yang diperbaiki penulis akan melewati kedua tingkat lagi.

## Aturan laporan

- Shift **Pagi** dan **Siang** dipilih saat mengisi laporan. Tanggal kerja menggunakan WIB. NOC, Helpdesk, Customer Service, Teknisi, Gudang, dan Cleaning Service dapat mencatat satu laporan per orang untuk setiap tanggal dan shift.
- Manajer, Supervisor, Finance, dan Accounting menggunakan satu laporan per orang per tanggal. Shift yang dipilih tetap dicatat. Daftar tim harian dapat disesuaikan melalui `regularDivisions` di `server/config.js` sebelum penggunaan operasional.
- Laporan dapat berisi sampai 30 aktivitas. Tiap aktivitas mempunyai hasil kerja, kendala, tindak lanjut, serta kolom khusus divisi. Penulis dapat menyimpan dan menghapus draf, membuka riwayat, dan memperbaiki laporan yang dikembalikan.
- Lampiran bersifat opsional untuk **Gudang, Customer Service, Helpdesk, NOC, dan Cleaning Service**. Batas per laporan adalah lima file JPG, PNG, WebP, atau PDF, maksimal 3 MiB per file. Server memeriksa divisi, hak akses, ukuran, ekstensi, dan tanda pengenal format file.
- Ringkasan delapan divisi disusun lokal dari kolom laporan yang sudah dikirim. Sistem mengambil maksimal lima poin berbeda per kategori per divisi untuk setiap periode, dengan laporan yang terakhir diperbarui didahulukan. Manajer menerima poin setelah persetujuan Supervisor. Peninjau di luar penugasan hanya melihat status/jumlah pengumpulan divisi tersebut.
- Pada halaman tinjauan, ringkasan menampilkan hasil kerja asli dari setiap baris laporan. Groq memilih apakah judul aktivitas perlu ditampilkan untuk memperjelas hasil. Setiap pembukaan ulang bisa memakai kuota API lagi karena judul aktivitas dan hasil dikirim ke Groq saat peninjau membuka laporan. Simpan `GROQ_API_KEY` di `.env` untuk server lokal atau di environment Production untuk Vercel. Model default adalah `openai/gpt-oss-20b`. Jika memakai `GROQ_MODEL`, pilih model yang mendukung Structured Outputs dengan mode strict.
- Supervisor dapat mengirim laporan pribadi kepada Manajer yang wilayah penugasannya beririsan. Laporan Manajer langsung selesai saat dikirim. Keduanya dapat ditemukan melalui daftar laporan sesuai hak akses. Rekap delapan divisi berfokus pada laporan tim operasional.

## Data lokal dan akun kerja

Konfigurasi contoh menggunakan `data/baynet.sqlite`. Pengaturan `HOST=127.0.0.1` membatasi akses ke komputer lokal. Untuk menyiapkan data kerja terpisah, atur `BAYNET_DEMO=0` dan arahkan `BAYNET_DB` di `.env` ke file baru, misalnya `./data/operasional.sqlite`. Pengaturan ini berlaku saat startup dan akun baru memakai database dari konfigurasi yang sama.

Pengguna dapat memilih **Buat akun baru** di bawah tombol **Masuk**, lalu mengisi nama lengkap, divisi, nama pengguna, dan kata sandi minimal enam karakter. Setelah pengajuan dikirim, pengguna dapat masuk begitu administrator menyetujui akun.

Akun juga dapat dibuat melalui PowerShell 7. Jalankan sekali per akun dan masukkan kata sandi akun tersebut.

```powershell
$env:BAYNET_ACCOUNT_PASSWORD = Read-Host "Kata sandi akun baru" -MaskInput
npm.cmd run account:add -- --username staf-noc --name "Staf NOC" --division NOC
Remove-Item Env:BAYNET_ACCOUNT_PASSWORD
```

Untuk akun peninjau, contoh argumennya adalah `--username spv-noc --name "Supervisor NOC" --division Supervisor --review NOC,Helpdesk` dan `--username mgr-noc --name "Manajer Operasi" --division Manajer --review NOC,Helpdesk`. Pasangkan penugasan Supervisor dan Manajer untuk setiap divisi yang akan mengirim laporan. Akun demo dapat dibuat secara eksplisit pada database kosong dengan `npm.cmd run db:seed`.

Untuk menyalin data SQLite lokal, hentikan server lebih dahulu lalu salin folder `data` secara utuh, termasuk file pendamping SQLite jika ada. Lampiran tersimpan di database yang sama.

Pada komputer dengan MySQL lokal BAYNET yang sudah dipasang di `data/mysql-local`, jalankan `./scripts/start-local-mysql.ps1` dari PowerShell untuk menyalakan MySQL dan aplikasi. Konfigurasi koneksi berada di `.env`. MySQL mendengarkan di `127.0.0.1:3306`.

## Publikasi di Hostinger

Pada Web App BAYNET di hPanel, buat database MySQL/MariaDB khusus untuk aplikasi. Gunakan variabel `DB_NAME`, `DB_USER`, dan `DB_PASSWORD` dari pengaturan database Web App. `DB_HOST` dan `DB_PORT` memakai `127.0.0.1` dan `3306` secara default. Gunakan nama database dan pengguna lengkap dari hPanel, termasuk prefiks akun. Simpan kredensial di **Variabel environment**.

Pilih Node.js 22 atau 24, `hostinger.cjs` sebagai entry file, dan `npm run build` sebagai perintah build. Entry ini memilih MySQL untuk Hostinger. Tetapkan `BAYNET_DEMO=0` dan `BAYNET_SECURE_COOKIE=1`. Keluarkan `SUPABASE_DB_URL` dari konfigurasi hPanel setelah koneksi MySQL berhasil diverifikasi.

Buka `/api/meta` lewat HTTPS setelah deploy. Permintaan pertama membuat tabel pada database baru, dengan syarat pengguna database memiliki izin `CREATE` dan akses baca/tulis. Lalu uji pendaftaran akun, login, pembuatan laporan, lampiran, dan persetujuan. Tabel dibuat tanpa akun atau laporan contoh.

Untuk menguji alur yang sama secara lokal, buat database MariaDB kosong khusus pengujian. Isi `DB_HOST`, `DB_PORT`, `DB_USER`, dan `DB_PASSWORD` pada environment proses, isi `BAYNET_MYSQL_TEST_DATABASE` dengan nama database uji, lalu jalankan `npm test`. Tes akan membuat akun dan laporan pengujian di database tersebut.

## Publikasi di Vercel

Proyek menggunakan Vite untuk antarmuka dan Vercel Functions untuk API Express. Pada proyek Supabase, buka **Connect → Transaction pooler** (port 6543). Isi kata sandi database pada URI tersebut dengan karakter khusus yang sudah di-URL-encode. Simpan URI sebagai variabel server **SUPABASE_DB_URL** di lingkungan **Production** pada Vercel. Backend memakai koneksi TLS dan membuat skema privat `baynet` pada akses pertama. Gunakan pengguna database yang memiliki izin membuat skema.

Jalankan `vercel deploy --prod` dari proyek yang sudah ditautkan. Uji `/api/meta`, pendaftaran staf, dan login melalui alamat HTTPS hasil publikasi. Proses ini memulai database kerja kosong. Pemindahan laporan lokal memerlukan migrasi data tersendiri. Gunakan database terpisah untuk deployment Preview.

## Membaca laporan dari n8n

Aktifkan integrasi dengan mengisi `BAYNET_N8N_API_KEY` dan `BAYNET_N8N_DIVISIONS` di `.env` lokal, lalu mulai ulang server. Untuk Vercel, isi kedua variabel di **Settings → Environment Variables → Production**, lalu deploy ulang. Isi daftar divisi dengan nama yang dipisah koma, misalnya `Helpdesk,NOC`.

Buat key baru untuk setiap lingkungan dengan perintah berikut. Simpan hasilnya di konfigurasi server dan credential n8n.

```powershell
node -p "require('node:crypto').randomBytes(32).toString('hex')"
```

1. Di n8n, buka node **HTTP Request** dan pilih metode **GET**.
2. Isi URL dengan alamat BAYNET yang dapat dijangkau n8n, diikuti `/api/integrations/n8n/reports`. Gunakan alamat HTTPS deployment untuk n8n Cloud.
3. Pilih **Generic Credential Type → Header Auth**. Isi **Name** dengan `X-Baynet-Api-Key` dan **Value** dengan nilai `BAYNET_N8N_API_KEY`.
4. Di **Send Query Parameters**, masukkan `date` (`YYYY-MM-DD`) atau `from` dan `to` untuk rentang tanggal. Filter `division` dan `shift` (`Pagi` atau `Siang`) bersifat opsional. Tanpa filter tanggal, hasil mencakup seluruh tanggal dalam cakupan akses.

Respons berbentuk JSON dengan array `reports`. Integrasi hanya membaca laporan yang sudah mendapat persetujuan final dari divisi yang dikonfigurasi. Kode `401` berarti key belum dikirim atau salah. Kode `503` berarti konfigurasi integrasi belum lengkap atau tidak valid.

## Struktur proyek

```text
.
├── .env.example
├── .gitignore
├── README.md
├── index.html
├── package.json
├── package-lock.json
├── vite.config.js
├── public/
│   ├── baynet-icon.png
│   ├── baynet-logo.png
│   └── jaringan-baynet.jpg
├── scripts/
│   └── dev.mjs
├── src/
│   ├── main.jsx             # Rute dan sesi
│   ├── shared.jsx           # Konteks pengguna dan klien API
│   ├── Login.jsx
│   ├── Layout.jsx
│   ├── style.css
│   ├── dashboard/
│   │   ├── index.jsx        # Dasbor dan ringkasan
│   │   ├── NetworkArt.jsx
│   │   └── dashboard.css
│   └── reports/
│       ├── index.jsx
│       ├── common.jsx
│       ├── ReportList.jsx
│       ├── ReportForm.jsx
│       ├── ReportDetail.jsx
│       └── reports.css
└── server/
    ├── index.js             # HTTP, sesi, rute, penanganan kesalahan
    ├── config.js            # Divisi, shift, tanggal WIB, konfigurasi
    ├── db.js                # Migrasi skema dan transaksi SQLite
    ├── accounts.js          # Identitas, kata sandi dan sesi
    ├── account.js           # Pembuatan akun lokal
    ├── reports.js           # Otorisasi, alur laporan, lampiran, ringkasan
    ├── seed.js              # Data contoh
    ├── workflow.test.js     # Pengujian alur dan hak akses
    └── http.test.js         # Uji integrasi HTTP pada port lokal sementara
```

## Persetujuan pendaftaran akun

Untuk mengaktifkan pendaftaran, isi `BAYNET_ORIGIN` dengan alamat HTTPS publik aplikasi, `RESEND_API_KEY` dengan kunci pengiriman Resend, dan `BAYNET_APPROVAL_FROM` dengan alamat pengirim dari domain terverifikasi di Resend. Simpan variabel ini di lingkungan server atau hosting. Untuk akses dari komputer server saja, `BAYNET_ORIGIN` juga dapat memakai `http://127.0.0.1:3001`. Tautan email dengan alamat lokal perlu dibuka di komputer server tersebut.

Jika Nginx masih memakai aturan `return 403` untuk `/api/register` dari rencana rilis Proxmox sebelumnya, hapus aturan itu setelah versi ini dipasang dan konfigurasi email siap. Pastikan `/api/register` dan `/api/register/approval` diteruskan ke aplikasi.

Setiap pengajuan baru dikirim ke `helpdeskbmt88@gmail.com`. Administrator memeriksa nama dan divisi pemohon, membuka tautan, lalu menekan **Setujui akun**. Untuk Supervisor, administrator juga memilih divisi tinjauan yang sesuai. Tautan bisa dipakai sekali dan berlaku selama 48 jam. Jika kedaluwarsa, pengguna dapat mengajukan ulang dengan nama pengguna yang sama. Pembuatan akun Manajer dilakukan melalui `account:add`.

## Pemeriksaan

Jalankan `npm.cmd test` untuk menguji alur bisnis pada database uji dan `npm.cmd run build` untuk memeriksa bundel frontend. API tersedia di bawah `/api`. Aplikasi mengirim JSON, menggunakan sesi melalui cookie HTTP-only, dan mengirim versi laporan saat menyimpan atau meninjau agar perubahan bersamaan terdeteksi. Unduhan lampiran diverifikasi melalui sesi pengguna.
