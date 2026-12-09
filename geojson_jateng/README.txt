GeoJSON Jawa Tengah - aset pratinjau Excel Pecah Wilayah

manifest.json
- Daftar file per kabupaten/kota.

district-index.json
- Indeks nama kecamatan -> kode kecamatan dan kabupaten/kota.
- Dipakai untuk mencocokkan kolom AREA RKP dengan Area Cover per Depo.
- File ini kecil; browser tidak perlu memuat seluruh GeoJSON provinsi.

33_*.json
- FeatureCollection per kabupaten/kota.
- File geometri hanya dimuat saat kecamatan pada Area Cover untuk sheet RKP terpilih membutuhkannya.
- Geometri disederhanakan untuk gambar pratinjau, bukan untuk penetapan batas hukum.
