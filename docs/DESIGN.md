# DESIGN.md — Arsitektur Desain & Sistem 3D Web Portfolio: `mars-portfol-v2` × `Robot ARM v1`

> **Status Dokumen:** Implementation-Ready Specification (v1.0)  
> **Target Repositori Web:** `https://github.com/Marshel2727/mars-portfol-v2` (Produksi: `https://v2.marshelportfolio.me`)  
> **Sumber Aset Robotika & 3D:** `c:\PROJECT ROBOT\Robot ARM v1` (SOLIDWORKS 2025 Rev `v2.2` / Blender 5.2 LTS / Genesis GPU Sim)  
> **Pemilik Portfolio:** Marshel Andhino (`MARSHEL ANDHINO S. G` — *Mahasiswa Teknik Komputer | Software × Hardware Engineer*)  

---

## 1. Ringkasan Eksekutif & Penilaian Kelayakan (Feasibility Verdict)

### 1.1 Verdict Kelayakan: **SANGAT LAYAK (Highly Feasible — Kesiapan Teknis 95%)**

Transformasi `mars-portfol-v2` menjadi **Interactive 3D Robotic Arm Web Portfolio** yang ditenagai oleh aset CAD/Blender **Robot ARM v1** dapat dieksekusi secara penuh **tanpa hambatan arsitektural (zero architectural blockers)** dan **tanpa migrasi skema database MySQL/Flask**.

Penilaian ini didasarkan pada empat keselarasan teknis aktual antara kedua proyek:

1. **Infrastruktur 3D WebGL Sudah Berjalan di Produksi `mars-portfol-v2`:**  
   Frontend `mars-portfol-v2` (`Next.js ^16.3.0`, `React 19.2.4`, `TypeScript ^5`, `Tailwind CSS ^4`) **sudah menggunakan Vanilla `three ^0.186.1`** dengan `GLTFLoader`, `MeshoptDecoder`, `PMREMGenerator`/`RoomEnvironment`, `ACESFilmicToneMapping`, serta aturan cache HTTP `Cache-Control: public, max-age=31536000, immutable` pada route `/models/:path*` (`front_end/next.config.ts`) dan bypass PWA Service Worker (`front_end/public/sw.js` cache `v6`).
2. **Aset 3D `Robot ARM v1` Sudah Ter-Rig, Terkompresi, dan Ringan:**  
   Ekspor Blender di `blender_portfolio\exports\` (juga tersedia di `web_portfolio\public\models\`) menghasilkan:
   - `robot_arm_v1.glb`: **`391.5 KB` (`400,944 bytes`)**, **23 node**, **11 mesh**, **`63,330` segitiga**, 0 tekstur raster eksternal (100% material PBR skalar), dengan hierarki pivot presisi untuk `J1_yaw`, `J2_shoulder`, `J3_elbow`, `J4_wrist`, `TCP_Point`, dan 6 pivot 4-bar parallel gripper `J5`.
   - `workcell_env.glb`: **`145.3 KB` (`148,812 bytes`)**, **142 node**, **128 mesh**, **`9,388` segitiga** (meja kerja, konveyor 21-slat, 5 kartrid portofolio berpenutup lipat, *Inspection Scanner Pad* + kerucut hologram, monitor status, dan dinding berusuk).
   - Total payload gabungan hanya **`536.8 KB` (`0.52 MB`)** dan **`72,718` segitiga** — 4–8× lebih ringan dari standar 3D web umumnya.
3. **Modul Kinematika, AI, & Audio Sudah Tersedia dalam Pure TypeScript + Vanilla Three.js:**  
   Prototipe mandiri di `web_portfolio\src\` dibangun dengan **Vanilla Three.js** (tanpa `@react-three/fiber`), sehingga modul-modul teruji berikut dapat langsung diporting ke `mars-portfol-v2/front_end/src/`:
   - `web_portfolio\src\robotics\kinematics.ts` (`5.9 KB`) — *Analytical 4-DOF IK* (`solveIk4Dof`), FK (`computeFkTcp`), konversi koordinat `blToGl()`/`glToBl()`, batas sudut CAD-verified, dan sinkronisasi 4-bar gripper `0.00°` lag.
   - `web_portfolio\src\robotics\reachAiPolicy.ts` (`5.3 KB`) + `reach_ai_weights.json` (`959.3 KB`) — Inferensi kebijakan RL PPO Genesis (`MLP 21 → 256 → 128 → 64 → 4` ELU, akurasi `84.0% < 5 mm`) berjalan live di browser pada **50 Hz (`0.08 ms`/tick)** tanpa ONNX/WASM runtime.
   - `web_portfolio\src\audio\servoSynth.ts` (`2.5 KB`) — Sintesis audio Web Audio API prosedural (suara servo mikro, klik clamp, chime scanner; 0 file MP3, default muted).
4. **Harmoni Identitas Visual yang Alami:**  
   Warna fisik *Robot ARM v1* (cangkang PETG putih-alabaster, penutup servis biru kobalt, aksen sambungan oranye-tembaga `#d96b1a`/`#fa7014`, base gunmetal) selaras langsung dengan aksen Mars Terracotta (`#d95836` Light / `#f07852` Dark) dan Engineering Teal (`#0e5655` Light / `#71c9c2` Dark) milik `mars-portfol-v2`.

### 1.2 Strategi Arsitektur Terpilih: **Hybrid Dual-Mode Stage (Single WebGL Context)**

Alih-alih mengganti seluruh UI editorial `mars-portfol-v2` dengan ruang 3D gelap penuh yang merusak SEO, aksesibilitas, dan Light Mode, desain ini menggabungkan kekuatan keduanya melalui **dua mode terintegrasi dalam satu WebGL Context**:

| Mode | Cakupan & Aset yang Dimuat | Peran dalam Pengalaman Portfolio | Dukungan Tema |
| :--- | :--- | :--- | :--- |
| **Mode A — Editorial Scroll Stage (Default di `/`)** | `robot_arm_v1.glb` (`391.5 KB`, `63,330` tris) + plinth minimalis + parametric grid floor (menyatukan `NetworkBackground` dalam 1 canvas) | Lengan robot hadir secara presisi di zona aman editorial, merespons scroll tiap section, hover proyek/kapabilitas, dan gerakan kursor dengan telemetri sudut joint live. | **Light Mode (`#f3f0e8`) & Dark Mode (`#101614`)** secara mulus (interpolasi 300 ms). |
| **Mode B — Interactive Workcell & Genesis AI Lab (On-Demand Overlay / Drawer / Route `/robot-lab`)** | Lazy-load `workcell_env.glb` (`145.3 KB`) + `reach_ai_weights.json` (`959.3 KB`) | Pengalaman lengkap workcell: konveyor 5 kartrid, animasi pick-and-place 12-tahap (`~1.9 s`), Inspection Scanner Pad + hologram, kontrol manual FK/IK, dan **Live 50 Hz Genesis PPO AI Playground**. | **Dark Robotics Lab Framing** (`#0b100f` / `#06090f`) dengan HUD selaras sistem warna `mars-portfol-v2`. |

### 1.3 Analisis Risiko Utama & Mitigasi

| Risiko Teknis / UX | Dampak | Mitigasi Spesifik |
| :--- | :--- | :--- |
| **Konflik React 19 + React Compiler (`reactCompiler: true`) dengan R3F** | Crash reconciler, error memoization `babel-plugin-react-compiler`, dan penambahan bundle size. | **Gunakan Vanilla Three.js imperative controller** (selaras `introScene.ts` & `networkBgScene.ts`). Nol dependensi `@react-three/fiber`. |
| **Kelebihan WebGL Context di Mobile Safari / Chrome** | `IntroGate` + `NetworkBackground` + `RobotArmStage` secara paralel memicu `webglcontextlost` atau lonjakan GPU. | Terapkan **Single WebGL Context Discipline**: `RobotArmStage` menggantikan `NetworkBackground` pada `/` dan **hanya mount setelah `IntroGate` selesai** (`INTRO_DONE_EVENT` + `forceContextLoss()`). |
| **Shader Compile Stutter dari 43 Material Duplikat pada `robot_arm_v1.glb`** | Frame drop 300–800 ms saat inisialisasi di GPU mobile/integrated. | Jalankan `gltf-transform dedup` saat build aset untuk meringkas **43 material → ~10–12 shader PBR bersama**, plus opsional re-encode `Meshopt` agar memakai `MeshoptDecoder` yang sudah ada di repo. |
| **Teks Editorial Tertutup atau Tidak Terbaca di Atas Robot 3D** | Kegagalan kontras WCAG AA, terutama di Light Mode atau layar sempit. | Terapkan **Split-Stage Safe Zones** (45% zona robot / 55% zona konten), permukaan kaca/paper terukur (`backdrop-filter: blur(12px)`), dan dynamic camera `lookAt` shift per section. |
| **Konflik Permukaan Opaque `.editorial-page` & `.section-block--inverse`** | Canvas `z-index: -1` tertutup background solid `var(--paper)` atau band inverse. | Pisahkan layer background dan stage: letakkan `RobotArmStage` pada `z-index: 1` (`pointer-events: none` default, interaktif di zona/mode aktif) dengan kontainer konten di `z-index: 2` dan transparansi terkontrol pada zona visual. |
| **Perangkat Low-End / `prefers-reduced-motion` / Koneksi Lambat** | Pengalaman lambat atau memicu mual gerak (*motion sickness*). | Reuse guardrail `mars-portfol-v2` (`prefers-reduced-motion`, `saveData`, `2g`/`3g`, `hardwareConcurrency <= 2`) untuk otomatis menyajikan fallback gambar render statis Blender (`blender_hero_render.png` versi WebP/AVIF teroptimasi) + tombol *Instant Mode*. |

---

## 2. Visi Kreatif & Atmosfer Visual (Visual Theme & Atmosphere)

### 2.1 Konsep Inti: **"Precision Editorial × Industrial Robotics Lab"**

`mars-portfol-v2` saat ini memiliki karakter kuat **"Warm Technical Editorial"** (*Editorial Paper & Hardware Spec Sheet*) yang dibangun di atas filosofi Marshel:
> *"Clarity first. Complexity stays behind the interface."*

Penambahan *Robot ARM v1* **tidak boleh** mengubah situs ini menjadi demo WebGL generik bergaya "neon cyberpunk gelap penuh glow". Sebaliknya, lengan robot diposisikan sebagai **artefak rekayasa fisik di atas lembar spesifikasi arsitektural (engineering monograph)**:

- **Di Light Mode (Default — Studio Prototyping Bench):** Lengan robot tampil seperti prototipe hardware presisi di studio fotografi industri modern — cangkang PETG putih-alabaster, penutup ventilasi biru kobalt, dan ring aksen oranye-tembaga menonjol tegas di atas latar *Warm Paper* (`#f3f0e8`) dengan bayangan kontak halus (`ContactShadow` / soft directional shadow) dan grid koordinat tipis seperti kertas cetak biru (*drafting table*).
- **Di Dark Mode (Deep Robotics Lab):** Latar beralih ke *Deep Forest-Obsidian* (`#101614`), memunculkan rim light cyan-teal (`#71c9c2` / `#5ce1ff`) yang memahat siluet cangkang robot serta pendaran hangat amber (`#f07852` / `#ff9440`) pada ring pedestal dan zona inspeksi — menerjemahkan estetika render Blender `blender_hero_render.png` langsung ke web.

### 2.2 Pembelajaran Visual dari Render Blender & `portfolio_ux_visual_plan.md`

Lima prinsip desain yang telah divalidasi dari iterasi Blender (`blender_hero_render.png`, `blender_anim_filmstrip.png`) dan `portfolio_ux_visual_plan.md` diterapkan secara disiplin:

1. **Komposisi Anti-Clipping:** Pada render awal `blender_hero_render.png`, monitor lab di sisi kiri terpotong tepi frame (sudah diperbaiki di `workcell_env.glb` pada posisi `[-0.075, 0, -0.215]`). Di web responsif, kamera 3D wajib menghitung *dynamic horizontal FOV / framing margin* untuk rasio `16:9`, `16:10`, ultrawide `21:9`, hingga mobile portrait `9:16` agar ujung gripper `TCP_Point` tidak pernah terpotong saat mencapai jangkauan maksimal (`r = 265 mm`).
2. **2-Second Comprehension & Dual-Navigation:** Pengunjung tidak pernah dipaksa mencari target 3D kecil untuk menavigasi situs. Setiap interaksi 3D (klik/hover kartrid atau bagian lengan) selalu berpasangan dua arah (*bidirectional sync*) dengan kontrol UI 2D (navigasi section, kartu proyek, dan dock 5-modul).
3. **Koreografi Cepat & Dapat Diinterupsi (*Snappy & Interruptible*):** Transisi pose antar-section menggunakan *critically damped spring / smoothstep* cepat (`0.6–0.9 s` untuk transisi scroll, maksimal `1.8–2.0 s` untuk siklus penuh pick-and-place 12-tahap di Workcell Mode), langsung dapat dibatalkan saat pengguna klik target baru, serta menyediakan **Instant Mode** bagi rekruter yang terburu-buru.
4. **Kredibilitas Rekayasa Nyata (Anti-Gimmick):** Data pada HUD bukanlah angka acak; seluruh sudut `J1..J4`, bukaan rahang `J5` (`0–58 mm`), posisi `TCP (X, Y, Z mm)`, dan inferensi RL `50 Hz` berasal langsung dari geometri CAD nyata (`D1=80 mm`, `L2=110 mm`, `L3=110 mm`, `L4_TCP=108.5 mm`, massa `1,068.06 g`) dan bobot model Genesis PPO (`reach_ai_weights.json`).
5. **Audio Mikro yang Terkendali:** Efek suara servo prosedural (`servoSynth.ts`) **default muted** dengan tombol opt-in di HUD bar agar tidak pernah mengganggu pengunjung di kantor/ruang publik.

---

## 3. Sistem Warna, Surface Tokens & Material 3D PBR

### 3.1 Sistem Warna UI (Selaras `front_end/src/app/globals.css` + Ekstensi 3D HUD)

Semua token warna eksisting `mars-portfol-v2` dipertahankan agar konsisten di seluruh rute publik dan CMS, diperluas dengan token semantik khusus overlay 3D dan indikator telemetri.

| Token CSS | Light Mode (`data-theme="light"`) | Dark Mode (`data-theme="dark"`) | Peran Semantik & Target Kontras |
| :--- | :--- | :--- | :--- |
| `--paper` | `#f3f0e8` | `#101614` | Latar kanvas utama & base scene background |
| `--paper-deep` | `#e7e1d4` | `#18211e` | Latar section sekunder & pedestal studio |
| `--surface` | `#fffefa` | `#202a26` | Kartu editorial, modal, permukaan panel utama |
| `--ink` | `#17201e` | `#f3f0e8` | Teks utama (Kontras `> 13.5:1` pada `--paper`, WCAG AAA) |
| `--muted` | `#47524e` | `#aab3af` | Teks sekunder, metadata, caption (Kontras `> 6.5:1`, WCAG AA+) |
| `--line` | `#d8d2c5` | `#34433e` | Garis batas hairline `1px`, pembatas grid |
| `--line-strong` | `#a8b0ad` | `#5c6c66` | Garis fokus, border kontrol interaktif, reticle HUD |
| `--accent` | `#d95836` | `#f07852` | Aksen Mars Terracotta — harmonis dengan cap joint oranye robot (`#d96b1a`) |
| `--accent-strong` | `#b94126` | `#ff9a78` | Hover aksen, penekanan indikator aktif |
| `--action` | `#b94126` | `#f07852` | CTA primer (Kontras `>= 4.8:1` dgn `--on-action`) |
| `--action-hover` | `#99331f` | `#ff9a78` | State hover CTA primer |
| `--on-action` | `#fffefa` | `#101614` | Teks di atas tombol CTA primer |
| `--technical` | `#0e5655` | `#71c9c2` | Aksen Engineering Teal / Telemetri / Status IK aktif |
| `--success` | `#4a6b51` | `#88bb91` | Status koneksi online, batas aman joint, AI target reached (`< 5 mm`) |
| `--danger` | `#a53f35` | `#e47b70` | Peringatan batas joint (*limit clamp*), error form |
| `--inverse-bg` | `#17201e` | `#0b100f` | Band *Engineering Workflow* & framing *Workcell Lab Mode* |
| **Baru:** `--hud-glass` | `rgba(255, 254, 250, 0.80)` | `rgba(24, 33, 30, 0.78)` | Panel HUD 3D melayang (`backdrop-filter: blur(12px) saturate(135%)`) |
| **Baru:** `--hud-border` | `rgba(23, 32, 30, 0.14)` | `rgba(243, 240, 232, 0.14)` | Border tipis 1px komponen overlay di atas WebGL |
| **Baru:** `--robot-cobalt` | `#2461d9` | `#4f86f7` | Badge aksen hardware (mengacu pada penutup servis PETG biru kobalt robot) |
| **Baru:** `--robot-amber` | `#d96b1a` | `#fa7014` | Highlight aktuator/pedestal ring & LED scanner aktif |

### 3.2 Spesifikasi Material 3D PBR (`robot_arm_v1.glb` & `workcell_env.glb`)

Material fisik pada `robot_arm_v1.glb` berasal dari desain CAD/Blender aktual tanpa tekstur raster eksternal (0 image maps). Pada tahap optimasi pipeline, **43 material duplikat wajib dideduplikasi (`gltf-transform dedup`) menjadi ~12 material PBR terpadu** dengan parameter berikut:

| ID Material Target | Bagian / Komponen Fisik | Base Color (Hex / Linear RGB) | Metalness | Roughness | Properti Tambahan (`MeshPhysicalMaterial`) |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `mat_petg_white` | Cangkang utama (`UpperArm`, `Forearm`, `Shoulder U-Bracket`, `Wrist`, `Gripper Base`) | `#e0e5eb` (`[0.85, 0.88, 0.91]`) | `0.08` | `0.30` | `clearcoat: 0.25`, `clearcoatRoughness: 0.28` (satin-matte PETG) |
| `mat_petg_cobalt` | Penutup servis berventilasi (`03B`, `04B`, `06B`) & belly gripper (`31`) | `#2461d9` (`[0.14, 0.38, 0.85]`) | `0.08` | `0.30` | `clearcoat: 0.20`, menonjolkan detail slot ventilasi |
| `mat_petg_amber` | Cap aksen joint (`Ø32 mm`), ring labirin J1, rahang & master gear gripper | `#d96b1a` / `#fa7014` (`[0.85, 0.39, 0.11]`) | `0.08` | `0.30` | `clearcoat: 0.25`; selaras warna `--accent` |
| `mat_base_gunmetal` | Pedestal silinder bertingkat (`Ø170 mm`) & turntable base | `#292e36` (`[0.18, 0.20, 0.24]`) | `0.18` | `0.40` | Permukaan matte kokoh dengan 4 lubang flange counterbore |
| `mat_servo_housing` | Body 4× TowerPro `MG996R` & 1× `MG90S` | `#1f2126` | `0.10` | `0.48` | Plastik teknik hitam gelap |
| `mat_tpu_pad` | Pad cengkeram gripper (`28 × 22 × 3 mm`) & kabel belakang | `#1f2124` | `0.02` | `0.78` | Karet TPU matte anti-pantul |
| `mat_horn_red` | Horn servo aluminium anodisasi 25T | `#b82e2e` (`[0.72, 0.18, 0.18]`) | `0.85` | `0.26` | Aluminium anodisasi merah |
| `mat_steel_bearing` | Bearing `6806-2RS`, `625ZZ`, baut ISO 4762 M5 / ISO 10642 M3 | `#dce2e8` | `0.92` | `0.22` | Baja poles presisi |
| `mat_brass_insert` | Insert kuningan ulir M3 (*heat-set inserts*) | `#c9a24b` | `0.88` | `0.28` | Aksen mekanis mikro |
| `mat_workcell_desk` | Meja kerja karbon-slate & dinding `Wall_TechRib_1..6` (Mode B) | `#0b0d11` / `#06090f` | `0.15` | `0.55` | Hanya dimuat di Mode B; Mode A memakai shadow-catcher transparan |
| `mat_emissive_led` | `Robot_Pedestal_LED`, `Pickup_Zone_LED_L/R`, `Inspection_Pad_Ring`, split-lid pip | Dinamis per modul/tema | `0.00` | `0.20` | `emissiveIntensity: 1.4–2.2` (tanpa bloom berat; cukup ACES tone mapping) |
| `mat_hologram_cone` | `Inspection_Hologram_Cone` (Mode B) | `#71c9c2` / warna kartrid aktif | `0.00` | `1.00` | `AdditiveBlending`, `transparent: true`, `depthWrite: false`, Fresnel alpha |

### 3.3 Dual-Theme Studio Lighting Rig & IBL

Lighting dikendalikan oleh `ThemeProvider` melalui method `robotStage.setTheme(theme)` dengan interpolasi halus `300 ms` (meniru pola `networkBgScene.ts`):

| Elemen Pencahayaan | Light Mode (`#f3f0e8` — Studio Prototyping) | Dark Mode (`#101614` — Robotics Lab) | Mode B (`#06090f` — Workcell & Workflow Band) |
| :--- | :--- | :--- | :--- |
| **Environment IBL** | `PMREMGenerator` + `RoomEnvironment()`, `scene.environmentIntensity = 0.75` | `RoomEnvironment()`, `environmentIntensity = 0.42` | `RoomEnvironment()`, `environmentIntensity = 0.35` |
| **Key Light (Directional)** | Warm-White `#fff8ef`, intensity `2.1`, pos `[1.4, 2.2, 1.6]`, soft PCF shadow (`1024×1024`) | Warm-White `#fff5eb`, intensity `1.7`, pos `[1.4, 2.2, 1.6]` | Warm-White `#fff5eb`, intensity `1.9` |
| **Rim Light (Directional)** | Cool Studio `#c8e4e6`, intensity `0.9`, pos `[-1.6, 1.3, -1.4]` | Cyan-Teal `#5ce1ff`, intensity `2.2`, pos `[-1.5, 1.2, -1.3]` | Cyan `#5ce1ff`, intensity `2.6` (memahat siluet putih/biru) |
| **Fill / Accent Point Light** | Soft Paper Bounce `#f3e6d6`, intensity `0.6`, pos `[-0.8, 0.5, 1.2]` | Warm Amber `#f07852`, intensity `1.1`, pos `[0.35, 0.25, 0.45]` | Warm Amber `#ff9440`, intensity `1.5` dekat `Inspection_Pad` |
| **Floor / Grid Plane** | `ShadowMaterial` (`opacity: 0.14`) + Parametric Lattice Grid (`#0e5655` @ `12%`) | `ShadowMaterial` (`opacity: 0.35`) + Parametric Lattice Grid (`#71c9c2` @ `16%`) | `workcell_env.glb` Desk + Conveyor LEDs |
| **Tone Mapping** | `THREE.ACESFilmicToneMapping`, `exposure: 1.05` | `THREE.ACESFilmicToneMapping`, `exposure: 1.00` | `THREE.ACESFilmicToneMapping`, `exposure: 1.08` |

---

## 4. Tipografi & Hierarki Informasi (Typography & Telemetry Scale)

Sistem tipografi mempertahankan **tiga keluarga font Google (`next/font/google`) eksisting** dari `mars-portfol-v2` tanpa menambah beban font baru, sambil menetapkan aturan khusus untuk pembacaan telemetri kinematika real-time.

| Peran Tipografi | Font Family & CSS Var | Ukuran & Line Height | Weight & Tracking | Penggunaan Spesifik |
| :--- | :--- | :--- | :--- | :--- |
| **Hero Display (H1)** | **Newsreader** (`--font-display`) | `clamp(40px, 4.4vw, 60px)` / `1.06` | `500`, `-0.02em` | Judul utama Hero (*"Membangun software yang terhubung dengan dunia nyata."*) |
| **Section Heading (H2)** | **Newsreader** (`--font-display`) | `clamp(32px, 3.2vw, 44px)` / `1.12` | `500`, `-0.02em` | Heading setiap section (`Selected Work`, `Engineer Profile`, `Workflow`, `Brief Builder`) |
| **Card / Drawer Title (H3)** | **Newsreader** (`--font-display`) | `24px–26px` / `1.20` | `500`, `-0.015em` | Judul proyek, judul modul pada Workcell Inspector Drawer |
| **Body Lede** | **Plus Jakarta Sans** (`--font-body`) | `clamp(16px, 1.45vw, 19px)` / `1.60` | `400`, `0` | Paragraf pembuka section dan deskripsi kapabilitas |
| **Body Standard** | **Plus Jakarta Sans** (`--font-body`) | `15px–16px` / `1.65` | `400 / 500`, `0` | Konten editorial, studi kasus proyek, bio profil |
| **Eyebrow / Section Tag** | **JetBrains Mono** (`--font-mono-editorial`) | `12px` / `1.30` | `500`, `+0.08em`, `UPPERCASE` | Label `TextScramble`, nomor kapabilitas (`01`–`03`), tag kategori |
| **Live Telemetry Readout** | **JetBrains Mono** (`--font-mono-editorial`) | `11px–13px` / `1.35` | `500`, `+0.02em` | Sudut `J1..J4`, bukaan `J5 (mm)`, koordinat `TCP (X,Y,Z)`, error AI (`mm`), FPS/status |
| **3D Floating Pill Label** | **JetBrains Mono** (`--font-mono-editorial`) | `11px` / `1.20` | `600`, `+0.04em` | Label 3D-to-2D projected di atas kartrid workcell & titik TCP |

### Aturan Wajib Telemetri Angka (`tabular-nums`)

Semua komponen yang menampilkan nilai berubah-ubah (`TelemetryWidget`, sudut joint `J1–J5`, koordinat `TCP`, error `Genesis PPO`, `AnimatedCounter`) **wajib** menerapkan CSS berikut agar lebar angka tidak bergetar (*zero layout jitter*) pada pembaruan `12 Hz`:

```css
.telemetry-value {
  font-family: var(--font-mono-editorial), ui-monospace, monospace;
  font-variant-numeric: tabular-nums lining-nums;
  font-feature-settings: "tnum" 1, "zero" 1;
}
```
Format standar pembacaan:
- Sudut Joint: `J1 +18.0°` | `J2 -14.5°` | `J3 -22.0°` | `J4 +12.0°` (selalu bertanda `+/-`, fixed 1 desimal).
- Bukaan Gripper: `J5 52.0° (46.8 mm)` atau status `OPEN` / `CLAMP`.
- Koordinat TCP: `TCP X:182 Y:+024 Z:194 mm` (satuan milimeter bulat).

---

## 5. Layout, Grid & Koreografi 3D per Section

### 5.1 Arsitektur Layering (Z-Index) & Zona Aman (Safe Zones)

Pada `mars-portfol-v2`, `.editorial-shell` menggunakan lebar `min(1200px, calc(100% - 48px))` (`calc(100% - 32px)` pada `<= 640px`) dan `.section-block` memiliki `padding-block: 68px`. Agar lengan 3D tampil tajam tanpa menutupi teks atau tertutupi background solid:

```text
z-index: 10000  → IntroGate (Logo 3D intro 4s; unmount & forceContextLoss() → fires INTRO_DONE_EVENT)
z-index: 120    → Modal / Workcell AI Lab Fullscreen Overlay / ResumeModal / Lightbox
z-index: 80     → PublicNavbar (sticky, min-height: 68px + ScrollProgressBar)
z-index: 40     → Floating 3D Controls (Arm Mode Pill, Instant Mode, Audio Toggle, 3D Projected Labels)
z-index: 10     → Konten Editorial Interaktif (.editorial-shell cards, buttons, forms; pointer-events: auto)
z-index: 5      → RobotArmStage Canvas (fixed inset: 0; pointer-events: none default, auto di zona/mode bebas)
z-index: 0      → Base Surface (--paper) & Section Surface Backdrops (transparan/gradient-masked di zona robot)
```

**Penyesuaian Permukaan CSS untuk Transparansi Terkendali:**
- Pada `/` (Homepage), `.editorial-page` menggunakan `background: var(--paper)` pada `z-index: 0`, sementara **zona robot (45% viewport sisi kanan atau kiri bergantian sesuai section)** dibiarkan terbuka tanpa penutup opaque.
- `.section-block--subtle` (yang semula 88% opaque) diubah menggunakan gradien arah konten: `linear-gradient(90deg, color-mix(in srgb, var(--paper-deep) 88%, transparent) 0%, color-mix(in srgb, var(--paper-deep) 78%, transparent) 55%, transparent 100%)` pada desktop `>= 1024px`, sehingga kartu editorial tetap kontras penuh sementara lengan robot di sisi berlawanan tetap bersih 100%.
- **Responsif Mobile (`< 768px`):** Split-stage horizontal beralih menjadi **Vertical Split** — Hero menampilkan *3D Viewport Stage* terdedikasi tinggi `300px–340px` tepat di atas atau di bawah H1 Hero, dan saat scroll ke bawah di mobile, canvas beralih ke mode *ambient low-opacity* (`opacity: 0.22`) atau parkir ke tombol *floating 3D Lab pill* agar pembacaan teks mobile tetap cepat dan lega.

### 5.2 Batas Kinematika CAD-Verified (Hard Safety Clamp)

Seluruh pose koreografi pada dokumen ini **wajib mematuhi batas CAD tanpa tabrakan** dari `100_RobotArm_4DOF_v2_Mated.SLDASM` & `robot_arm_4dof_j5.urdf`:
- **`J1_yaw`**: `[-85°, +85°]` (`±1.48353 rad`, rotasi glTF `+Y`)
- **`J2_shoulder`**: `[-55°, +55°]` (`±0.95993 rad`, rotasi glTF `-Z`)
- **`J3_elbow`**: **`[-65°, +45°]`** (`-1.13446 .. +0.78540 rad`, rotasi glTF `-Z`, clearance `+3.1 mm` terhadap `link2`)
- **`J4_wrist`**: `[-55°, +55°]` (`±0.95993 rad`, rotasi glTF `-Z`)
- **`J5_alpha`**: **`[0°, 65°]`** (`ALPHA_OPEN = 52.0°`, `ALPHA_CLAMP = 22.1°`, bukaan paralel `0–58 mm`)

### 5.3 Koreografi 3D Detail untuk Seluruh 6 Section Homepage (`/`, `EditorialHome.tsx`)

Sistem koordinat kamera menggunakan **glTF Y-up dalam satuan meter** dengan alas pedestal robot berada di `[0, 0, 0]`, tinggi bahu `Y = 0.080 m`, dan tinggi total berdiri `~0.31 m`.

| # | Section Aktual `mars-portfol-v2` | Framing & Zona Aman Desktop (`>=1024px`) | Camera Pos `[x, y, z]` & `lookAt [x, y, z]` (m) | Pose Joint CAD-Safe `(J1, J2, J3, J4, α)` | Pergeseran Lighting & Transisi | Interaksi & Sinkronisasi UI |
| :-: | :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | **Hero (`#about`, `.hero`)**<br>*Eyebrow, H1, lede, 2 CTAs, Core Tech Stack, kanan `.engineering-note` + `TelemetryWidget` + `TelemetrySocialLinks`* | **Robot di Kanan-Tengah (42%)** tepat di belakang/atas kartu `.engineering-note` yang dibuat lebih ringkas (*glassmorphic dock* di kanan bawah); Teks H1 + CTA aman di 58% kiri. | Pos: `[0.38, 0.26, 0.44]`<br>LookAt: `[-0.08, 0.14, 0.00]` *(menggeser robot ke kanan frame)* | `J1: +18°`<br>`J2: -14°`<br>`J3: -22°`<br>`J4: +28°`<br>`α: 44°` *(Hero Ready / Subtle Breathing `±1.5°`)* | Studio Key hangat + subtle teal grid floor; `Robot_Pedestal_LED` menyala sesuai `--technical`. | Gerakan kursor membuat `J1` (`±12°`) dan `J4` (`±10°`) mengikuti pointer lembut. `TelemetryWidget` menampilkan live sudut `J1–J5` + `TCP` bergantian/bersamaan dengan status node ESP32-S3/MQTT/WS. |
| **2** | **Quick Metrics Bar (`.hero-metrics-bar`)**<br>*3 `metric-card`: `10` Proyek (`AUTO_PROJECT_COUNT`), `03` Pilar Rekayasa, `100%` Clarity & Reliability* | **Robot bergeser sedikit ke Kanan-Atas** dengan sudut pandang sedikit lebih tinggi (elevasi 3/4 teknis); 3 kartu metrik penuh di lebar bawah/tengah tanpa tumpang tindih. | Pos: `[0.44, 0.34, 0.38]`<br>LookAt: `[-0.06, 0.12, 0.00]` | `J1: +32°`<br>`J2: -22°`<br>`J3: -8°`<br>`J4: +18°`<br>`α: 28°` *(Calibration Sweep)* | Cahaya key sedikit lebih terang (`+10%`), grid koordinat menampilkan cincin jangkauan `r = 145–265 mm`. | Saat `AnimatedCounter` menghitung naik, lengan melakukan sapuan kalibrasi halus (`J1` +18° → +32°), memperlihatkan mekanisme paralel gripper mengatup dan membuka sekali. |
| **3** | **Selected Work (`.selected-work.section-block--subtle`)**<br>*Featured projects grid (default 2 featured) + CTA `Lihat Seluruh Katalog Proyek (10) →`* | **Robot pindah ke Kiri (42%)** dengan *camera orbit sweep* mulus; Grid kartu proyek tampil di **58% kanan** di atas gradien `--paper-deep`. | Pos: `[-0.36, 0.24, 0.46]`<br>LookAt: `[0.10, 0.14, 0.02]` *(menggeser robot ke kiri frame)* | `J1: -26°`<br>`J2: -8°`<br>`J3: -34°`<br>`J4: +36°`<br>`α: 52°` *(Inspect / Point Right)* | Aksen rim light bergeser mengikuti kategori proyek yang di-hover (Teal untuk IoT, Terracotta untuk AI, Cobalt untuk DevTool/Web). | **Hover kartu proyek** menggerakkan lengan ke *pose signature* kategori proyek tersebut (lihat tabel 5.4) dan menampilkan nama proyek pada strip telemetri. Klik tombol **"Preview di Workcell"** membuka Mode B. |
| **4** | **Engineer Profile & Capabilities (`#profil`, `.about-section`)**<br>*Kiri: `about-profile-card` (Marshel Andhino, bio, focus, philosophy). Kanan: 3 `about-capability-card` (`01 Interface`, `02 Backend`, `03 IoT & Hardware`)* | **Robot di Kanan-Bawah / Center-Back Architectural Framing** (`opacity` & *depth-of-field* visual halus via distance zoom-out), atau terintegrasi di slot atas kolom kanan di atas 3 kartu kapabilitas sehingga `about-profile-card` kiri 100% bersih. | Pos: `[0.42, 0.28, 0.52]`<br>LookAt: `[0.00, 0.13, 0.00]` | Default: `J1: 0°`, `J2: -18°`, `J3: -28°`, `J4: +16°`, `α: 36°`<br>*(Hover `01`→`J4:+40°`; Hover `02`→`J2:+10°, J3:-42°`; Hover `03`→`J2:-28°, J3:-15°, α:22.1°`)* | Pencahayaan seimbang netral menonjolkan detail mekanis: bearing `6806-2RS`, baut ISO, kabel belakang, dan penutup ventilasi biru kobalt. | Hover pada masing-masing `about-capability-card` (`01`, `02`, `03`) langsung mengartikulasikan segmen lengan terkait (Wrist/UI precision → Spine/Backend architecture → Full Gripper Clamp/IoT Hardware). |
| **5** | **Engineering Workflow (`.section-block--inverse`)**<br>*Band gelap kontras tinggi (`#17201e` / `#0b100f`), 4 langkah `.process-grid`: `01 Analisis`, `02 Desain Arsitektur`, `03 Modular Dev`, `04 Optimasi & Monitoring`* | **Dramatic Dark-Lab Mode:** Background band gelap menjadi panggung penuh; Robot berada di **40% kiri** dengan rim light cyan `#5ce1ff` tajam; 4 kartu proses berada di **60% kanan** (grid 2×2). | Pos: `[-0.32, 0.22, 0.40]`<br>LookAt: `[0.09, 0.15, 0.00]` *(close-up mekanis)* | **01 Analisis:** `(-45°, -10°, -40°, +35°, 52°)`<br>**02 Arsitektur:** `(-15°, +12°, -48°, +22°, 35°)`<br>**03 Modular Dev:** `(+20°, -26°, -18°, +42°, 22.1°)`<br>**04 Optimasi:** `(+45°, -14°, -26°, +10°, 48°)` | Transisi otomatis ke **Dark Lab Lighting** (bahkan saat situs di Light Mode!) dengan rim cyan `#5ce1ff` (`2.4`) + fill amber `#ff9440` (`1.3`) agar menyatu mulus dengan `.section-block--inverse`. | Scroll progress di dalam section ini (atau klik/hover langkah `01`–`04`) melangkahkan robot secara deterministik melalui 4 *kinematic waypoints* yang mewakili siklus kerja rekayasa. |
| **6** | **Start a Conversation / Brief Builder (`.home-contact`)**<br>*Kiri: narasi & availability. Kanan: `.intake-preview` 4 pill interaktif (`Web Application`, `IoT & Hardware System`, `Backend API & Database`, `Full Stack End-to-End`) → `/contact?type=&brief=`* | **Robot kembali ke Kiri-Bawah (42%)** menghadap pengunjung dalam pose "Present / Ready for Handoff"; `.intake-preview` dan tombol kontak bersih di **58% kanan**. | Pos: `[0.28, 0.25, 0.46]`<br>LookAt: `[0.08, 0.13, 0.00]` | `J1: +12°`<br>`J2: -24°`<br>`J3: -16°`<br>`J4: +32°`<br>`α: 52.0°` *(Open Hand / Ready Handoff)* | Kembali ke lighting tema aktif (`Light` atau `Dark`); `Robot_Pedestal_LED` berdenyut lembut (`--success` / `--accent`). | Hover setiap pill tipe proyek mengarahkan sudut `J1` dan kemiringan `J4` secara halus menuju arah pill yang dipilih; klik pill membuka `/contact?type=...&brief=...` dengan parameter prefilled. |

### 5.4 Pemetaan Interaksi 10 Proyek Riil (`database/05-projects.sql`) & Rekomendasi Flagship

Setiap proyek aktual di `mars-portfol-v2` dipetakan ke *Pose Preset* & *Accent LED Color* agar tidak ada proyek fiktif sekaligus mendukung CMS dinamis berdasarkan `category`:

| Kategori CMS (`mars-portfol-v2`) | Proyek Riil Terdaftar (`05-projects.sql`) | Preset Pose Robot `(J1, J2, J3, J4, α)` | Warna Rim/LED Aksen |
| :--- | :--- | :--- | :--- |
| **IoT System** | 1. **Entok Monitoring** *(ESP32, WebSocket, Flask, MySQL, Next.js)* | `(-20°, -28°, -12°, +34°, 22.1°)` — *Precision Sensor Probe* | Teal `#0e5655` / `#71c9c2` |
| **AI Application** | 2. **Mars AI Local** *(Ollama, FastAPI, Next.js)*<br>3. **Mars Web Translator AI** *(Manifest V3, Qwen 2.5)*<br>6. **Mars Face — AuraReader** *(Vision AI, Webcam)* | `(+10°, +8°, -46°, +32°, 46°)` — *Neural Scan / High Focus* | Amber/Terracotta `#d95836` / `#f07852` |
| **Developer Tool** | 4. **Mars MCP Backend Analyzer** *(Python, AST, MCP)*<br>5. **Mars MCP Git Publisher** *(Git, MCP, Ruff)* | `(-38°, -16°, -28°, +40°, 32°)` — *Pipeline Dispatch* | Cobalt `#2461d9` / `#4f86f7` |
| **Backend API** | 7. **Mars Buket Backend** *(Flask, SQLAlchemy, JWT, Alembic)* | `(+35°, -10°, -38°, +20°, 28°)` — *Modular Stack Hold* | Emerald `#4a6b51` / `#88bb91` |
| **Web Application** | 8. **Mars Portfolio** *(Full-stack CMS + Docker/Nginx)*<br>9. **Culiner Foods** *(JSON Catalog)*<br>10. **Katalog Audio** *(Audio Hardware Catalog)* | `(+22°, -20°, -22°, +26°, 52.0°)` — *Showcase Present* | Warm Amber `#d96b1a` / `#fa7014` |
| **Rekomendasi CMS (Proyek #11 — Flagship)** | **Robot ARM v1 — 4-DOF Desktop Manipulator & Genesis RL** *(SOLIDWORKS 2025, 4× MG996R + MG90S, PETG/TPU, Genesis PPO 50 Hz, Three.js)* | **Meluncurkan Mode B penuh** (Workcell Conveyor + 5 Cartridges + Live AI Playground) | Cyan `#5ce1ff` + Amber `#fa7014` |

> **Catatan CMS:** Penambahan *Robot ARM v1* dilakukan melalui `/admin/projects` (dengan `is_featured = true`, `sort_order = 1`) tanpa perlu mengubah tabel SQL maupun kode backend Flask.

### 5.5 Strategi 3D untuk Rute Publik Sekunder & Rute Admin

| Rute (`front_end/src/app/`) | Strategi Canvas 3D | Alasan UX & Performa |
| :--- | :--- | :--- |
| **`/projects`** (`EditorialProjects.tsx`) | **Docked Corner Preview / Ambient Grid:** Lengan robot tampil di sudut kanan atas Hero `/projects` (atau merespons hover baris di mode `Grid`/`Table` spec switcher). | Menjaga keterbacaan katalog 10 proyek, filter kategori, dan tabel spesifikasi tetap tajam. |
| **`/projects/[id]`** (`EditorialProjectDetail.tsx`) | **Standar:** Ambient lattice ringan (`NetworkBackground` mode) agar cover, `ProjectVideo`, diagram *System Architecture*, & `Gallery` lightbox fokus penuh.<br>**Khusus slug/proyek `Robot ARM v1`:** Embed interaktif **Workcell & AI Playground Canvas** langsung di area Hero detail! | Memaksimalkan dampak teknis untuk studi kasus robotika tanpa membebani studi kasus web/backend lainnya. |
| **`/skills`** (`EditorialSkills.tsx`) | **Interactive Spec Companion:** Lengan robot tampil di sisi kanan Hero `/skills`; klik/hover 20 skill (8 kategori: *Frontend, Backend, Data, Security, Infrastructure, IoT & Systems, AI, Developer Tools*) atau 3 milestone (`2022–2023`, `2023–2024`, `2024–SEKARANG`) memicu pose mikro sebelum membuka `SkillDetailModal`. | Menghubungkan daftar skill & perjalanan karier dengan artefak rekayasa fisik. |
| **`/certificates`** (`EditorialCertificates.tsx`) | **Minimalist Ambient Only** (tanpa lengan penuh) agar `CertificatePreviewModal` zoom gambar & iframe PDF bebas distraksi GPU. | Memprioritaskan ketajaman dokumen PDF dan performa scroll. |
| **`/contact`** (`ContactSection.tsx`) | **Standby Companion Pose** di latar kolom kiri/atas form; saat pesan berhasil terkirim (`POST /api/messages/`), lengan melakukan gestur *acknowledgement nod* (`J4` +25° → +5° → +20°) dan gripper menutup-membuka lembut. | Memberi feedback mikro yang berkesan tanpa menghambat pengisian form intake. |
| **`/login` & `/admin/*`** | **3D DINONAKTIFKAN TOTAL (0 WebGL context)** — identik dengan perilaku `IntroGate` saat ini. | Menjamin dashboard CMS (`/admin/projects`, `/skills`, `/vps`, dll.) 100% ringan dan cepat. |

---

## 6. Model Interaksi, Kontrol & Pengalaman Pengguna (Interaction Model & Controls)

### 6.1 Scroll-Driven Kinematics (Zero React Re-Renders)

- **Mekanisme:** Sebuah *scroll observer* pasif (`IntersectionObserver` + `window.scrollY` ter-clamp pada `requestAnimationFrame`) menghitung progres kontinu `scrollProgress ∈ [0, 5]` antar 6 section Homepage.
- **Interpolasi:** Sudut target `[q1, q2, q3, q4, alpha]` dan kamera `[pos, lookAt]` diinterpolasi menggunakan *exponential damping* (`1 - Math.exp(-lambda * dt)`, `lambda = 6.5` untuk joint, `4.5` untuk kamera) di luar React state (100% disimpan di dalam class controller `RobotArmStageController`).
- **Sinkronisasi HUD:** Snapshot telemetri (`qDeg`, `tcpMm`, `activeSection`, `mode`, `aiErrorMm`) di-emit ke React via callback ter-throttle pada **`12 Hz`** (`~83 ms`), menjaga animasi WebGL tetap **60 FPS konstan dengan 0 React re-render per frame**.

### 6.2 Pointer-Follow & Hover-to-Target TCP

- Di desktop (`pointer: fine`), pergerakan kursor di atas viewport menambahkan offset target IK mikro (`ΔX ±25 mm`, `ΔY ±35 mm`, `ΔZ ±20 mm`) yang di-clamp ketat ke dalam *collision-free sweet spot* **`r = 145–265 mm`** menggunakan `solveIk4Dof()` dari `kinematics.ts`.
- Saat kursor masuk ke kartu proyek, kartu kapabilitas, atau pill *Brief Builder*, pointer-follow otomatis berhenti sementara dan lengan berpindah tegas ke *pose preset* elemen tersebut.

### 6.3 Mode B: Interactive Workcell Inspector & Live Genesis PPO AI Playground

Pengunjung dapat mengaktifkan **Mode B ("Open 3D Workcell & AI Lab")** melalui tombol pill di `PublicNavbar` atau tombol kontekstual di Hero / Selected Work. Mode ini mewarisi langsung arsitektur teruji dari `web_portfolio/`:

1. **Workcell Conveyor & 12-Stage Pick-and-Place (`~1.9 s`):**  
   Memuat `workcell_env.glb` (`145.3 KB`) yang berisi konveyor 21-slat, 5 kartrid portofolio (`Portfolio_Box_01_About` .. `Portfolio_Box_05_Contact`) yang dipetakan ke data live `PublicDataProvider` (`About`, `Robot ARM v1`, `Projects`, `Skills`, `Contact`), serta `Inspection_Pad` + `Inspection_Hologram_Cone`.  
   Mengklik kartrid 3D **atau** tombol 2D pada bottom dock menjalankan siklus `IDLE → ALIGN → DESCEND → GRASP (α=22.1°) → LIFT → CARRY → PLACE → RELEASE (α=52.0°) → INSPECTING` (tutup kartrid terbuka, hologram menyala, panel detail terbuka di kanan). Klik baru langsung menginterupsi dan mengembalikan/mengambil kartrid baru.
2. **Manual FK/IK & Genesis PPO AI Playground:**  
   Toggle **"AI Playground"** memuat secara lazy `reach_ai_weights.json` (`959.3 KB`), mengaktifkan `OrbitControls`, menampilkan slider target `X / Y / Z` (serta tombol *Random Target*), dan menjalankan kebijakan neural network PPO (`21 → 256 → 128 → 64 → 4` ELU) secara real-time di **50 Hz (`0.08 ms`/tick)** sambil menampilkan *live Euclidean error (mm)* vs threshold sukses `< 5 mm` (benchmark `84.0%`).
3. **Opt-In Procedural Servo Audio (`servoSynth.ts`):**  
   Tombol mute/unmute (default: **MUTED**) menghasilkan dengungan motor servo proporsional terhadap kecepatan sudut joint, bunyi klik halus saat `ALPHA_CLAMP`, dan nada chime lembut saat kartrid tiba di `Inspection_Pad`.

### 6.4 Aksesibilitas & Keyboard Navigation

| Fitur / Shortcut | Perilaku yang Ditetapkan |
| :--- | :--- |
| **`prefers-reduced-motion: reduce`** | Menonaktifkan animasi scroll kontinu, breathing, dan pointer-follow. Menampilkan pose statis beresolusi tinggi (atau fallback gambar render Blender `<img>`) dan mengaktifkan **Instant Mode** secara otomatis. |
| **Toggle `Instant Mode`** | Tersedia di HUD Mode B: melewati animasi pick-and-place `1.9 s` dan langsung menampilkan kartrid di *Inspection Pad* + membuka konten panel dalam `< 150 ms`. |
| **Keyboard `1`–`5`** | Di Mode B: memilih langsung modul `01 About` hingga `05 Contact`. |
| **Keyboard `Esc`** | Menutup Mode B / Inspector Drawer / `ResumeModal` / mengembalikan fokus ke tombol pemicu. |
| **Keyboard `Space` / `P`** | Menjeda (*pause/resume*) simulasi AI Playground atau animasi servo. |
| **Screen Reader & Focus** | Elemen `<canvas>` diberi `aria-hidden="true"` (kecuali kontrol interaktif 2D di atasnya yang memiliki `aria-label`, `role="region"`, dan focus ring `2px solid var(--accent)`). Seluruh informasi portofolio 100% tersedia dalam DOM semantik SSR. |

### 6.5 Strategi Fallback Mobile & Low-GPU (Progressive Enhancement)

Mengadopsi langsung matriks deteksi kapabilitas dari `mars-portfol-v2`:

| Kondisi Klien | Strategi Rendering | Dampak UX |
| :--- | :--- | :--- |
| **Tier 1 — Desktop / Modern Mobile GPU** (`hardwareConcurrency > 2`, koneksi cepat, motion aktif) | Full WebGL `RobotArmStage` (`dpr <= 1.5`, PCF shadow ringan, 60 FPS) + Mode B on-demand. | Pengalaman interaktif penuh dengan AI Playground 50 Hz. |
| **Tier 2 — Mid/Compact Mobile (`< 768px`, touch)** | Stage 3D dipusatkan di Hero slot (`320px` height), `dpr <= 1.25`, shadow map `512×512` (atau shadow off + contact disc), pause otomatis saat canvas keluar viewport (`IntersectionObserver`) dan saat tab tidak aktif (`visibilitychange`). | Hemat baterai, nol jank saat scroll halaman panjang. |
| **Tier 3 — Low-GPU / Data Saver / Reduced Motion** (`hardwareConcurrency <= 2`, `navigator.connection.saveData`, `2g`/`3g`, `prefers-reduced-motion`, atau `webglcontextlost` permanen) | **Zero WebGL Overhead:** Menampilkan aset statis WebP/AVIF resolusi tinggi yang diekspor dari `blender_hero_render.png` (varian Light & Dark background-matched) dengan overlay badge telemetri statis dan tombol opsional *"Aktifkan Tampilan 3D"*. | LCP `< 1.5 s`, konten editorial 100% utuh, tidak pernah blank screen. |

---

## 7. Arsitektur Teknis & Pipeline Aset 3D

### 7.1 Keputusan Stack 3D: Vanilla Three.js (`^0.186.1`) vs `@react-three/fiber`

| Kriteria Evaluasi | Vanilla Three.js Imperative Controller *(DIREKOMENDASIKAN)* | `@react-three/fiber` (`^9`) + `drei` (`^10`) |
| :--- | :--- | :--- |
| **Kompatibilitas `React 19.2.4` + `Next.js 16.3.0` + `reactCompiler: true`** | **100% Aman.** Terisolasi di dalam `useEffect` + dynamic `import()`, nol bentrok dengan `babel-plugin-react-compiler`. | Rentan konflik memoization React Compiler (butuh `"use no memo"` manual) dan sensitif terhadap peer version `three@0.186.1`. |
| **Keselarasan dengan `mars-portfol-v2`** | **Identik** dengan pola produksi `introScene.ts` dan `networkBgScene.ts` yang sudah ada. | Memperkenalkan paradigma & reconciler baru yang tidak digunakan bagian lain aplikasi. |
| **Portabilitas Kode `web_portfolio/`** | **Langsung portable:** `kinematics.ts`, `reachAiPolicy.ts`, `servoSynth.ts`, dan logika `WorkcellCanvas.tsx` sudah Vanilla Three.js. | Membutuhkan rewrite penuh ke JSX/hooks R3F. |
| **Ukuran Bundle JS Tambahan** | **`~0 KB` framework overhead** (`three ^0.186.1` sudah terpasang di `package.json`). | Menambah `~45–80 KB` gzipped untuk reconciler & helper. |
| **Kontrol Lifecycle WebGL** | Kontrol absolut atas `renderer.dispose()`, `forceContextLoss()`, dan `requestAnimationFrame` pause. | Abstraksi ekstra menyulitkan koordinasi handoff context dengan `IntroGate`. |

**Keputusan Final:** Gunakan **Vanilla Three.js `^0.186.1`** melalui dynamic client-side import (`"use client"`). **Tidak ada instalasi paket NPM berat baru yang wajib** (hanya opsional `@gltf-transform/cli` sebagai *dev-time asset build tool* di luar runtime Next.js).

### 7.2 Lifecycle Single WebGL Context (`IntroGate` → `RobotArmStage`)

```text
[1. SSR Render]     Next.js Server Component merender HTML lengkap (getPublicFallback() → PublicDataProvider).
                    Zero Three.js dibundle di SSR chunk. LCP teks & gambar langsung tampil.
        │
        ▼
[2. IntroGate]      Jika sessionStorage['marshel:intro-seen'] belum ada (dan bukan /login|/admin):
                    IntroGate memutar /models/marshel-intro-v1.glb (4s, timeout 3s).
                    Selesai → dispose geometries/materials → gl.forceContextLoss() → dispatch INTRO_DONE_EVENT.
        │
        ▼
[3. Handoff Stage]  RobotArmStage (menggantikan NetworkBackground di /) menunggu INTRO_DONE_EVENT
                    + requestIdleCallback (atau segera mount jika intro sudah pernah dilihat).
                    Dynamic import('./robotStageScene') + fetch('/models/robot-arm-v1.opt.glb').
        │
        ▼
[4. Steady State]   1 WebGL Context tunggal merender Robot ARM v1 + Parametric Lattice Floor.
                    ThemeProvider → stage.setTheme('light'|'dark') (300ms lerp).
                    visibilitychange(hidden) → pause rAF loop.
        │
        ▼
[5. On-Demand Lab]  Pengguna klik "Workcell & AI Lab" (Mode B):
                    Lazy-load workcell-env-v1.opt.glb (145 KB) + reach_ai_weights.json (959 KB)
                    ke dalam scene/WebGL Context yang SAMA (0 context baru!).
```

### 7.3 Hierarki Scene Graph & Joint Pivot Eksak (`robot_arm_v1.glb`)

Controller `robotStageScene.ts` mengambil referensi node langsung dari scene graph `robot_arm_v1.glb` (glTF Y-up meters) tanpa membongkar ulang hierarki:

```text
StageRoot (THREE.Group)
├── StudioFloorGroup (ShadowMaterial + Parametric Lattice Points/LineSegments dari networkBgScene)
├── WorkcellEnvRoot (lazy-loaded workcell_env.glb — hanya aktif di Mode B)
│   ├── Conveyor_Rail_Assembly (Conveyor_Slats_Group: Belt_Slat_01..21, Portal_*, Chevron_1..6, Pickup_Zone_LED_L/R)
│   ├── Portfolio_Box_01_About .. Portfolio_Box_05_Contact (*_Body, *_Band, *_Lid -> *_Cap + *_Pip)
│   ├── Inspection_Pad (Inspection_Pad_Ring, Inspection_Hologram_Cone, Inspection_Pad_Reticle, Pad_SensorTower_1..3)
│   └── Lab_Status_Monitor, Desk_Main_Top, Wall_Nameplate_*, Wall_TechRib_1..6, Studio_Cyclorama
└── Robot_Root (dari robot_arm_v1.glb — 23 nodes, 11 meshes, 63,330 tris)
    ├── base_link (mesh — pedestal Ø170 mm di Z/Y=0)
    └── J1_yaw                  T=[0, 0.051, 0]       rot.y = +q1        [-85° .. +85°]
        ├── link1_turntable_shoulder (mesh)
        └── J2_shoulder         T=[0, 0.029, 0]       rot.z = -q2        [-55° .. +55°]
            ├── link2_upper_arm (mesh)
            └── J3_elbow        T=[0, 0.110, 0]       rot.z = -q3        [-65° .. +45°]
                ├── link3_forearm (mesh)
                └── J4_wrist    T=[0.110, 0, 0]       rot.z = -q4        [-55° .. +55°]
                    ├── link4_wrist_gripper_body (mesh)
                    ├── TCP_Point       T=[0.106, 0, 0]  (marker target IK & 3D HUD anchor)
                    ├── J5_crank_L      T=[0.0635, 0.011,  0.008]  rot.y = -alpha → crank_L
                    │   └── J5_jaw_L_par T=[0.032, -0.004, 0]      rot.y = +alpha → jaw_L
                    ├── J5_crank_R      T=[0.0635, 0.011, -0.008]  rot.y = +alpha → crank_R
                    │   └── J5_jaw_R_par T=[0.032, -0.004, 0]      rot.y = -alpha → jaw_R
                    ├── J5_fol_L        T=[0.0515, 0.003,  0.020]  rot.y = -alpha → fol_L
                    └── J5_fol_R        T=[0.0515, 0.003, -0.020]  rot.y = +alpha → fol_R
```

*Konversi Koordinat:* Seluruh persamaan IK/FK di `kinematics.ts` menggunakan frame teknik CAD/URDF Z-up (`blToGl(x, y, z) = [x, z, -y]`), sehingga nilai sudut dan jarak TCP `100%` konsisten dengan model SOLIDWORKS dan simulasi Genesis.

### 7.4 Pipeline Optimasi Aset & Kompresi (Meshopt vs Draco)

`robot_arm_v1.glb` (`391.5 KB`) dan `workcell_env.glb` (`145.3 KB`) saat ini menggunakan `KHR_draco_mesh_compression` serta mengandung 43 material duplikat pada file robot. Langkah *asset prep* yang direkomendasikan sebelum dimasukkan ke `front_end/public/models/`:

1. **Deduplikasi Material & Prune (Wajib):**  
   Jalankan `gltf-transform dedup` dan `gltf-transform prune` pada `robot_arm_v1.glb` untuk memangkas **43 material → ~10–12 material unik** (menghilangkan duplikat `.001/.002/.003`), mengurangi shader compile time di mobile hingga >50%.
2. **Penyelarasan Kompresi ke `Meshopt` (Sangat Direkomendasikan):**  
   `mars-portfol-v2` **sudah membundle `MeshoptDecoder`** untuk `/models/marshel-intro-v1.glb`. Mengonversi `robot_arm_v1.glb` dan `workcell_env.glb` ke `EXT_meshopt_compression` via `gltf-transform meshopt` (`--level medium`) menghasilkan ukuran serupa (`~380–460 KB` + `~140 KB`) sekaligus **menghapus kebutuhan men-deploy `draco_decoder.wasm` (`192 KB`) + `draco_wasm_wrapper.js` (`58 KB`)** ke `front_end/public/draco/`.  
   *(Alternatif jika tetap memakai Draco: salin `web_portfolio\public\draco\*` ke `front_end\public\draco\` dan muat `DRACOLoader` secara lazy).*
3. **Penamaan Berversi & Caching:**  
   Simpan hasil ekspor sebagai:
   - `front_end/public/models/robot-arm-v1.opt.glb`
   - `front_end/public/models/workcell-env-v1.opt.glb`
   - `front_end/public/models/reach-ai-weights-v1.json` (lazy-loaded hanya saat AI Playground dibuka)
   - `front_end/public/images/robot-arm-fallback-light.webp` & `robot-arm-fallback-dark.webp` (`< 45 KB` per file untuk Tier 3 fallback).  
   Seluruh file di `/models/:path*` otomatis mendapat header `Cache-Control: public, max-age=31536000, immutable` dari `front_end/next.config.ts` dan dikecualikan dari cache SW `public/sw.js` (`v6`).

### 7.5 Guardrails Performa & Budget WebGL

| Metrik Performa | Target Budget Ketat | Mekanisme Pengukuran & Penegakan |
| :--- | :--- | :--- |
| **Initial 3D Asset Download (Mode A)** | `<= 450 KB` (`robot-arm-v1.opt.glb`) | Dihasilkan dari optimasi `gltf-transform dedup + meshopt`; dimuat setelah `INTRO_DONE_EVENT`. |
| **On-Demand Lab Download (Mode B)** | `<= 1.15 MB` (`workcell-env` + `reach-ai-weights.json`) | Lazy-fetched hanya saat tombol *Workcell / AI Lab* diklik. |
| **Total Triangles (Mode A / Mode B)** | `63,330` tris / `72,718` tris | Sudah terverifikasi dari ekspor Blender aktual (`<= 80k` tris). |
| **Draw Calls (Mode A)** | `<= 18` draw calls (11 robot meshes + floor + lattice) | Deduplikasi 43→12 material mencegah material-split berlebih. |
| **Pixel Ratio (`renderer.setPixelRatio`)** | `Math.min(window.devicePixelRatio, 1.5)` (`1.25` di `< 768px`) | Mencegah fill-rate bottleneck di layar Retina 3×. |
| **Post-Processing** | **ZERO multi-pass bloom/SSAO** di Mode A | Gunakan `ACESFilmicToneMapping` + emissive material + Fresnel shader (hemat 4–6 ms/frame). |
| **Frame Rate Target** | `60 FPS` desktop / `>= 45 FPS` mid-tier mobile | Auto-downgrade shadow map jika moving-average frame time `> 28 ms` selama 2 detik. |
| **LCP Homepage (`/`)** | `< 2.0 s` (tidak terpengaruh 3D) | SSR teks & metrik render instan; WebGL dimuat async pasca-hydration. |

### 7.6 Struktur Folder Integrasi di `mars-portfol-v2/front_end/`

```text
front_end/
├── public/
│   ├── models/
│   │   ├── marshel-intro-v1.glb          # (eksisting — 4.52 MB)
│   │   ├── robot-arm-v1.opt.glb          # (baru — ~390 KB, dedup + meshopt)
│   │   ├── workcell-env-v1.opt.glb       # (baru — ~145 KB, lazy Mode B)
│   │   └── reach-ai-weights-v1.json      # (baru — 959 KB, lazy AI Playground)
│   └── images/
│       ├── robot-arm-fallback-light.webp # (baru — static Blender render fallback)
│       └── robot-arm-fallback-dark.webp  # (baru — static Blender render fallback)
└── src/
    ├── lib/
    │   └── robotics/
    │       ├── kinematics.ts             # Porting dari web_portfolio/src/robotics/kinematics.ts
    │       ├── reachAiPolicy.ts          # Porting dari web_portfolio/src/robotics/reachAiPolicy.ts
    │       ├── choreography.ts           # Keyframes 6 section Homepage + preset kategori 10 proyek
    │       └── servoSynth.ts             # Porting dari web_portfolio/src/audio/servoSynth.ts
    └── components/
        └── robotics/
            ├── RobotArmStage.tsx         # Client shell ("use client"), ThemeProvider & scroll listener
            ├── robotStageScene.ts        # Vanilla Three.js unified controller (Mode A + Lattice + Mode B)
            ├── RobotTelemetryHUD.tsx     # Floating telemetry bar, mode switcher, audio & Instant Mode
            ├── WorkcellLabDrawer.tsx     # Mode B overlay: 5-module dock, AI XYZ sliders, Inspector Drawer
            └── RobotStaticFallback.tsx   # Tier-3 fallback (reduced-motion / saveData / low-GPU)
```

---

## 8. Component Stylings & UI Patterns

Semua komponen UI baru mengikuti bahasa visual `mars-portfol-v2` (border `1px solid var(--line)`, radius `6px–10px`, permukaan kaca tipis `var(--hud-glass)`, dan tipografi `Newsreader` + `Plus Jakarta Sans` + `JetBrains Mono`).

### 8.1 Calibration Boot Sequence & Integrasi `IntroGate`

- **`IntroGate` eksisting tetap menjadi gerbang pembuka utama** (4s logo 3D, sekali per sesi tab via `sessionStorage['marshel:intro-seen']`).
- Saat `RobotArmStage` sedang mengunduh `robot-arm-v1.opt.glb` (`~390 KB`, biasanya `150–400 ms` pasca-intro), tampilkan **Calibration Micro-Pill** non-blocking di pojok kanan bawah (bukan fullscreen loader yang menghalangi pembacaan!):
  - Visual: Pill `height: 32px`, `border: 1px solid var(--hud-border)`, `background: var(--hud-glass)`, progress bar `2px` warna `var(--technical)`, teks `JetBrains Mono 11px`: `CALIBRATING 4-DOF KINEMATICS // 78%`.
  - Begitu GLB siap, lengan melakukan animasi *boot unfold* halus selama `700 ms` dari pose terlipat (`J2: -45°, J3: -55°`) menuju Pose Hero (`J1: +18°, J2: -14°, J3: -22°, J4: +28°`), lalu micro-pill berubah menjadi **Live Telemetry Pill**.

### 8.2 Upgraded `TelemetryWidget` & Floating Telemetry Pill

- **Hero `TelemetryWidget` (Upgrade langsung di `.engineering-note`):**  
  Menambahkan mode tab mikro (`[ ROBOT 4-DOF ]` / `[ ESP32 NODE ]`) di dalam widget yang sudah ada sehingga data eksisting (MQTT/WS latency & packet counter) tetap terjaga sambil menampilkan live sudut `J1..J4`, bukaan `J5 (mm)`, dan koordinat `TCP (X, Y, Z)` dengan `tabular-nums`.
- **Floating Telemetry Pill (Bottom-Left / Bottom-Right saat scroll):**  
  - Ukuran ringkas: `padding: 6px 12px`, `border-radius: 999px`, `background: var(--hud-glass)`, `backdrop-filter: blur(12px)`, `border: 1px solid var(--hud-border)`.
  - Isi: Status dot `6px` (`--success`), readout singkat `J1 +18.0° · TCP 182,24,194`, tombol toggle **Audio (Muted)**, dan tombol CTA sekunder **`Open 3D Lab ↗`** (warna `--technical` / `--accent`).

### 8.3 Interactive Project Cards (3D-Linked)

- Mempertahankan struktur kartu `.project-card` dari `globals.css` dengan tambahan:
  - **Indikator Koneksi 3D:** Sudut kanan atas kartu memiliki *micro-reticle* `10px` warna `--line-strong` yang berubah menjadi `--accent` saat di-hover (`transition: 200ms ease`) sambil memicu pose robot.
  - **Action Footer:** Tautan detail proyek eksisting (`Pelajari Studi Kasus →`) ditambah tombol kecil khusus proyek robotika/hardware (`Inspect in 3D`).
  - **Surface Contrast:** Latar kartu `color-mix(in srgb, var(--surface) 92%, transparent)` + `backdrop-filter: blur(10px)` agar selalu lulus kontras WCAG AA meski robot bergerak di dekat tepi kartu.

### 8.4 HUD Dividers & Coordinate Reticles

- Garis pemisah teknis menggunakan `1px solid var(--line)` dengan penanda sudut (`+` crosshair `8px` pada `JetBrains Mono` atau SVG hairline) di pertemuan blok — mencerminkan estetika *ASME 3rd-Angle Drawing* dari paket gambar CAD `DRW-A00` tanpa terlihat ramai.

### 8.5 Workcell Inspector Drawer & AI Playground Panel (Mode B)

- **Desktop (`>= 1024px`):** Panel kanan melayang (`width: min(440px, 42vw)`, `right: 24px`, `top: 88px`, `bottom: 84px`), `border-radius: 10px`, `background: var(--hud-glass)`, `border: 1px solid var(--hud-border)`. Robot Workcell otomatis bergeser ke 55% kiri viewport via Split-Stage Camera Director.
- **Mobile (`< 768px`):** Berubah menjadi *Bottom Sheet* (`max-height: 54vh`, `border-radius: 14px 14px 0 0`, drag handle `36×4px`) sehingga Workcell 3D di 46% layar atas tetap terlihat penuh.
- **AI Playground Controls:** 3 slider presisi (`Target X: 145..255 mm`, `Y: -120..+120 mm`, `Z: 55..220 mm`), badge live error (`ERR 2.4 mm · OK < 5mm` berwarna `--success`), tombol `Randomize Target`, dan toggle `Analytical IK` vs `Genesis PPO RL (50 Hz)`.

### 8.6 Tombol & Kontrol Aksi

- **Primary CTA:** Tetap memakai `--action` (`#b94126` Light / `#f07852` Dark) dengan teks `--on-action`, radius `6px`, padding `11px 20px`.
- **3D Lab Trigger Pill (di `PublicNavbar`):** Gaya outline teknis `1px solid var(--technical)` dengan ikon wireframe kubus/lengan `14px` dan label `3D Lab` (`JetBrains Mono 12px`), bersebelahan dengan `Resume // CV` dan `ThemeToggle`.

---

## 9. Roadmap Implementasi Bertahap & Do's / Don'ts

### 9.1 Phased Implementation Plan

#### **Phase 1 — Asset Preparation & Vanilla Three.js Core Shell (Hari 1–2)**
- [ ] Jalankan optimasi aset pada `blender_portfolio\exports\robot_arm_v1.glb` & `workcell_env.glb`: `gltf-transform dedup` (43→12 material) + `gltf-transform meshopt` → simpan ke `front_end/public/models/robot-arm-v1.opt.glb` & `workcell-env-v1.opt.glb`.
- [ ] Ekspor 2 gambar fallback statis resolusi tinggi (`robot-arm-fallback-light.webp` & `robot-arm-fallback-dark.webp`, `< 45 KB`) dari Blender/render yang ada.
- [ ] Porting `kinematics.ts`, `reachAiPolicy.ts`, dan `servoSynth.ts` dari `web_portfolio\src\` ke `front_end/src/lib/robotics/` dan verifikasi tipe TypeScript strict (`tsc --noEmit`).
- [ ] Bangun `RobotArmStage.tsx` & `robotStageScene.ts` (Mode A standalone arm + unified lattice floor) yang mount setelah `INTRO_DONE_EVENT`, tersinkron dengan `ThemeProvider` (`Light`/`Dark`), dan memiliki cleanup `dispose()` bersih.

#### **Phase 2 — Scroll Choreography & Homepage Editorial Integration (Hari 3–4)**
- [ ] Implementasikan `choreography.ts` berisi seluruh 6 keyframe section Homepage `/` (`Hero`, `Quick Metrics`, `Selected Work`, `Engineer Profile`, `Engineering Workflow`, `Brief Builder`) dengan hard safety clamp CAD (`J3 <= +45°`).
- [ ] Sesuaikan layering CSS di `globals.css` (transparansi terkontrol pada `.section-block--subtle` dan transisi Dark Lab lighting pada `.section-block--inverse`) serta split-stage safe zone desktop & mobile.
- [ ] Integrasikan live telemetry `12 Hz` ke `TelemetryWidget` (Hero) dan tambahkan `RobotTelemetryHUD.tsx` (Calibration Micro-Pill + Floating Telemetry Pill).

#### **Phase 3 — Interactive Triggers, Workcell Mode B & Genesis AI Playground (Hari 5–7)**
- [ ] Hubungkan hover/click 10 kartu proyek (`05-projects.sql`), 3 kartu kapabilitas (`01–03`), 4 langkah workflow, dan 4 pill *Brief Builder* ke preset pose kinematika & pointer-follow IK.
- [ ] Bangun `WorkcellLabDrawer.tsx` (Mode B) yang melakukan lazy-load `workcell-env-v1.opt.glb` + `reach-ai-weights-v1.json` di dalam WebGL context yang sama: 12-stage pick-and-place (`~1.9 s`), 5 kartrid tersinkron `PublicDataProvider`, Instant Mode, keyboard `1–5`/`Esc`, dan **50 Hz Genesis PPO AI Playground**.
- [ ] Tambahkan *Robot ARM v1* sebagai proyek unggulan di Admin CMS (`/admin/projects`) dan aktifkan embed 3D interaktif pada halaman detail proyeknya (`/projects/[id]`).

#### **Phase 4 — Performance Audit, Fallback Polish & Hybrid Deployment (Hari 8–9)**
- [ ] Uji 3 tier perangkat: Desktop GPU (60 FPS), Mobile mid-range (`< 768px`, vertical split, DPR `<= 1.25`), dan Tier 3 Fallback (`prefers-reduced-motion`, `saveData`, `webglcontextlost`).
- [ ] Audit Lighthouse & Core Web Vitals (target: LCP `< 2.0 s`, CLS `< 0.05`, WCAG AA di Light & Dark Mode).
- [ ] Verifikasi `next build` (dengan `reactCompiler: true`), HTTP header `immutable` untuk `/models/*.glb`, PWA Service Worker `v6` bypass, dan deploy ke **Vercel (frontend)** + **VPS Docker (Flask/MySQL)**.

### 9.2 Engineering & Design Do's and Don'ts

| ✅ DO (Wajib Dilakukan) | ❌ DON'T (Hindari Sepenuhnya) |
| :--- | :--- |
| **Gunakan Vanilla Three.js `^0.186.1`** di dalam client-only dynamic import agar selaras dengan `Next.js 16.3` + `React 19.2` + `reactCompiler: true`. | **Jangan instal `@react-three/fiber` v8** atau menjalankan Three.js saat SSR — akan merusak React 19 / React Compiler & hydration. |
| **Pertahankan 1 WebGL Context aktif** dengan melepas `IntroGate` (`forceContextLoss()`) sebelum mount `RobotArmStage`, dan menyatukan `NetworkBackground` ke dalam scene yang sama. | **Jangan menjalankan 3 canvas WebGL bersamaan** (`IntroGate` + `NetworkBackground` + `RobotArmStage`) — memicu crash memori GPU di mobile. |
| **Patuhi batas joint CAD-verified**, khususnya **`J3_elbow ∈ [-65°, +45°]`** dan **`r = 145–265 mm`** pada seluruh pose & IK target. | **Jangan membiarkan IK atau scroll pose melewati `+45°` di `J3`** — menyebabkan tabrakan fisik mesh `link3_forearm` ke `link2_upper_arm`. |
| **Simpan loop animasi 60 FPS di luar React state** dan throttle pembaruan UI HUD maksimal `12 Hz` dengan `tabular-nums`. | **Jangan memanggil `setState()` di dalam `requestAnimationFrame`** — akan melumpuhkan performa React di semua perangkat. |
| **Hormati dual-theme `Light` (`#f3f0e8`) & `Dark` (`#101614`)** serta pisahkan zona aman teks dari lengan 3D. | **Jangan memaksa latar hitam penuh + efek neon glow/bloom berat** di Light Mode — merusak identitas editorial `mars-portfol-v2`. |
| **Biarkan audio `servoSynth.ts` default MUTED** dan hormati `prefers-reduced-motion` + `saveData`. | **Jangan memutar audio otomatis** atau memblokir konten SSR dengan loading screen 3D fullscreen yang tidak bisa dilewati. |
| **Deduplikasi 43 material GLB → ~12 shader** dan gunakan lazy-load untuk `workcell-env` & `reach-ai-weights`. | **Jangan memuat `reach_ai_weights.json` (`959 KB`) di initial page load** Homepage `/` sebelum pengguna membuka AI Playground. |
