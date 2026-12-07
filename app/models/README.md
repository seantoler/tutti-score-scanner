# The page-flattening model

`flattener-dewarp.onnx` is the model that unrolls a phone photo of a curved page before the engine
does the fine work (docs/MODEL-FLATTENING.md). The app serves it itself: it is never fetched from
another site, and photos never leave the device.

- **What:** Flattener "dewarp", version 1.1.0, by DevWorld: https://huggingface.co/DevWorld/flattener
  (the file `dewarp.onnx`, unchanged, 31 MB).
- **License:** Apache License 2.0, in `LICENSE-Apache-2.0.txt` beside this note.
- **In git since Dec 7, 2026**, so the app hosted on GitHub Pages has it. Without the file the app
  still works, with the engine alone.

`engine/models/` (git-ignored) holds a copy for the command-line tools: `cp app/models/flattener-dewarp.onnx engine/models/`.
