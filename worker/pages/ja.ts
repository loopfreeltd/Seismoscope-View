import type { PagesModule } from './types';

const GITHUB = 'https://github.com/loopfreeltd/Seismoscope-View';

const pages: PagesModule = {
  meta: {
    about: {
      title: 'Seismoscope Globalについて — 無料のリアルタイム地震モニタリング',
      description:
        'Seismoscope Globalは、ライブ3D地球、USGSデータ、大地震のためのろうそくの祈りを備えた、無料・広告なし・オープンソースの地震モニターです。',
    },
    dataSources: {
      title: 'データソース — Seismoscope Global',
      description:
        'Seismoscope Globalのデータ源: USGSのリアルタイム地震フィード、NASAの衛星画像、FDSNの観測点座標。',
    },
    howToRead: {
      title: '地震マップの見方 — Seismoscope Global',
      description:
        'マグニチュード、震度、深さ、マーカーの色の意味と、ろうそくの祈りの仕組みを解説します。',
    },
  },
  chrome: {
    about: '概要',
    dataSources: 'データソース',
    howToRead: '見方',
    github: 'GitHub',
    freeForever: '永久無料',
    noAds: '広告なし',
    openSource: 'オープンソース',
  },
  about: `
  <h1>Seismoscope Globalについて</h1>
  <p class="lead">Seismoscope Globalは無料のリアルタイム地震モニタリングサイトです。USGSのライブ地震データを3D地球に表示し、大地震が起きたときに静かに連帯を示す方法を提供します。</p>
  <h2>できること</h2>
  <ul>
    <li>3D地球儀で世界各地の地震を、期間とマグニチュードで絞り込んで追跡できます。</li>
    <li>選択した地震のマグニチュード、深さ、座標、近隣の地震観測所を確認できます。</li>
    <li>過去24時間にM6.0以上の地震が発生した場合、ろうそくを灯して祈りカードを共有できます。</li>
  </ul>
  <h2>データの出典</h2>
  <p>本サイトはUSGSのリアルタイムGeoJSONフィード、NASAの衛星画像、FDSNの観測点座標を利用しています。<a href="data-sources">データソースの詳細を見る</a>。</p>
  <h2>無料・オープンソース</h2>
  <p>広告もペイウォールもありません。プロジェクトは<a href="${GITHUB}" rel="noopener">GitHub</a>でオープンソースとして公開されています。貢献やアイデアを歓迎します。</p>
  <p><a class="cta" href=".">ライブ地震マップを開く</a></p>
`,
  dataSources: `
  <h1>データソース</h1>
  <p class="lead">Seismoscope Globalに表示される情報はすべて、公開された科学的データソースに基づいています。</p>
  <h2>地震</h2>
  <p>ライブの地震情報は<a href="https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php" rel="noopener">USGS Earthquake Hazards Program</a>のサマリーフィード（過去1時間、過去1日、過去7日、過去30日）から取得しています。フィードは毎分更新され、アプリは1分に1回取得します。</p>
  <h2>地球の画像</h2>
  <p>地球儀には、NASAのBlue Marble昼間画像とNASA Earth ObservatoryのBlack Marble夜間光（VIIRS）を使用しています。</p>
  <h2>地震観測所</h2>
  <p>観測所マーカーとテレメトリーの弧は、Global Seismographic Network（FDSN/GSN）の座標を使用しています。</p>
  <h2>オフライン時の代替表示</h2>
  <p>USGSフィードに接続できない場合、アプリは同梱のサンプルスナップショットに切り替え、「オフラインのデモデータ」と表示します。これらのサンプルイベントは説明用であり、ライブのデータではありません。</p>
  <p><a class="cta" href=".">ライブ地震マップを開く</a></p>
`,
  howToRead: `
  <h1>地震マップの見方</h1>
  <p class="lead">地球儀とライブ地震フィードの見方を簡単に説明します。</p>
  <h2>マグニチュードと震度</h2>
  <p>マグニチュードは震源で放出されたエネルギーを表します。震度は特定の地点でどれだけ強く揺れたかを表し、深さ、距離、地盤の性質によって変わります。浅いM5は近くで強く感じられる一方、深いM6はほとんど感じられないことがあります。</p>
  <h2>地震のマーカー</h2>
  <p>マーカーの色と大きさはマグニチュードに応じて変わります。3.5未満は青、3.5以上は黄、5.0以上はオレンジ、6.0以上は赤です。現在選択中の地震は脈打つリングで示され、フィード凡例の上の「現在」カードにも表示されます。</p>
  <h2>深さ</h2>
  <p>深さはキロメートル単位で表示されます。深い地震（数百キロメートル）は、同じマグニチュードの浅い地震よりも地表での揺れが弱いのが通常です。</p>
  <h2>ろうそくの祈り</h2>
  <p>過去24時間にM6.0以上の地震が発生すると、地震計の上に祈りのバーが表示されます。1つの地震につき1日1本のろうそくを灯し、祈りカードを共有できます。世界全体のカウントはサーバー側に保存されるため、訪問者間で一貫して表示されます。</p>
  <p><a class="cta" href=".">ライブ地震マップを開く</a></p>
`,
};

export default pages;
