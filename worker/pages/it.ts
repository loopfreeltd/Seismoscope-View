import type { PagesModule } from './types';

const GITHUB = 'https://github.com/loopfreeltd/Seismoscope-View';

const pages: PagesModule = {
  meta: {
    about: {
      title: 'Informazioni su Seismoscope Global — monitoraggio dei terremoti gratuito in tempo reale',
      description:
        'Seismoscope Global è un monitor dei terremoti gratuito, senza pubblicità e open source, con un globo terrestre 3D in tempo reale, dati USGS e una veglia di candele per gli eventi principali.',
    },
    dataSources: {
      title: 'Fonti dei dati — Seismoscope Global',
      description:
        'Da dove Seismoscope Global ottiene i dati: feed dei terremoti USGS in tempo reale, immagini satellitari NASA e coordinate delle stazioni FDSN.',
    },
    howToRead: {
      title: 'Come leggere la mappa dei terremoti — Seismoscope Global',
      description:
        'Magnitudo, intensità, profondità e colori degli indicatori spiegati, oltre al funzionamento della veglia delle candele.',
    },
  },
  chrome: {
    about: 'Informazioni',
    dataSources: 'Fonti dei dati',
    howToRead: 'Come leggere',
    github: 'GitHub',
    freeForever: 'Gratis per sempre',
    noAds: 'Senza pubblicità',
    openSource: 'Open source',
  },
  about: `
  <h1>Informazioni su Seismoscope Global</h1>
  <p class="lead">Seismoscope Global è un sito gratuito di monitoraggio dei terremoti in tempo reale. Mappa i dati sismici USGS in tempo reale su un globo terrestre 3D e offre un modo discreto per mostrare solidarietà quando si verifica un forte terremoto.</p>
  <h2>Cosa puoi fare</h2>
  <ul>
    <li>Segui i terremoti in tutto il mondo sul globo 3D, filtrandoli per intervallo di tempo e magnitudo.</li>
    <li>Visualizza magnitudo, profondità, coordinate e stazioni sismiche vicine per l'evento selezionato.</li>
    <li>Quando nelle ultime 24 ore si verifica un terremoto di magnitudo M6.0 o superiore, accendi una candela e condividi una scheda di omaggio.</li>
  </ul>
  <h2>Da dove provengono i dati</h2>
  <p>Il sito legge i feed GeoJSON in tempo reale dell'USGS, le immagini satellitari NASA e le coordinate delle stazioni FDSN. <a href="data-sources">Vedi tutte le fonti dei dati</a>.</p>
  <h2>Gratuito e open source</h2>
  <p>Non ci sono pubblicità né paywall, e il progetto è open source su <a href="${GITHUB}" rel="noopener">GitHub</a>. Contributi e idee sono benvenuti.</p>
  <p><a class="cta" href=".">Apri la mappa dei terremoti in tempo reale</a></p>
`,
  dataSources: `
  <h1>Fonti dei dati</h1>
  <p class="lead">Tutto ciò che viene mostrato su Seismoscope Global proviene da fonti scientifiche pubbliche.</p>
  <h2>Terremoti</h2>
  <p>Gli eventi in tempo reale provengono dai feed di riepilogo del <a href="https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php" rel="noopener">Programma USGS sui rischi sismici</a> (ultima ora, ultimo giorno, ultimi 7 giorni, ultimi 30 giorni). I feed vengono aggiornati ogni minuto e l'app li interroga una volta al minuto.</p>
  <h2>Immagini della Terra</h2>
  <p>Il globo utilizza le immagini diurne NASA Blue Marble e le luci notturne Black Marble (VIIRS) del NASA Earth Observatory.</p>
  <h2>Stazioni sismiche</h2>
  <p>Gli indicatori delle stazioni e gli archi di telemetria utilizzano le coordinate della Global Seismographic Network (FDSN/GSN).</p>
  <h2>Alternativa offline</h2>
  <p>Se il feed USGS non è raggiungibile, l'app passa a un'istantanea di esempio inclusa e la contrassegna come dati demo offline. Questi eventi di esempio sono illustrativi, non in tempo reale.</p>
  <p><a class="cta" href=".">Apri la mappa dei terremoti in tempo reale</a></p>
`,
  howToRead: `
  <h1>Come leggere la mappa dei terremoti</h1>
  <p class="lead">Una guida rapida per leggere il globo e il feed degli eventi in tempo reale.</p>
  <h2>Magnitudo e intensità</h2>
  <p>La magnitudo misura l'energia rilasciata alla sorgente. L'intensità descrive quanto forte ha tremato il terreno in un determinato luogo e dipende da profondità, distanza e terreno locale. Un M5 superficiale può essere avvertito intensamente nelle vicinanze, mentre un M6 profondo può essere appena avvertito.</p>
  <h2>Indicatori degli eventi</h2>
  <p>Il colore e le dimensioni degli indicatori seguono la magnitudo: blu sotto 3.5, giallo da 3.5, arancione da 5.0 e rosso da 6.0. Un anello pulsante contrassegna l'evento attualmente selezionato, mostrato anche nella scheda "Attuale" sopra la legenda del feed.</p>
  <h2>Profondità</h2>
  <p>La profondità è indicata in chilometri. I terremoti profondi (centinaia di chilometri) producono di solito scosse più deboli in superficie rispetto ai terremoti superficiali della stessa magnitudo.</p>
  <h2>La veglia delle candele</h2>
  <p>Quando nelle ultime 24 ore si verifica un terremoto di magnitudo M6.0 o superiore, sopra il sismografo compare una barra della veglia. Puoi accendere una candela per evento e per giorno e condividere una scheda di omaggio. Il conteggio globale è memorizzato sul server, così rimane coerente tra i visitatori.</p>
  <p><a class="cta" href=".">Apri la mappa dei terremoti in tempo reale</a></p>
`,
};

export default pages;
