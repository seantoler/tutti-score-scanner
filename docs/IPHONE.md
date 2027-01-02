# The iPhone and iPad app

The same scanner as the web app and the Android app, wrapped for iPhone and iPad with Capacitor (`ios/`, begun Dec 24, 2026). The screens, the engine and the PDFs are the same files. Photos never leave the device.

It is built by GitHub's Macs, so no Mac of our own is needed. It gets onto an iPhone or iPad through **TestFlight**, Apple's free app for test versions.

## What is different inside it

In `app/js/standalone-host.js`, `inAppleApp`:

- **Export**: Share PDF… opens Apple's Share menu, Save to Files asks where in Files the PDF should go (iCloud Drive, On My iPad, OneDrive), Save photos… opens the Share menu with every photo of the piece (Save Images puts them in Photos), and Print opens Apple's print screen. Save to Files and Print are the app's own Swift (`ios/App/App/HandOverPlugin.swift`).
- **The camera** is the app's own (`ios/App/App/Camera/`), as on Android: Apple's camera behind the page, the live outline round the page, photos that take themselves (Auto), the two crosses of the level guide, tap to focus, and full photos of up to 17 megapixels. How it works is told below.
- **Cleaning** runs in the web view, as in Safari. Running the flattening model natively, as on Android, comes later.
- **The library** is the app's own, apart from the one in Safari. It is still kept in the web view's database; it moves to the device's own files in a later step. Until then, treat the library in a test version as something that could be lost, and export what matters.
- It needs iOS or iPadOS 16.4 or newer.

## What GitHub does (`.github/workflows/ios-build.yml`)

- **Every pull request:** builds the app, then uses it on a pretend iPhone and a pretend iPad (`tools/iphone-test.mjs`, `ios/App/AppTests/ScannerTest.swift`): typing a title, bringing in a made-up photo, cleaning it, and opening each of the Export menu's ways out. Pretend devices have no camera, so a pretend one films the same made-up page (`PretendCamera.swift`): the test opens the camera screen, sees that the page is found, takes three photos quickly, closes it and opens it again. The real camera is tried by hand.
  When a check stops after 15 minutes as "cancelled", GitHub had no free Mac (it happens when they are busy). Nothing is wrong with the app: open the check and choose Re-run failed jobs.
- **Every change to main:** sends the app to TestFlight (it was tried in its pull request), once the four secrets below exist. Until then it says so and sends nothing.

## The camera and the live outline

The web page's camera screen is the same as on Android and asks the same things of the app (`ScannerCameraPlugin.swift` lists them).

| File (`ios/App/App/`) | What it does |
| --- | --- |
| `Camera/ScannerCameraPlugin.swift` | Answers the page; lays the camera's picture, the outline and the level guide behind it |
| `Camera/PageCamera.swift` | The iPhone's or iPad's camera: photos, focus, small frames |
| `Camera/PretendCamera.swift` | Stands in for it on GitHub's pretend devices; never in the real app |
| `Camera/PageLooker.swift` | Looks for the page in one frame after another |
| `Camera/PageCorners.c` | The page finder, for one page, and the page-corner model, for two (app/models/README.md) |
| `Camera/HeldWay.swift` | Which way an iPhone is held, also flat above a page: its screen stays upright and the page turns its buttons (Doop frame 7h). The Android app's `HeldWay.kt`: change both or neither |
| `Camera/OutlineView.swift`, `LevelView.swift` | Draw the outline and the crosses |
| `Flattener/FlattenerPlugin.swift`, `Flattener.c` | Runs the page-flattening model on the device's own fast cores while a page is cleaned; inside the web view it gets only one, and is many times slower |
| `Outline/*.c` | Make an outline of the page finder's answer (`MarkedPage.c`), follow the page's edges where two pages are looked for, keep the outline calm, glide it between looks, and say when a photo may take itself (`AutoShutter.c`); follow both pages of an open book (`TwoPages.c`, with `Camera/BothPages.swift`) |

- **The outline is the Android app's, carried over into C.** Swift can call C as it is, and C can be tried on any computer. Since Dec 29, 2026 the Android app uses this C too. `node tools/outline-same.mjs` gives the Java and the C the same frames and compares every answer; GitHub runs it on every push. On 4,846 frames of Sean's own clips not one number differed (Dec 24, 2026). Change both or neither.
- **ONNX Runtime**, which runs both models of the outline, is Microsoft's own file from NuGet, the same version as on Android. `node tools/onnxruntime-apple.mjs` fetches it when the app is built and takes only the exact file that was checked. Microsoft's Swift package and its place on GitHub went away in November 2026.

**To try by hand on a real device:** does the outline keep to the page, also held sideways? Do the crosses meet when the device lies flat above the page? Does a tap focus there? Are photos the right way up, taken upright, sideways and flat? On an iPhone, do the camera's buttons turn with the phone, also flat above a page? After a photo, a test version says under the picture how quickly it was ready and how many looks a second the outline manages.

**Send test files** in the Export menu works as on Android: docs/ANDROID.md, "Send test files". The address it sends to is the GitHub secret `TEST_FILES_LINK`.

## Setting up TestFlight (Sean, once)

Everything here is done in a web browser, on any computer. **Never paste the key into a chat**: it goes straight from Apple to GitHub's secrets.

1. **Membership.** Sign in at https://developer.apple.com/account. If it offers to enroll you, the account is the free kind: TestFlight needs the paid Apple Developer Program ($99 a year). Choose Individual. Apple can take a day or two to approve it.
2. **Team ID.** On the same page, under Membership details, copy the Team ID (10 letters and digits).
3. **The app's id.** Certificates, Identifiers & Profiles → Identifiers → **+** → App IDs → App. Description: `Tutti Score Scanner`. Bundle ID, Explicit: `io.github.seantoler.tuttiscorescanner`. No boxes to tick. Register.
4. **The app's record.** https://appstoreconnect.apple.com → Apps → **+** → New App. Platform iOS, name `Tutti Score Scanner`, language English (U.S.), the bundle ID from step 3, SKU `tutti-score-scanner`, Full Access.
5. **The key.** App Store Connect → Users and Access → Integrations → App Store Connect API → Team Keys → **+** (the first time, Request Access comes first). Name `GitHub`, access **Admin**: Apple only signs apps for a key with that role. Download the `.p8` file (Apple gives it once), and copy the Key ID and the Issuer ID.
6. **GitHub's secrets.** https://github.com/seantoler/tutti-score-scanner/settings/secrets/actions → New repository secret, four times:

   | Name | What goes in it |
   | --- | --- |
   | `APP_STORE_CONNECT_KEY` | the whole text of the `.p8` file, opened in Notepad |
   | `APP_STORE_CONNECT_KEY_ID` | the Key ID |
   | `APP_STORE_CONNECT_ISSUER_ID` | the Issuer ID |
   | `APPLE_TEAM_ID` | the Team ID |

   Then keep the `.p8` file somewhere safe or delete it. If it ever gets out, Revoke on the page in step 5 makes it useless.
7. **Send the first version.** GitHub → Actions → iPhone and iPad app → Run workflow (branch main). It shows up in App Store Connect → the app → TestFlight, after Apple has processed it.

## Installing it

- **Sean's iPad:** App Store Connect → the app → TestFlight → Internal Testing → **+**, a group with yourself in it. Install **TestFlight** from the App Store on the iPad, sign in with the same Apple Account, and install Tutti Score Scanner from there. New versions appear by themselves.
- **Parents and teacher friends:** TestFlight → External Testing → **+**, a group, then add their email addresses or share its public link. Apple looks over the first version for outside testers before they can install it. They need the TestFlight app and nothing else.
- A test version stops working 90 days after it was sent; any newer one replaces it.

## Working on it

- `npm run ios` puts the web app into the Apple project (needs Node 24; works on Linux and Windows too). `node tools/onnxruntime-apple.mjs` fetches what runs the page-corner model; the app can't be built without it.
- With a Mac: open `ios/App/App.xcodeproj` in Xcode 27 or newer. That is only needed for looking into something that goes wrong on a real iPhone and nowhere else.
- The version people see is `MARKETING_VERSION` in the project; the build number is GitHub's run number.
