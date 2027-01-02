# The Android app

The same scanner, wrapped as an Android app with Capacitor, so that photos are taken with
the phone's native camera (Android's CameraX, through the app's own `ScannerCameraPlugin.kt`) instead of the
browser's, which focused badly. Everything else (the engine, the library, the PDFs) is the
web app in `app/`, unchanged. Photos still never leave the phone.

What is different inside the Android app (`app/js/standalone-host.js`, `inAndroidApp`):

- **Take photos** opens the app's camera screen (Doop frame 7) with the native camera drawn
  behind it: real autofocus, tap to focus, photos at the camera's full resolution, and a
  level guide (Doop frame 7e), a live outline round the page, and photos that take themselves
  (Auto, since Dec 25, 2026). (Google's ML Kit scanner was tried first and dropped,
  Dec 14, 2026: its photos were about a third of the resolution.)
- **Export**: Download PDF and Download photos write into the phone's Download folder; Share PDF… and
  Print open Android's Share menu (Files, Drive, forScore, MobileSheets or a print app).
- **The icon** is drawn from `app/icons/app-icon.svg` (`res/drawable/icon_sheet.xml` on felt green); while the
  app opens, Android shows it on the page's own background.
- The library is the app's own, separate from the one in Chrome.

## Setting up the PC (once)

The Android app is built on Windows, not in WSL: Android Studio works best on Windows' own
disk, and Capacitor's own guides say to skip WSL when only Android Studio and a terminal are needed.

1. **Android Studio** (2026.1.4 or newer): https://developer.android.com/studio
   Install it with the defaults. On first start choose **Standard**: it downloads the Android
   SDK and its own Java. This takes a while.
2. **Node.js 24 LTS** for Windows: https://nodejs.org (the "LTS" button, Windows installer, defaults).
3. **Git for Windows**: https://git-scm.com/download/win (defaults).
4. Open **PowerShell** (not WSL) and get a Windows copy of the project:

   ```powershell
   mkdir $HOME\Code
   cd $HOME\Code
   git clone https://github.com/seantoler/tutti-score-scanner.git
   cd tutti-score-scanner
   npm install
   ```

5. Copy the model file into the Windows copy (it is in git, so `git clone` already brought it;
   check that `app\models\flattener-dewarp.onnx` is about 31 MB).

## Setting up the Pixel (once)

1. **Settings → About phone →** tap **Build number** seven times. "You are now a developer."
2. **Settings → System → Developer options →** turn on **USB debugging**.
3. Connect the Pixel to the PC with a USB cable. On the phone, allow USB debugging for this
   computer (tick "Always allow").

## Test builds from GitHub (no computer needed)

Since Dec 22, 2026, GitHub builds the Android app itself (`.github/workflows/android-build.yml`), so a test version can be put on the phone without Android Studio:

- Every pull request gets a release named "Test build (pull request N)", removed again when the pull request is merged or closed.
- Every change to main updates the release "Test build (main)".
- On the Pixel, open the repo's Releases page (github.com/seantoler/tutti-score-scanner/releases), open the build, tap `tutti-score-scanner-test.apk`, then Install. The first time, Android asks to allow installs from the browser: allow it for this.

The test build is called Tutti Score Scanner, like the real app (Sean, Dec 22, 2026), but its app id is its own (`io.github.seantoler.tuttiscorescanner.test`): the app from Google Play, later, can sit beside it, each with its own library. Each build has a higher version number (1.0.N, from GitHub's run number), so a newer test build installs over the older one and keeps its library.

It is signed with a key that is public on purpose (`android/app/test-signing.keystore`, password `android`): a test build is never handed out. The real app's key, for Google Play, is made later, kept secret, and never put in this repo (`*.keystore` and `*.jks` are git-ignored except this one).

## Building and putting it on the phone

In PowerShell, in `$HOME\Code\tutti-score-scanner`:

```powershell
git pull
npm install
npm run android
```

`npm run android` puts the web app together (`tools/build-native.mjs`) and copies it into the
Android project. Then:

1. Open Android Studio → **Open** → choose the `android` folder inside the project.
2. Wait for "Gradle sync" to finish (the bottom bar; the first time downloads a lot).
3. At the top, pick the **Pixel 6** in the device list, then press the green **Run** ▶ button.

The app appears on the phone as **Tutti Score Scanner** and opens. The first time Take photos is
pressed, Android asks to allow the camera.

After a change: `git pull`, `npm run android`, and **Run** ▶ again.

## Notes

- **The app's native parts** are in `android/app/src/main/kotlin/`: `ScannerCameraPlugin.kt` (the
  camera; its top says what the page can ask of it), `LevelView.kt` (the level guide) and `Level.kt`
  (its arithmetic, tested by `LevelTest.kt`), `PhotoTurn.kt` (which way up a photo is kept, tested by
  `PhotoTurnTest.kt`), `Holding.kt` and `HeldWay.kt` (which way the phone is held, also flat above a page: the screen stays
  upright and the page turns its buttons, Doop frame 7h; the arithmetic, tested by `HeldWayTest.kt`, is the iPhone's too). The outline round the page: `PageLooker.kt` (frame by frame),
  `PageFinder.kt` (the page finder, our own model, run by ONNX Runtime; `MarkedPage` makes its answer an outline), for two pages `PageCorners.kt` (the page-corner model), and `OutlineView.kt` (the drawing); its
  arithmetic is the iPhone's C code (`ios/App/App/Outline/`), called through `QuickOutline.java` and built by `android/app/src/main/cpp/CMakeLists.txt`
  (GitHub's machines have Android's C compiler, the NDK). The same arithmetic in plain Java is the reference, and does the work if the C can't be loaded; the
  test log says which it was. The Java is in `android/app/src/main/java/` (`MarkedPage`, tested by `MarkedPageTest.java`; `FrameReader`, `PageOutline`, `PageKeeper`, `OutlineFollower`, `OutlineGlide`,
  tested by `OutlineTest.java`; `TwoPages`, which follows both pages of an open book, with `BothPages.kt`, tested by `BothPagesTest.kt`; `AutoShutter`, which says when a photo may take itself, tested by `AutoShutterTest.java`; `Turning.kt` reads the gyroscope for it), so that it can be measured on a computer on frames from real clips. `node tools/outline-same.mjs` holds the two against each other.
  The page-flattening model: `FlattenerPlugin.kt`, on two processor cores instead of the web view's one (the cleaning
  worker asks for it through the host, `flattenWith`; where it fails, the model runs in the web view as before).
- **Every test build is also used on an emulated Pixel 6** on GitHub (`tools/phone-test.mjs`): the
  keyboard on New piece, and taking photos. Its screens are beside the app on the Releases page
  (`emulated-phone-screens.jpg`). The emulator's camera is a cartoon and slow, so focus, sharpness and
  speed are judged on the Pixel. The test log (Export › Send test files) says how long each photo took and how many times a second
  the camera looked for the page.
- `android/` is the Android project (committed); `native-www/` and
  `android/app/src/main/assets/public/` are copies made by `npm run android` (git-ignored).
- The Capacitor command line needs Node.js 24 or newer.
- iPhone and iPad: a later step, with Apple's VisionKit scanner; it needs the Mac and Xcode.

## Send test files (Android, iPhone and iPad; Dec 30, 2026)

**Export › Send test files** gets a piece's photos, its PDF and the test log to Sean without anyone looking for files or writing an email. It takes the place of *Save test files* wherever the app knows his upload page.

1. The app asks first, and says who gets the files.
2. It puts them in one .zip and opens the upload page (a file request at Drime) over the app.
3. When the page asks for a file, it is handed the .zip at once (`SendFilesActivity.kt`, `SendFilesPlugin.swift`). The person presses the page's own button; the app itself sends nothing.

- **The address is a secret on GitHub, `TEST_FILES_LINK`.** The code is public, and an address in the open would let anyone fill the folder. `tools/build-native.mjs` writes it into the apps as GitHub builds them. Without it, and on the website, the menu says *Save test files*, which saves the same .zip. Whoever has a test build can still reach the page, and the Android ones are on the public Releases page: a password on the file request keeps strangers out, and closing the request in Drime stops everything at once.
- **Only in test builds** (Sean, Dec 30, 2026): the app from the App Store or Google Play doesn't have the entry, nor *Save test files*. The app asks itself which it is (`about`, `app/js/standalone-host.js`). A TestFlight version is a test build.
- **To set or change it** (Sean): GitHub › the repository › Settings › Secrets and variables › Actions › New repository secret, named `TEST_FILES_LINK`, with the file request's link in it. It takes effect in the next build.
- **Not an upload by the app itself:** Drime offers that only with a key to the whole account, and a key inside an app can be taken out of it.
- **iPhones and iPads before iOS 18.4** can't hand a web page a file: there the .zip goes to the Share menu.
- **The tests never use the real page:** the pretend phones get a made-up one.
