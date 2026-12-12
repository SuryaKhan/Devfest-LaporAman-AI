# Dokumen Produk LaporAman AI
### *Platform Pelaporan Infrastruktur Kota Cerdas Berbasis Kecerdasan Buatan*
**Google Vibe Coding Competition 2026**

---

## 1. Product Requirements Document (PRD)

### 1.1 Ringkasan Produk (Executive Summary)
**LaporAman AI** adalah platform digital inovatif berbasis web modern yang dirancang khusus untuk memotong birokrasi dan mempercepat proses penanganan kerusakan infrastruktur publik di wilayah perkotaan (seperti jalan berlubang, lampu jalan padam, atau fasilitas umum rusak). 

Platform ini memanfaatkan kekuatan multimoda **Google Gemini 2.5 Flash API** untuk menganalisis foto kerusakan seketika secara otomatis, mengekstraksi jenis kerusakan, dan mengklasifikasikan tingkat urgensi (Tinggi, Sedang, Rendah). Warga dapat membuat laporan langsung dari *smartphone* mereka tanpa perlu melalui proses registrasi yang rumit (*frictionless report*), lengkap dengan auto-deteksi koordinat geografis (GPS). Di sisi pengelolaan, data disajikan dalam dashboard Command Center real-time berbasis **Google Cloud Firestore** untuk mempermudah administrator dan dinas terkait mengintervensi laporan secara tepat sasaran.

---

### 1.2 Masalah & Solusi

| Masalah Utama di Lapangan (Pain Points) | Solusi Digital LaporAman AI |
| :--- | :--- |
| **Birokrasi Lambat & Rumit:** Warga malas melapor karena kendala administrasi, keharusan mengunduh aplikasi lokal berat, atau mengisi formulir panjang. | **Pelaporan Instan Tanpa Login (Zero Friction):** Warga cukup masuk ke web app responsif, mengunggah foto, dan sistem langsung memproses laporan dalam hitungan detik. |
| **Subjektivitas Kategori Laporan:** Formulir manual sering menghasilkan data tidak akurat karena ketidakpahaman warga dalam menentukan jenis kerusakan dan eskalasi bahaya. | **Otomatisasi Analisis Multimoda AI:** Gemini 2.5 Flash menginterpretasikan gambar kerusakan, memberikan deskripsi teknis objektif, dan menetapkan status urgensi bahaya tanpa bias manusia. |
| **Ketiadaan Lokasi Presisi:** Dinas teknis sering kesulitan menemukan lokasi kerusakan karena instruksi arah yang tidak akurat dari pelapor. | **Geolokasi Otomatis (Integrated GPS GPS Mapping):** Integrasi API sensor lokasi perangkat untuk menyertakan titik koordinat instan secara akurat saat foto diunggah. |
| **Response Time yang Lambat:** Data pelaporan tidak langsung masuk ke tim lapangan dan tidak transparan status penanganannya. | **Real-time Synchronization Dashboard:** Sinkronisasi instan database Firestore melacak perubahan status penanganan secara dinamis dari "Diterima" -> "Diproses" -> "Selesai". |

---

### 1.3 Target Pengguna (User Personas)
* **Persona 1: Warga Kota Sederhana (Pelapor):** Mengutamakan kecepatan dan kemudahan akses. Mereka menginginkan sebuah platform mobile-friendly yang tidak memerlukan registrasi email/password hanya untuk melapor satu lubang di depan gang rumah mereka.
* **Persona 2: Operator Command Center (Admin):** Membutuhkan visibilitas data berskala tinggi. Mereka membutuhkan antarmuka desktop yang ringkas dengan peta interaktif, grafik tren kerusakan, dan filter penentuan tingkat bahaya untuk membuat skala prioritas disposisi ke tim lapangan.
* **Persona 3: Dinas Teknis Terkait (Eksekutor lapangan):** Membutuhkan detail informasi pekerjaan, koordinat peta navigasi yang akurat, serta instruksi kerja yang jelas berdasarkan analisis visual AI.

---

### 1.4 Tech Stack (Arsitektur Teknologi)
* **Frontend:** Framework **Next.js (App Router)** yang menawarkan rendering super cepat (*Server-Side Rendering & Client-Side Hydration*), modularitas komponen yang rapi, dan transisi mulus bertenaga **Motion/Framer Motion**.
* **Styling & UI/UX:** **Tailwind CSS** dengan implementasi premium *Dark Mode UI*, memanfaatkan kontras warna tinggi (Slate, Emerald, Amber, Emerald, & Rose) dan tipografi modern (Inter/Space Grotesk) demi memunculkan kesan teknologi canggih (*cybernetic command center vibes*).
* **AI Core Engine:** **Google Gemini 2.5 Flash API** via SDK resmi `@google/genai` pada Next.js Serverless Routes untuk menjamin kerahasiaan API Key. Berfungsi melakukan Vision Analysis untuk klasifikasi teks, ringkasan, dan penentuan parameter bahaya secara *ultra-fast-inference*.
* **Database & Real-time Sync:** **Google Cloud Firestore (Firebase)** untuk penyimpanan data dokumen secara fleksibel, instan, serta mendukung pembaruan status real-time antara sisi warga dan admin tanpa pengulangan muat (*handshake polling*).
* **Storage Provider:** **ImgBB API** untuk CDN penyimpanan berkas gambar dengan aman, efisien, dan siap digunakan kembali untuk pengawasan citra oleh administrator.

---

## 2. MVP (Minimum Viable Product) Scope

LaporAman AI mengemas fitur end-to-end yang tangguh, siap guna, dan bebas dari sekadar mockup pasif:

### 2.1 Alur Pengisian Laporan (Warga / Public Portal)
* **Modul Unggah Gambar Drag & Drop:** Pengguna dapat menjejalkan gambar dengan mudah baik via desktop maupun mobile camera capture.
* **Deteksi Lokasi GPS Terintegrasi:** Meminta otorisasi lokasi ramah untuk merekam garis lintang (*latitude*) dan garis bujur (*longitude*) tempat kejadian kerusakan.
* **Analisis Gemini Vision Instan:** Detektor AI memindai gambar saat diunggah, melontarkan analisis otomatis berupa:
  - Deskripsi dan identifikasi objek kerusakan.
  - Penegasan Kategori (misal: "Jalan Rusak/Berlubang", "Lampu Jalan Mati", "Saluran Air Tersumbat").
  - Tingkat Bahaya Pintar (Rendah / Sedang / Tinggi) beserta alasannya.
* **Formulir Kustom Tambahan:** Pelapor dapat menambahkan catatan personal opsional sebelum menekan tombol "Kirim Laporan".

### 2.2 Dashboard Pemantauan Realtime (Admin Command Center)
* **Statistik Ringkasan Eksekutif (Bento Grid Style):** Panel informatif yang melacak total laporan, penanganan aktif, dan distribusi tingkat bahaya visual dengan grafik ringkas.
* **Daftar Laporan Interaktif (Firestore Stream):** Membaca daftar pelaporan langsung dari Cloud Firestore secara real-time. Perubahan status yang dikunci admin akan terbarui langsung di layar pemantau.
* **Detail Card dengan Data AI:** Menampilkan preview foto kasus, koordinat GPS pelapor (tautan langsung ke peta digital), penjelasan deskriptif dari Gemini AI, serta pengubah status penanganan laporan (Diterima -> Diproses -> Selesai).

---

## 3. Deskripsi Alur Pengguna (User Flow)

Sistem LaporAman AI didesain dengan konsep **"Lapor dalam 3 Ketukan"** demi kepuasan warga maksimal:

```
[Mulai]
   │
   ▼
1. Warga Membuka LaporAman AI (Akses via Mobile Browser / Desktop)
   │
   ▼
2. Unggah Foto Kerusakan (Drag-and-Drop / Langsung Potret dari Kamera HP)
   ├── Rantai Proses parallel:
   │    ├── AI Model  --> Mengirim citra foto ke API Gemini 2.5 Flash
   │    └── GPS Node  --> Meminta akses IP/GPS dan menangkap koordinat lokasi pelapor
   │
   ▼
3. Preview Hasil Analisis AI real-time pada layar (Kategori, Detail Kerusakan, Klasifikasi Bahaya)
   │
   ├─► (Opsional) Mengisi Catatan Tambahan Warga
   │
   ▼
4. Klik button "Kirim Laporan" --> Tersimpan langsung ke Google Cloud Firestore
   │
   ▼
5. Notifikasi Laporan Berhasil Diterima dengan nomor resi unik pelaporan
   │
   ▼
6. Operator Command Center melacak status lewat Dashboard secara Real-Time
   │
   ├─► Operator memperbarui status penanganan (Diterima / Sedang Ditangani / Selesai)
   │
   ▼
[Laporan Dituntaskan Dinas Terkait]
```

---

## 4. Product Roadmap & Business Value

Untuk memastikan LaporAman AI menjadi produk jangka panjang yang memiliki dampak masif dan *sustainability* bisnis yang kuat, kami merancang arah taktis sebagai berikut:

```
┌───────────────────────────────────────┐
│              Q1 2026                  │
│  "Empirical Integration & Smart Maps" │
└───────────────────┬───────────────────┘
                    ▼
┌───────────────────────────────────────┐
│              Q2 2026                  │
│       "Community Engagement"          │
└───────────────────┬───────────────────┘
                    ▼
┌───────────────────────────────────────┐
│              Q3 2026                  │
│ "Predictive Infrastructure & B2B/G"   │
└───────────────────────────────────────┘
```

### Q1 2026: "Empirical Integration & Smart Maps" (Fokus Keandalan & Intelijen Lokasi)
* **Integrasi Google Maps API:** Mengonversi data koordinat lintang dan bujur mentah dari Firestore menjadi penanda peta (*Markers*) visual dinamis dengan geocoding alamat agar tim eksekutor langsung tahu jalan dan kelurahannya.
* **WhatsApp Notification Gateway:** Menghubungkan platform dengan gateway WhatsApp otomatis. Begitu status laporan diubah oleh administrator, sistem akan mengirimkan pembaruan otomatis langsung ke nomor WhatsApp pelapor tanpa pelapor harus terus membuka web.

### Q2 2026: "Community Engagement & Leaderboards" (Keterlibatan Publik & Validasi Sosial)
* **Sistem Vote/Dukungan Warga (Crowd-Validation):** Memungkinkan warga lain memberikan vote "Dukung Laporan Ini" jika mereka juga merasakan dampak dari infrastruktur yang rusak tersebut. Laporan dengan dukungan tertinggi akan terangkat otomatis ke prioritas teratas di Dashboard Admin.
* **Sistem Gamifikasi "Warga Peduli":** Memberikan lencana digital kepedulian (*Citizen Badges*) serta poin yang dapat ditukarkan dengan diskon pajak daerah atau voucer transportasi publik lokal untuk merangsang partisipasi sipil yang sehat.

### Q3 2026: "Predictive Infrastructure & Business Viability" (Analisis Prediktif & Skalabel)
* **Sistem AI Analisis Tren & Risiko (Predictive Maintenance):** Menyediakan laporan AI prediktif kuartalan untuk pemerintah daerah guna mendeduksi tren kerusakan wilayah tertentu (misal: kelurahan A rawan jalan berlubang tiap musim hujan), memprediksi kebutuhan anggaran pemeliharaan sebelum kerusakan makin memburuk.
* **Business Model (SaaS Command Center for Cities):** Mengemas platform manajemen dashboard admin ini sebagai model perangkat lunak komersial (*Software-as-a-Service*) berlisensi resmi ke Pemerintah Kabupaten/Kota, Pengelola Kawasan Industri Swasta, atau Manajemen Perumahan Besar (*Smart City Enterprise B2G & B2B*).
