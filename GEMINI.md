# Aturan Proyek — Mars Portfolio v3

## 1. Perintah Push ke GitHub (Wajib Setiap Ada Perubahan)

Setiap kali kamu membuat, mengubah, atau menghapus file di repositori ini:

- **Selalu berikan perintah Git siap salin** (`git add`, `git commit`, `git push`) di akhir jawabanmu.
- Gunakan **pesan commit bahasa Indonesia yang sederhana, singkat, dan jelas** agar mudah dibaca (contoh: `"perbaiki tekstur karbon robot 3d"`, `"tambah halaman kontak baru"`, `"rapikan tampilan mobile hero"`).
- **Jangan menjalankan `git push` secara otomatis** kecuali pengguna secara eksplisit memintanya.
- Sesuaikan nama branch dengan branch aktif saat ini (default `main`).

Format perintah yang diberikan di akhir jawaban:

```bash
git add .
git commit -m "<pesan commit bahasa Indonesia yang sederhana>"
git push origin main
```

## 2. Perintah Build Docker & Bersihkan Cache (Wajib Setiap Ada Perubahan)

Setiap kali kamu mengubah file yang memengaruhi layanan Docker (`front_end/`, `back_end/`, `nginx/`, atau `docker-compose.yml`):

- **Selalu berikan perintah PowerShell siap salin** di akhir jawaban untuk build ulang layanan yang berubah, menjalankan container terbaru, serta membersihkan image dan cache build Docker yang tidak terpakai.
- **Sesuaikan nama service** dengan folder yang diubah:
  - Perubahan hanya di `front_end/`: `docker compose build frontend`
  - Perubahan hanya di `back_end/`: `docker compose build backend`
  - Perubahan di keduanya, `nginx/`, atau `docker-compose.yml`: `docker compose build frontend backend`
- Jika ada **perubahan migrasi database Flask** di `back_end/migrations/`, tambahkan `docker compose exec backend flask db upgrade` tepat setelah `docker compose up -d`. *(Proyek ini menggunakan Next.js + Flask, sehingga tidak menggunakan `php artisan optimize:clear`.)*
- **Jangan menjalankan perintah build/prune Docker secara otomatis** kecuali pengguna secara eksplisit memintanya.

Template perintah yang diberikan di akhir jawaban:

```powershell
cd "c:\PROJECT ROBOT\Robot ARM v1\mars-portfol-v3"
docker compose build frontend
docker compose up -d
docker image prune -f
docker builder prune --keep-storage=1.5GB -f
```

*(Ganti `frontend` menjadi `backend` atau `frontend backend` sesuai bagian yang diubah, dan tambahkan `docker compose exec backend flask db upgrade` hanya bila ada migrasi database baru.)*

## 3. Ringkasan Struktur Repositori

- `front_end/` — Aplikasi Next.js 16 + React 19 + Vanilla Three.js (`Robot ARM v1` Full Stealth Carbon & `Workcell v2` 360° + Genesis PPO 50 Hz). Patuhi juga catatan di `front_end/AGENTS.md`.
- `back_end/` — REST API Flask + SQLAlchemy + JWT + MySQL.
- `database/` — Skema dan seed awal MySQL.
- `deploy/` & `nginx/` — Konfigurasi Docker Compose, Nginx, dan VPS monitor.
- `docs/DESIGN.md` — Dokumen spesifikasi desain 3D Robotic Arm Portfolio.
