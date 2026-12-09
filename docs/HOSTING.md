# Hosting the app on GitHub Pages

GitHub Pages serves this repo's files as a website, free for a public repo. The app then has a
real https address, which is what lets a phone install it and lets the in-app camera work
without the Chrome flag used for testing over Wi-Fi.

Address once it is on: `https://seantoler.github.io/tutti-score-scanner/` (it sends you on to `app/`).

## What is already in place (Dec 7, 2026)

- The app uses only addresses relative to itself, so it runs under `/tutti-score-scanner/app/` unchanged.
- `index.html` at the top sends visitors to `app/`; `.nojekyll` tells Pages to serve every file as it is.
- The flattening model (`app/models/flattener-dewarp.onnx`, 31 MB, Apache-2.0) is in git, with its license.
- The history was checked before going public: no scans, photos or PDFs (only the app's own icons),
  no keys or passwords, and the authors are GitHub's no-reply addresses. One earlier version of
  docs/BUILD.md names a home network address of the 192.168 kind, which means nothing outside that network.

## Done (Dec 9, 2026)

Merged, made public, Pages turned on, and the MIT license added: the app is live at the address above.

## The steps that were Sean's (GitHub's settings, in this order)

1. **Merge** the pull request from `design-system-and-module` into `main`.
2. **Decide the license** for the code. With no LICENSE file a public repo is "all rights reserved":
   people can read it but may not reuse it. Add one (MIT is the usual simple choice) or leave it so.
3. **Make the repo public:** Settings → General → Danger Zone → Change repository visibility → Public.
4. **Turn Pages on:** Settings → Pages → Source "Deploy from a branch" → Branch `main`, folder `/ (root)` → Save.
5. Wait a minute or two, then open the address above on the phone. Chrome's menu → "Add to Home screen" installs it.

## After that

- Every merge into `main` updates the site within a couple of minutes. The app picks the new
  version up the next time it is opened online.
- The app's library lives in the browser at that address: pieces made while testing at
  `http://192.168…` or `localhost` do not come along.
- The Chrome flag for testing over Wi-Fi is no longer needed for the hosted app.
