import type { PagesModule } from './types';

const GITHUB = 'https://github.com/loopfreeltd/Seismoscope-View';

const pages: PagesModule = {
  meta: {
    about: {
      title: 'À propos de Seismoscope Global — surveillance sismique en temps réel gratuite',
      description:
        'Seismoscope Global est un moniteur de séismes gratuit, sans publicité et open source, avec un globe terrestre 3D en direct, les données de l\'USGS et une veillée de bougies pour les événements majeurs.',
    },
    dataSources: {
      title: 'Sources de données — Seismoscope Global',
      description:
        'D\'où Seismoscope Global tire ses données : flux de séismes en temps réel de l\'USGS, images satellites de la NASA et coordonnées des stations FDSN.',
    },
    howToRead: {
      title: 'Comment lire la carte des séismes — Seismoscope Global',
      description:
        'Magnitude, intensité, profondeur et couleurs des marqueurs expliquées, ainsi que le fonctionnement de la veillée de bougies.',
    },
  },
  chrome: {
    about: 'À propos',
    dataSources: 'Sources de données',
    howToRead: 'Comment lire',
    github: 'GitHub',
    freeForever: 'Gratuit pour toujours',
    noAds: 'Sans publicité',
    openSource: 'Open source',
  },
  about: `
  <h1>À propos de Seismoscope Global</h1>
  <p class="lead">Seismoscope Global est un site gratuit de surveillance sismique en temps réel. Il projette les données sismiques USGS en direct sur un globe terrestre 3D et offre un moyen discret de montrer sa solidarité lorsqu'un séisme majeur frappe.</p>
  <h2>Ce que vous pouvez faire</h2>
  <ul>
    <li>Suivez les séismes dans le monde sur le globe 3D, filtrés par période et par magnitude.</li>
    <li>Consultez la magnitude, la profondeur, les coordonnées et les stations sismiques proches pour l'événement sélectionné.</li>
    <li>Lorsqu'un séisme de magnitude M6,0 ou plus s'est produit au cours des dernières 24 heures, allumez une bougie et partagez une carte d'hommage.</li>
  </ul>
  <h2>D'où viennent les données</h2>
  <p>Le site exploite les flux GeoJSON en temps réel de l'USGS, les images satellites de la NASA et les coordonnées des stations FDSN. <a href="data-sources">Voir toutes les sources de données</a>.</p>
  <h2>Gratuit et open source</h2>
  <p>Il n'y a ni publicité ni paywall, et le projet est open source sur <a href="${GITHUB}" rel="noopener">GitHub</a>. Les contributions et les idées sont les bienvenues.</p>
  <p><a class="cta" href=".">Ouvrir la carte des séismes en direct</a></p>
`,
  dataSources: `
  <h1>Sources de données</h1>
  <p class="lead">Tout ce qui est affiché sur Seismoscope Global provient de sources scientifiques publiques.</p>
  <h2>Séismes</h2>
  <p>Les événements en direct proviennent des flux récapitulatifs du <a href="https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php" rel="noopener">programme de surveillance des séismes de l'USGS</a> (dernière heure, dernier jour, 7 derniers jours, 30 derniers jours). Les flux sont actualisés chaque minute et l'application les interroge une fois par minute.</p>
  <h2>Imagerie de la Terre</h2>
  <p>Le globe utilise les images diurnes Blue Marble de la NASA et les lumières nocturnes Black Marble de l'Observatoire de la Terre de la NASA (VIIRS).</p>
  <h2>Stations sismiques</h2>
  <p>Les marqueurs de stations et les arcs de télémétrie utilisent les coordonnées du Global Seismographic Network (FDSN/GSN).</p>
  <h2>Solution de repli hors ligne</h2>
  <p>Si le flux USGS est inaccessible, l'application bascule sur un instantané d'exemple intégré et l'indique comme données de démo hors ligne. Ces événements d'exemple sont illustratifs, pas en direct.</p>
  <p><a class="cta" href=".">Ouvrir la carte des séismes en direct</a></p>
`,
  howToRead: `
  <h1>Comment lire la carte des séismes</h1>
  <p class="lead">Un guide rapide pour lire le globe et le flux d'événements en direct.</p>
  <h2>Magnitude et intensité</h2>
  <p>La magnitude mesure l'énergie libérée à la source. L'intensité décrit la force de la secousse à un endroit donné et dépend de la profondeur, de la distance et du sol local. Un séisme superficiel de magnitude 5 peut être fortement ressenti à proximité, tandis qu'un séisme profond de magnitude 6 peut à peine être perçu.</p>
  <h2>Marqueurs des événements</h2>
  <p>La couleur et la taille des marqueurs suivent la magnitude : bleu en dessous de 3,5, jaune à partir de 3,5, orange à partir de 5,0 et rouge à partir de 6,0. Un anneau pulsant marque l'événement actuellement sélectionné, également affiché dans la carte « Actuel » au-dessus de la légende du flux.</p>
  <h2>Profondeur</h2>
  <p>La profondeur est indiquée en kilomètres. Les séismes profonds (des centaines de kilomètres) produisent généralement des secousses plus faibles en surface que les séismes superficiels de même magnitude.</p>
  <h2>La veillée de bougies</h2>
  <p>Lorsqu'un séisme de magnitude M6,0 ou plus s'est produit au cours des dernières 24 heures, une barre de veillée apparaît au-dessus du sismographe. Vous pouvez allumer une bougie par événement et par jour, et partager une carte d'hommage. Le compteur mondial est stocké côté serveur afin de rester cohérent pour tous les visiteurs.</p>
  <p><a class="cta" href=".">Ouvrir la carte des séismes en direct</a></p>
`,
};

export default pages;
