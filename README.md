# LOUPE

LOUPE is an optical darkroom and image-forensics viewer. It turns a photograph
into a lit light table and lets you inspect it with four movable lenses. The app
is a React + TypeScript + Vite single-page site.

## Overview

- Mount a bundled specimen from the slide tray, or upload local JPEG, PNG or
  WebP files by picker or drag-and-drop. The picker and drop zone accept
  multiple files at once: each file is validated, valid images mount as slides,
  invalid or unreadable files are skipped without aborting the batch, and one
  concise status line reports the result (for example
  `Added 2 images, skipped 1 invalid file`). Uploaded slides can be removed
  individually. Rejected files show clear inline error feedback in the drop
  zone while an active drag highlights the drop target.
- Drag the lens rings across the photograph. Lenses that overlap form a
  compound optic: filters stack inside the overlap, and a magnifier reads
  through any filter in front of it.
- Pin swatch cards and forensic report cards to the pinboard. Cards persist in
  browser storage across reloads, can be unpinned one at a time, or cleared
  together with a one-click undo. Filter pinned cards with the `ALL` / `ELA` /
  `CHROMATIC` / `DITHER` / `EXIF` lens-type chips and sort them by Newest,
  Oldest, Specimen, Lens type or Manual order. Add inline notes to any card,
  search by specimen name, verdict, hex or note text, and reset filters in one
  click when a search or chip yields no matches. Reorder cards with `↑` / `↓`
  buttons; the custom order persists in `localStorage` and switches sorting to
  Manual. Open `PREVIEW MD` to read the generated Markdown report in-app and
  copy or download it as Markdown or HTML. Copy a card's CSS, export all cards
  as a ZIP, download all cards as one structured JSON bundle, import a
  previously exported LOUPE JSON bundle back onto the board, download a
  standalone HTML report, an RFC-4180 CSV spreadsheet or a GitHub-flavored
  Markdown lab report, or copy one consolidated `:root` CSS custom-property
  block for every pinned card.
- The active specimen and theme are kept in the URL hash, so reloading the page
  or opening a shared link restores the same view. The top bar `Copy link`
  button copies the current deep-link URL with brief inline `Link copied`
  feedback and a fallback notice if clipboard access fails. Unknown specimen
  IDs and themes fall back safely to the default slide and theme.
- The interfaces keep keyboard control, touch-friendly lens controls, modal
  focus trapping, live status announcements and reduced-motion behaviour.
- The light table and pinboard sit inside reusable error boundaries. If one
  panel fails to render, it shows an optical-lab fallback card with a
  `RETRY / RESET` button, and the rest of the app keeps working.
- `SNAPSHOT PNG` in the light table downloads the photograph together with the
  active lenses as one PNG, named after the specimen. If the canvas is not
  ready or cannot be encoded, a status notice reports the failure.
- Press `V` or use the `SPLIT` dock toggle to open split-wipe comparison mode.
  The original photograph stays on the left of the divider and the active
  optical overlay is clipped to the right. Drag the divider with a pointer or
  focus it and use the arrow keys, `Home` and `End` to compare the two sides.
- Press `S` or use the `COMPARE` dock toggle to open a side-by-side comparison
  panel beside the active specimen. A selector picks any other specimen as the
  companion plate, the layout stacks vertically on narrow screens, and a synced
  pointer readout maps the same normalized position onto pixel coordinates for
  both plates. The panel offers `Fit`, `1×` and `2×` zoom presets; press `Z` to
  cycle them while the panel is open. The reticle and readout stay synced at
  every zoom level, showing the reticle position, frame size and native pixels
  for both specimens. Each plate also shows its 64-bit perceptual dHash
  fingerprint, and a Hamming similarity badge classifies the pair as
  `Identical`, `Near-duplicate`, `Similar` or `Distinct` with the differing bit
  count and matching percentage. Companion selection and fallback live in the
  pure `src/lib/compareSpecimens.ts` helper, zoom framing and reticle mapping
  live in the pure `src/lib/compareZoom.ts` helper, and fingerprint hashing and
  band classification live in the pure `src/lib/imageHash.ts` helper.
- The top bar `Reset workspace` control uses inline confirmation: the first
  press changes the label to `Confirm reset?`, and the second clears pinned
  cards from `localStorage`, uploaded slides from IndexedDB, mounted lenses and
  the URL hash, returning to the default lab specimen and theme. Waiting three
  seconds disarms the control.
- The top bar shows a compact lab telemetry readout with the source → working
  canvas dimensions in `px`, the last decode / ELA processing time in `ms`, and
  a compact 16-bin histogram for the active specimen. The inline channel button
  or the `H` shortcut cycles between Luma, Red, Green and Blue histograms. Each
  mode scales bars to the largest bin and shows shadow, midtone, highlight and
  total clipped percentages (`SH` / `MID` / `HI` / `CLIP`), with an accessible
  channel label. The pure `src/lib/luminanceHistogram.ts` helper builds the
  luminance and per-channel RGBA histograms and cycles the mode. The same bar
  shows the active specimen's `FINGERPRINT`: a deterministic 64-bit perceptual
  difference hash (dHash) rendered as 16 hex characters. Click the fingerprint
  value to copy it with `FINGERPRINT COPIED` feedback. The pure
  `src/lib/imageHash.ts` helper computes the dHash from grayscale or packed RGBA
  pixels, the Hamming distance and the similarity percentage, and maps distance
  to the `Identical` / `Near-duplicate` / `Similar` / `Distinct` bands.
- Printing uses a dedicated print stylesheet: dock, tray, header, stage and
  card action buttons are hidden, and pinned report and swatch cards print as a
  clean two-column sheet with page-break-safe cards.

## The four lenses

| Key | Lens | What it does |
| --- | --- | --- |
| A | FORENSICS (ELA) | Error Level Analysis. Re-encodes the image at the chosen JPEG quality (presets Q75, Q85, Q92, Q95 plus a 50–98 slider, default Q75), maps the per-pixel difference and reports region delta, p99 and anomaly ratio. Choosing another quality recomputes the ELA layer cleanly. The active quality is shown on the report card and in the exported JSON (`ela.quality`). A credits box from `credits.json` gives a ground-truth splice check; uploaded images use an ELA heuristic (region delta against image median, p99 and boundary contrast). A compact `TOP ELA REGION` readout inside the lens lists the hottest separated regions with normalized position, bounding box, delta score and ratio against the image median, backed by the pure `src/lib/elaAnomaly.ts` helper. |
| B | CHROMA | Chromatic Harvester. Samples the pixels inside the lens, clusters them and shows the dominant colours with WCAG contrast. Inside the glass, a compact pairwise WCAG contrast matrix lists the strongest colour pairs with their ratio and an `AAA` / `AA` / `Fail` badge. Each palette swatch copies its HEX value in one click, and the adjacent `OK` button copies its OKLCH value, with inline copied feedback and accessible `aria-label`s. A compact `N / P / D / T` toggle previews the palette under Normal, Protanopia, Deuteranopia or Tritanopia colour-vision simulation; swatches and contrast badges update together using the pure `src/lib/colorBlind.ts` matrices. |
| C | DITHER | Dither stamp. Renders the region with a chosen algorithm (Bayer or Atkinson) and tone/level preset (shadow, mid, highlight), with an adjustable threshold and dot scale, and exports it. Algorithm and tone preset controls sit in the lens chrome as labelled buttons with `aria-pressed` state and a live `ALGORITHM · THR` readout; the wheel still scrubs the threshold and Alt + wheel changes dot scale. |
| D | EXIF X-RAY (Sobel) | Sobel edge map for checking detail, with Soft / Standard / Crisp edge-threshold presets (`96` / `128` / `160`) in the lens chrome, `aria-pressed` state and a live `X-RAY · PRESET · THR` readout. Mounting it also opens the metadata summary inspector, and its action exports a metadata scrub at native resolution. |

Every tunable lens also shows an accessible preset row in its chrome for
one-click parameter changes and resets. `Default` restores the studio baseline
(ELA gain 22 and Q75, Dither threshold 128 with dot scale 2 and Bayer, Sobel
threshold 128); `High-Contrast Forensics` raises gain to 36, quality to Q92 and
the edge threshold to 160; `Print Dither` selects Atkinson with threshold 96 and
dot scale 4. Active parameters match a preset button's `aria-pressed` state,
and `src/lib/lensPresets.ts` holds the pure definitions.

Each lens supports wheel aperture changes, Shift + wheel parameters, Alt + wheel
dither dot scale, and the action button to eject a card or export a file.
Derived ELA layers are cached by specimen and quality, so switching back to a
quality reuses the layer instead of recomputing it. Specimen loading and worker
decode/ELA requests carry a request token, so late results from a superseded
slide or quality change are discarded instead of shown. Every lens also carries
an accessible aperture stepper (`−` / `+` buttons next to the `Ø` readout) so
you can resize it without a scroll wheel; the forensics lens has a separate
gain stepper and the ELA quality control. On touch screens and coarse pointers,
pill, stepper and close targets grow to 40–44 px, and lens dragging sets
`touch-action: none` so the page does not scroll while you move the glass.

## Metadata inspector

- Mount the EXIF X-RAY lens (`D`) to open the metadata inspector in the light
  table. It shows a concise summary: camera make and model, optics, focal
  length, aperture, shutter speed, ISO, capture date, and GPS presence with
  coordinates when available.
- `COPY METADATA` copies the same summary as plain text. Missing tags show a
  dash, overlong values are clamped, and malformed tag entries are ignored.
- The EXIF X-RAY lens `SCRUB` action exports a native-resolution scrubbed JPEG
  that drops metadata blocks. After export, the inspector shows a `LAST SCRUB`
  diff line and the status notice repeats it, reporting the count and names of
  stripped categories (`EXIF`, `GPS`, `IPTC/XMP`, `ORIENTATION`). The pure
  `src/lib/scrubDiff.ts` helper builds and formats the diff summary.

## Pinboard

- Pinning a swatch or report card stores its PNG data URL, CSS, JSON and labels
  in `localStorage`, so pinned cards survive a page reload. Stored entries are
  schema-checked; malformed or duplicate cards are ignored.
- If the browser storage quota is exceeded, the oldest cards are dropped from
  storage until the rest fits. The in-memory board is never cleared by a write
  failure.
- `CLEAR ALL` appears only when cards exist. The first press arms it, and the
  second clears every card from state and storage. Pressing it once and waiting
  three seconds disarms it.
- After a clear, an undo banner shows how many cards were removed. Press `UNDO`
  to restore the previous cards in state and `localStorage`, or dismiss the
  banner to drop them. Pinning a new card also drops the saved undo set.
- When cards exist, `EXPORT JSON` downloads every pinned card as one
  `loupe.pinboard.v1` bundle (`id`, `kind`, `title`, `subtitle`, `createdAt`,
  `css` and `json` per card). `COPY ALL CSS` copies one consolidated `:root`
  custom-property block that merges each card's declarations in pin order with
  a comment per card; duplicate variable names keep source order.
- `IMPORT JSON` reloads a previously exported `loupe.pinboard.v1` bundle. The
  bundle schema, kind, export timestamp, card count and every card entry are
  validated strictly; malformed JSON or a wrong schema is rejected with an
  inline error notice. Duplicate card IDs are skipped (both repeats inside the
  bundle and cards already on the board), corrupt entries are dropped, and the
  board shows an inline imported / skipped count. Imported cards keep their CSS
  and JSON data, persist across reloads, and show a metadata placeholder because
  exported bundles do not carry PNG previews. Import validation lives in
  `src/lib/pinboardImport.ts`. Bundles and stored pins may carry an optional
  valid specimen `fingerprint`; older bundles without it still import
  unchanged, and malformed fingerprints are ignored.
- Cards may carry an optional specimen `fingerprint` (64-bit dHash hex). When
  present, it appears in the Markdown summary and per-card tables, the HTML
  report details, a CSV `fingerprint` column and the report JSON
  (`specimen.fingerprint`), and it is included in exported JSON bundles only
  when present. Exports without fingerprints stay byte-compatible with the
  base columns.
- When cards exist, lens-type filter chips (`ALL` / `ELA` / `CHROMATIC` / `DITHER` /
  `EXIF`) show only matching cards. A search input sits beside the chips and
  filters by specimen name, verdict, hex values and note text; its clear button
  empties the query. The search and lens-type filter combine, and when nothing
  matches the board shows a clear empty-results message. Filtering and search
  are backed by pure helpers in `src/lib/pinboardFilter.ts`.
- A sort selector beside the search box orders the visible cards by Newest,
  Oldest, Specimen name, Lens type (`ELA` → `CHROMATIC` → `DITHER` → `EXIF`)
  or Manual order. Sorting is applied after filtering and search, never mutates
  the pin list, and uses pure helpers in `src/lib/pinboardSort.ts`.
- Every card has accessible `↑` / `↓` reorder buttons (`Move <title> up` /
  `Move <title> down`) that are disabled at the ends of the list. The first
  reorder switches the sort mode to Manual, saving the custom card-id order in
  `localStorage` under `loupe.pin-order.v1`; restored order is applied when
  Manual sort is selected. Saves and loads are defensive, so blocked or
  malformed storage falls back to the incoming card order.
- Every card has an inline note field (`ADD NOTE`). Notes persist with the pin
  in `localStorage` (up to 500 characters), are included in pinboard text
  search, and travel into JSON bundle, HTML report, CSV and Markdown exports.
- An empty pinboard explains how to pin a card with the `P` shortcut or a lens
  card button (`SWATCH` / `REPORT`). When search or filter chips match nothing,
  a one-click `RESET FILTERS` button clears the search and restores the `ALL`
  chip.
- `EXPORT HTML` downloads every pinned card as one self-contained,
  print-friendly HTML file with inlined styles, escaped card fields, embedded
  card previews, notes, CSS and structured readings. Card previews accept only
  embedded PNG, JPEG or WebP data URLs. The generator is the pure
  `src/lib/reportHtml.ts` helper.
- `EXPORT CSV` downloads pinned readings as an RFC-4180 CSV file with CRLF
  records, quoted fields, doubled quotes, and spreadsheet formula prefixes
  neutralised with a leading apostrophe. The exporter is the pure
  `src/lib/reportCsv.ts` helper.
- `COPY MD` copies a GitHub-flavored Markdown lab report for every pinned card,
  and `EXPORT MD` downloads it as a `.md` file. The report has a summary reading
  table, one section per card with a detail table, operator note, CSS block and
  structured JSON block. Table cells escape pipes, backslashes and line breaks,
  and fenced blocks choose a longer backtick fence when the payload contains
  backticks. The exporter is the pure `src/lib/reportMarkdown.ts` helper.
- `PREVIEW MD` opens the in-app `ReportPreviewModal`. It renders the generated
  Markdown as plain text, offers one-click `COPY`, `DOWNLOAD MD` and
  `DOWNLOAD HTML` actions, shows an explicit empty state when there are no
  pinned cards, traps focus, and closes with `Escape`, the backdrop or the close
  button while restoring focus to the trigger. The modal and its preview text,
  dated filenames, escaping and empty state are backed by the pure
  `src/lib/reportPreview.ts` helper. Both this modal and the shortcut sheet use
  the shared `useModalFocus` hook (`src/lib/useModalFocus.ts`) and the pure
  focus-cycle helpers in `src/lib/modalFocus.ts`.
- Cards restored from storage still download as PNG and copy CSS/JSON. On
  individual Chromatic Harvester swatch cards, the `CSS` action copies a
  single-palette `:root` custom-property block and the `JSON` action copies a
  structured `loupe.swatch.palette` snippet, each with inline `CSS COPIED` /
  `JSON COPIED` feedback. The pure formatters live in
  `src/lib/swatchSnippet.ts`.
- Report card JSON (`loupe.report.v1`) includes the specimen name and native
  dimensions, lens type, normalised coordinates and aperture, ELA gain, region
  delta and p99, and the verdict with overlap and whether it came from the ELA
  heuristic or a ground-truth splice box. The `JSON` action on a pin copies
  this structured payload.
- Report cards show a compact forensics severity badge (`Clean`, `Review` or
  `Flagged`) plus a short rationale built from ELA region metrics, anomaly
  regions and EXIF presence. The pure `src/lib/forensicsSummary.ts` helper
  applies the thresholds and formats the rationale; exported HTML report cards
  carry the same badge and rationale.

## Slide tray and uploads

- Uploaded local files join the bundled slides in the tray. Each upload is
  checked against the format, size (40 MB), edge (12,000 px) and total pixel
  (80 MP) limits before it is mounted. Every slide in the tray shows compact
  metadata badges for its image format, reduced aspect ratio (such as `4:3` or
  `16:9`) and megapixel count, formatted by the pure
  `src/lib/metadataBadges.ts` helper.
- Up to five uploads can be mounted at once. When the tray is full, the upload
  control shows the limit and rejects another file with a status message;
  remove an uploaded slide to make room.
- The file picker and drop zone accept multiple files at once (`multiple`
  attribute). Each file is checked by `validateUploadFile`; valid images are
  decoded one at a time and mounted safely, while invalid, oversized or
  unreadable files are skipped without aborting the batch. `formatBatchUploadSummary`
  in `src/lib/uploadValidation.ts` builds the concise status line, such as
  `Added 2 images, skipped 1 invalid file` or a note about files past the upload
  limit.
- Upload validation lives in the pure `src/lib/uploadValidation.ts` helper. It
  checks allowed image MIME types and extensions (JPEG, PNG, WebP) and the
  40 MB limit before a file reaches the decoder. The same helper runs for the
  file picker and drag-and-drop; an active drag highlights the drop zone, and a
  rejected file shows an inline error message in the tray.
- Uploaded slides have a remove (`×`) button. Removing the active slide selects
  the next slide in its place (or the previous one at the end of the tray) and
  resets the lenses for the newly selected slide.
- Uploaded slides are saved in IndexedDB (file blob plus metadata) and restored
  on reload. Removing an uploaded slide also deletes its stored record. If
  IndexedDB is unavailable or the quota is full, the slide still mounts for the
  current session.

## Keyboard shortcuts

| Input | Action |
| --- | --- |
| `A` / `B` / `C` / `D` | Mount or remove a lens |
| `P` | Pin the active lens reading to the pinboard |
| `R` | Clear all mounted lenses |
| `T` | Toggle darkroom / daylight theme |
| `H` | Cycle histogram channel (Luma → Red → Green → Blue) |
| `V` | Toggle split-wipe comparison of original and optics |
| `S` | Toggle side-by-side specimen comparison |
| `Z` | Cycle compare zoom (Fit → 1× → 2×) |
| `[` / `]` | Previous / next slide |
| `[` / `]` (lens focused) | Rotate the bezel |
| `↑` `↓` `←` `→` | Nudge the active lens, clamped to the plate |
| `Shift` + arrows | Nudge the active lens in coarse steps |
| `+` / `−` | Open or close the aperture |
| Mouse wheel | Aperture |
| `Shift` + wheel | Gain (forensics) · threshold (dither) |
| `Alt` + wheel | Dither dot scale |
| `X` | Close the focused lens |
| `?` / `F1` | Open or close the shortcut sheet |
| `Escape` | Close the shortcut sheet |

The shortcut sheet renders from the pure `src/lib/shortcutCatalog.ts` catalog,
which lists every app hotkey once with a display label and description. The
catalog exports `auditShortcutCatalog`, which checks for duplicate bindings,
repeated key labels, blank descriptions or labels, missing required hotkeys and
unknown bindings; unit tests run the audit so the sheet cannot drift from the
app bindings.

The shortcut sheet and the report preview modal are accessible modal dialogs.
The shared `useModalFocus` hook saves the trigger element on open, moves focus
to the first control, keeps `Tab` / `Shift+Tab` cycling inside the dialog with
the pure `focusWrapIndex` helper in `src/lib/modalFocus.ts`, and restores focus
to the control you used before when the dialog closes. Slide shortcuts are ignored while
typing in an input or while the shortcut sheet or another modal dialog is open.
Arrow-key nudges move the active lens in 0.01 steps (`Shift` uses 0.04) and
are clamped to the `sourceRectOf` bounds, so the lens glass stays inside the
photographed plate. Nudging is ignored while typing in an input or while a
modal dialog such as the shortcut sheet is open. When a lens is focused, `[`
and `]` rotate that lens's bezel instead of changing slides. `P` pins the active
selected lens reading directly to the pinboard (Chromatic swatch or ELA report)
and is ignored in inputs and open dialogs. `R` or the subtle `CLEAR` dock action
removes every mounted lens from the current slide. `T` toggles between the
darkroom and daylight themes, `H` cycles the histogram channel, `V` toggles
split-wipe comparison mode, `S` toggles the side-by-side specimen comparison
panel, and `Z` cycles the compare zoom while that panel is open; all of these
shortcuts are ignored in inputs and while a modal dialog is open.

## URL hash deep-linking

The hash carries the active specimen and theme, for example
`#specimen=03-forensic-edit.jpg&theme=daylight`. The app updates the hash with
`replaceState` as slides or themes change, so no extra history entries pile up.
On load, the hash is parsed defensively: an unknown specimen ID is validated
against the mounted slides (bundled and restored uploads) and falls back to the
normal default slide, and an unknown theme is ignored in favour of `darkroom`.
The top bar `Copy link` button copies this full URL (including the active
specimen and theme hash) to the clipboard. The button shows `Link copied`
briefly after success, or `Copy failed` plus a status notice when clipboard
access is blocked.

## Themes and contrast

Theme colours live in `src/styles/tokens.css` for the `darkroom` and `daylight`
themes. Press `T` or use the header theme switch to toggle between them. Key
foreground/background token pairs are checked against WCAG AA contrast ratios
with the LOUPE contrast helper in `tests/themeTokens.test.ts` as part of
`npm test`. `src/lib/contrastMatrix.ts` builds the pairwise contrast matrix used
by the Chromatic harvester badges.

## Scripts

Requirements: Node.js 24 (the unit tests use Node's built-in type stripping and
test runner) and npm.

```bash
npm ci            # install exact dependencies from the lockfile
npm run dev       # start the Vite dev server on http://localhost:3000
npm run build     # typecheck (tsc --noEmit) and build the production bundle
npm run lint      # lint TypeScript and React sources with ESLint
npm test          # run the unit tests with node --test
npm run check     # tsc --noEmit, lint, unit tests and the production build
npm run test:e2e  # run the optional Playwright smoke tests (see below)
npm run preview   # preview the production build
npm run specimens # re-generate the bundled specimen images
```

`npm test` runs 317 unit tests with `node --test` across image size parsing,
compound geometry, optics core maths, upload storage, perceptual dHash hashing
and Hamming similarity bands, modal focus-cycle helpers, batch upload summary
formatting, fingerprint report exports, report JSON, theme token
contrast, metadata, request guards, pinboard bulk exports, pinboard JSON bundle
import validation, pinboard search and lens-type filters, pinboard sort and
reorder helpers, pin notes persistence and search inclusion, standalone HTML
report generation and XSS escaping, RFC-4180 CSV escaping and formula
neutralisation, GitHub-flavored Markdown report escaping and output, report
preview text escaping and empty states, scrub diff summary formatting,
forensics severity summaries, optical lens presets, split-wipe clamping,
pairwise WCAG contrast matrix badges, side-by-side compare selection and
pointer mapping, compare zoom presets and reticle math, colour-blindness
simulation math, single-palette CSS/JSON snippet formatters, ELA anomaly region
formatting and detection, luminance histogram tones, clipping edges and
per-channel RGB histograms, metadata badge formatting, shortcut catalog conflict
and completeness auditing, workspace reset helpers, lab telemetry formatting,
URL hash parsing, ELA quality clamping, lens nudge clamping, Sobel
threshold/preset helpers, HEX/OKLCH swatch copy formatting and upload/drop
validation.

GitHub Actions runs `npm run check` on Node 24 for every push to `main` and
every pull request. That single script runs `tsc --noEmit`, lint, unit tests and
the production build in order.

## Browser smoke tests

`playwright.config.ts` and `e2e/smoke.spec.ts` hold an optional smoke suite that
covers app load, the shortcut sheet (`?`, `F1` and `Escape`), slide cycling with
`[` and `]`, lens mounts with `A`–`D`, clearing lenses with `R`, the `P` pin
shortcut, arrow-key lens nudging, ELA quality / Dither / Sobel preset controls,
optical lens presets, split-wipe (`V`) and theme toggle (`T`), the compare panel
(`S`) and zoom cycling (`Z`), the Chromatic `N` / `P` / `D` / `T`
colour-blindness toggle, per-card CSS and JSON snippet copy, the ELA anomaly
readout, pinboard empty-state guidance and `RESET FILTERS`, inline notes /
search / sorting, pinboard reorder buttons and saved Manual order, report card
forensics severity badges, the `ReportPreviewModal`, HTML and CSV export
downloads, Markdown `COPY MD` / `EXPORT MD` actions, the luminance histogram
readout and `H` channel toggle, the scrubbed-export metadata diff summary, the
dHash fingerprint readout and one-click copy, compare-panel fingerprints and
similarity bands, multi-file batch upload validation and summary, modal focus
trapping and restoration for the shortcut sheet and report preview, the
`Reset workspace` confirmation flow, pinboard lens-type filter chips, the
pinboard Undo banner, URL hash deep-linking, and pinboard persistence across
reload.

Playwright is deliberately not a project dependency, so `npm ci`, build, lint
and unit tests stay lightweight. Install it on demand and run the suite:

```bash
npm install --no-save @playwright/test
npx playwright install chromium
npm run test:e2e
```

The Playwright config starts the Vite dev server on `http://127.0.0.1:4173` for
the run. Smoke artefacts (`test-results/`, `playwright-report/`) are ignored by
Git.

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
blocks are removed from the exported JPEG, and the app reports which categories
(`EXIF`, `GPS`, `IPTC/XMP`, `ORIENTATION`) were stripped.
