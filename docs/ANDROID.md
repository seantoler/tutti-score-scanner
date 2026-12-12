# The Android app

The same scanner, wrapped as an Android app with Capacitor, so that photos are taken with
Google's own document scanner (ML Kit) instead of the browser's camera. Everything else
(the engine, the library, the PDFs) is the web app in `app/`, unchanged. Photos still never
leave the phone: Google's scanner runs on the phone too.

What is different inside the Android app (`app/js/standalone-host.js`, `inAndroidApp`):

- **Take photos** opens Google's scanner: its own camera screen, page finding, auto capture
  and clean-up, up to 40 pages in one go. The pages come back to the piece and are cleaned as usual.
  The in-app camera (frames 7 and 7b) is not used.
- **Export** (all three choices) and **Save the original photos** open Android's Share menu,
  because the app's web view has no downloads or printing of its own. From there: Files
  ("Save to this device"), Drive, forScore, MobileSheets, or a print app.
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
pressed, Google's scanner may need a moment to download ("Getting Google's scanner ready").

After a change: `git pull`, `npm run android`, and **Run** ▶ again.

## Notes

- Google's scanner does not work in Android Studio's emulator: test on the Pixel.
- `android/` is the Android project (committed); `native-www/` and
  `android/app/src/main/assets/public/` are copies made by `npm run android` (git-ignored).
- The Capacitor command line needs Node.js 24 or newer.
- iPhone and iPad: a later step, with Apple's VisionKit scanner; it needs the Mac and Xcode.
