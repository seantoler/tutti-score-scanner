// ScannerTest.swift: uses the app on a pretend iPhone and iPad, as a person would, and keeps pictures of its screens.
//
// GitHub runs it on every pull request (.github/workflows/ios-build.yml). The pretend device's photo library holds one
// made-up page (tools/made-up-photo.mjs). A pretend device has no camera, so one stands in that films the same page
// (PretendCamera.swift); the camera itself is tried by hand.
//
// Checked: the app opens; the keyboard types a title; a photo comes in from the photo library; its page is cleaned on the
// device; and the Export menu's Share PDF, Save to Files, Save photos and Print each open Apple's own screen, and Send test files hands
// an upload page the piece's .zip. On the camera screen:
// the picture shows; the page in it is found and followed; with Auto on it takes its photo by itself, once and no more; photos
// taken quickly are all kept; it closes and opens again. Of an open book, both pages are taken at once and come out as two.

import XCTest

final class ScannerTest: XCTestCase {
    private let app = XCUIApplication()

    override func setUp() {
        continueAfterFailure = false
        XCUIDevice.shared.orientation = .portrait   // (a test that failed on its side leaves the device so)
    }

    func testAPhotoBecomesAPDF() {
        let page = openANewPiece()
        let title = page.textFields["Title"]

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
        let middle = photo.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        middle.tap()
        let add = app.buttons["Add"].exists ? app.buttons["Add"] : app.buttons["Done"]
        find(add, "the photo library's Add button")
        // (it can be pressed once a photo is chosen; an overloaded pretend iPad lost that touch on Dec 24, 2026)
        let chosen = NSPredicate(format: "isEnabled == true")
        if XCTWaiter().wait(for: [expectation(for: chosen, evaluatedWith: add)], timeout: 10) != .completed {
            print("MEASURED: the touch on the photo was lost; touching it again")
            middle.tap()
        }
        wait(for: [expectation(for: chosen, evaluatedWith: add)], timeout: 20)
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

        // --- Edit page (app/scanner/screens/edit-page.js): a stroke of the eraser, then a corner -----------------------
        page.links["Open page 1"].tap()
        choose("More for this page", from: page)
        choose("Edit page", from: page)
        choose("Eraser", from: page)
        let undo = page.buttons["Undo"]
        find(undo, "the eraser's Undo", within: 30)
        sleep(3)
        page.coordinate(withNormalizedOffset: CGVector(dx: 0.4, dy: 0.4)).press(forDuration: 0.1, thenDragTo: page.coordinate(withNormalizedOffset: CGVector(dx: 0.6, dy: 0.42)))
        wait(for: [expectation(for: NSPredicate(format: "isEnabled == true"), evaluatedWith: undo)], timeout: 20)
        picture("Edit page, a stroke of the eraser")
        // (held sideways the buttons stand in a column at the right, all of them on the screen, and nothing is lost)
        XCUIDevice.shared.orientation = .landscapeLeft
        sleep(3)
        picture("Edit page, held sideways")
        for name in ["Cancel", "Save", "Reset", "Next page", "Previous page"] {
            XCTAssertTrue(app.frame.contains(page.buttons[name].frame), "\(name) is not all on the screen, held sideways: \(page.buttons[name].frame) in \(app.frame)")
        }
        XCTAssertGreaterThan(page.buttons["Save"].frame.midX, app.frame.width * 0.75, "Save doesn't stand at the right, held sideways.")
        touchAfterTurning(undo, "Undo, held sideways", in: page)
        XCUIDevice.shared.orientation = .portrait
        sleep(3)
        XCTAssertTrue(undo.isEnabled, "Turning the device lost the stroke of the eraser.")
        touchAfterTurning(undo, "Undo, upright again", in: page)
        // (left without Save, it asks first, and Keep editing leaves everything as it stood)
        // (Cancel is the first thing touched after another turn: on Dec 31, 2026 that touch did nothing, once on each device)
        XCUIDevice.shared.orientation = .landscapeRight
        sleep(3)
        XCUIDevice.shared.orientation = .portrait
        sleep(3)
        let cancel = page.buttons["Cancel"], question = page.staticTexts["Discard your changes to this page?"]
        for turn in 1...3 where !question.exists {
            print("MEASURED: touch \(turn) on Cancel at \(cancel.frame), hittable: \(cancel.isHittable)")
            cancel.tap()
            _ = question.waitForExistence(timeout: 6)
        }
        find(question, "the question about unsaved changes")
        picture("Edit page, unsaved changes")
        choose("Keep editing", from: page)
        XCTAssertTrue(undo.isEnabled, "Keep editing lost the stroke of the eraser.")
        page.buttons["Save"].tap()
        choose("More for this page", from: page)
        choose("Edit page", from: page)
        let corner = page.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Top left corner'")).firstMatch
        find(corner, "the page's corners", within: 30)
        sleep(2)
        let stood = corner.frame
        corner.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).press(forDuration: 0.1, thenDragTo: corner.coordinate(withNormalizedOffset: CGVector(dx: 0.8, dy: 0.8)))
        sleep(1)
        picture("Edit page, a corner moved")
        print("MEASURED: the corner went from \(stood.midX), \(stood.midY) to \(corner.frame.midX), \(corner.frame.midY)")
        XCTAssertGreaterThan(corner.frame.midX, stood.midX + 5, "The corner didn't follow the finger.")
        page.buttons["Save"].tap()
        // (asked only because the stroke of the eraser was kept)
        choose("Clean again", from: page)
        let again = page.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'This page is being cleaned again'")).firstMatch
        find(again, "the word that it is being cleaned again", within: 30)
        wait(for: [expectation(for: NSPredicate(format: "exists == false"), evaluatedWith: again)], timeout: 600)
        picture("Cleaned again with its new corner")
        page.buttons["Done"].tap()
        find(export, "the piece's Export button again", within: 30)

        // --- Out again, through Apple's own screens ---------------------------------------------
        export.tap()
        picture("Export menu")
        choose("Share PDF", from: page)
        let share = app.otherElements["ActivityListView"]
        find(share, "Apple's Share menu", within: 60)
        picture("Share menu")
        close()

        export.tap()
        choose("Save to Files", from: page)
        let save = app.buttons["Save"]
        find(save, "the Files screen's Save button", within: 60)
        // (Apple's screen is still sliding in when its button can first be found, and a tap then is lost: Dec 31, 2026)
        sleep(3)
        picture("Save to Files")
        save.tap()
        let saved = page.staticTexts.matching(NSPredicate(format: "label CONTAINS 'saved.'")).firstMatch
        if !saved.waitForExistence(timeout: 10) && save.exists {
            print("MEASURED: the tap on the Files screen's Save was lost; tapping again")
            save.tap()
        }
        find(saved, "the word that it was saved")

        export.tap()
        choose("Save photos", from: page)
        find(share, "Apple's Share menu with the photo", within: 60)
        picture("Save photos")
        close()

        // --- Send test files (SendFilesPlugin.swift), to a made-up upload page (ios-build.yml) ---------------------
        export.tap()
        choose("Send test files", from: page)
        choose("Continue", from: page)
        find(app.staticTexts["Made-up upload page"], "the upload page", within: 60)
        choose("Choose a file", from: app)
        find(app.staticTexts.matching(NSPredicate(format: "label CONTAINS 'Made-up piece.zip'")).firstMatch, "the piece's .zip on the upload page, without looking for it", within: 30)
        picture("Send test files")
        app.navigationBars.buttons["Close"].tap()
        find(app.alerts.firstMatch, "the question whether it is done")
        app.alerts.buttons["Close"].tap()
        XCTAssertTrue(app.navigationBars["Send test files"].waitForNonExistence(timeout: 30), "The upload page didn't close.")
        find(export, "the piece's page again", within: 30)

        export.tap()
        choose("Print", from: page)
        find(app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'No Printer Selected'")).firstMatch, "Apple's print screen", within: 60)
        picture("Print")
    }

    func testTheCameraFollowsThePageAndKeepsEveryPhoto() {
        part = "Camera "
        app.launchEnvironment["PRETEND_CAMERA"] = ProcessInfo.processInfo.environment["PRETEND_CAMERA"]
        let page = openANewPiece()
        page.textFields["Title"].tap()
        page.textFields["Title"].typeText("From the camera\n")
        page.buttons["Take photos"].tap()
        let shutter = page.buttons["Take a photo"]
        find(shutter, "the camera screen's shutter", within: 60)
        // --- Auto: the page's photo takes itself, once, though the page stays where it is --------------------------
        auto(true, in: page)
        find(page.staticTexts.matching(NSPredicate(format: "label BEGINSWITH '1 page'")).firstMatch, "the photo that takes itself", within: 60)
        find(page.staticTexts["Page 1 taken. Turn the page."], "the word that page 1 is taken", within: 30)
        picture("Camera, a photo by itself")
        sleep(5)
        XCTAssertEqual(pages(in: page), 1, "The same page was taken twice.")
        auto(false, in: page)

        // --- The round button --------------------------------------------------------------------------------------
        ready(shutter)
        picture("Camera")
        // (on the screen itself: on Dec 24, 2026, everything worked behind a page that covered the camera's picture)
        XCTAssertGreaterThan(outlinePixels(), 1000, "The outline round the page can't be seen.")
        // (the second is a slow press, held for more than a second: a photo like the others, app/scanner/when-lifted.js)
        for hold in [0, 1.2, 0] {
            ready(shutter)
            if hold > 0 { shutter.press(forDuration: hold) } else { shutter.tap() }
        }
        let kept = page.staticTexts.matching(NSPredicate(format: "label BEGINSWITH '4 pages'")).firstMatch
        find(kept, "the count of 4 pages", within: 120)
        let said = lookedFor(in: page)
        XCTAssertTrue(said.contains("a page in view"), "The page in the picture was not found.")
        picture("Camera, 4 photos")

        page.buttons["Done"].tap()
        find(page.links["Open page 4"], "page 4 on the piece's own screen", within: 60)
        picture("Four pages from the camera")

        // --- Closed, it can be opened again --------------------------------------------------------
        choose("+ Add pages", from: page)
        // (an overloaded pretend device can lose this tap too: Dec 26 and 27, 2026)
        if !page.descendants(matching: .any)["Take photos"].waitForExistence(timeout: 15) {
            print("MEASURED: the tap on + Add pages was lost; tapping again")
            choose("+ Add pages", from: page)
        }
        choose("Take photos", from: page)
        find(shutter, "the camera screen again", within: 60)
        ready(shutter)
        sleep(2)
        picture("Camera again")
        XCTAssertTrue(autoButton(in: page).label.hasSuffix("off"), "Auto was not remembered.")
        XCTAssertGreaterThan(outlinePixels(), 1000, "The outline can't be seen when the camera is opened again.")
        page.buttons["Done"].tap()
        find(page.links["Open page 4"], "the piece's own screen again", within: 60)

        // --- The viewer: a swipe turns the page (Apple's own scrolling, app/scanner/screens/viewer.js) --------------
        page.links["Open page 1"].tap()
        find(page.staticTexts["Page 1 of 4"], "the viewer's page number", within: 60)
        page.coordinate(withNormalizedOffset: CGVector(dx: 0.8, dy: 0.5)).press(forDuration: 0.05, thenDragTo: page.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: 0.5)))
        find(page.staticTexts.matching(NSPredicate(format: "label == 'Page 2 of 4' OR label == 'Page 3 of 4'")).firstMatch, "the next page after a swipe", within: 20)
        picture("Viewer after a swipe")

        // --- Two fingers make the page larger, and a double tap shows the whole of it again (app/scanner/pinch-zoom.js) ---
        let number = page.staticTexts.matching(NSPredicate(format: "label MATCHES 'Page [0-9]+ of 4'")).firstMatch.label.split(separator: " ")[1]
        let shown = page.images.matching(NSPredicate(format: "label BEGINSWITH %@", "Page \(number), ")).firstMatch
        find(shown, "the page on screen", within: 20)
        sleep(1)
        let whole = shown.frame.width
        shown.pinch(withScale: 3, velocity: 3)
        sleep(2)
        picture("Viewer, looking closely")
        print("MEASURED: the page is \(Int(whole)) points wide, and \(Int(shown.frame.width)) after two fingers were spread")
        XCTAssertGreaterThan(shown.frame.width, 1.4 * whole, "Two fingers didn't make the page larger.")
        let middle = page.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        middle.doubleTap()
        sleep(2)
        XCTAssertEqual(shown.frame.width, whole, accuracy: 2, "A double tap didn't show the whole page again.")
        XCTAssertTrue(page.staticTexts["Page \(number) of 4"].exists, "Looking closely turned the page.")
        // The slider under the page (app/scanner/zoom-slider.js), its knob drawn from its start to a little past its middle.
        let slider = page.sliders["Magnification"].firstMatch
        find(slider, "the magnification slider", within: 20)
        let knob = slider.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0.5)).withOffset(CGVector(dx: 22, dy: 0))
        knob.press(forDuration: 0.1, thenDragTo: slider.coordinate(withNormalizedOffset: CGVector(dx: 0.6, dy: 0.5)))
        sleep(2)
        picture("Viewer, the slider moved")
        print("MEASURED: the page is \(Int(shown.frame.width)) points wide after the slider was moved")
        XCTAssertGreaterThan(shown.frame.width, 1.4 * whole, "The slider didn't make the page larger.")
    }

    // A device turned on its side, and then end over end, which leaves the screen as large as it was: the camera's picture must
    // be the right way up each time (on Dec 25, 2026 it stayed on its head, and the level guide ran backwards).
    func testTheCameraFollowsTheDeviceAsItTurns() {
        part = "Turning "
        app.launchEnvironment["PRETEND_CAMERA"] = ProcessInfo.processInfo.environment["PRETEND_CAMERA"]
        defer { XCUIDevice.shared.orientation = .portrait }
        XCUIDevice.shared.orientation = .portrait
        let page = openANewPiece()
        page.textFields["Title"].tap()
        page.textFields["Title"].typeText("Turned\n")
        page.buttons["Take photos"].tap()
        let shutter = page.buttons["Take a photo"]
        find(shutter, "the camera screen's shutter", within: 60)
        if UIDevice.current.userInterfaceIdiom == .phone { return theButtonsTurnWhereTheyStand(in: page) }
        auto(false, in: page)
        sleep(3)
        let before = pages(in: page)   // (Auto may have been quicker)
        var stood = [Int]()
        for (name, orientation) in [("On its left side", UIDeviceOrientation.landscapeLeft), ("End over end", .landscapeRight), ("Upright again", .portrait)] {
            XCUIDevice.shared.orientation = orientation
            sleep(3)
            ready(shutter)
            shutter.tap()
            stood.append(turned(in: page, after: before + stood.count + 1))
            picture(name)
        }
        print("MEASURED: the screen stood at \(stood)")
        XCTAssertEqual(Set(stood.prefix(2)), [90, 270], "The camera didn't notice the device being turned end over end.")
        XCTAssertEqual(stood.last, 0, "The camera didn't notice the device being upright again.")
    }

    // Both pages of an open book in one photo (Doop frame 7k). The picture filmed has the book on its side, as an iPhone held with
    // its top to the left sees it. (A pretend iPad films an upright picture always: there, only the first words are seen.)
    func testTwoPagesOfABookAreTakenAtOnce() {
        part = "Two pages "
        app.launchEnvironment["PRETEND_CAMERA"] = ProcessInfo.processInfo.environment["PRETEND_BOOK"]
        defer { XCUIDevice.shared.orientation = .portrait }
        let page = openANewPiece()
        page.textFields["Title"].tap()
        page.textFields["Title"].typeText("An open book\n")
        page.buttons["Take photos"].tap()
        find(page.buttons["Take a photo"], "the camera screen's shutter", within: 60)
        auto(false, in: page)
        let one = choice("One page in a photo", in: page), before = pages(in: page)   // (Auto may have been quicker)
        choice("Two pages in a photo", in: page).tap()
        find(page.staticTexts["Turn sideways for two pages"], "the word to turn it sideways", within: 60)
        picture("Upright")
        if UIDevice.current.userInterfaceIdiom == .phone {
            XCUIDevice.shared.orientation = .landscapeLeft
            find(page.staticTexts["Ready"], "both pages, lined up", within: 60)
            picture("Both pages found")
            XCTAssertGreaterThan(outlinePixels(), 1000, "The outlines round the pages can't be seen.")
            auto(true, in: page)
            find(page.staticTexts["Pages \(before + 1) and \(before + 2) taken. Turn the page."], "the word that both pages are taken", within: 60)
            picture("Both pages taken")
            sleep(5)
            XCTAssertEqual(pages(in: page), before + 2, "The same two pages were taken twice.")
            auto(false, in: page)
            XCUIDevice.shared.orientation = .portrait
            sleep(2)
        }
        one.tap()   // (the app remembers it)
        page.buttons["Done"].tap()
        guard UIDevice.current.userInterfaceIdiom == .phone else { return }
        XCTAssertTrue(page.otherElements["Page \(before + 2)"].waitForExistence(timeout: 600), "The book's second page was never clean.")
        XCTAssertFalse(page.otherElements["Page \(before + 3)"].exists, "The book's photo made more than two pages.")
        picture("Both pages clean")
    }

    // An iPhone's camera screen stays upright, and each button turns where it stands (Doop frame 7h).
    private func theButtonsTurnWhereTheyStand(in page: XCUIElement) {
        let done = page.buttons["Done"], upright = done.frame, shutter = page.buttons["Take a photo"].frame
        XCTAssertGreaterThan(upright.width, upright.height)
        for (name, orientation) in [("On its left side", UIDeviceOrientation.landscapeLeft), ("End over end", .landscapeRight)] {
            XCUIDevice.shared.orientation = orientation
            wait(for: [expectation(for: NSPredicate { _, _ in done.frame.height > done.frame.width }, evaluatedWith: nil)], timeout: 30)
            sleep(2)
            picture(name)
            XCTAssertGreaterThan(app.frame.height, app.frame.width, "The iPhone's screen turned.")
            XCTAssertEqual(page.buttons["Take a photo"].frame.midX, shutter.midX, accuracy: 2, "The round button moved.")
            XCTAssertGreaterThan(done.frame.midX, shutter.midX, "Done left its side of the phone.")
        }
        XCUIDevice.shared.orientation = .portrait
        wait(for: [expectation(for: NSPredicate { _, _ in done.frame.width > done.frame.height }, evaluatedWith: nil)], timeout: 30)
        picture("Upright again")
        done.tap()
        XCTAssertTrue(page.buttons["Take a photo"].waitForNonExistence(timeout: 60), "Done didn't close the camera.")
    }

    // How the looking for the page went at the last photo (ScannerCameraPlugin.swift, looks: only on a pretend device, and nowhere
    // on the screen).
    private func lookedFor(in page: XCUIElement) -> String {
        let said = NSPredicate(format: "identifier CONTAINS 'screen turned'")
        wait(for: [expectation(for: said, evaluatedWith: page)], timeout: 60)
        print("MEASURED: \(page.identifier)")
        return page.identifier
    }

    // How the camera says the screen stood at the last photo, once that many are kept.
    private func turned(in page: XCUIElement, after photos: Int) -> Int {
        find(page.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", photos == 1 ? "1 page" : "\(photos) pages")).firstMatch, "the count of \(photos)", within: 60)
        let words = lookedFor(in: page)
        guard let start = words.range(of: "screen turned ")?.upperBound, let end = words[start...].firstIndex(of: "°") else { return -1 }
        return Int(words[start..<end]) ?? -1
    }

    // MARK: - Helpers

    private func autoButton(in page: XCUIElement) -> XCUIElement {
        page.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH 'Auto: '")).firstMatch
    }

    // One of the two Pages buttons. (A button that is one of a choice is not among iOS's plain buttons.)
    private func choice(_ words: String, in page: XCUIElement) -> XCUIElement {
        page.descendants(matching: .any).matching(NSPredicate(format: "label == %@", words)).firstMatch
    }

    // Auto on or off, whatever it was before (the app remembers it).
    private func auto(_ on: Bool, in page: XCUIElement) {
        let button = autoButton(in: page)
        find(button, "the Auto button", within: 60)
        if button.label.hasSuffix(on ? "off" : "on") { button.tap() }
        // (so long because an overloaded pretend iPad once took 19 seconds only to find the button again: Dec 26, 2026)
        wait(for: [expectation(for: NSPredicate(format: "label == %@", on ? "Auto: on" : "Auto: off"), evaluatedWith: button)], timeout: 60)
    }

    // How many pages the camera screen says the piece has.
    private func pages(in page: XCUIElement) -> Int {
        let count = page.staticTexts.matching(NSPredicate(format: "label MATCHES '[0-9]+ pages?.*'")).firstMatch
        return count.exists ? Int(count.label.prefix { $0.isNumber }) ?? 0 : 0
    }

    private func openANewPiece() -> XCUIElement {
        app.launch()
        let page = app.webViews.firstMatch
        find(page.links["New piece"], "the Library's New piece button", within: 60)
        picture("Library")
        page.links["New piece"].tap()
        // (a pretend device that is still starting can lose the very first tap; Dec 24, 2026, once in six runs)
        if !page.textFields["Title"].waitForExistence(timeout: 10) {
            print("MEASURED: the first tap on New piece was lost; tapping again")
            page.links["New piece"].tap()
        }
        find(page.textFields["Title"], "the title's box")
        return page
    }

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

    // Edit page's Undo and Redo, touched after the device was turned: says whether each touch arrived.
    private func touchAfterTurning(_ undo: XCUIElement, _ name: String, in page: XCUIElement) {
        let redo = page.buttons["Redo"]
        for (button, words) in [(undo, "Undo"), (redo, "Redo")] {
            for turn in 1...3 {
                print("MEASURED: \(name): touch \(turn) on \(words) at \(button.frame) in \(app.frame)")
                button.tap()
                sleep(2)
                if !button.isEnabled { break }
                XCTAssertLessThan(turn, 3, "\(name): \(words) can't be touched.")
            }
        }
    }

    // Waits until the camera screen's shutter may be pressed.
    private func ready(_ shutter: XCUIElement) {
        wait(for: [expectation(for: NSPredicate(format: "isEnabled == true"), evaluatedWith: shutter)], timeout: 60)
    }

    // How many pixels of the screen have the outline's clear green (scanner.css, --scanner-outline); nothing else on it does.
    private func outlinePixels() -> Int {
        guard let screen = XCUIScreen.main.screenshot().image.cgImage else { return 0 }
        let wide = screen.width, high = screen.height
        var pixels = [UInt8](repeating: 0, count: 4 * wide * high)
        CGContext(data: &pixels, width: wide, height: high, bitsPerComponent: 8, bytesPerRow: 4 * wide, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)?
            .draw(screen, in: CGRect(x: 0, y: 0, width: wide, height: high))
        var green = 0
        for start in stride(from: 0, to: pixels.count, by: 4) {
            let redPart = Int(pixels[start]), greenPart = Int(pixels[start + 1])
            if greenPart > 150, greenPart > redPart + 80 { green += 1 }
        }
        print("MEASURED: \(green) pixels of the outline on the screen")
        return green
    }

    // Closes Apple's Share menu: its × where it has one, else a tap above it.
    private func close() {
        let cross = app.buttons["Close"]
        if cross.exists { cross.tap() } else { app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.25)).tap() }
        XCTAssertTrue(app.otherElements["ActivityListView"].waitForNonExistence(timeout: 20), "The Share menu stayed open.")
    }

    private var part = "", pictures = 0   // (the two tests' pictures lie in one folder)

    private func picture(_ name: String) {
        pictures += 1
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = "\(part)\(pictures) \(name)"
        shot.lifetime = .keepAlways
        add(shot)
    }
}
