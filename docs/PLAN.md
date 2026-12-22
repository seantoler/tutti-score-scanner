# Plan

The living version of this plan is the doc "Tutti Score Scanner: Plan": https://claude.ai/artifact/UB6mW8kmQiTRoxBhJUDRfu
This file is a copy for Claude Code; if they differ, the doc wins.

**Dec 22, 2026:** the next stage, the native Android app, has its own plan: docs/NATIVE-PLAN.md (doc: https://claude.ai/artifact/8fuCF4MozbrWHkTZgHuBUw).

## Decisions (Nov 28, 2026)

| Topic | Decision |
| --- | --- |
| Name | Tutti Score Scanner |
| Devices | Android phone and tablet, iPhone and iPad, Windows computer |
| Relation to Tutti Studio | Standalone app now; later a module in Tutti Studio's tools menu |
| Library on a phone or tablet | Kept on the device; pieces leave through the Share menu |
| Library on a computer (website) | Each PDF save asks where to put the file |
| Library in Tutti Studio (later) | Sheet music library on the Tutti server or cloud, with its own storage limit apart from the 40 GB lesson cache |
| Processing | On the device, no uploads; phone tuning by default, scanner tuning available |
| Look | Tutti Studio's design system from Doop |

## Version 1 features

| Area | Version 1 | Later |
| --- | --- | --- |
| Library | Pieces with first-page thumbnails; search; sort by title, book or date added; filter by book and instrument; New piece | Student folders; sync through Tutti Studio |
| Add a piece | Title, composer, book, page numbers; shoot pages one after another; add photos from the gallery | Split a whole book into pieces |
| Capture | Hand-off to the phone's camera; single pages or spreads detected; retake a page | In-app camera with page outline and auto-capture |
| Viewer | Swipe, pinch to zoom, flip between the photo and the cleaned page | Side-by-side compare |
| Editor | Reorder, rotate, delete, retake; touch-up eraser; page size and staff width; edit details | Manual corner and edge correction |
| Export | PDF greyscale or black and white 600 dpi; Share menu; Save dialog on computers; named from the title | Send to a student's lesson in Tutti Studio |

## Phases

1. Setup: repo, Doop page, plan (done).
2. Design in Doop: phone screens (library, new piece and capture, processing, viewer, editor, export), light and dark, plus one tablet or computer layout. Sean reviews in Doop.
3. Engine package: one engine, both tunings, automated check, speed on the Pixel 6. **Reopened Dec 16, 2026:** the phone path is being rebuilt so barlines come out straight; the plan, pass numbers and milestones are in `docs/ENGINE-PLAN.md`.
4. App shell and library: installable, offline, storage, library and New piece.
5. Capture and processing: camera hand-off, gallery import, worker with progress.
6. Viewer and editor.
7. Export.
8. Device testing (Pixel 6, iPad or iPhone, Android tablet, Windows) and release on GitHub Pages.
9. Later: in-app camera; Tutti Studio module and server library.

## Open questions

- Phone speed: if a page takes much longer than about 15 s on the Pixel 6, move the heaviest steps to WebAssembly.
- In-app camera: is a live camera's about 8 MP sharp enough?
- iPad testing: Sean owns an iPad. Still to confirm: is forScore the main reader there?
- Coloured markings get erased with fingers and clips: keep the setting visible in the editor.
- Pages with no staff lines (titles, text, handwriting) need a fallback: crop and straighten only.
