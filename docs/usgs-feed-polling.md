# USGS feed polling frequency and rate-limit risk

Status: documented for future work — polling behavior intentionally unchanged.
Last reviewed: 2026-12-12.

## Background

The app fetches the USGS real-time GeoJSON summary feeds directly from the browser:

- The main feed for the selected window is polled every 60 seconds (`src/App.tsx`).
- When the selected window is not `all_day`, a second `all_day` feed is polled every 60 seconds so the prayer vigil can evaluate the last 24 hours.
- Switching the time window triggers an immediate fetch and resets the interval.

USGS documents every summary feed as "Updated every minute". The current cadence therefore matches the upstream refresh rate; polling faster would not produce fresher data.

## Measured upstream behavior (2026-12-12)

| Feed | Payload (raw) | Payload (gzip) |
| --- | --- | --- |
| all_hour | 2 KB | ~1 KB |
| all_day | 181 KB | ~24 KB |
| 2.5_week | 307 KB | — |
| significant_month | 19 KB | — |

Response headers for `all_day.geojson`:

- `cache-control: public, max-age=60`
- served through CloudFront (the `age` header is present)
- `Last-Modified` present, no `ETag`; `If-Modified-Since` returns `304`

There is no API key and no published rate limit for the summary feeds.

## Assessment

- Each visible tab makes one request per minute (two when the window is not 24H).
- At the current traffic level this is negligible.
- Worst-case transfer is roughly 24 KB per minute per tab (~1.4 MB per hour) for `all_day`.
- The main risk is not a single client being throttled but aggregate load: requests scale linearly with concurrent tabs. 10,000 concurrent tabs would be about 10,000 requests per minute and ~240 MB per minute to the USGS CDN, which starts to look like hotlinking a public research service.
- USGS provides no SLA. If the feed is unreachable, the app falls back to its offline demo snapshot after an 8-second timeout.
- Browsers respect `max-age=60`, but because the polling interval equals the cache lifetime, most polls still hit the network.

## Recommended mitigations (not implemented)

1. Proxy the feed through the Worker and cache it for 60 seconds with `caches.default`, so each Cloudflare PoP makes at most one upstream request per minute regardless of visitor count. This also improves latency and centralizes CSP/CORS.
2. Pause polling while the page is hidden (`visibilitychange`) and back off to 2–5 minutes when idle.
3. Keep 60 seconds for the visible tab: faster is pointless, slower loses freshness.

## Decision

Keep the current 60-second direct polling. Revisit before any large promotion or if concurrent usage grows substantially.
