# GrantNorth brand source

Editable source for the finished assets in `../public/brand/` and `../public/favicon.svg`.
The app only uses those finished files (the UI mark is inline SVG in `src/components/brand.tsx`).
Nothing at runtime depends on the fonts or tools listed here.

## Files
- `social.svg`: the 1200x630 cover layout. All lettering is vector text. `__SCENE__` is filled in at build time.
- `scene-crop.jpg`: the illustrated town scene, a 492x630 crop of the single generated image
  (raw file: `attached_assets/generated_images/grantnorth-scene-raw.png`, crop 682x874+342+150, resize x630).
- `fix-signage.sh`: removes the malformed AI storefront lettering from small sign rectangles, leaving blank signboards.
- `apple-touch.svg`: the full-bleed 180x180 home-screen icon.
- `../public/brand/grantnorth-icon-v1.svg`: the master mark. It is copied to `../public/favicon.svg` as the legacy alias.
- `build.sh`: rebuilds every raster.

## Prerequisites (build machine only)
- ImageMagick 7 with the librsvg delegate (`magick -list format | grep RSVG`), plus `perl` and `base64`.
- Fonts installed where fontconfig can find them, e.g. `~/.fonts`, then run `fc-cache -f`:
  - Public Sans (variable, OFL): https://github.com/google/fonts/raw/main/ofl/publicsans/PublicSans%5Bwght%5D.ttf
  - IBM Plex Mono Medium (OFL): https://github.com/google/fonts/raw/main/ofl/ibmplexmono/IBMPlexMono-Medium.ttf

```bash
mkdir -p ~/.fonts && cd ~/.fonts
curl -fL -o PublicSans.ttf "https://github.com/google/fonts/raw/main/ofl/publicsans/PublicSans%5Bwght%5D.ttf"
curl -fL -o PlexMono.ttf  "https://github.com/google/fonts/raw/main/ofl/ibmplexmono/IBMPlexMono-Medium.ttf"
fc-cache -f && fc-list | grep -Ei "public sans|plex mono"
```

If either font is missing, rsvg silently falls back to another font. Check the wordmark before you commit.

## Rebuild
```bash
artifacts/municipal-grant-ai/brand-source/build.sh
```
This writes `grantnorth-social-v1.png` (1200x630 RGB, about 490KB), `grantnorth-icon-32-v1.png`, and
`grantnorth-apple-touch-v1.png` (180x180), and refreshes `favicon.svg`. Keep the file names: they are versioned, so publish a change as `-v2`.

Palette: navy `#102540` / `#173458`, teal `#29ad9f` / `#3cc4b4` / `#7fd6cb`, warm white `#f8f6f2`.
