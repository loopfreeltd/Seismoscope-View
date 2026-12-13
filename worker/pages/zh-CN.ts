import type { PagesModule } from './types';

const GITHUB = 'https://github.com/loopfreeltd/Seismoscope-View';

const pages: PagesModule = {
  meta: {
    about: {
      title: '关于 Seismoscope Global — 免费实时地震监测',
      description:
        'Seismoscope Global 是一款免费、无广告、开源的地震监测工具，提供实时 3D 地球、USGS 数据和重大事件祈福蜡烛。',
    },
    dataSources: {
      title: '数据来源 — Seismoscope Global',
      description:
        'Seismoscope Global 的数据来源：USGS 实时地震数据流、NASA 卫星影像和 FDSN 台站坐标。',
    },
    howToRead: {
      title: '如何阅读地震地图 — Seismoscope Global',
      description:
        '说明震级、烈度、深度和标记颜色的含义，以及祈福蜡烛的工作方式。',
    },
  },
  chrome: {
    about: '关于',
    dataSources: '数据来源',
    howToRead: '如何阅读',
    github: 'GitHub',
    freeForever: '永久免费',
    noAds: '无广告',
    openSource: '开源',
  },
  about: `
  <h1>关于 Seismoscope Global</h1>
  <p class="lead">Seismoscope Global 是一个免费、实时的地震监测网站。它将 USGS 实时地震数据映射到 3D 地球上，并在重大地震发生时提供一种安静的声援方式。</p>
  <h2>你可以做什么</h2>
  <ul>
    <li>在 3D 地球上追踪全球地震，可按时间范围和震级筛选。</li>
    <li>查看所选事件的震级、深度、坐标以及附近的地震台站。</li>
    <li>当过去 24 小时内发生 M6.0+ 地震时，点亮一支蜡烛并分享祈福卡片。</li>
  </ul>
  <h2>数据来源</h2>
  <p>本站读取 USGS 实时 GeoJSON 数据流、NASA 卫星影像和 FDSN 台站坐标。<a href="data-sources">查看完整数据来源</a>。</p>
  <h2>免费且开源</h2>
  <p>没有广告，也没有付费墙，项目已在 <a href="${GITHUB}" rel="noopener">GitHub</a> 上开源。欢迎贡献代码和想法。</p>
  <p><a class="cta" href=".">打开实时地震地图</a></p>
`,
  dataSources: `
  <h1>数据来源</h1>
  <p class="lead">Seismoscope Global 展示的所有内容均来自公开的科学数据源。</p>
  <h2>地震</h2>
  <p>实时事件来自 <a href="https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php" rel="noopener">USGS 地震灾害计划</a> 的汇总数据流（过去 1 小时、过去 1 天、过去 7 天、过去 30 天）。数据流每分钟刷新一次，应用每分钟轮询一次。</p>
  <h2>地球影像</h2>
  <p>地球仪采用 NASA Blue Marble 日间影像和 NASA Earth Observatory Black Marble 夜间灯光（VIIRS）。</p>
  <h2>地震台站</h2>
  <p>台站标记和遥测弧线使用全球地震台网（FDSN/GSN）的坐标。</p>
  <h2>离线回退</h2>
  <p>如果无法访问 USGS 数据流，应用会回退到内置的示例快照，并将其标记为离线演示数据。这些示例事件仅用于演示，并非实时数据。</p>
  <p><a class="cta" href=".">打开实时地震地图</a></p>
`,
  howToRead: `
  <h1>如何阅读地震地图</h1>
  <p class="lead">快速了解如何阅读地球仪和实时事件流。</p>
  <h2>震级与烈度</h2>
  <p>震级衡量震源释放的能量。烈度描述某一地点地面震动的强烈程度，取决于深度、距离和当地土壤条件。浅源 M5 地震在附近可能震感强烈，而深源 M6 地震可能几乎感觉不到。</p>
  <h2>事件标记</h2>
  <p>标记的颜色和大小随震级变化：低于 3.5 为蓝色，3.5 起为黄色，5.0 起为橙色，6.0 起为红色。脉动圆环标记当前选中的事件，该事件也会显示在事件流图例上方的“当前”卡片中。</p>
  <h2>深度</h2>
  <p>深度以公里为单位显示。深源地震（数百公里）通常比同等震级的浅源地震在地表产生的震动更弱。</p>
  <h2>祈福蜡烛</h2>
  <p>当过去 24 小时内发生 M6.0+ 地震时，地震仪上方会出现祈福栏。你可以在每个事件、每天点亮一支蜡烛，并分享祈福卡片。全球计数保存在服务端，以确保所有访客看到一致的数值。</p>
  <p><a class="cta" href=".">打开实时地震地图</a></p>
`,
};

export default pages;
