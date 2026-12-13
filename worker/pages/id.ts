import type { PagesModule } from './types';

const GITHUB = 'https://github.com/loopfreeltd/Seismoscope-View';

const pages: PagesModule = {
  meta: {
    about: {
      title: 'Tentang Seismoscope Global — pemantau gempa waktu nyata gratis',
      description:
        'Seismoscope Global adalah pemantau gempa gratis, tanpa iklan, dan bersumber terbuka dengan Bumi 3D langsung, data USGS, dan doa lilin untuk peristiwa besar.',
    },
    dataSources: {
      title: 'Sumber data — Seismoscope Global',
      description:
        'Dari mana Seismoscope Global memperoleh data: umpan gempa waktu nyata USGS, citra satelit NASA, dan koordinat stasiun FDSN.',
    },
    howToRead: {
      title: 'Cara membaca peta gempa — Seismoscope Global',
      description:
        'Magnitudo, intensitas, kedalaman, dan warna penanda dijelaskan, plus cara kerja doa lilin.',
    },
  },
  chrome: {
    about: 'Tentang',
    dataSources: 'Sumber data',
    howToRead: 'Cara membaca',
    github: 'GitHub',
    freeForever: 'Gratis selamanya',
    noAds: 'Tanpa iklan',
    openSource: 'Sumber terbuka',
  },
  about: `
  <h1>Tentang Seismoscope Global</h1>
  <p class="lead">Seismoscope Global adalah situs pemantauan gempa waktu nyata yang gratis. Situs ini memetakan data seismik USGS langsung ke Bumi 3D dan menawarkan cara yang tenang untuk menunjukkan solidaritas saat terjadi gempa besar.</p>
  <h2>Yang dapat Anda lakukan</h2>
  <ul>
    <li>Ikuti gempa di seluruh dunia pada globe 3D, dengan filter jendela waktu dan magnitudo.</li>
    <li>Lihat magnitudo, kedalaman, koordinat, dan stasiun seismik terdekat untuk peristiwa yang dipilih.</li>
    <li>Saat terjadi gempa M6,0+ dalam 24 jam terakhir, nyalakan lilin dan bagikan kartu penghormatan.</li>
  </ul>
  <h2>Dari mana datanya berasal</h2>
  <p>Situs ini membaca umpan GeoJSON waktu nyata USGS, citra satelit NASA, dan koordinat stasiun FDSN. <a href="data-sources">Lihat sumber data lengkap</a>.</p>
  <h2>Gratis dan bersumber terbuka</h2>
  <p>Tidak ada iklan dan tidak ada paywall, dan proyek ini bersumber terbuka di <a href="${GITHUB}" rel="noopener">GitHub</a>. Kontribusi dan ide sangat diterima.</p>
  <p><a class="cta" href=".">Buka peta gempa langsung</a></p>
`,
  dataSources: `
  <h1>Sumber data</h1>
  <p class="lead">Semua yang ditampilkan di Seismoscope Global berasal dari sumber ilmiah publik.</p>
  <h2>Gempa bumi</h2>
  <p>Peristiwa langsung berasal dari umpan ringkasan <a href="https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php" rel="noopener">USGS Earthquake Hazards Program</a> (satu jam terakhir, satu hari terakhir, 7 hari terakhir, 30 hari terakhir). Umpan diperbarui setiap menit, dan aplikasi mengambilnya sekali setiap menit.</p>
  <h2>Citra Bumi</h2>
  <p>Globe menggunakan citra siang hari NASA Blue Marble dan lampu malam Black Marble dari NASA Earth Observatory (VIIRS).</p>
  <h2>Stasiun seismik</h2>
  <p>Penanda stasiun dan busur telemetri menggunakan koordinat dari Global Seismographic Network (FDSN/GSN).</p>
  <h2>Cadangan offline</h2>
  <p>Jika umpan USGS tidak dapat dijangkau, aplikasi beralih ke cuplikan sampel bawaan dan menandainya sebagai data demo offline. Peristiwa sampel tersebut bersifat ilustratif, bukan langsung.</p>
  <p><a class="cta" href=".">Buka peta gempa langsung</a></p>
`,
  howToRead: `
  <h1>Cara membaca peta gempa</h1>
  <p class="lead">Panduan singkat untuk membaca globe dan umpan peristiwa langsung.</p>
  <h2>Magnitudo dan intensitas</h2>
  <p>Magnitudo mengukur energi yang dilepaskan di sumber. Intensitas menggambarkan seberapa kuat tanah bergetar di suatu tempat, dan bergantung pada kedalaman, jarak, dan jenis tanah setempat. Gempa M5 dangkal dapat terasa kuat di dekatnya, sedangkan gempa M6 dalam mungkin hampir tidak terasa.</p>
  <h2>Penanda peristiwa</h2>
  <p>Warna dan ukuran penanda mengikuti magnitudo: biru di bawah 3,5; kuning mulai 3,5; oranye mulai 5,0; dan merah mulai 6,0. Cincin berdenyut menandai peristiwa yang sedang dipilih, yang juga ditampilkan pada kartu "Saat Ini" di atas legenda umpan.</p>
  <h2>Kedalaman</h2>
  <p>Kedalaman ditampilkan dalam kilometer. Gempa dalam (ratusan kilometer) biasanya menghasilkan guncangan yang lebih lemah di permukaan daripada gempa dangkal dengan magnitudo yang sama.</p>
  <h2>Doa lilin</h2>
  <p>Saat terjadi gempa M6,0+ dalam 24 jam terakhir, bilah doa muncul di atas seismograf. Anda dapat menyalakan satu lilin per peristiwa dan per hari, serta membagikan kartu penghormatan. Jumlah global disimpan di sisi server agar tetap konsisten di semua pengunjung.</p>
  <p><a class="cta" href=".">Buka peta gempa langsung</a></p>
`,
};

export default pages;
