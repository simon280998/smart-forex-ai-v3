# Smart Forex AI V3 — Hybrid On-Demand

Prototype aplikasi web/PWA untuk Android Chrome. Tidak memerlukan VPS dan tidak melakukan transaksi.

## Cara menjalankan dari Android
1. Unduh ZIP ini dan ekstrak.
2. Buat repository GitHub bernama `smart-forex-ai-v3`.
3. Unggah `index.html`, `manifest.webmanifest`, dan `sw.js` ke root repository.
4. Buka Settings → Pages → Deploy from a branch → `main` → `/ (root)` → Save.
5. Buka URL GitHub Pages dari Chrome Android. Pilih menu ⋮ → Add to Home screen / Install app.

## Menghubungkan data
1. Buat/daftarkan aplikasi pada portal developer Deriv: https://developers.deriv.com/
2. Masukkan App ID pada kolom aplikasi. `1089` disediakan hanya untuk uji coba awal; buat App ID sendiri untuk penggunaan pribadi.
3. Tekan Hubungkan market.
4. Pilih simbol Gold/XAU yang muncul pada daftar aktif. Jika tidak ada, jangan pilih instrumen lain sebagai pengganti XAUUSD.
5. Pilih timeframe dan tunggu data cukup (minimal 200 candle untuk sinyal).

Aplikasi memakai Deriv public market feed (legacy WebSocket v3) untuk kompatibilitas dengan endpoint `active_symbols`, `ticks_history`, dan `ticks`. API/endpoint dan ketersediaan simbol dapat berubah; jika koneksi gagal, periksa dokumentasi resmi Deriv.

## Catatan penting
- Harga Deriv tidak sama persis dengan harga Exness Standard MT5. Bandingkan spread dan harga di Exness sebelum keputusan trading.
- Ini bukan koneksi ke akun Exness/MT5. Tidak meminta password, token Exness, atau melakukan order.
- Analisis teknikal dihitung lokal. Tombol AI menyalin ringkasan data ke ChatGPT untuk penilaian tambahan; tidak ada AI API otomatis dan tidak ada biaya API wajib.
- Ukuran kontrak XAUUSD untuk kalkulator lot harus diisi sesuai spesifikasi simbol Exness yang berlaku pada akunmu. Jangan menganggap nilai tertentu benar tanpa verifikasi.
- Sinyal WAIT jika data tidak cukup atau feed stale (>120 detik).
- Gunakan akun demo terlebih dahulu. Tidak menjanjikan profit.
- Grafik memakai TradingView Lightweight Charts™. Lisensi Apache 2.0 mensyaratkan atribusi TradingView; lihat https://tradingview.github.io/lightweight-charts/docs

## File
- `index.html`: aplikasi utama.
- `manifest.webmanifest`: metadata instalasi PWA.
- `sw.js`: cache shell dasar.
