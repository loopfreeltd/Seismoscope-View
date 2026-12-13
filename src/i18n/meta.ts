export interface SiteMeta {
  title: string;
  description: string;
  ogLocale: string;
}

export const SITE_META: Record<string, SiteMeta> = {
  en: {
    title: 'Seismoscope Global — Real-Time Earthquake Monitoring',
    description:
      'Real-time global earthquake monitoring command center with an 8K real-satellite 3D Earth globe, live USGS seismic feeds, regional station telemetry arcs, and Canvas 2D waveform and spectrogram analysis.',
    ogLocale: 'en_US',
  },
  'zh-CN': {
    title: 'Seismoscope Global — 实时全球地震监测',
    description:
      '实时全球地震监测指挥中心：8K 真实卫星 3D 地球、USGS 实时地震数据、区域台站遥测弧线，以及 Canvas 2D 波形与频谱分析。',
    ogLocale: 'zh_CN',
  },
  'zh-TW': {
    title: 'Seismoscope Global — 即時全球地震監測',
    description:
      '即時全球地震監測指揮中心：8K 真實衛星 3D 地球、USGS 即時地震資料、區域測站遙測弧線，以及 Canvas 2D 波形與頻譜分析。',
    ogLocale: 'zh_TW',
  },
  vi: {
    title: 'Seismoscope Global — Giám sát động đất toàn cầu theo thời gian thực',
    description:
      'Trung tâm giám sát động đất toàn cầu theo thời gian thực với quả địa cầu 3D 8K từ ảnh vệ tinh, dữ liệu USGS trực tiếp, vòng cung trạm địa chấn và phân tích dạng sóng, phổ tần.',
    ogLocale: 'vi_VN',
  },
  ja: {
    title: 'Seismoscope Global — リアルタイム世界地震モニタリング',
    description:
      '8K の実衛星 3D 地球、USGS のリアルタイム地震データ、地域観測点のテレメトリー、Canvas 2D による波形・スペクトル解析を備えた世界地震モニタリング拠点。',
    ogLocale: 'ja_JP',
  },
  ko: {
    title: 'Seismoscope Global — 실시간 전 세계 지진 모니터링',
    description:
      '8K 실제 위성 3D 지구, USGS 실시간 지진 데이터, 지역 관측소 원격 측정, Canvas 2D 파형·스펙트럼 분석을 갖춘 실시간 지진 모니터링 센터.',
    ogLocale: 'ko_KR',
  },
  es: {
    title: 'Seismoscope Global — Monitoreo de terremotos en tiempo real',
    description:
      'Centro de monitoreo global de terremotos en tiempo real con un globo terráqueo 3D 8K de imágenes satelitales, datos en vivo del USGS, arcos de estaciones regionales y análisis de formas de onda y espectrogramas en Canvas 2D.',
    ogLocale: 'es_ES',
  },
  it: {
    title: 'Seismoscope Global — Monitoraggio dei terremoti in tempo reale',
    description:
      'Centro di monitoraggio globale dei terremoti in tempo reale con globo 3D 8K da immagini satellitari, dati USGS in diretta, archi delle stazioni regionali e analisi di forme d’onda e spettrogrammi in Canvas 2D.',
    ogLocale: 'it_IT',
  },
  fr: {
    title: 'Seismoscope Global — Surveillance des séismes en temps réel',
    description:
      'Centre mondial de surveillance sismique en temps réel : globe 3D 8K issu d’images satellites, données USGS en direct, arcs des stations régionales et analyse des formes d’onde et spectrogrammes en Canvas 2D.',
    ogLocale: 'fr_FR',
  },
  de: {
    title: 'Seismoscope Global — Echtzeit-Erdbebenüberwachung',
    description:
      'Globale Echtzeit-Erdbebenüberwachung mit 8K-3D-Erdglobus aus Satellitenbildern, Live-Daten des USGS, Telemetriebögen regionaler Stationen sowie Wellenform- und Spektrogrammanalyse in Canvas 2D.',
    ogLocale: 'de_DE',
  },
  hi: {
    title: 'Seismoscope Global — रीयल-टाइम भूकंप निगरानी',
    description:
      '8K उपग्रह चित्रों वाले 3D पृथ्वी ग्लोब, USGS के लाइव भूकंप डेटा, क्षेत्रीय स्टेशन टेलीमेट्री और Canvas 2D तरंग-रूप व स्पेक्ट्रम विश्लेषण के साथ रीयल-टाइम वैश्विक भूकंप निगरानी केंद्र।',
    ogLocale: 'hi_IN',
  },
  id: {
    title: 'Seismoscope Global — Pemantauan gempa bumi waktu nyata',
    description:
      'Pusat pemantauan gempa bumi global waktu nyata dengan globe 3D 8K dari citra satelit, data USGS langsung, busur stasiun regional, serta analisis bentuk gelombang dan spektrogram Canvas 2D.',
    ogLocale: 'id_ID',
  },
};
