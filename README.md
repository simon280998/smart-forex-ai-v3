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
3. Tekan Hubungkan market.
4. Pilih XAUUSD (Gold/USD) atau BTCUSD (Bitcoin/USD) jika tersedia pada daftar aktif. Ketersediaan simbol bergantung pada feed Deriv.
5. Pilih timeframe dan tunggu data cukup (minimal 200 candle untuk sinyal).

Aplikasi memakai Deriv public WebSocket endpoint (tanpa autentikasi) untuk data market. App ID dan PAT tidak ditanam di halaman publik. Endpoint dan schema aktif dapat berubah; jika koneksi gagal, periksa dokumentasi resmi Deriv.

## Catatan penting
- Harga Deriv tidak sama persis dengan harga Exness Standard MT5. Bandingkan spread dan harga di Exness sebelum keputusan trading.
- Ini bukan koneksi ke akun Exness/MT5. Tidak meminta password, token Exness, atau melakukan order.
- `ai-engine.js` menjalankan model machine learning lokal (softmax classifier 3 kelas: BUY/WAIT/SELL). Model dilatih ulang dari candle historis Deriv di perangkat, bobot disimpan lokal per simbol/timeframe, dan inferensi tidak mengirim candle ke server AI.
- Model membutuhkan minimal 120 candle; keputusan tetap WAIT bila model belum cukup yakin, data basi, atau Stop Loss valid tidak tersedia. Skor model belum dikalibrasi dan bukan probabilitas profit.
- Ini adalah machine learning adaptif sederhana, bukan ChatGPT/LLM dan bukan model neural network besar. Model saat ini belajar dari timeframe yang sedang dipilih, belum menggabungkan kelima timeframe secara serentak.
- Ukuran kontrak XAUUSD untuk kalkulator lot harus diisi sesuai spesifikasi simbol Exness yang berlaku pada akunmu. Jangan menganggap nilai tertentu benar tanpa verifikasi.
- Sinyal WAIT jika data tidak cukup atau feed stale (>120 detik).
- Gunakan akun demo terlebih dahulu. Tidak menjanjikan profit.
- Grafik memakai TradingView Lightweight Charts™. Lisensi Apache 2.0 mensyaratkan atribusi TradingView; lihat https://tradingview.github.io/lightweight-charts/docs

## File
- `index.html`: aplikasi utama.
- `manifest.webmanifest`: metadata instalasi PWA.
- `sw.js`: cache shell dasar.
