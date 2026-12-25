// CameraNumbersTest.swift: tests for the camera screen's arithmetic (PhotoTurn.swift, Level.swift), the same cases as the
// Android app's (LevelTest.kt, PhotoTurnTest.kt). Run on GitHub with ScannerTest.

import XCTest

final class CameraNumbersTest: XCTestCase {
    private func lifted(_ degrees: Double) -> (along: Double, down: Double) { (-sin(degrees * .pi / 180), -cos(degrees * .pi / 180)) }

    // MARK: - The level guide

    func testFlatAboveThePageTheCrossesMeet() throws {
        let spot = try XCTUnwrap(Level.straightDown(x: 0, y: 0, z: -1, quarterTurns: 0, focal: 1000))
        XCTAssertEqual(spot.right, 0, accuracy: 0.01)
        XCTAssertEqual(spot.down, 0, accuracy: 0.01)
        XCTAssertEqual(spot.tilted, 0, accuracy: 0.01)
    }

    func testTheTopLiftedLooksAheadSoStraightDownIsLowerInThePicture() throws {
        let pull = lifted(10), spot = try XCTUnwrap(Level.straightDown(x: 0, y: pull.along, z: pull.down, quarterTurns: 0, focal: 1000))
        XCTAssertEqual(spot.tilted, 10, accuracy: 0.01)
        XCTAssertEqual(spot.right, 0, accuracy: 0.01)
        XCTAssertEqual(spot.down, 1000 * tan(10 * .pi / 180), accuracy: 0.1)
    }

    func testTheRightSideLiftedPutsStraightDownToTheLeft() throws {
        let pull = lifted(5), spot = try XCTUnwrap(Level.straightDown(x: pull.along, y: 0, z: pull.down, quarterTurns: 0, focal: 1000))
        XCTAssertLessThan(spot.right, 0)
        XCTAssertEqual(spot.down, 0, accuracy: 0.01)
    }

    func testOnATurnedScreenTheDirectionsTurnToo() throws {
        // Turned a quarter to the left (the device's right side on top), its right side lifted is the picture's top lifted.
        let pull = lifted(5), spot = try XCTUnwrap(Level.straightDown(x: pull.along, y: 0, z: pull.down, quarterTurns: 1, focal: 1000))
        XCTAssertEqual(spot.right, 0, accuracy: 0.01)
        XCTAssertGreaterThan(spot.down, 0)
    }

    func testFacingUpwardThereIsNoStraightDown() { XCTAssertNil(Level.straightDown(x: 0, y: 0, z: 1, quarterTurns: 0, focal: 1000)) }

    func testOnceLevelItTakesALittleMoreToLoseIt() {
        XCTAssertTrue(Level.isLevel(0.9, wasLevel: false))
        XCTAssertFalse(Level.isLevel(1.3, wasLevel: false))
        XCTAssertTrue(Level.isLevel(1.3, wasLevel: true))
        XCTAssertFalse(Level.isLevel(1.7, wasLevel: true))
    }

    // MARK: - Which way up a photo is kept

    func testASidewaysLeanOnTheWayToThePageIsForgottenOnceTheDeviceIsFlat() {
        let leaning = PhotoTurn.of(degrees: 270, screen: 0, before: 0)
        XCTAssertEqual(leaning, 1)
        XCTAssertEqual(PhotoTurn.of(degrees: nil, screen: 0, before: leaning), 0)
        XCTAssertEqual(PhotoTurn.of(degrees: nil, screen: 1, before: 0), 1, "flat with a sideways screen, the photo is sideways too")
    }

    func testHeldUpEachWayThePhotoTurnsWithTheDevice() {
        for (degrees, turn) in [(5.0, 0), (350, 0), (359.8, 0), (90, 3), (180, 2), (270, 1)] {
            XCTAssertEqual(PhotoTurn.of(degrees: degrees, screen: 0, before: turn == 0 ? 3 : 0), turn, "\(degrees) degrees")
        }
    }

    func testBetweenTwoWaysNothingChanges() {
        XCTAssertEqual(PhotoTurn.of(degrees: 315, screen: 0, before: 1), 1)
        XCTAssertEqual(PhotoTurn.of(degrees: 45, screen: 0, before: 0), 0)
    }

    func testGravityTellsHowFarTheDeviceIsTurned() throws {
        XCTAssertEqual(try XCTUnwrap(PhotoTurn.degrees(x: 0, y: -1)), 0, accuracy: 0.01, "upright")
        XCTAssertEqual(try XCTUnwrap(PhotoTurn.degrees(x: 1, y: 0)), 90, accuracy: 0.01, "its right side down: turned right")
        XCTAssertEqual(try XCTUnwrap(PhotoTurn.degrees(x: 0, y: 1)), 180, accuracy: 0.01, "upside down")
        XCTAssertEqual(try XCTUnwrap(PhotoTurn.degrees(x: -1, y: 0)), 270, accuracy: 0.01, "its left side down: turned left")
        XCTAssertNil(PhotoTurn.degrees(x: 0.3, y: -0.3), "too flat to tell")
    }

    func testTheCamerasPictureIsSetUpright() {
        // (the camera's own picture stands upright when the device is turned a quarter to the left)
        XCTAssertEqual([0, 1, 2, 3].map(PhotoTurn.cameraDegrees), [90, 0, 270, 180])
    }
}
