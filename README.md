# Seismoscope Global <img src="docs/images/seismoscope-logo.png" alt="Seismoscope Global Logo — inspired by Zhang Heng's Houfeng Didongyi (132 AD)" width="48" align="absmiddle" />

[![License: MIT](https://img.shields.io/badge/License-MIT-black.svg)](./LICENSE)
[![Deploy: Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers%20%2B%20Durable%20Objects-F38020.svg)](./wrangler.jsonc)

**Seismoscope Global** is a real-time 3D global earthquake monitoring command center and seismic solidarity platform. Its emblem pays homage to the *Houfeng Didongyi* (132 AD), the world's earliest known seismoscope invented by ancient Chinese astronomer and polymath Zhang Heng. Built with React, Three.js, Canvas 2D, and Cloudflare Workers, it pairs scientific-grade USGS seismic telemetry with a quiet, human-centered vigil when major earthquakes strike. The interface is available in 12 languages.

![Seismoscope Global Dashboard](docs/images/dashboard-overview.jpg)

---

## Product Philosophy

Earthquake dashboards often treat seismic events purely as abstract rows of coordinates and magnitudes. **Seismoscope Global** is designed around three core principles:

1. **Clarity from Orbit**
   An 8K real-satellite Earth—switchable between **Night Orbital (NASA Black Marble)** and **Real Day-Night Terminator (NASA Blue Marble)**—presents global seismic activity without visual clutter. Epicenters radiate crisp, single-ring hairline pulses color-coded by severity so overlapping events remain immediately readable.
2. **Attention Where It Matters Most, Effortless Control Always**
   Whenever one or more earthquakes reach **M ≥ 6.0**, the globe automatically rotates to focus on the highest-magnitude epicenter first and dwells for **30 seconds** per location before cycling to the next. The moment you manually drag, rotate, or zoom the Earth, automatic patrol steps aside immediately and stays in manual free-browse mode so the camera always respects your intent.
3. **Human Solidarity During Major Events**
   When a major earthquake (**M ≥ 6.0**) occurs anywhere in the world **within the last 24 hours**, a compact, transparent horizontal vigil bar appears above the live seismograph. Visitors can click the white candle to light it in solidarity with affected communities (enforced at once per earthquake and once per calendar day per visitor, keeping the global count meaningful and authentic) and generate a tribute card to share awareness and support on **X**.

---

## Key Capabilities

- **8K Real Satellite 3D Earth**: Locally bundled NASA 8K Day & Night textures with topography normal mapping, ocean specular glint, Rayleigh atmospheric limb scattering, Retina HiDPI rendering, and one-click **Night / Day-Night** switching.
- **Live USGS GeoJSON Feeds**: Real-time polling across `1H`, `24H`, `7D`, and `30D` seismic windows, paired with a vertical time-scrubber replay bar and magnitude/region search filters.
- **12-Language Interface**: English, Simplified and Traditional Chinese, Vietnamese, Japanese, Korean, Spanish, Italian, French, German, Hindi, and Indonesian, each on its own URL (`/zh-cn/`, `/ja/`, …) with automatic detection, a header switcher, and localized share cards and content pages. Mobile currently renders English only.
- **M ≥ 6.0 Auto-Focus Patrol**: Automatically prioritizes the strongest `M ≥ 6.0` events (30s dwell each) and yields immediately to manual rotation.
- **Seismograph & Spectrum Analysis Lab**: Full-width live scrolling lime-green waveform strip plus an expandable 4:3 multi-trace P-wave / S-wave / surface-wave analyzer with crosshair readout and teal-to-magenta spectrogram.
- **Same-Day M ≥ 6.0 Prayer Vigil & X Tribute Share**:
  - Automatically appears only when an `M ≥ 6.0` earthquake has occurred in the **last 24 hours**; the strongest qualifying event is selected.
  - Displays the global lit candle counter on the left, an interactive solid white candle on the right (persisting its burning state across reloads for the rest of the day), and a top-right **Share** button.
  - Dynamically renders a high-resolution 16:9 PNG tribute poster, ready-to-post copy in the current language, app link, one-click image download/clipboard copy, and direct **Share on X** composer launch (x.com intent).
  - The generated card is uploaded once per event, day, and language and served from a share page (`/s/<id>`) whose Open Graph tags point at the card, so X renders the live tribute image instead of a generic logo.

![Share Prayer Tribute on X](docs/images/prayer-share-card.jpg)

---

## Languages & Internationalization

The interface, prayer/share flow, generated tribute cards, and content pages are available in 12 languages:

| Language | URL | Code |
| :--- | :--- | :--- |
| English (default) | `/` | `en` |
| 简体中文 | `/zh-cn/` | `zh-CN` |
| 繁體中文 | `/zh-tw/` | `zh-TW` |
| Tiếng Việt | `/vi/` | `vi` |
| 日本語 | `/ja/` | `ja` |
| 한국어 | `/ko/` | `ko` |
| Español | `/es/` | `es` |
| Italiano | `/it/` | `it` |
| Français | `/fr/` | `fr` |
| Deutsch | `/de/` | `de` |
| हिन्दी | `/hi/` | `hi` |
| Bahasa Indonesia | `/id/` | `id` |

- **Detection order**: explicit language URL > saved manual choice > `CF-IPCountry` > `Accept-Language` > English.
- India, Switzerland, Canada, and Belgium default to English (visitors can still switch manually); **mobile renders English only** for now.
- The header language menu (right of the About icon) shows the current language abbreviation and persists the choice in `localStorage`.
- Content pages are available at `/about`, `/data-sources`, and `/how-to-read`, and under every language, e.g. `/ja/about`.
- Fonts are self-hosted and subsetted under `public/fonts/i18n/` — Noto Sans SC/TC/JP/KR/Devanagari and Plus Jakarta Sans for Vietnamese — with their OFL licenses alongside.
- Missing translations fall back to the English source key.

**Contributing translations:** the English strings in `src/i18n/keys.ts` are the keys used by `src/i18n/messages/<code>.ts` (UI) and `worker/pages/<code>.ts` (server-rendered content pages). `npm run check:i18n` verifies that every locale has all keys with matching `{placeholders}`; `npm run build` runs this check first.

---

## Routes

| Route | Description |
| :--- | :--- |
| `/` | English app shell (`x-default`) |
| `/<lang>/` | Localized app shell, e.g. `/ja/` |
| `/about`, `/data-sources`, `/how-to-read` | English content pages |
| `/<lang>/<page>` | Localized content pages, e.g. `/zh-cn/about` |
| `/s/<id>` | Shared prayer tribute page (`noindex`) |
| `/og/<id>.png` | Generated tribute image for link previews |
| `/api/candles`, `/api/share` | Candle-counter and share JSON APIs |
| `/assets/*`, `/fonts/*`, `/textures/*` | Content-hashed bundles and static assets |

---

## Deployment Guide

### Option 1: Deploy to Cloudflare Workers (Recommended)

Both the static frontend (`dist/`) and the same-origin API (`worker/index.ts`) deploy together in a **single Cloudflare Worker**. Candle counts are kept atomically in a **Durable Object** (`CandleCounter`), while **KV** stores share-card records, seeds the counter on first use, and acts as a fallback when the Durable Object is unavailable.

#### Prerequisites

- [Node.js](https://nodejs.org/) 20+
- A [Cloudflare](https://dash.cloudflare.com/) account
- Wrangler CLI (`npx wrangler`)

#### Step-by-Step Deployment

1. **Install dependencies**

   ```bash
   npm install
   ```

2. **Log in to Cloudflare**

   ```bash
   npx wrangler login
   ```

3. **Create the KV namespace**

   ```bash
   npx wrangler kv namespace create CANDLES_KV
   ```

4. **Update `wrangler.jsonc`**

   The committed `wrangler.jsonc` points at this project's production KV namespace and pins the `seismoscope.live` custom domains. For your own deployment, replace the `CANDLES_KV` id with the one printed by the previous command, and update or remove the `routes` entries:

   ```jsonc
   "kv_namespaces": [
     {
       "binding": "CANDLES_KV",
       "id": "your-actual-kv-namespace-id"
     }
   ]
   ```

   The `CANDLE_COUNTER` Durable Object binding and its `v1` SQLite migration are already declared; the first deploy applies the migration automatically. The `CF_VERSION_METADATA` binding drives shell-cache invalidation and needs no manual setup. Durable Objects also require a `workers.dev` subdomain on the account.

5. **Build and deploy**

   ```bash
   npm run build   # i18n key/placeholder check, then Vite build
   npx wrangler deploy
   ```

> **Note:** Static assets are served directly from Cloudflare's edge CDN via Workers Static Assets. Desktop clients load the 8K NASA day/night textures while mobile uses the lighter 2K set (~3.7 MB bundled in total). Localized HTML shells are cached at the edge in the Cache API for five minutes per locale, country (English root only) and Worker version, while browsers always receive `Cache-Control: no-store`; content-hashed assets are cached immutably. Plain HTTP and the `www` host 301 to `https://seismoscope.live`, and mixed-case, trailing-slash or `/index.html` routes 301 to their canonical form. Missing asset paths return a 404 instead of falling back to the SPA shell. `/api/candles`, `/api/share`, `/s/<id>`, and `/og/<id>.png` route to `worker/index.ts`, which persists candle counts and enforces the once-per-earthquake and once-per-day limits server-side.

#### Deploying via Git Integration (Cloudflare Dashboard)

1. Push this repository to GitHub.
2. In the Cloudflare Dashboard, go to **Workers & Pages → Create → Workers → Connect to Git** and select your repository.
3. Configure:
   - **Build command:** `npm run build` (includes the i18n key/placeholder check)
   - **Deploy command:** `npx wrangler deploy`
4. Under **Settings → Bindings**, bind a KV namespace named `CANDLES_KV` (or keep the ID committed in `wrangler.jsonc`). The Durable Object and `CF_VERSION_METADATA` bindings come from `wrangler.jsonc`; make sure its custom-domain routes match your own zone.

---

### Option 2: Local Development

```bash
# Install dependencies
npm install

# Start Vite dev server on http://localhost:3000
npm run dev

# Type-check both frontend and Cloudflare Worker
npm run lint

# Verify every locale has all keys and matching {placeholders}
npm run check:i18n

# Build production bundle (runs check:i18n first)
npm run build
```

Language URLs such as `/zh-cn/` work in the Vite dev server via its SPA fallback. Country detection needs the Worker; without it, locale detection falls back to `Accept-Language`.

During local Vite development without Wrangler, the candle service automatically falls back to browser `localStorage` so all interactions work seamlessly offline. To test the Cloudflare Worker + KV + Durable Object locally, run:

```bash
npm run build
npx wrangler dev
```

---

## Environment Variables

See [`.env.example`](./.env.example).

| Variable | Required | Description |
| :--- | :---: | :--- |
| `VITE_CANDLE_API_URL` | No | Optional custom API URL if hosting the candle counter on a separate domain. Leave unset when using the bundled same-origin Cloudflare Worker (`/api/candles`). |

---

## Data Sources

- **Real-Time Seismic Feeds**: [USGS Earthquake Hazards Program](https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php)
- **Orbital Earth Imagery**: NASA Blue Marble & NASA Earth Observatory Black Marble (VIIRS)
- **Station Network Coordinates**: Global Seismographic Network (FDSN / GSN)
- **Offline fallback**: a bundled synthetic snapshot is used only when the USGS feed cannot be reached, and the UI labels it as offline demo data.

These sources are also documented in the in-app `/data-sources` and `/how-to-read` pages, localized under `/<lang>/`.

---

## License

This project is open source and licensed under the [MIT License](./LICENSE).
