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

## 2. Ringkasan Struktur Repositori

- `front_end/` — Aplikasi Next.js 16 + React 19 + Vanilla Three.js (`Robot ARM v1` Full Stealth Carbon & `Workcell v2` 360° + Genesis PPO 50 Hz). Patuhi juga catatan di `front_end/AGENTS.md`.
- `back_end/` — REST API Flask + SQLAlchemy + JWT + MySQL.
- `database/` — Skema dan seed awal MySQL.
- `deploy/` & `nginx/` — Konfigurasi Docker Compose, Nginx, dan VPS monitor.
- `docs/DESIGN.md` — Dokumen spesifikasi desain 3D Robotic Arm Portfolio.
