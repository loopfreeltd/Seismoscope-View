import type { PagesModule } from './types';

const GITHUB = 'https://github.com/loopfreeltd/Seismoscope-View';

const pages: PagesModule = {
  meta: {
    about: {
      title: 'Über Seismoscope Global — kostenlose Erdbebenüberwachung in Echtzeit',
      description:
        'Seismoscope Global ist ein kostenloser, werbefreier Open-Source-Erdbebenmonitor mit Live-3D-Erde, USGS-Daten und einer Kerzenwache für schwere Ereignisse.',
    },
    dataSources: {
      title: 'Datenquellen — Seismoscope Global',
      description:
        'Woher Seismoscope Global seine Daten bezieht: Echtzeit-Erdbebenfeeds des USGS, NASA-Satellitenbilder und FDSN-Stationskoordinaten.',
    },
    howToRead: {
      title: 'Die Erdbebenkarte lesen — Seismoscope Global',
      description:
        'Magnitude, Intensität, Tiefe und Markierungsfarben erklärt – plus wie die Kerzenwache funktioniert.',
    },
  },
  chrome: {
    about: 'Über',
    dataSources: 'Datenquellen',
    howToRead: 'Karte lesen',
    github: 'GitHub',
    freeForever: 'Für immer kostenlos',
    noAds: 'Keine Werbung',
    openSource: 'Open Source',
  },
  about: `
  <h1>Über Seismoscope Global</h1>
  <p class="lead">Seismoscope Global ist eine kostenlose Website zur Erdbebenüberwachung in Echtzeit. Sie stellt Live-Erdbebendaten des USGS auf einer 3D-Erde dar und bietet eine ruhige Möglichkeit, Solidarität zu zeigen, wenn sich ein schweres Erdbeben ereignet.</p>
  <h2>Was du tun kannst</h2>
  <ul>
    <li>Erdbeben weltweit auf dem 3D-Globus verfolgen, gefiltert nach Zeitfenster und Magnitude.</li>
    <li>Magnitude, Tiefe, Koordinaten und nahe gelegene seismische Stationen für das ausgewählte Ereignis sehen.</li>
    <li>Wenn sich in den letzten 24 Stunden ein Erdbeben ab M6,0 ereignet hat, kannst du eine Kerze entzünden und eine Gebetskarte teilen.</li>
  </ul>
  <h2>Woher die Daten stammen</h2>
  <p>Die Website liest die GeoJSON-Echtzeitfeeds des USGS, NASA-Satellitenbilder und FDSN-Stationskoordinaten. <a href="data-sources">Alle Datenquellen ansehen</a>.</p>
  <h2>Kostenlos und quelloffen</h2>
  <p>Es gibt keine Werbung und keine Bezahlschranke, und das Projekt ist auf <a href="${GITHUB}" rel="noopener">GitHub</a> quelloffen. Beiträge und Ideen sind willkommen.</p>
  <p><a class="cta" href=".">Die Live-Erdbebenkarte öffnen</a></p>
`,
  dataSources: `
  <h1>Datenquellen</h1>
  <p class="lead">Alles, was auf Seismoscope Global angezeigt wird, stammt aus öffentlichen wissenschaftlichen Quellen.</p>
  <h2>Erdbeben</h2>
  <p>Live-Ereignisse stammen aus den Übersichtsfeeds des <a href="https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php" rel="noopener">USGS Earthquake Hazards Program</a> (letzte Stunde, letzter Tag, letzte 7 Tage, letzte 30 Tage). Die Feeds werden jede Minute aktualisiert, und die App ruft sie einmal pro Minute ab.</p>
  <h2>Erdaufnahmen</h2>
  <p>Der Globus nutzt Tagesaufnahmen von NASA Blue Marble und die Black-Marble-Nachtlichter des NASA Earth Observatory (VIIRS).</p>
  <h2>Seismische Stationen</h2>
  <p>Stationsmarkierungen und Telemetriebögen verwenden Koordinaten des Global Seismographic Network (FDSN/GSN).</p>
  <h2>Offline-Ersatz</h2>
  <p>Wenn der USGS-Feed nicht erreichbar ist, greift die App auf einen mitgelieferten Beispieldatensatz zurück und kennzeichnet ihn als Offline-Demodaten. Diese Beispieldaten dienen der Veranschaulichung und sind nicht live.</p>
  <p><a class="cta" href=".">Die Live-Erdbebenkarte öffnen</a></p>
`,
  howToRead: `
  <h1>Die Erdbebenkarte lesen</h1>
  <p class="lead">Eine kurze Anleitung zum Lesen des Globus und des Live-Ereignisfeeds.</p>
  <h2>Magnitude und Intensität</h2>
  <p>Die Magnitude beschreibt die am Herd freigesetzte Energie. Die Intensität beschreibt, wie stark der Boden an einem bestimmten Ort bebte, und hängt von Tiefe, Entfernung und örtlichem Boden ab. Ein flaches M5 kann in der Nähe stark spürbar sein, während ein tiefes M6 kaum zu spüren ist.</p>
  <h2>Ereignismarkierungen</h2>
  <p>Farbe und Größe der Markierungen richten sich nach der Magnitude: Blau unter 3,5, Gelb ab 3,5, Orange ab 5,0 und Rot ab 6,0. Ein pulsierender Ring markiert das aktuell ausgewählte Ereignis, das außerdem in der Karte „Aktuell“ über der Legende des Feeds angezeigt wird.</p>
  <h2>Tiefe</h2>
  <p>Die Tiefe wird in Kilometern angegeben. Tiefe Erdbeben (Hunderte von Kilometern) erzeugen an der Oberfläche meist schwächere Erschütterungen als flache Erdbeben gleicher Magnitude.</p>
  <h2>Die Kerzenwache</h2>
  <p>Wenn sich in den letzten 24 Stunden ein Erdbeben ab M6,0 ereignet hat, erscheint über dem Seismografen eine Leiste für die Kerzenwache. Du kannst pro Ereignis und pro Tag eine Kerze entzünden und eine Gebetskarte teilen. Der weltweite Zähler wird serverseitig gespeichert, damit er über alle Besucher hinweg gleich bleibt.</p>
  <p><a class="cta" href=".">Die Live-Erdbebenkarte öffnen</a></p>
`,
};

export default pages;
