import type { PagesModule } from './types';

const GITHUB = 'https://github.com/loopfreeltd/Seismoscope-View';

const pages: PagesModule = {
  meta: {
    about: {
      title: 'About Seismoscope Global — free real-time earthquake monitoring',
      description:
        'Seismoscope Global is a free, ad-free, open-source earthquake monitor with a live 3D Earth, USGS data and a candle vigil for major events.',
    },
    dataSources: {
      title: 'Data sources — Seismoscope Global',
      description:
        'Where Seismoscope Global gets its data: USGS real-time earthquake feeds, NASA satellite imagery and FDSN station coordinates.',
    },
    howToRead: {
      title: 'How to read the earthquake map — Seismoscope Global',
      description:
        'Magnitude, intensity, depth and marker colors explained, plus how the candle vigil works.',
    },
  },
  chrome: {
    about: 'About',
    dataSources: 'Data sources',
    howToRead: 'How to read',
    github: 'GitHub',
    freeForever: 'Free forever',
    noAds: 'No ads',
    openSource: 'Open source',
  },
  about: `
  <h1>About Seismoscope Global</h1>
  <p class="lead">Seismoscope Global is a free, real-time earthquake monitoring site. It maps live USGS seismic data onto a 3D Earth and offers a quiet way to show solidarity when a major earthquake strikes.</p>
  <h2>What you can do</h2>
  <ul>
    <li>Follow earthquakes worldwide on the 3D globe, filtered by time window and magnitude.</li>
    <li>See magnitude, depth, coordinates and nearby seismic stations for the selected event.</li>
    <li>When an M6.0+ earthquake has occurred in the last 24 hours, light a candle and share a tribute card.</li>
  </ul>
  <h2>Where the data comes from</h2>
  <p>The site reads the USGS real-time GeoJSON feeds, NASA satellite imagery and FDSN station coordinates. <a href="data-sources">See the full data sources</a>.</p>
  <h2>Free and open source</h2>
  <p>There are no ads and no paywall, and the project is open source on <a href="${GITHUB}" rel="noopener">GitHub</a>. Contributions and ideas are welcome.</p>
  <p><a class="cta" href=".">Open the live earthquake map</a></p>
`,
  dataSources: `
  <h1>Data sources</h1>
  <p class="lead">Everything shown on Seismoscope Global comes from public scientific sources.</p>
  <h2>Earthquakes</h2>
  <p>Live events come from the <a href="https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php" rel="noopener">USGS Earthquake Hazards Program</a> summary feeds (past hour, past day, past 7 days, past 30 days). The feeds are refreshed every minute, and the app polls them once a minute.</p>
  <h2>Earth imagery</h2>
  <p>The globe uses NASA Blue Marble daytime imagery and NASA Earth Observatory Black Marble night lights (VIIRS).</p>
  <h2>Seismic stations</h2>
  <p>Station markers and telemetry arcs use coordinates from the Global Seismographic Network (FDSN/GSN).</p>
  <h2>Offline fallback</h2>
  <p>If the USGS feed cannot be reached, the app falls back to a bundled sample snapshot and labels it as offline demo data. Those sample events are illustrative, not live.</p>
  <p><a class="cta" href=".">Open the live earthquake map</a></p>
`,
  howToRead: `
  <h1>How to read the earthquake map</h1>
  <p class="lead">A quick guide to reading the globe and the live event feed.</p>
  <h2>Magnitude and intensity</h2>
  <p>Magnitude measures the energy released at the source. Intensity describes how strongly the ground shook at a particular place, and depends on depth, distance and local soil. A shallow M5 can be felt strongly nearby while a deep M6 may barely be felt.</p>
  <h2>Event markers</h2>
  <p>Marker color and size follow magnitude: blue below 3.5, yellow from 3.5, orange from 5.0 and red from 6.0. A pulsing ring marks the currently selected event, which is also shown in the "Current" card above the feed legend.</p>
  <h2>Depth</h2>
  <p>Depth is shown in kilometres. Deep earthquakes (hundreds of kilometres) usually produce weaker shaking at the surface than shallow earthquakes of the same magnitude.</p>
  <h2>The candle vigil</h2>
  <p>When an M6.0+ earthquake has occurred in the last 24 hours, a vigil bar appears above the seismograph. You can light one candle per event and per day, and share a tribute card. The global count is stored server-side so it stays consistent across visitors.</p>
  <p><a class="cta" href=".">Open the live earthquake map</a></p>
`,
};

export default pages;
