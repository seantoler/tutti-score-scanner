# ONNX Runtime Web (saved copy)

Runs the page-flattening model in the browser, on the device. Version 1.31.1, MIT license (LICENSE here),
copied unchanged from the npm package `onnxruntime-web` (`dist/`). Served by the app itself: nothing is
fetched from another site. Only the plain WebAssembly build is kept (no WebGPU). It runs on several processor
cores where the browser allows it and on one elsewhere (`app/scanner/cleaning-worker.js`, `app/service-worker.js`).

To update: `npm install` in `engine/`, then copy `ort.wasm.min.mjs`, `ort-wasm-simd-threaded.mjs` and
`ort-wasm-simd-threaded.wasm` from `engine/node_modules/onnxruntime-web/dist/` over the files here.
