# Native app plan

The living version of this plan is the doc "Tutti Score Scanner: Native App Plan": https://claude.ai/artifact/8fuCF4MozbrWHkTZgHuBUw
This file is a copy for Claude Code; if they differ, the doc wins. Written Dec 22, 2026.

## Summary

The app becomes a native Android app whose camera matches vFlat, while the cleaning engine that makes it worth using stays exactly as it is.

- **What it already does well:** cleaning. Its pages are straighter than vFlat's, printed color is kept, and fingers are erased.
- **Where it falls behind:** the camera. On the Pixel 6 the outline updates about twice a second and takes several seconds to settle; vFlat follows the page at the screen's refresh rate.
- **Why:** the browser can't hand camera frames to a web page fast enough. The model itself is not the problem.

So the plan keeps the screens and the engine, and replaces what the browser does badly:
- a native camera screen (Kotlin, CameraX), with the page-finding model on the phone's AI chip and the outline drawn natively;
- the flattening model run natively;
- files saved and shared natively;
- builds made on GitHub, so test versions install on the Pixel without Android Studio on the PC.

First the code is cleaned up from the audit (AUDIT.md), one pull request at a time. iPhone and iPad come after Android. Automatic upload to Tutti Studio comes once the app works well.

## Decisions so far (carried over unchanged)

| Topic | Decision | When |
| --- | --- | --- |
| What it is | A scanner: photos in, clean PDFs out. It doesn't play music or read notes. | Nov 28 |
| Where photos go | Nowhere: everything happens on the device. No uploads, no analytics, no outside calls. | Nov 28 |
| Target photos | Phone photos in ordinary light, not a flatbed scanner | Dec 2026 |
| What counts as good | Every staff line, line of words and barline level, straight and on a grid. Judged at full size, against the publisher's PDF where there is one. | Dec 15–20 |
| Engine design | docs/ENGINE-PLAN.md. No repair passes; measured before and after; no threshold nudging. | Dec 16 |
| Pages beyond plain music | Method and children's books: words, small duet staves, pictures, pages with no staves | Dec 18 |
| Color | Printed color kept automatically. Fingers and clips erased by where they reach, never by skin color. | Dec 19–21 |
| Look | Tutti Studio's design from Doop (docs/DESIGN.md) | Nov 28 |
| Structure | One scanner module, three hosts (docs/MODULE.md) | Dec 2026 |
| PDF names | "Title (Key) - Work - Book", or the artist when there is no work or book | Dec 14 |
| Native camera | The app's own camera at full resolution, not ML Kit's scanner | Dec 14 |
| Direction | Native app first, Android before Apple. Share to cloud storage now; feed Tutti Studio later. No separate import website. | Dec 22 |
| Tutti Studio | Later: automatic upload after a login, no send button | Dec 22 |

## The code today

The audit (AUDIT.md) found 1 high, 5 medium and 12 low findings. The code checkers (docs/CODE-CHECKS.md) report on every push. The starting point is kept as the branch `pre-cleanup-2026-12`.

Nothing is rewritten from scratch.

| Part | Size | Native app |
| --- | --- | --- |
| Engine (`engine/src`) | 5,140 lines | Kept unchanged, run in the web layer. Made readable stage by stage, byte-identical. |
| Screens (`app/scanner`) | 4,739 lines | Kept |
| Browser camera screen | 532 lines | Replaced by a native camera screen |
| Stand-alone host | 875 lines | Kept for the website; the app gets a native host |
| Android shell (Capacitor) | 326 lines | Kept, and grows the native parts |

Fixes come before native work, one pull request each:
1. A2: the queue test's check that can never fail.
2. A1: one-step piece updates.
3. A3: retry the model, and mark pages cleaned without it.
4. Tidiness, until the checkers reach zero and start blocking.
5. A6: the Content Security Policy.
6. The engine made readable (A7, A9, A8).

## How the native Android app is built

One app, two layers.

- **The native layer** (Kotlin) does what has to be fast: the camera, the live outline, running the models, saving and sharing files.
- **The web layer** keeps the screens and the engine.

It is the same Capacitor app as today, with its native parts made bigger.

Writing the engine natively was rejected:
- It would take months.
- It would lose the byte-for-byte checks.
- It would have to be written again in Swift for the iPad.

- **Camera screen:** CameraX preview at full frame rate; full-resolution photos saved as files and handed to the web layer's cleaning queue.
- **Page finder:** a second stream of small frames (CameraX image analysis) goes straight to the page-finding model, on the graphics or AI chip (LiteRT or ONNX Runtime, whichever measures faster on the Pixel 6). Today's corner model takes 64 ms in the browser.
- **Outline:** drawn natively on every screen refresh. Between the model's answers it is carried along with the phone's motion (gyroscope), so it stays locked to the page.
- **Level guide:** two crosshairs from the phone's tilt sensors, as in Google Camera.
- **Auto:** fires when the page is whole, the phone is still (gyroscope) and the frame is sharp.
- **Cleaning:** the engine is unchanged. Its flattening model (31.6 MB) runs natively; the engine already takes the model as a plug-in step (`infer`). Today a page takes about 16 s on the Pixel 6.
- **Files:** photos, pages and PDFs kept as files in the app's private storage. PDFs are shared straight from the file through Android's Share menu.
- **The web app on GitHub Pages:** keeps working from the same code, with no new web-only features.

## Phases

Each phase ends only when its pass mark is measured and Sean has looked. A missed pass mark stops the phase, and the failing pages or frames are shown. The pass marks are proposals.

| Phase | What is built | Pass mark |
| --- | --- | --- |
| 0. Clean up the code | Audit fixes, one PR each | Checkers at zero; A1–A3 fixed; engine byte-identical |
| 1. Builds on GitHub (**done** Dec 22, 2026) | Signed app from every PR | Sean installs a GitHub-built app on the Pixel with no PC |
| 2. Native camera (**done** Dec 22, 2026: ready again after 0.10 s on the Pixel 6, 3072 × 4080) | CameraX, level guide, tap to focus | Full-resolution photos; ready for the next photo within 0.5 s |
| 3. Live outline (**being tried**, Dec 23, 2026: 89 in 100 frames within 1%, the mark is 95; the rest is for Sean to judge on the Pixel 6) | The page-corner model on the phone's processor, the page's edges followed from there, curl included; drawn natively | Follows the page at screen rate; settles within 0.3 s; within 1% of the hand-marked edge on 95 in 100 frames |
| 4. Auto capture | Still, sharp, whole page | Fires hand-held on 9 in 10 tries; no blurred photos kept |
| 5. Native files | Files and sharing, library moved from the old app | Library moved intact; a 100-page book shares on the Pixel |
| 6. Faster cleaning (**being tried**, Dec 23, 2026; begun ahead of phases 4 and 5 at Sean's asking) | Flattening model run natively; the engine's heaviest work compiled | Under 8 s a page on the Pixel 6; same pages (`check:model` numbers) |
| 7. Ready for others | Google Play closed test | 12 testers for 14 days; then iPhone and iPad, then Tutti Studio |

**The order since Dec 24, 2026** (Sean: most of his music-teacher friends use iPhones, and twelve Android testers are hard to find): iPhone and iPad come before phases 4 to 7.
1. The app running on iPhone and iPad, through TestFlight (**done** Dec 24; docs/IPHONE.md).
2. The iPhone and iPad camera with the live outline (**done** Dec 25, on Sean's iPad).
3. Phase 4, auto capture, on both (**done** Dec 25; its pass mark, 9 in 10 tries in the hand: 21 of 21 on Dec 25, but only with a finger on the fold of right-hand pages; changed that evening, and then 22 of 22 right-hand pages with no hand on the book, none blurred: met).
4. Phases 5 and 6, files and faster cleaning, on both.
   - Faster cleaning first (Sean, Dec 26): the iPad takes 5 to 8 s a page; the Pixel 6 was at 17.8 s on Dec 25. On Android two photos are now cleaned at once when the camera is closed. **Timed on the Pixel Dec 26: 15.0 s a photo, so the mark of 8 s is missed.** The phone works at half its speed most of the time; the next build measures why and rests the live outline (docs/TEST-RESULTS.md, Dec 26).
   - Then an Edit view for one page (rotate, an eraser for stray marks, the page's corners dragged into place), before anyone else gets the app (decided Dec 26). It needs its own Doop screens.
5. Teacher friends try it through TestFlight. Google Play and Tutti Studio after that.

## iPhone and iPad, and Tutti Studio

**iPhone and iPad:**
- Built on GitHub's Macs from the same code, with a Swift camera screen. The MacBook Air is only for looking into what goes wrong on a real iPhone and nowhere else.
- The outline uses our own page-corner model, as on Android. (The plan was to measure Apple's own document finder first. It runs only on Apple's devices and would have to be measured on Sean's clips, which can't go on GitHub; and it gives four corners, while following the page's real edges is what the outline needs. It stays a choice for later, should our model be too slow on an iPhone.)
- Testing goes through TestFlight.

**Tutti Studio:** sign in once, and each finished piece uploads by itself. Settled now so this is easy later:
- Every piece and page keeps a lasting id and a last-changed time, plus a last-sent time.
- The phone stays the home of the photos. Tutti Studio receives the PDF, the details and, optionally, the photos.
- Uploads wait for Wi-Fi by default and try again after a failure.
- The server library has its own storage limit, apart from the 40 GB lesson cache.
- After sign-in, pieces go only to the user's own Tutti Studio, and the app says so plainly.
- The server side is built in the tutti-studio repo.

## Considerations

| Topic | Plan |
| --- | --- |
| Licenses | Check each model's license before trying it. Keep a license file beside each model in `app/models/`. Today: flattening model Apache 2.0, corner model MIT, our own page finder MIT (started from Apache 2.0 weights), app MIT. |
| App size | About 50 MB (models 31.6 MB + 1.9 MB). A smaller model is tried only if it gives the same pages. |
| Older phones | minSdk 26. Each model falls back to the processor cores. Times are logged on the phone. |
| Battery and heat | The outline model slows down when the page is found and the phone is still, and stops when the screen is off. Cleaning goes gently while the camera is open. |
| Memory | Files are shared from storage, never copied into memory. Cleaning stays one page at a time on phones. |
| Privacy | Play's data-safety form says "no data collected". The camera is the only permission. Android's automatic backup is Sean's decision (audit A5). |
| Library move | The old app's library is moved automatically the first time the new version opens. The old copy is kept until the move is checked. |
| Backups | For now, Share a piece's zip to Drive. Later, Tutti Studio keeps the copies. |
| Versions | Each build shows its version and the pull request it came from. |
| Installing test builds | From 2027, Android expects apps installed outside Play to come from a verified developer; USB installs stay allowed. Verify through the Play account or Google's free hobbyist account before then. |
| Google Play | A new personal account needs a closed test with at least 12 testers for 14 days in a row before publishing (https://support.google.com/googleplay/android-developer/answer/14151465). |

## Tools, workflow and access

1. **Builds on GitHub:**
   - Every pull request builds a signed app.
   - Test builds install beside the real app under their own name.
   - The signing key is a GitHub secret, and Sean keeps a backup copy.
   - Android Studio on the MacBook Air is optional, for live debugging.
2. **Camera measuring kit:**
   - Sean films short clips with the phone's normal camera: in hand, on the stand, a curved book, an open spread, dim light. One clip shows vFlat on the same pages.
   - Frames are taken from the clips, and each page's real outline is marked by hand, once.
   - Every model is scored on the same frames: distance from the real edge, how often it loses the page, and milliseconds per frame.
3. **Timing view on the phone:** frames per second and model times on the camera screen, plus a log Sean can share.
4. **Checkers for Kotlin:** Android Lint, detekt and ktlint, report-only at first. CodeQL covers Kotlin once it is switched on.

**Access:**
- Hugging Face (connected): finding and trying models. Paid training only after asking.
- alphaXiv (connected): papers.
- GitHub works, except pushing tags, so the starting point is a branch.
- Nothing else is needed now.

## Decisions for Sean

- Turn on GitHub's security switches (pull request #63).
- Android's automatic backup of the library (audit A5). Suggested: off.
- The web app: keep it with no new web-only features (suggested), or retire it after phase 4.
- Google Play's $25 account: now, or when the app is ready for others.
- Film the camera clips for the measuring kit (a list comes with phase 2).
