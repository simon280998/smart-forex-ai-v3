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
5. Pilih timeframe dan tunggu data cukup (target riwayat 3.000 M1, 2.000 M5, 1.000 M15, 500 H1, dan 365 D1; syarat minimum pemanasan AI tetap 240 M1, 60 M5, 20 M15, 20 H1, dan 10 D1).

Aplikasi memakai Deriv public WebSocket endpoint (tanpa autentikasi) untuk data market. App ID dan PAT tidak ditanam di halaman publik. Endpoint dan schema aktif dapat berubah; jika koneksi gagal, periksa dokumentasi resmi Deriv.

## Mesin AI adaptif (V4 engine)
- Mesin lokal memakai hybrid ensemble: classifier online 3 kelas, momentum/price action, serta konteks tren M5/M15/H1/D1.
- Target histori yang dimuat bertahap: 3.000 candle M1, 2.000 M5, 1.000 M15, 2.000 H1, dan 365 D1. Pengambilan dilakukan per halaman maksimum 1.000 candle agar permintaan tetap terkendali.
- Histori disimpan lokal per simbol di perangkat dan digunakan kembali saat simbol dipilih; data terbaru tetap disegarkan dari Deriv. Cache dibatasi sesuai target plus buffer, dan kegagalan penyimpanan lokal tidak menghentikan analisis.
- Syarat minimum pemanasan AI tetap 240 M1, 60 M5, 20 M15, 20 H1, dan 10 D1; target histori yang lebih besar memberi konteks dan sampel pembelajaran tambahan, bukan jaminan akurasi.
- Inferensi di-cache per candle M1 tertutup; pembelajaran online hanya memproses sampel baru, bukan melatih ulang seluruh histori pada setiap tick. Bobot disimpan lokal per simbol.
- Deteksi regime mengelompokkan trending, ranging, transisi, dan volatilitas tinggi. Model menampilkan skor arah BUY/SELL/WAIT serta metrik validasi holdout; skor bukan probabilitas profit.
- Data harga tetap berasal dari Deriv. Konteks berita eksternal diambil dari GDELT DOC API (tanpa API key), diperbarui setiap 5 menit, dan hanya ditampilkan sebagai pemantau headline/peristiwa; tidak mengubah arah BUY/SELL secara otomatis. Ini bukan kalender ekonomi terverifikasi atau analisis sentimen institusional. Jika sumber gagal, analisis harga tetap berjalan.

## Backtesting dan pembelajaran hasil
- Tombol Backtest Historis menjalankan simulasi untuk mode Scalping, Intraday, atau Swing yang sedang dipilih. Hasil memuat jumlah transaksi, win rate, profit factor, expectancy dalam R, max drawdown dalam R, dan win rate out-of-sample pada 30% bagian akhir histori.
- Backtest memakai aturan teknikal multi-timeframe tetap; ia bukan bukti akurasi model AI secara live dan tidak menggunakan candle masa depan untuk menentukan sinyal. Entry diasumsikan pada open candle berikutnya.
- Spread, komisi, slippage, swap, perbedaan harga broker, serta latensi belum dimodelkan. Hasil dapat lebih baik daripada eksekusi nyata.
- Hasil TP/SL dari zona aplikasi disimpan lokal pada perangkat, dipisah per simbol dan mode. Setelah minimal 12 hasil, mesin menyesuaikan ambang keputusan secara terbatas; ia tidak mengubah ambang secara agresif dan tidak menjamin peningkatan profit.
- Klasifikasi headline emas/USD memakai kata kunci sederhana dari GDELT, ditampilkan sebagai konteks saja. Kalender ekonomi resmi dan model sentimen institusional belum terintegrasi.

## Catatan penting
- Harga Deriv tidak sama persis dengan harga Exness Standard MT5. Bandingkan spread dan harga di Exness sebelum keputusan trading.
- Ini bukan koneksi ke akun Exness/MT5. Tidak meminta password, token Exness, atau melakukan order.
- `ai-engine.js` menjalankan model machine learning lokal (softmax classifier 3 kelas: BUY/WAIT/SELL). Model hybrid dilatih awal dari candle historis Deriv di perangkat dan diperbarui secara online dari sampel baru dengan fitur M1 (momentum, EMA 8/21/50, RSI, ATR, Bollinger Bands), ditambah konteks tren/momentum/RSI M5, M15, H1, dan D1. Bobot disimpan lokal per simbol dan inferensi tidak mengirim candle ke server AI.
- Model adaptif membutuhkan minimal 240 candle M1, 60 candle M5, 20 candle M15, 20 candle H1, dan 10 candle D1. Keputusan tetap WAIT bila konfirmasi timeframe tidak selaras, model belum cukup yakin, feed basi, atau Stop Loss valid tidak tersedia. Skor softmax bukan probabilitas profit. Akurasi validasi adalah klasifikasi historis pada holdout berurutan, bukan win rate.
- Ini adalah machine learning adaptif sederhana, bukan ChatGPT/LLM dan bukan model neural network besar. Model menggabungkan M1, M5, M15, H1, dan D1 secara serentak; chart dapat ditampilkan pada kelima timeframe tersebut.
- Ukuran kontrak XAUUSD untuk kalkulator lot harus diisi sesuai spesifikasi simbol Exness yang berlaku pada akunmu. Jangan menganggap nilai tertentu benar tanpa verifikasi.
- Sinyal WAIT jika data tidak cukup atau feed stale (>120 detik).
- Gunakan akun demo terlebih dahulu. Tidak menjanjikan profit.
- Grafik memakai TradingView Lightweight Charts™. Lisensi Apache 2.0 mensyaratkan atribusi TradingView; lihat https://tradingview.github.io/lightweight-charts/docs

## File
- `index.html`: aplikasi utama.
- `manifest.webmanifest`: metadata instalasi PWA.
- `sw.js`: cache shell dasar.
