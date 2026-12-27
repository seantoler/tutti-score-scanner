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
- **For the phone's graphics chip** the Android app has the same model in another form: `flattener-dewarp-half.tflite`
  (15.8 MB, in `android/app/src/main/assets/models/`), with numbers of half the length, for Google's LiteRT (Apache 2.0;
  `GraphicsChip.kt`). Made from the file here by `tools/flattener-for-graphics-chip.py`, which also compares the two: on
  ten of Sean's photos the answers differ by at most 0.09 pixel of the model's small picture.

`engine/models/` (git-ignored) holds a copy for the command-line tools: `cp app/models/flattener-dewarp.onnx engine/models/`.

# The page-corner model (Dec 22, 2026)

`page-corners.ort` finds the four corners of the page in the camera's small picture, for the camera screen's
outline. The Android app (`PageCorners.kt`) and the iPhone and iPad app (`PageCorners.c`) always use it; the web app only when `?pagemodel` is added to its address
(a trial).

- **What:** DocCornerNet LEAN, the corner model of the scanic project (npm package `scanic-ml` 0.2.0, the file
  `dist/doccornernet_lean.ort`, unchanged, 1.9 MB): https://github.com/marquaye/scanic, architecture from
  https://github.com/mapo80/DocCornerNet-CoordClass.
- **License:** MIT, in `LICENSE-MIT-page-corners.txt` beside this note.
- Runs with the same saved ONNX Runtime Web as the flattening model (`app/vendor/onnxruntime/`), on one core, in its
  own worker (`app/scanner/page-corner-worker.js`); in the Android app with ONNX Runtime for Android (MIT); in the
  iPhone and iPad app with Microsoft's ONNX Runtime from NuGet (MIT; `PageCorners.c`). Nothing leaves the device.
