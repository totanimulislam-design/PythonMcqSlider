# Vector-first PDF export — validation report

## Implementation

- `PdfCanvas` keeps slide geometry, gradients, and supported text as PDF vector objects. Raster tiles are limited to bitmap effects and color-emoji/unsupported-glyph fallback.
- The ten themes use the same `paint` path as the preview. Aurora and OLED soft effects retain the preview's small effect tiles; experimental vector-effect branches were removed.
- Bangla, Arabic, and math fallback faces are loaded explicitly. HarfBuzz shapes each run with its resolved bidi direction. Brackets are **not** pre-mirrored in JavaScript because HarfBuzz performs RTL mirroring itself.
- Type3 text runs are positioned in visual order for Canvas parity, then emitted in logical source order for PDF extraction. Each run has Unicode `ToUnicode` metadata and `ActualText`; bitmap-only fallback has an invisible selectable text run.
- Canvas `start`/`end` alignment now follows the active direction, including forced RTL. Slide painting replaces only the default RTL `start` alignment with left alignment for its left-aligned layout, so forced RTL does not push the title off the slide while explicit caller alignment is preserved. The default application export remains the selectable Type3 path.

## Tests A–E

| Test | Result | Evidence |
| --- | --- | --- |
| **A. Build and ten-theme vector export** | **PASS** | `npx tsc --noEmit`, `git diff --check`, and `npm run build` passed. Ten PDFs were exported and rendered at 1440×810. |
| **B. Multilingual extraction** | **PASS** | PyMuPDF and pypdf both retained Bangla, Arabic, math/Greek symbols, code symbols, and emoji in all ten exports and in the production UI download. |
| **C. Edge cases and selectable text** | **PASS** | Arabic-only/mixed-bracket text, forced RTL with the slide's explicit left alignment, combining marks, zero-width joiners, private-use unsupported glyphs, and emoji were checked. PDFs contain Type3 fonts, `ToUnicode`, and `ActualText`. |
| **D. Actual UI download, pages, and reveal** | **PASS** | The rebuilt app downloaded `Python Quiz.pdf` with no browser page errors and no download failure. Two-page plain and reveal-all exports both contained the expected text; rendering changed on both pages when answers were revealed. |
| **E. Outline regression and final checks** | **PASS** | The alternate outline renderer was exported for all ten themes and compared with the same references. The shipped UI acceptance test uses the default selectable export, not a probe-only substitute. |

### Visual comparison

MAE is mean absolute RGB channel error against the native Canvas reference. `>20` is the number of pixels with at least one channel differing by more than 20. These are regression diagnostics, not a claim of pixel-identical rasterization; blur tiles, emoji, and PDF antialiasing still introduce small differences.

| Theme | Type3 MAE / pixels >20 | Outline MAE / pixels >20 |
| --- | ---: | ---: |
| Cosmic Violet | 2.3361 / 13012 | 2.3376 / 13026 |
| Aurora Glass | 2.1499 / 20189 | 2.1518 / 20201 |
| Midnight Bento | 1.0164 / 12373 | 1.0161 / 12347 |
| Cyberpunk Neon | 1.9313 / 15022 | 1.9332 / 15016 |
| Inferno Neon | 1.8375 / 15000 | 1.8394 / 15000 |
| Graphite Soft | 1.1915 / 10822 | 1.1933 / 10825 |
| Northern Lights | 1.8072 / 11592 | 1.8092 / 11588 |
| Magenta Corona | 1.9239 / 11384 | 1.9257 / 11386 |
| OLED Aurora | 1.8424 / 11522 | 1.8442 / 11529 |
| OLED Violet | 1.8095 / 11623 | 1.8113 / 11640 |

### UI artifacts

- `.cache/ui-download.pdf`: production single-page download, 104243 bytes.
- `.cache/ui-edge-download.pdf`: production multilingual/edge-case download, 75525 bytes.
- `.cache/ui-multipage-plain.pdf` and `.cache/ui-multipage-revealed.pdf`: two pages each; reveal changed 22319 and 22960 pixels on pages 1 and 2 respectively.
- `.cache/final-validation.txt`: assertion results and the comparison table.

## Notes

PyMuPDF and pypdf can insert different spaces or line breaks at bidi run boundaries. The validation checks the required Unicode content and logical Arabic bracket order rather than requiring identical whitespace from both extractors. Generated validation artifacts live under `.cache/`, which is ignored so they are not mixed into the application source.
