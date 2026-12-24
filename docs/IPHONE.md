# The iPhone and iPad app

The same scanner as the web app and the Android app, wrapped for iPhone and iPad with Capacitor (`ios/`, begun Dec 24, 2026). The screens, the engine and the PDFs are the same files. Photos never leave the device.

It is built by GitHub's Macs, so no Mac of our own is needed. It gets onto an iPhone or iPad through **TestFlight**, Apple's free app for test versions.

## What is different inside it

In `app/js/standalone-host.js`, `inAppleApp`:

- **Export**: Send to an app… opens Apple's Share menu, Save to Files asks where in Files the PDF should go (iCloud Drive, On My iPad, OneDrive), and Print opens Apple's print screen. The last two are the app's own Swift (`ios/App/App/HandOverPlugin.swift`).
- **The camera** is the web view's own for now, as in Safari. The native camera with the live outline is the next step.
- **Cleaning** runs in the web view, as in Safari. Running the flattening model natively, as on Android, comes later.
- **The library** is the app's own, apart from the one in Safari. It is still kept in the web view's database; it moves to the device's own files in a later step. Until then, treat the library in a test version as something that could be lost, and export what matters.
- It needs iOS or iPadOS 16.4 or newer.

## What GitHub does (`.github/workflows/ios-build.yml`)

- **Every pull request:** builds the app, then uses it on a pretend iPhone and a pretend iPad (`tools/iphone-test.mjs`, `ios/App/AppTests/ScannerTest.swift`): typing a title, bringing in a made-up photo, cleaning it, and opening each of the Export menu's ways out. Pretend devices have no camera, so the camera is tried by hand.
  When a check stops after 15 minutes as "cancelled", GitHub had no free Mac (it happens when they are busy). Nothing is wrong with the app: open the check and choose Re-run failed jobs.
- **Every change to main:** sends the app to TestFlight, once the four secrets below exist. Until then it says so and sends nothing.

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

- `npm run ios` puts the web app into the Apple project (needs Node 24; works on Linux and Windows too).
- With a Mac: open `ios/App/App.xcodeproj` in Xcode 26 or newer. That is only needed for looking into something that goes wrong on a real iPhone and nowhere else.
- The version people see is `MARKETING_VERSION` in the project; the build number is GitHub's run number.
