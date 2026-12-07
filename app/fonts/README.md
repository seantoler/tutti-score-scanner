# Web fonts

The fonts Tutti's pages use (step 1.21, `static/css/site.css`, the
`@font-face` rules near its top). They are saved here, unmodified, and
served by Tutti itself: a page never downloads a font from another site.
(The PDFs have their own fonts in `exports/fonts/`.)

| File | Font | Source | License |
| --- | --- | --- | --- |
| `Besley-SemiBold.woff2`, `Besley-SemiBoldItalic.woff2` | Besley, weight 600: page titles and the notes' section headings | github.com/indestructible-type/Besley, commit `99d5b97fcb863c4a667571ac8f86f745c345d3ab`, `fonts/webfonts/` | SIL Open Font License 1.1 (`Besley-OFL.txt`): "Copyright 2022 The Besley Project Authors (https://github.com/indestructibletype/Besley)" |
| `LibreFranklin-wght.woff2`, `LibreFranklin-Italic-wght.woff2` | Libre Franklin, upright and italic, every weight in one file each (Tutti uses 400, 500 and 600): everything else | github.com/impallari/Libre-Franklin, commit `5e76d2f48045806a2d6827622df023aec97cd59e`, `fonts/webfonts/` (there named `LibreFranklin[wght].woff2` and `LibreFranklin-Italic[wght].woff2`) | SIL Open Font License 1.1 (`LibreFranklin-OFL.txt`): "Copyright (c) 2015, Impallari Type (www.impallari.com)" |

Neither license names a Reserved Font Name. The two Libre Franklin files
were renamed only (no square brackets in a file name); their contents are
the project's own.

SHA-256 checksums, to check a file is the one saved:

```
23e2485cee88e00c310a2d828f31d497b145b0642e52769ec1d4f56cbd7752b8  Besley-SemiBold.woff2
8d18d02a9b34f392e4cfa0c54e7d4653f682ff1e097a377d53bd533451bd1b2e  Besley-SemiBoldItalic.woff2
ef31f6bdc8e924f8bd2141180f81241863ae7fe0f5d2d5f89c0dec9de37f92cc  LibreFranklin-Italic-wght.woff2
b0fe4d0a38fd628fad5abcb10872ef857d955fd6105bd686c45f1e91de46c3e8  LibreFranklin-wght.woff2
```
