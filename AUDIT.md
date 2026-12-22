# Code audit, December 22, 2026

A read-only look at the code before the native Android app is started: what is sound, what should be fixed, and in what order. Nothing was changed. Each fix comes later in its own pull request, with a test where the finding can be shown by one.

**Starting point:** branch `pre-cleanup-2026-12` (main at pull request #62, b7097b4).

**How it was done:**
- The four code checkers (docs/CODE-CHECKS.md) were run, and each finding they raised was looked at by hand.
- The parts that keep or lose people's work were read in full:
  - the cleaning queue (`cleaner.js`) and the cleaning worker;
  - storage and sharing (`standalone-host.js`);
  - the camera screen's photo saving;
  - the offline helper (`service-worker.js`);
  - the Android app's settings.
- The engine was measured (function lengths, line lengths, shared state) and read where a checker or a measure pointed. It was not read line by line: its behavior is pinned by `npm run check` (10 sets, byte for byte), `check:model` and 151 tests.
- A second opinion is worth having: Claude Code's `/code-review --include-pre-existing --include-nits engine/src` run on your computer reads it line by line with fresh eyes.

**Severity:**
- **High:** can lose someone's work or break a promise the app makes.
- **Medium:** wrong in some cases, or hides problems.
- **Low:** tidiness and things that make later work harder.

## Status

| Done | Findings | Pull request |
|---|---|---|
| Dec 22 | A2 (the test check that could never fail) | #70 |
| Dec 22 | A1 (pages lost when two parts saved at once), A14 (delete page written twice) | #71 |
| Dec 22 | A3 (model retried after a failed load), A16 (outdated comment) | #72 |
| Dec 22 | A10, A11, A12, A13 (the checkers at zero; they now block) | "Checkers at zero" |

Still open: A4, A5 (backups: kept on, see the native plan), A6, A7, A8, A9, A15, A17, A18.

## Overall

The code is in better shape than most one-person projects:
- 151 automated tests, and checks that pin the engine's output byte for byte.
- Continuous testing on GitHub, and dated notes explaining why things are the way they are.
- Careful habits in the app: picture links are released, work is saved before it counts as done, and there is no risky page-building from text.

The weak spots are of two kinds:
- **The app:** a few places where two parts of it change the same piece at once.
- **The engine:** very long, dense functions that only their author (Claude, over many sessions) can follow. That matters now, because the native app must carry the engine across unchanged.

## Findings

| ID | Severity | Where | Problem | Why it matters, in plain words | How sure | Fix | Risk of the fix | Test |
|---|---|---|---|---|---|---|---|---|
| A1 | High | `screens/camera.js:231-235`, `cleaner.js:335` then `:397`, also `piece.js`, `edit-details.js` | Each part of the app reads a piece, changes its copy, and saves the whole piece back. The camera (adding a page) and the cleaner (filling in a cleaned page) do this separately. | If a photo is kept at the moment the cleaner saves another page, one save can overwrite the other: the new page vanishes from the piece (its photo stays in storage, unseen), or a cleaned page goes back to "waiting". Rare, but likelier with Auto taking photos quickly while pages finish. | Likely: the window is real in the code; not yet seen happen. First step is a test that makes it happen. | One "change this piece" step in storage that reads and writes in a single database transaction (`library.update(id, change)`), used by every screen and the cleaner. | Low: the screens' changes stay the same; only how they are saved changes. | New queue test: a photo added while a page finishes; both must be there. |
| A2 | Medium | `engine/test/cleaner-queue.test.mjs:59` and `:66`, `:120` | The stand-in host names `files` twice (ESLint: duplicate key). Line 120 checks `host.files.get(...) !== null` without waiting for the answer, so it compares a promise, which is never null. | That check always passes, whatever happens: it tests nothing. The tests are the safety net, so a hole in them is worth closing first. | Certain. | Give the in-memory store its own name; wait for each answer in the check. | None: test only. | The test itself, made to fail once on purpose to see it bite. |
| A3 | Medium | `app/scanner/cleaning-worker.js:99-119` | If the flattening model can't be loaded once (a dropped connection on first use, or low memory), the worker remembers "no model" until it is closed. Every page after that is cleaned the old way, without the model, and the page doesn't record it. | Pages come out noticeably worse with no sign why. They are never cleaned again when the model is back. | Certain from the code. Not reported by you. | Try loading again on the next photo. Mark such a page ("cleaned without the model") so it can be offered a re-clean. | Low. | Worker test with a model that fails once, then loads. |
| A4 | Medium | `app/js/standalone-host.js:24-38` | The database connection is opened once and kept. It does not handle "blocked" (another tab holds an older version) or a connection the browser closed. | After a future storage update with the app open in two tabs, the app would hang on its loading screen. On iPad Safari, a closed connection makes every later save fail until a reload. | Certain from the code. Matters for the web app; the native app gets its own storage (plan). | Handle `onblocked` and `onversionchange`, and reopen a closed connection. | Low. | Can't be tested without a browser; checked by hand on the iPad. |
| A5 | Medium | `android/app/src/main/AndroidManifest.xml:6` | `android:allowBackup="true"`. | Android's automatic backup copies the app's data, including every photo and page, to your Google account. That is your own backup, but it sits oddly with "photos and pages never leave the device", and the scans are copyrighted music. | Certain. | **Your call.** Turn it off, or keep it and say so in the app's privacy notes. The native plan suggests off, with Share to cloud storage as the way to keep copies. | None. | None needed. |
| A6 | Medium | `app/index.html` | There is no Content Security Policy: no rule in the page itself that stops it from reaching other sites. | "No uploads, no outside calls" is kept by care today, not enforced. A policy makes the browser refuse any outside connection, even one added by mistake later. | Certain. | A `Content-Security-Policy` line allowing only the app's own files (plus `wasm-unsafe-eval`, which the model's runtime needs). | Medium: a too-strict rule can block the model or the fonts, so it is tried on the Pixel and the iPad before merging. | Load the app; clean one photo; export one PDF. |
| A7 | Low | `engine/src/score-engine.js:23-25`, `:1005`, `:1045-1047` | Three settings (`INK_T`, `PROFILE`, `LINE_FIND_T`) are shared by the whole engine file and changed at the start of each call. `detectLayout` quietly sets one of them back to the phone value. | Fine today, because each worker cleans one photo at a time. It is a trap for later, when Tutti Studio or a second lane calls the engine differently. A scanner-profile call made after `detectLayout`, without `processImage`, would use the wrong setting. | Certain about the shared state. No wrong output today: `npm run check` is byte-identical. | Pass the settings along with each call instead of sharing them. | Medium: touches the engine, so `npm run check` and `check:model` must stay byte-identical. | The existing checks. |
| A8 | Low | `engine/src/score-engine.js:407-848` (`flattenPage`, 441 lines), and 51 lines over 160 characters in that file; similar in `find-lines.js`, `solve-page.js`, `color-layer.js`, `sheet-model.js` | Very long functions, short names (`S`, `hl`, `sp0`), several steps per line. | Hard to read and hard to change safely. The engine has to travel unchanged into the native app and Tutti Studio, so it should be followable by someone other than the one who wrote it. | Certain. | Split `flattenPage` into named steps (one function per stage the log already names) without changing any number. Same for the next longest. Small pull requests, each byte-identical on all checks. | Medium if rushed; low if done stage by stage with `npm run check` after each. | The existing checks: they are exactly what makes this safe. |
| A9 | Low | `engine/src/score-engine.js:1064` | `processImage` turns any error, including a plain programming mistake, into "this page couldn't be cleaned: …". | A bug looks like a hard photo, so it may not be noticed. | Certain. | Keep the message for the user, but log the full error and mark it as unexpected, so `?timing` and the tests show it. | Low. | A test that makes the engine fail on purpose. |
| A10 | Low | `engine/src/sheet-edges.js:197-222` | The type checker found a comparison that can never be true: `kind` is always `'edge'` there, so the `'fold'` branch never runs. It is left over from before folds got their own search (`creaseFold`). | No wrong output; dead code that misleads a reader. | Certain. | Remove the dead branch. | None: byte-identical. | Existing checks. |
| A11 | Low | `engine/src/*.js` (20 places) | The type checker reports "expected 0 words, got 1" wherever a `log` helper is passed. Its default, `() => {}`, makes the checker think it takes nothing. | Noise that would hide real type findings. | Certain. | Write the default as `(_message) => {}`, or add one short type note. | None. | `npm run typecheck` reaches 0. |
| A12 | Low | various (ESLint warnings) | Leftover values: `columnMapAt` and `sp0` (engine), `title` (edit-details), `chosenCount` (library), `b` (pixel-passes), `DPI` and `grayOf` (tests), `LONGEST_GAP` (level tool); one needless `\-` in a pattern (pieces.js:162). | Tidiness. | Certain. | Remove them, keeping the engine byte-identical. | None. | `npm run lint` reaches 0. |
| A13 | Low | Knip | Exported but unused: `valuesOf`, `SHORT_NAME` (pieces.js), `edgeAt` (sheet-edges.js), `polynomial` (word-lines.js). `onnxruntime-web` is listed in `engine/package.json` but only the app's own copy (`app/vendor/`) is used. | Tidiness; a stale package also gets update pull requests for nothing. | Certain. | Remove the unused exports. Keep the package only if it is how `app/vendor/onnxruntime` is refreshed; then write that down. | None. | `npm run unused` clean. |
| A14 | Low | `screens/piece.js:370-380` and `screens/viewer.js:442-452` | The same 11 lines (asking "Delete this page?" and deleting) are in two screens. | A fix to one can miss the other. | Certain. | One shared function. | Low. | Existing tests. |
| A15 | Low | `screens/viewer.js:226-236` | Each time a page is shown, its large copy is drawn again and kept until the viewer closes, even if it was drawn before. | Flicking back and forth through a long piece holds more memory than needed. On an older phone that could close the app. | Certain from the code; not seen. | Keep one large copy per page, as the small ones are. | Low. | By hand. |
| A16 | Low | `cleaning-worker.js:227-228` | A comment still says fingers are told "by the color of skin". That rule was replaced in #59 by "reaches past the paper's edge". | Misleading, on a point you cared about. | Certain. | Fix the comment. | None. | None. |
| A17 | Low | `standalone-host.js` (sharing in the Android app) | A PDF is turned into one long text string to cross into Android. | Uses about three times the file's size in memory. A 100-page book could fail to share on an older phone. | Certain from the code. | Native app: write the file directly (plan). Not worth fixing in the stop-gap Capacitor app. | None. | None. |
| A18 | Low | npm audit | 5 "high" warnings, one cause: the Android build tool's reader for Apple settings files. | Runs only on the build computer, on our own files: it doesn't reach the app or the phone. | Certain. | Goes away with a Capacitor update. The native app (plan) drops that tool. | None. | None. |

## What is sound and should stay

- **The engine's checks.** `npm run check` byte for byte, `check:model` and the ruler are what make any engine change safe. The cleanup leans on them.
- **The cleaning queue's design.** A page counts as cleaned only once its clean copy is saved. Retakes keep the old page until the new one is ready. A broken worker puts its photo back in the queue.
- **One module, three hosts.** The screens reach storage, sharing and the camera only through the host. That is what lets a native host (Android, then iOS) and Tutti Studio take over without the screens changing.
- **No outside calls.** Confirmed: the only `fetch` calls are for the app's own files (the two models, and the Android app's own photos).

## Suggested order of fixes (one pull request each)

1. A2: close the hole in the queue test first, so the safety net is whole.
2. A1: one-step piece updates, with the test that shows the problem first.
3. A3: retry the model, and mark pages cleaned without it.
4. A10–A14: tidiness, so the checkers reach zero and start blocking. The engine stays byte-identical.
5. A6: the Content Security Policy, tried on the Pixel and the iPad.
6. A7, A9, then A8 stage by stage: the engine made followable, byte-identical at every step.
7. A4, A15, A16: as they come up.
8. A5: your decision; done with the native app.
9. A17, A18: done by the native app itself.
