import type { PagesModule } from './types';

const GITHUB = 'https://github.com/loopfreeltd/Seismoscope-View';

const pages: PagesModule = {
  meta: {
    about: {
      title: '關於 Seismoscope Global — 免費即時地震監測',
      description:
        'Seismoscope Global 是一個免費、無廣告、開源的地震監測工具，提供即時 3D 地球、USGS 資料，並可為重大地震點燃祈福蠟燭。',
    },
    dataSources: {
      title: '資料來源 — Seismoscope Global',
      description:
        'Seismoscope Global 的資料來源：USGS 即時地震資料、NASA 衛星影像與 FDSN 測站座標。',
    },
    howToRead: {
      title: '如何閱讀地震地圖 — Seismoscope Global',
      description:
        '說明規模、震度、深度與標記顏色，並介紹祈福蠟燭的運作方式。',
    },
  },
  chrome: {
    about: '關於',
    dataSources: '資料來源',
    howToRead: '如何閱讀',
    github: 'GitHub',
    freeForever: '永久免費',
    noAds: '無廣告',
    openSource: '開源',
  },
  about: `
  <h1>關於 Seismoscope Global</h1>
  <p class="lead">Seismoscope Global 是一個免費的即時地震監測網站。它將 USGS 的即時地震資料呈現在 3D 地球上，並在重大地震發生時，提供一個低調表達同心的方式。</p>
  <h2>你可以做什麼</h2>
  <ul>
    <li>在 3D 地球上追蹤全球地震，並可依時間範圍與規模篩選。</li>
    <li>查看所選事件的規模、深度、座標與鄰近地震測站。</li>
    <li>當過去 24 小時內發生 M6.0 以上地震時，可點燃蠟燭並分享祈福卡片。</li>
  </ul>
  <h2>資料來源</h2>
  <p>本網站讀取 USGS 即時 GeoJSON 資料、NASA 衛星影像與 FDSN 測站座標。<a href="data-sources">查看完整的資料來源</a>。</p>
  <h2>免費且開源</h2>
  <p>本網站沒有廣告，也沒有付費牆，專案在 <a href="${GITHUB}" rel="noopener">GitHub</a> 上開源。歡迎貢獻與提供想法。</p>
  <p><a class="cta" href=".">開啟即時地震地圖</a></p>
`,
  dataSources: `
  <h1>資料來源</h1>
  <p class="lead">Seismoscope Global 上顯示的所有內容，皆來自公開的科學資料來源。</p>
  <h2>地震</h2>
  <p>即時事件來自 <a href="https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php" rel="noopener">USGS 地震危害計畫</a>的摘要資料（過去一小時、過去一天、過去 7 天、過去 30 天）。資料每分鐘更新，應用程式也每分鐘輪詢一次。</p>
  <h2>地球影像</h2>
  <p>地球使用 NASA Blue Marble 白天影像，以及 NASA Earth Observatory 的 Black Marble 夜間燈光（VIIRS）。</p>
  <h2>地震測站</h2>
  <p>測站標記與遙測弧線使用全球地震觀測網（Global Seismographic Network，FDSN/GSN）的座標。</p>
  <h2>離線備援</h2>
  <p>若無法連線至 USGS 資料，應用程式會改用內建的範例快照，並標示為離線示範資料。這些範例事件僅供示意，並非即時資料。</p>
  <p><a class="cta" href=".">開啟即時地震地圖</a></p>
`,
  howToRead: `
  <h1>如何閱讀地震地圖</h1>
  <p class="lead">快速了解如何閱讀地球與即時事件動態。</p>
  <h2>規模與震度</h2>
  <p>規模衡量震源釋放的能量。震度描述特定地點的地面搖晃程度，取決於深度、距離與當地土質。淺層 M5 地震在附近可能感受強烈，而深層 M6 地震可能幾乎感受不到。</p>
  <h2>事件標記</h2>
  <p>標記的顏色與大小依規模變化：3.5 以下為藍色，3.5 起為黃色，5.0 起為橘色，6.0 起為紅色。閃爍的圓環標示目前選取的事件，該事件也會顯示在事件動態圖例上方的「目前」卡片中。</p>
  <h2>深度</h2>
  <p>深度以公里為單位。深層地震（數百公里）在地表造成的搖晃通常比相同規模的淺層地震弱。</p>
  <h2>祈福蠟燭</h2>
  <p>當過去 24 小時內發生 M6.0 以上地震時，地震儀上方會出現祈福橫幅。你可以為每個事件、每天點燃一支蠟燭，並分享祈福卡片。全球點燃數儲存在伺服器端，讓所有訪客看到的數字保持一致。</p>
  <p><a class="cta" href=".">開啟即時地震地圖</a></p>
`,
};

export default pages;
