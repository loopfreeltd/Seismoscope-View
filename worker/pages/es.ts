import type { PagesModule } from './types';

const GITHUB = 'https://github.com/loopfreeltd/Seismoscope-View';

const pages: PagesModule = {
  meta: {
    about: {
      title: 'Acerca de Seismoscope Global — monitoreo de terremotos en tiempo real y gratuito',
      description:
        'Seismoscope Global es un monitor de terremotos gratuito, sin anuncios y de código abierto, con una Tierra 3D en vivo, datos de USGS y una vigilia de velas para eventos importantes.',
    },
    dataSources: {
      title: 'Fuentes de datos — Seismoscope Global',
      description:
        'De dónde obtiene sus datos Seismoscope Global: fuentes sísmicas de USGS en tiempo real, imágenes satelitales de NASA y coordenadas de estaciones FDSN.',
    },
    howToRead: {
      title: 'Cómo leer el mapa de terremotos — Seismoscope Global',
      description:
        'Explicación de la magnitud, la intensidad, la profundidad y los colores de los marcadores, además del funcionamiento de la vigilia de velas.',
    },
  },
  chrome: {
    about: 'Acerca de',
    dataSources: 'Fuentes de datos',
    howToRead: 'Cómo leer',
    github: 'GitHub',
    freeForever: 'Gratis para siempre',
    noAds: 'Sin anuncios',
    openSource: 'Código abierto',
  },
  about: `
  <h1>Acerca de Seismoscope Global</h1>
  <p class="lead">Seismoscope Global es un sitio gratuito de monitoreo de terremotos en tiempo real. Proyecta datos sísmicos de USGS en vivo sobre una Tierra 3D y ofrece una forma discreta de mostrar solidaridad cuando ocurre un terremoto importante.</p>
  <h2>Lo que puedes hacer</h2>
  <ul>
    <li>Sigue los terremotos en todo el mundo en el globo 3D, filtrados por intervalo de tiempo y magnitud.</li>
    <li>Consulta la magnitud, la profundidad, las coordenadas y las estaciones sísmicas cercanas del evento seleccionado.</li>
    <li>Cuando ha ocurrido un terremoto de M6.0 o superior en las últimas 24 horas, enciende una vela y comparte una tarjeta de homenaje.</li>
  </ul>
  <h2>De dónde vienen los datos</h2>
  <p>El sitio usa las fuentes GeoJSON de USGS en tiempo real, imágenes satelitales de NASA y coordenadas de estaciones FDSN. <a href="data-sources">Consulta todas las fuentes de datos</a>.</p>
  <h2>Gratis y de código abierto</h2>
  <p>No hay anuncios ni muro de pago, y el proyecto es de código abierto en <a href="${GITHUB}" rel="noopener">GitHub</a>. Las contribuciones y las ideas son bienvenidas.</p>
  <p><a class="cta" href=".">Abrir el mapa de terremotos en vivo</a></p>
`,
  dataSources: `
  <h1>Fuentes de datos</h1>
  <p class="lead">Todo lo que se muestra en Seismoscope Global proviene de fuentes científicas públicas.</p>
  <h2>Terremotos</h2>
  <p>Los eventos en vivo provienen de las fuentes resumidas del <a href="https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php" rel="noopener">Programa de Riesgos Sísmicos de USGS</a> (última hora, último día, últimos 7 días, últimos 30 días). Las fuentes se actualizan cada minuto y la aplicación las consulta una vez por minuto.</p>
  <h2>Imágenes de la Tierra</h2>
  <p>El globo usa las imágenes diurnas NASA Blue Marble y las luces nocturnas NASA Earth Observatory Black Marble (VIIRS).</p>
  <h2>Estaciones sísmicas</h2>
  <p>Los marcadores de estaciones y los arcos de telemetría usan coordenadas de la Red Sismográfica Global (FDSN/GSN).</p>
  <h2>Respaldo sin conexión</h2>
  <p>Si no se puede acceder a la fuente de USGS, la aplicación recurre a una instantánea de muestra incluida y la etiqueta como datos de demostración sin conexión. Esos eventos de muestra son ilustrativos, no están en vivo.</p>
  <p><a class="cta" href=".">Abrir el mapa de terremotos en vivo</a></p>
`,
  howToRead: `
  <h1>Cómo leer el mapa de terremotos</h1>
  <p class="lead">Una guía rápida para leer el globo y el feed de eventos en vivo.</p>
  <h2>Magnitud e intensidad</h2>
  <p>La magnitud mide la energía liberada en la fuente. La intensidad describe la fuerza con que tembló el suelo en un lugar determinado y depende de la profundidad, la distancia y el suelo local. Un M5 superficial puede sentirse con fuerza cerca, mientras que un M6 profundo apenas puede percibirse.</p>
  <h2>Marcadores de eventos</h2>
  <p>El color y el tamaño de los marcadores dependen de la magnitud: azul por debajo de 3.5, amarillo a partir de 3.5, naranja a partir de 5.0 y rojo a partir de 6.0. Un anillo pulsante marca el evento seleccionado actualmente, que también aparece en la tarjeta "Actual" sobre la leyenda del feed.</p>
  <h2>Profundidad</h2>
  <p>La profundidad se muestra en kilómetros. Los terremotos profundos (cientos de kilómetros) suelen producir sacudidas más débiles en la superficie que los terremotos superficiales de la misma magnitud.</p>
  <h2>La vigilia de velas</h2>
  <p>Cuando ha ocurrido un terremoto de M6.0 o superior en las últimas 24 horas, aparece una barra de vigilia sobre el sismógrafo. Puedes encender una vela por evento y por día, y compartir una tarjeta de homenaje. El recuento global se guarda en el servidor para que se mantenga coherente entre los visitantes.</p>
  <p><a class="cta" href=".">Abrir el mapa de terremotos en vivo</a></p>
`,
};

export default pages;
