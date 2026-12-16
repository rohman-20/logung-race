# Panduan Build APK — LOGUNG RACE

Proyek Android Studio native sudah disiapkan di folder **`android/`** dan tersinkronisasi dengan versi game terbaru (termasuk **Kontrol Stir Bulat**, **Mabar Online 5 Pemain**, & **Obrolan Suara / Voice Chat**).

## Cara Paling Simpel: Build APK Otomatis via GitHub Actions (Tanpa Laptop / Android Studio)
Workflow otomatis sudah tersedia di **`.github/workflows/build-android-apk.yml`**.
1. Push / hubungkan proyek ini ke repositori **GitHub** Anda.
2. Buka repositori Anda di GitHub (bisa langsung dari browser HP) → buka tab **Actions**.
3. Pilih workflow **Build Android APK (LOGUNG RACE)** (otomatis jalan saat push ke `main`/`master`, atau tekan **Run workflow** secara manual).
4. Tunggu ±2–4 menit sampai ikon centang hijau muncul → buka hasil run-nya → gulir ke bawah ke bagian **Artifacts** → ketuk **LOGUNG-RACE-Android-APK** untuk mengunduh file ZIP berisi `LOGUNG-RACE-Android.apk`.
5. Ekstrak ZIP tersebut di HP Android Anda lalu instal file `LOGUNG-RACE-Android.apk`.

## Fitur Android yang Sudah Dikonfigurasi
- **Package ID**: `com.dolphinstudio.logungrace`
- **Nama Aplikasi**: `LOGUNG RACE`
- **Mode Layar**: Landscape Fullscreen (`sensorLandscape`), bilah status otomatis tersembunyi, layar tetap menyala saat balapan.
- **Izin Android**: `INTERNET`, `ACCESS_NETWORK_STATE`, `VIBRATE`, `RECORD_AUDIO`, dan `MODIFY_AUDIO_SETTINGS` (untuk obrolan suara Mabar).
- **WebView Audio**: Autoplay suara teman diaktifkan otomatis di `MainActivity.java`.
- **Ikon Aplikasi HD**: Sudah tersedia di semua resolusi (`mdpi` – `xxxhdpi`).

## Cara Manual: Membuat File `.apk` di Android Studio
1. **Download / Export** seluruh proyek ini ke komputer Anda lalu ekstrak (jika berupa `.zip`).
2. Pastikan sudah terpasang **Android Studio** (terbaru, JDK 21+) dan **Node.js**.
3. Jika Anda belum pernah menjalankan `npm install` di komputer lokal, buka terminal di folder proyek lalu jalankan:
   ```bash
   npm install
   npm run android:sync
   ```
4. Buka **Android Studio** → pilih **File → Open...** → pilih folder **`android`** di dalam proyek ini.
5. Tunggu hingga proses **Gradle Sync** selesai (Android Studio akan mengunduh SDK/Gradle secara otomatis).
6. Untuk membuat file APK:
   - **APK Debug (langsung bisa diinstal di HP)**: klik menu **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
   - Hasil file APK ada di: `android/app/build/outputs/apk/debug/app-debug.apk`.
   - **APK Release (untuk dibagikan luas / Play Store)**: klik menu **Build → Generate Signed App Bundle / APK → APK**, buat keystore baru, pilih varian `release`.
7. Kirim file `app-debug.apk` ke HP Android Anda lalu instal (aktifkan *Install from unknown sources* jika diminta).

## Catatan Mabar Online di APK
- Secara otomatis, APK terhubung ke server Mabar Online bawaan.
- Jika Anda men-deploy server sendiri, Anda bisa mengganti alamat server langsung di dalam game lewat menu **Mabar Online → tombol Server**, atau mengatur `VITE_MULTIPLAYER_SERVER_URL` sebelum menjalankan `npm run android:sync`.
