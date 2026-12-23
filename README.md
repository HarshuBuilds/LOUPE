# LOUPE

LOUPE is an optical darkroom and image-forensics viewer. It turns a photograph
into a lit light table and lets you inspect it with four movable lenses. The app
is a React + TypeScript + Vite single-page site.

## Overview

- Mount a bundled specimen from the slide tray, or upload a local JPEG, PNG or
  WebP file.
- Drag the lens rings across the photograph. Lenses that overlap form a
  compound optic: filters stack inside the overlap, and a magnifier reads
  through any filter in front of it.
- Pin swatch cards and forensic report cards to the pinboard, copy their CSS,
  or export all cards as a ZIP.
- The interfaces keep keyboard control, modal focus trapping, live status
  announcements and reduced-motion behaviour.

## The four lenses

| Key | Lens | What it does |
| --- | --- | --- |
| A | FORENSICS (ELA) | Error Level Analysis. Re-encodes the image at JPEG q0.75, maps the per-pixel difference and reports region delta, p99 and anomaly ratio. A credits box from `credits.json` gives a ground-truth splice check; uploaded images use an ELA heuristic (region delta against image median, p99 and boundary contrast). |
| B | CHROMA | Chromatic Harvester. Samples the pixels inside the lens, clusters them and shows the dominant colours with WCAG contrast. |
| C | DITHER | Dither stamp. Renders the region as a Bayer or Atkinson dot pattern with an adjustable threshold and dot scale, and exports it. |
| D | EXIF X-RAY (Sobel) | Sobel edge map for checking detail, plus a metadata scrub export at native resolution. |

Each lens supports wheel aperture changes, Shift + wheel parameters, Alt + wheel
dither dot scale, and the action button to eject a card or export a file.

## Keyboard shortcuts

| Input | Action |
| --- | --- |
| `A` / `B` / `C` / `D` | Mount or remove a lens |
| `↑` `↓` `←` `→` | Move the focused lens |
| `Shift` + arrows | Move in coarse steps |
| `+` / `−` | Open or close the aperture |
| `[` / `]` | Rotate the bezel |
| Mouse wheel | Aperture |
| `Shift` + wheel | Gain (forensics) · threshold (dither) |
| `Alt` + wheel | Dither dot scale |
| `X` | Close the focused lens |
| `?` / `F1` | Open or close the shortcut sheet |
| `Escape` | Close the shortcut sheet |

The shortcut sheet is a modal dialog: focus stays inside it, and closing it
returns focus to the control you used before.

## Scripts

Requirements: Node.js 24 (the unit tests use Node's built-in type stripping and
test runner) and npm.

```bash
npm ci            # install exact dependencies from the lockfile
npm run dev       # start the Vite dev server on http://localhost:3000
npm run build     # typecheck (tsc --noEmit) and build the production bundle
npm run preview   # preview the production build
npm test          # run the unit tests with node --test
npm run specimens # re-generate the bundled specimen images
```

## Specimen preparation

The bundled slides in `public/specimens/` are generated at build time by
`npm run specimens`, which runs `scripts/prepare-specimens.mjs`. The script:

1. Looks up three CC0 photographs on Wikimedia Commons.
2. Downloads the original bytes and checks them against the revision SHA-1.
3. Downscales with EXIF/IPTC/ICC preserved, then verifies that camera and GPS
   tags survived.
4. Builds the forged sample by re-compressing a base photo and compositing a
   crisp vector plate over a flat region.
5. Measures Error Level Analysis on the result and writes
   `public/specimens/credits.json` with the provenance chain and splice box.

The generated images and credits file are committed, so a normal build does not
need network access or `sharp`.

## Privacy

Everything runs locally in your browser. Uploaded files are decoded, analysed
and exported on your device only. Nothing is uploaded or sent to a server, and
the app has no backend or analytics. Native-resolution scrubbed exports
re-encode the pixels through a fresh canvas, so EXIF, IPTC and XMP metadata
blocks are removed from the exported JPEG.
