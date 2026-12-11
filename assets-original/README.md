# Original texture sources

These are the original high-resolution JPEG textures (up to 8192×4096) kept for
reference and re-encoding. They are **not** part of the deployed site:

- Vite only copies `public/` into `dist/`, and this directory is outside it.
- The site serves the optimized WebP variants in `public/textures/earth/`.

To regenerate the WebP variants, see the encoding settings used:

| Source | Output | Size | Quality |
| --- | --- | --- | --- |
| `earth_day_8k.jpg` | `public/textures/earth/earth_day_4k.webp` | 4096×2048 | 82 |
| `earth_night_8k.jpg` | `public/textures/earth/earth_night_4k.webp` | 4096×2048 | 82 |
| `earth_day.jpg` | `public/textures/earth/earth_day.webp` | 2048×1024 | 80 |
| `earth_night.jpg` | `public/textures/earth/earth_night.webp` | 2048×1024 | 80 |
| `earth_normal.jpg` | `public/textures/earth/earth_normal.webp` | 2048×1024 | 90 |
| `earth_specular.jpg` | `public/textures/earth/earth_specular.webp` | 2048×1024 | 88 |
