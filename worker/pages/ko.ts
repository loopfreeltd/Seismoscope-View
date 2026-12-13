import type { PagesModule } from './types';

const GITHUB = 'https://github.com/loopfreeltd/Seismoscope-View';

const pages: PagesModule = {
  meta: {
    about: {
      title: 'Seismoscope Global 소개 — 무료 실시간 지진 모니터링',
      description:
        'Seismoscope Global은 광고 없는 무료 오픈소스 지진 모니터로, 실시간 3D 지구본과 USGS 데이터, 주요 지진 발생 시 양초 기도 기능을 제공합니다.',
    },
    dataSources: {
      title: '데이터 출처 — Seismoscope Global',
      description:
        'Seismoscope Global의 데이터 출처: USGS 실시간 지진 피드, NASA 위성 이미지, FDSN 관측소 좌표를 사용합니다.',
    },
    howToRead: {
      title: '지진 지도 읽는 법 — Seismoscope Global',
      description:
        '규모, 진도, 깊이, 마커 색상의 의미와 양초 기도 기능이 작동하는 방식을 설명합니다.',
    },
  },
  chrome: {
    about: '소개',
    dataSources: '데이터 출처',
    howToRead: '읽는 법',
    github: 'GitHub',
    freeForever: '영구 무료',
    noAds: '광고 없음',
    openSource: '오픈소스',
  },
  about: `
  <h1>Seismoscope Global 소개</h1>
  <p class="lead">Seismoscope Global은 무료 실시간 지진 모니터링 사이트입니다. 실시간 USGS 지진 데이터를 3D 지구본에 표시하고, 큰 지진이 발생했을 때 조용히 연대를 표하는 방법을 제공합니다.</p>
  <h2>할 수 있는 일</h2>
  <ul>
    <li>3D 지구본에서 전 세계 지진을 시간 범위와 규모로 필터링해 살펴볼 수 있습니다.</li>
    <li>선택한 지진의 규모, 깊이, 좌표와 주변 지진 관측소를 확인할 수 있습니다.</li>
    <li>지난 24시간 내 규모 6.0 이상 지진이 발생하면 양초를 밝히고 기도 카드를 공유할 수 있습니다.</li>
  </ul>
  <h2>데이터 출처</h2>
  <p>이 사이트는 USGS 실시간 GeoJSON 피드, NASA 위성 이미지, FDSN 관측소 좌표를 사용합니다. <a href="data-sources">전체 데이터 출처 보기</a>.</p>
  <h2>무료 및 오픈소스</h2>
  <p>광고도, 유료 결제 장벽도 없으며, 프로젝트는 <a href="${GITHUB}" rel="noopener">GitHub</a>에 오픈소스로 공개되어 있습니다. 기여와 아이디어를 언제나 환영합니다.</p>
  <p><a class="cta" href=".">실시간 지진 지도 열기</a></p>
`,
  dataSources: `
  <h1>데이터 출처</h1>
  <p class="lead">Seismoscope Global에 표시되는 모든 정보는 공개 과학 데이터 출처에서 가져옵니다.</p>
  <h2>지진</h2>
  <p>실시간 지진 정보는 <a href="https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php" rel="noopener">USGS Earthquake Hazards Program</a> 요약 피드(지난 1시간, 지난 1일, 지난 7일, 지난 30일)에서 제공됩니다. 피드는 1분마다 갱신되며, 앱도 1분마다 피드를 조회합니다.</p>
  <h2>지구 이미지</h2>
  <p>지구본은 NASA Blue Marble 주간 이미지와 NASA Earth Observatory Black Marble 야간 조명(VIIRS)을 사용합니다.</p>
  <h2>지진 관측소</h2>
  <p>관측소 마커와 데이터 전송 호는 지구 지진 관측망(FDSN/GSN)의 좌표를 사용합니다.</p>
  <h2>오프라인 대체 데이터</h2>
  <p>USGS 피드에 연결할 수 없으면 앱은 내장된 샘플 스냅샷으로 대체하고, 이를 오프라인 데모 데이터로 표시합니다. 해당 샘플 지진은 실제 데이터가 아니라 예시입니다.</p>
  <p><a class="cta" href=".">실시간 지진 지도 열기</a></p>
`,
  howToRead: `
  <h1>지진 지도 읽는 법</h1>
  <p class="lead">지구본과 실시간 지진 피드를 읽는 간단한 안내입니다.</p>
  <h2>규모와 진도</h2>
  <p>규모는 지진원에서 방출된 에너지를 나타냅니다. 진도는 특정 장소에서 땅이 얼마나 강하게 흔들렸는지를 나타내며, 깊이, 거리, 지역 토질에 따라 달라집니다. 얕은 규모 5 지진은 가까운 곳에서 강하게 느껴질 수 있지만, 깊은 규모 6 지진은 거의 느껴지지 않을 수 있습니다.</p>
  <h2>지진 마커</h2>
  <p>마커의 색과 크기는 규모에 따라 달라집니다: 규모 3.5 미만은 파란색, 3.5 이상은 노란색, 5.0 이상은 주황색, 6.0 이상은 빨간색입니다. 맥동하는 고리는 현재 선택된 지진을 표시하며, 이 지진은 피드 범례 위의 "현재" 카드에도 표시됩니다.</p>
  <h2>깊이</h2>
  <p>깊이는 킬로미터 단위로 표시됩니다. 깊은 지진(수백 킬로미터)은 같은 규모의 얕은 지진보다 지표에서 느껴지는 흔들림이 보통 약합니다.</p>
  <h2>양초 기도</h2>
  <p>지난 24시간 내 규모 6.0 이상 지진이 발생하면 지진계 위에 기도 바가 나타납니다. 지진당 하루 한 개의 양초를 밝히고 기도 카드를 공유할 수 있습니다. 전 세계 점등 수는 서버에 저장되어 방문자 모두에게 동일하게 표시됩니다.</p>
  <p><a class="cta" href=".">실시간 지진 지도 열기</a></p>
`,
};

export default pages;
