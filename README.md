# Mars Portfolio v3 — Interactive 3D Robotic Arm Web Portfolio

Portfolio full-stack dengan Next.js 16, React 19, Vanilla Three.js, Flask, MySQL, Nginx, panel admin CMS, dan pengalaman interaktif **Robot ARM v1** 3D real-time langsung di browser.

## Fitur 3D Robotic Arm v1 & Workcell v2

- **Robot ARM v1 (*Full Stealth Carbon × Burnished Titanium-Gold*)**: Model CAD SOLIDWORKS 2025 4-DOF + *J5 4-bar parallel gripper* (`240.2 KB` Draco + WebP GLB) dengan tekstur *3K diagonal twill carbon fiber* prosedural, aksen *brushed titanium-gold*, decal teknis, dan batas kinematika aman CAD (`J3 ∈ [-65°, +45°]`).
- **Hybrid Dual-Mode Stage (Single WebGL Context)**:
  - **Mode A — Editorial Scroll Stage**: Lengan robot menyatu di zona aman editorial Light (`#f3f0e8`) dan Dark (`#101614`), merespons scroll 6 section, hover proyek/kapabilitas, pointer-follow IK, serta telemetri langsung `J1–J5` & `TCP`.
  - **Mode B — Workcell v2 (360° Enclosed Robotics Lab)**: Ruang lab 360° bebas celah (`565.6 KB` lazy-loaded Draco + WebP GLB) lengkap dengan HMI Console, 6V PSU OLED, ESP32-S3 + PCA9685 devboard, E-Stop, 5 kartrid portofolio dengan pick-and-place 12-tahap + *Instant Mode*, hologram GLSL *scanline* + 3 ring + 3 laser inspeksi, dan pencahayaan dinamis tersinkron.
- **50 Hz Genesis PPO AI Playground**: Inferensi kebijakan RL PPO (`MLP 21→256→128→64→4 ELU`, akurasi `84.0% < 5 mm`) dan mode *Analytical 4-DOF IK* langsung di browser dengan slider target `X/Y/Z` dan pembacaan *live Euclidean error*.
- **Arsitektur & Aturan Proyek**: Lihat spesifikasi lengkap di [`docs/DESIGN.md`](docs/DESIGN.md) dan panduan kontribusi/commit di [`GEMINI.md`](GEMINI.md).

## Deploy Frontend ke Cloud Run / Antigravity Remote Agents

Folder `front_end/` dilengkapi `front_end/Dockerfile` multi-stage (Next.js standalone) yang mendukung variabel environment `$PORT` (default `3000`) untuk deployment langsung ke **Google Cloud Run** maupun preview **Antigravity Remote Agents**:

```bash
cd front_end
docker build -t mars-portfol-v3-web .
docker run -p 8080:8080 -e PORT=8080 mars-portfol-v3-web
```

Saat backend belum aktif di lingkungan preview, halaman publik tetap tampil normal menggunakan fallback SSR dan snapshot konten bawaan.

## Deploy dengan Docker Compose

1. Salin konfigurasi environment:

   ```bash
   cp .env.example .env
   ```

2. Ganti seluruh nilai `CHANGE_ME` dan sesuaikan `FRONTEND_URL` dengan domain deployment.

3. Build dan jalankan service:

   ```bash
   docker compose up --build -d
   ```

4. Periksa status dan log backend:

   ```bash
   docker compose ps
   docker compose logs --tail=100 backend
   ```

Aplikasi dilayani Nginx pada port `80`. MySQL hanya dipublikasikan ke `127.0.0.1` pada `DB_HOST_PORT`, sehingga tidak terbuka langsung ke internet.

## Database awal

Folder `database/` berisi schema lengkap dan data publik terkurasi. MySQL otomatis menjalankan file-file SQL tersebut saat `db_data` masih kosong untuk pertama kalinya.

Dump publik tidak menyertakan data privat dari tabel `users`, `messages`, dan `push_subscriptions`. Schema tabel-tabel tersebut tetap tersedia agar aplikasi berjalan normal. Data uji lama juga tidak dimasukkan.

Jangan menjalankan `docker compose down -v` pada server yang sudah berisi data kecuali Anda memang ingin menghapus volume database dan upload.

## Membuat admin pertama

Dump tidak berisi akun atau password. Setelah deployment pertama, buat admin dari terminal server (password diminta secara tersembunyi):

```bash
docker compose exec backend flask create-admin
```

Perintah hanya bisa digunakan ketika belum ada akun. Endpoint register selalu memerlukan sesi admin dan CSRF; bootstrap publik sudah ditutup. Akun yang sudah ada tidak perlu dibuat ulang.

## Backup sebelum update

```bash
docker compose exec -T db mysqldump \
  -u"$DB_USER" -p"$DB_PASSWORD" "$DB_NAME" > backup.sql
```

Simpan `.env`, backup database, dan volume upload di luar repository GitHub.

## Deployment hybrid: VPS backend + Vercel frontend

Jalankan hanya database dan backend di VPS:

```bash
docker compose up --build -d db backend
```

Port Flask dan MySQL hanya bind ke `127.0.0.1`. Pasang `deploy/nginx-api.conf` pada Nginx host, lalu arahkan `api.marshelportfolio.me` ke VPS dan aktifkan HTTPS.

Pada project frontend Vercel, gunakan root directory `front_end` dan environment berikut:

```text
NEXT_PUBLIC_API_URL=/api
NEXT_PUBLIC_BASE_URL=/
NEXT_PUBLIC_SITE_URL=https://v2.marshelportfolio.me
BACKEND_INTERNAL_URL=https://api.marshelportfolio.me
```

Set `FRONTEND_URL` backend ke domain production frontend, misalnya `https://marshelportfolio.me,https://www.marshelportfolio.me`.

## Catatan pembaruan keamanan (kode lokal)

- Deploy frontend dan backend yang baru bersama-sama, lalu login ulang. JWT sekarang hanya dikirim melalui cookie HttpOnly `admin_session`; JavaScript hanya membaca cookie CSRF. Frontend memakai `/api` pada origin yang sama melalui rewrite `BACKEND_INTERNAL_URL`.
- Set `FRONTEND_URL` persis ke origin website, misalnya `https://v2.marshelportfolio.me`. Login dari origin di luar daftar akan ditolak.
- `JWT_COOKIE_SECURE` default `true` untuk HTTPS. Untuk development HTTP saja, set `false` pada environment backend. Jika memakai Compose, tambahkan penerusan environment baru ini sendiri pada service backend; file `.env` saja tidak otomatis meneruskan semua variabel ke container.
- Pembatasan login: 10 permintaan per akun dan 30 per IP setiap 15 menit. Form kontak: 5 permintaan per IP setiap 10 menit. Respons penolakan memakai HTTP 429 dan `Retry-After`.
- Limiter dan pencabutan sesi logout memakai SQLite privat yang dibagi antarkerja Gunicorn pada satu host. Atur `SECURITY_STORE_PATH` ke lokasi persisten yang dapat ditulis backend; jangan letakkan dalam `static/uploads`. Default: `back_end/instance/security.sqlite3`. Mount lokasi tersebut saat deployment agar pencabutan sesi bertahan setelah container dibuat ulang. Untuk banyak replika/host, ganti dengan penyimpanan bersama.
- Atur `TRUSTED_PROXY_HOPS` hanya sesuai jumlah proxy yang benar-benar dipercaya dan pastikan backend tidak bisa diakses langsung. Default 0 tidak memercayai header IP dari klien; semua pengunjung dapat terhitung sebagai IP proxy sampai konfigurasi ini disesuaikan.
- Upload: maksimal 5 MB per gambar dan 16 megapiksel, diverifikasi dan dikodekan ulang tanpa metadata. GIF/WebP animasi disimpan sebagai gambar statis frame pertama. Total request dibatasi 20 MB.
- Endpoint `GET /api/health` memeriksa database dan mengembalikan 200 atau 503 tanpa membocorkan detail koneksi.
- Metadata, preview, dan sitemap memakai `NEXT_PUBLIC_SITE_URL`; default `https://v2.marshelportfolio.me`. Sitemap dinamis membutuhkan `BACKEND_INTERNAL_URL` yang dapat dijangkau server Next.js.
- Tidak ada perubahan skema MySQL pada pembaruan ini. Backup, konfigurasi proxy/volume, monitoring, dan deployment tetap dilakukan pemilik server.

## Pengaturan portfolio dari admin

- `/admin/projects`: pilih proyek unggulan, atur urutan (angka kecil lebih dahulu), dan tambahkan URL video YouTube atau MP4/WebM. Beranda menampilkan proyek yang ditandai unggulan; jika belum ada pilihan, beranda memakai daftar proyek sesuai urutan.
- `/admin/content`: atur jumlah proyek di tab Metrik, kapabilitas, proses kerja, timeline, pengaturan Resume/CV, tautan sosial, serta teks dan navigasi halaman. Isi tautan sosial dengan URL profil atau `mailto:alamat@email.com`; tautan kosong tidak ditampilkan.
- `/admin/about`: unggah CV PDF maksimal 10 MB atau isi tautan CV. Dokumen yang diunggah menggantikan tautan CV setelah disimpan. Foto profil dan sampul proyek menampilkan pratinjau sebelum disimpan dan menerima pilihan file maupun seret-lepas.
- Halaman kontak memakai parameter `type` dan `brief` dari tautan diskusi. Halaman Skills mendukung pencarian dan filter kategori pada grid maupun tabel. Kotak masuk menyediakan tautan balasan email dan indikator pesan belum dibaca.
- Beranda, katalog proyek, dan Skills mengambil data awal di server melalui `BACKEND_INTERNAL_URL`, lalu memperbaruinya dengan SWR. Jika API sementara tidak tersedia, browser tetap dapat mencoba memuat ulang data.

Pembaruan fitur ini membutuhkan migrasi `a3b5c7d9e1f2` untuk kolom `is_featured`, `sort_order`, dan `video_url`. Startup container backend menjalankan `flask db upgrade` otomatis. Untuk backend yang dijalankan langsung, jalankan dari folder `back_end` sebelum memakai kode baru:

```bash
flask --app main db upgrade
```

CV asli dan URL sosial harus diisi oleh pemilik. Saat belum ada CV, modal menampilkan informasi ketersediaan tanpa tautan PDF yang hilang. Upload CV disimpan dalam volume upload backend yang sama dengan gambar.

## Pengujian lokal

Backend menggunakan database SQLite sementara; pengujian tidak mengakses database operasional:

```bash
python -m pip install -r back_end/requirements.txt
python -m unittest discover -s back_end/tests -v
cd front_end
npm ci
npm run lint
npm run build
```
