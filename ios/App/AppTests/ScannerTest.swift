// ScannerTest.swift: uses the app on a pretend iPhone and iPad, as a person would, and keeps pictures of its screens.
//
// GitHub runs it on every pull request (.github/workflows/ios-build.yml). The pretend device's photo library holds one
// made-up page (tools/made-up-photo.mjs). A pretend device has no camera, so the camera itself is tried by hand.
//
// Checked: the app opens; the keyboard types a title; a photo comes in from the photo library; its page is cleaned on the
// device; and the Export menu's Send to an app, Save to Files and Print each open Apple's own screen.

import XCTest

final class ScannerTest: XCTestCase {
    private let app = XCUIApplication()

    override func setUp() { continueAfterFailure = false }

    func testAPhotoBecomesAPDF() {
        app.launch()
        let page = app.webViews.firstMatch
        find(page.links["New piece"], "the Library's New piece button", within: 60)
        picture("Library")
        page.links["New piece"].tap()
        let title = page.textFields["Title"]
        // (a pretend device that is still starting can lose the very first tap; Dec 24, 2026, once in six runs)
        if !title.waitForExistence(timeout: 10) {
            print("MEASURED: the first tap on New piece was lost; tapping again")
            page.links["New piece"].tap()
        }

        // --- The keyboard -----------------------------------------------------------------
        find(title, "the title's box")
        title.tap()
        find(app.keyboards.firstMatch, "the keyboard")
        title.typeText("Made-up piece")
        wait(for: [expectation(for: NSPredicate(format: "value == 'Made-up piece'"), evaluatedWith: title)], timeout: 30)
        picture("New piece, typing")
        title.typeText("\n")

        // --- A photo from the photo library -------------------------------------------------
        find(page.buttons["Choose from gallery"], "Choose from gallery")
        page.buttons["Choose from gallery"].tap()
        find(app.buttons["Photo Library"], "the menu's Photo Library")
        app.buttons["Photo Library"].tap()
        let photos = app.images.matching(identifier: "PXGGridLayout-Info")
        find(photos.firstMatch, "the photo library", within: 60)
        // (a pretend device comes with photos of its own, years old: ours is the one whose date names no year)
        let photo = photos.matching(NSPredicate(format: "NOT label CONTAINS ', 20'")).firstMatch
        find(photo, "the made-up photo")
        picture("Photo library")
        // (tapped by its place: the photo library is a screen of Apple's, and says of its photos that they can't be touched)
        photo.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        let add = app.buttons["Add"].exists ? app.buttons["Add"] : app.buttons["Done"]
        find(add, "the photo library's Add button")
        add.tap()

        // --- Its page is cleaned on the device ------------------------------------------------
        // (a button that opens a menu is not among iOS's plain buttons)
        let export = page.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH 'Export'")).firstMatch
        find(export, "the piece's Export button", within: 60)
        picture("Being cleaned")
        let started = Date()
        find(page.links["Open page 1"], "page 1", within: 60)
        // (while it waits or is cleaned, the page is called "Page 1, waiting" or "Page 1, cleaning")
        XCTAssertTrue(page.otherElements["Page 1"].waitForExistence(timeout: 600), "Page 1 was never clean.")
        print("MEASURED: page 1 was clean \(Int(Date().timeIntervalSince(started))) s after it was added")
        picture("Clean")

        // --- Out again, through Apple's own screens ---------------------------------------------
        export.tap()
        picture("Export menu")
        choose("Send to an app", from: page)
        let share = app.otherElements["ActivityListView"]
        find(share, "Apple's Share menu", within: 60)
        picture("Share menu")
        close()

        export.tap()
        choose("Save to Files", from: page)
        let save = app.buttons["Save"]
        find(save, "the Files screen's Save button", within: 60)
        picture("Save to Files")
        save.tap()
        find(page.staticTexts.matching(NSPredicate(format: "label CONTAINS 'saved.'")).firstMatch, "the word that it was saved")

        export.tap()
        choose("Print", from: page)
        find(app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'No Printer Selected'")).firstMatch, "Apple's print screen", within: 60)
        picture("Print")
    }

    // MARK: - Helpers

    // Waits for something to be on the screen. When it never comes, the test ends here, with a picture and a list of what is there.
    private func find(_ element: XCUIElement, _ name: String, within seconds: TimeInterval = 20) {
        if element.waitForExistence(timeout: seconds) { return print("FOUND: \(name)") }
        picture("Without \(name)")
        print("ON THE SCREEN:\n\(app.debugDescription)")
        XCTFail("Never saw \(name).")
    }

    private func choose(_ words: String, from page: XCUIElement) {
        let entry = page.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@", words)).firstMatch
        find(entry, "the Export menu's \(words)")
        entry.tap()
    }

    // Closes Apple's Share menu: its × where it has one, else a tap above it.
    private func close() {
        let cross = app.buttons["Close"]
        if cross.exists { cross.tap() } else { app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.25)).tap() }
        XCTAssertTrue(app.otherElements["ActivityListView"].waitForNonExistence(timeout: 20), "The Share menu stayed open.")
    }

    private var pictures = 0

    private func picture(_ name: String) {
        pictures += 1
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = "\(pictures) \(name)"
        shot.lifetime = .keepAlways
        add(shot)
    }
}
