# The page-flattening model

`flattener-dewarp.onnx` is the model that unrolls a phone photo of a curved page before the engine
does the fine work (docs/MODEL-FLATTENING.md). The app serves it itself: it is never fetched from
another site, and photos never leave the device.

- **What:** Flattener "dewarp", version 1.1.0, by DevWorld: https://huggingface.co/DevWorld/flattener
  (the file `dewarp.onnx`, unchanged, 31 MB).
- **License:** Apache License 2.0, in `LICENSE-Apache-2.0.txt` beside this note.
- **In git since Dec 7, 2026**, so the app hosted on GitHub Pages has it. Without the file the app
  still works, with the engine alone.
- The Android app runs it on the phone itself with ONNX Runtime for Android (`FlattenerPlugin.kt`), the web app in the
  cleaning worker.

`engine/models/` (git-ignored) holds a copy for the command-line tools: `cp app/models/flattener-dewarp.onnx engine/models/`.

# The page-corner model (Dec 22, 2026)

`page-corners.ort` finds the four corners of the page in the camera's small picture, for the camera screen's
outline. Since Jan 2, 2027 the Android app (`PageCorners.kt`) and the iPhone and iPad app (`PageCorners.c`) use it only for both pages of
an open book at once; for one page they use the page finder, below. The web app uses it only when `?pagemodel` is added to its address
(a trial).

- **What:** DocCornerNet LEAN, the corner model of the scanic project (npm package `scanic-ml` 0.2.0, the file
  `dist/doccornernet_lean.ort`, unchanged, 1.9 MB): https://github.com/marquaye/scanic, architecture from
  https://github.com/mapo80/DocCornerNet-CoordClass.
- **License:** MIT, in `LICENSE-MIT-page-corners.txt` beside this note.
- Runs with the same saved ONNX Runtime Web as the flattening model (`app/vendor/onnxruntime/`), on one core, in its
  own worker (`app/scanner/page-corner-worker.js`); in the Android app with ONNX Runtime for Android (MIT); in the
  iPhone and iPad app with Microsoft's ONNX Runtime from NuGet (MIT; `PageCorners.c`). Nothing leaves the device.

# The page finder (Jan 2, 2027)

`page-finder.onnx` is our own small model (4.1 MB). It says for each of 112 x 112 places of the camera's small picture whether it
belongs to the page, up to the fold of an open book; `MarkedPage` (in C and in Java) makes the outline of that. The Android app
(`PageFinder.kt`) and the iPhone and iPad app (`PageCorners.c`) use it for the outline of one page. It has no part in cleaning a page.

- **In:** `picture`, 1 x 224 x 224 x 3, as `FrameReader` makes it. **Out:** `page`, 1 x 112 x 112, above 0 where the page is.
- **How it is built:** MobileNetV3 small with a light part on top that leads back up to 112 x 112; one million numbers.
- **How it learned:** from 582 of Sean Toler's own photos and film frames. The flattening model above marked the page in each, every
  mark was looked at, and the bad ones were thrown out. 44,000 pictures were made of these: on other tables (185 CC0 textures
  from Poly Haven), in other light, nearer and farther, aslant, cut off, beside a facing page, with fingers and pens on them, and some with no page. The
  photos are not in this repository and can't be got back from the model. How well it does: docs/TEST-RESULTS.md, "our own page model".
- **Started from** the weights `mobilenetv3_small_100.lamb_in1k` of the timm library (https://huggingface.co/timm), learned from
  ImageNet, Apache License 2.0 (`LICENSE-Apache-2.0.txt`).
- **License:** MIT, as the rest of the app; the weights it started from, Apache 2.0.
