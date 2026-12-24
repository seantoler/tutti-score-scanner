# Tutti Score Scanner

Turns phone photos of printed sheet music into flat, clean, printable PDFs, entirely on the device. Part of the Tutti family of apps (see Tutti Studio).

**Status:** being built, step by step (docs/BUILD.md). The engine, the library, the camera and PDF export work; hosting on GitHub Pages is set up in docs/HOSTING.md.

## What's here

| Path | What it is |
| --- | --- |
| `app/` | The web app: `index.html` (the stand-alone frame), `scanner/` (the scanner module), `css/`, `fonts/`, `icons/`, `js/` |
| `engine/` | The scanning engine (`@tutti/score-engine`): plain JavaScript, no dependencies, runs in a browser worker or in Node |
| `engine/tools/scan.mjs` | Command-line scanner: photos in, PDF out |
| `engine/tools/check.mjs` | Regression check on the test pieces (`npm run check`) |
| `engine/test/` | Automated tests on made-up pages (`npm test`); GitHub runs them on every push |
| `.github/workflows/` | The instructions GitHub follows to run those tests |
| `prototypes/` | The two single-page prototypes the engine came from (scanner and phone tunings) |
| `docs/PLAN.md` | The plan: decisions, features, phases |
| `docs/TEST-RESULTS.md` | Blind test results against CZUR and vFlat |
| `docs/DESIGN.md` | The Tutti look and its rules, copied from Tutti Studio |
| `docs/HOSTING.md` | How the app gets onto GitHub Pages |
| `docs/ANDROID.md` | The Android app: setting up the PC and the Pixel, building |
| `docs/IPHONE.md` | The iPhone and iPad app: how GitHub builds it, TestFlight |
| `docs/MODULE.md` | How one scanner runs on its own, inside Tutti Studio, and in Android and iOS apps |
| `tools/` | `sync-design.mjs` (copies Tutti Studio's design system), `serve.mjs` (shows the app on this computer) |
| `test-photos/` | Where your local test photos go (ignored by git) |

## Try the app

```
npm run serve        # then open http://localhost:8080/app/
npm run check-design # does the copied Tutti look still match tutti-studio? (needs ../tutti-studio)
```

## Try the engine

```
cd engine
npm install
npm run scan -- --profile phone --out "My piece.pdf" photo1.jpg photo2.jpg
npm run scan -- --profile scanner --out "My piece.pdf" spread1.png spread2.png
npm run check      # needs photos in test-photos/, see test-photos/README.md
npm test           # automated tests on made-up pages; no photos needed (about 30 s)
```

There are two kinds of checks. `npm test` uses fake pages drawn by `engine/test/fake-music.mjs`, so it can run anywhere, including on GitHub after every push (a green check or red X on each pull request). `npm run check` uses the real, copyrighted test photos, so it only runs on your computer; it stays the main check of scan quality.

Options: `--bw` (black and white, 600 dpi), `--page 8.5x11`, `--skip 0` (leave out page 0), `--time`.

## How the engine works

1. **Phone tuning:** works out which way up the photo is and where the page is, on a small copy. Staff lines must run across. Only ink mostly surrounded by paper counts, so a binder, table or shadow beside the page can't pass for music. Each staff is followed from the middle to its true start and end, and votes on which end has the clef (it sticks out above and below the staff, a closing barline doesn't); the majority of clear votes decides. The page is the band of staves, from those true ends, ignoring a facing page.
2. Erases the dark background and anything colored (fingers, clips, finger cots).
3. Finds every staff: five evenly spaced lines (one may be shifted by up to half a gap, as beams or a curling page do), looking a second time with a looser threshold for faint staves.
4. Flattens the page so each staff is straight and level, anchored on the top and bottom paper edges.
5. Sets the scale from the staff width so every page in a piece lines up.
6. Evens out the lighting and sets black and white from how dark this page's staff lines really are (phone), or with a fixed curve (scanner).
7. Removes specks, page edges and gutter shadows.

It never invents notes: every step either measures something on the page or leaves it alone.

## Optional: a flattening model first

For phone photos, a general page-flattening model can unroll the page before the engine's staff lines do the fine work. Titles come out straight and binder smudges disappear. It is optional, runs on the device, and is described in [docs/MODEL-FLATTENING.md](docs/MODEL-FLATTENING.md), with measurements against vFlat.

## License

MIT (see `LICENSE`): Tutti Score Scanner's own code may be reused. Three things inside it keep their own licenses: the flattening model in `app/models/` (Apache-2.0), ONNX Runtime in `app/vendor/onnxruntime/` (MIT), and the fonts in `app/fonts/` (SIL Open Font License). Tutti Studio's design files in `app/css/tutti-design.css` are copied from that project.
