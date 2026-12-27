// CameraNumbersTest.swift: tests for the camera screen's arithmetic (PhotoTurn.swift, HeldWay.swift, Level.swift), the same cases as
// the Android app's (LevelTest.kt, PhotoTurnTest.kt, HeldWayTest.kt). Run on GitHub with ScannerTest.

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

    func testThePageFillsFromTheSideThatIsDown() {
        let filled = [0, 1, 2, 3].map { PhotoTurn.filled(CGRect(x: 10, y: 20, width: 100, height: 200), share: 0.25, turn: $0) }
        XCTAssertEqual(filled[0], CGRect(x: 10, y: 170, width: 100, height: 50))
        XCTAssertEqual(filled[1], CGRect(x: 10, y: 20, width: 25, height: 200))
        XCTAssertEqual(filled[2], CGRect(x: 10, y: 20, width: 100, height: 50))
        XCTAssertEqual(filled[3], CGRect(x: 85, y: 20, width: 25, height: 200))
    }

    // MARK: - Which way a phone is held, also flat above the page

    /// How a phone is held, in degrees: the person faces `faces`, the phone is raised from flat by `raised`, turned left on its
    /// own glass by `spun`, and leans over to its right by `leans`.
    private struct Pose: Equatable {
        var faces = 0.0, raised = 0.0, spun = 0.0, leans = 0.0

        func toward(_ to: Pose, _ share: Double) -> Pose {
            func between(_ a: Double, _ b: Double) -> Double { a + (b - a) * min(1, share) }
            return Pose(faces: between(faces, to.faces), raised: between(raised, to.raised), spun: between(spun, to.spun), leans: between(leans, to.leans))
        }

        var reading: [Double] {
            func times(_ a: [Double], _ b: [Double]) -> [Double] {
                (0..<9).map { at in
                    let row = at / 3 * 3, column = at % 3
                    return a[row] * b[column] + a[row + 1] * b[3 + column] + a[row + 2] * b[6 + column]
                }
            }
            func part(_ degrees: Double) -> (cos: Double, sin: Double) { (cos(degrees * .pi / 180), sin(degrees * .pi / 180)) }
            func aboutUp(_ degrees: Double) -> [Double] { let by = part(degrees); return [by.cos, -by.sin, 0, by.sin, by.cos, 0, 0, 0, 1] }
            let lean = part(leans), raise = part(raised)
            let aboutTop: [Double] = [lean.cos, 0, lean.sin, 0, 1, 0, -lean.sin, 0, lean.cos]
            let aboutRight: [Double] = [1, 0, 0, 0, raise.cos, -raise.sin, 0, raise.sin, raise.cos]
            return times(times(aboutUp(faces), aboutTop), times(aboutRight, aboutUp(spun)))
        }
    }

    // Goes from pose to pose, half a second each, stays for the seconds given, and says how the phone was held at the end of each.
    private func held(_ steps: [(seconds: Double, to: Pose)], screen: Int = 0) -> [Int] {
        var way = HeldWay(turn: screen), time = 0.0, from = steps[0].to
        return steps.map { step in
            let readings = Int(step.seconds * 50)
            for at in 1...readings {
                time += 0.02
                let share = Double(at) / Double(min(readings, 25))
                way.next(from.toward(step.to, share).reading, time: time, turning: share <= 1 && step.to != from ? 1 : 0)
            }
            from = step.to
            return way.turn
        }
    }

    func testFlatOverTheBookAQuarterTurnIsNoticedBothWays() {
        XCTAssertEqual(held([(1, Pose(raised: 70)), (1, Pose()), (1, Pose(spun: 90)), (1, Pose()), (1, Pose(spun: -90))]), [0, 0, 1, 0, 3])
    }

    func testAPhoneHeldSidewaysStaysSoForAMinute() {
        XCTAssertEqual(held([(1, Pose()), (1, Pose(spun: -90)), (60, Pose(spun: -90)), (1, Pose())]), [0, 3, 3, 0])
    }

    func testTurnedWhileUprightAndThenLaidFlat() {
        XCTAssertEqual(held([(1, Pose(raised: 70)), (1, Pose(raised: 70, spun: 90)), (1, Pose(spun: 90)), (1, Pose())]), [0, 1, 1, 0])
    }

    func testALeanOnTheWayToThePageIsNotATurnUnlessItLasts() {
        for leans in [55.0, -55] {
            XCTAssertEqual(held([(1, Pose(raised: 60)), (1, Pose()), (3, Pose(leans: leans)), (1, Pose())]), [0, 0, 0, 0])
        }
        XCTAssertEqual(held([(1, Pose(raised: 60)), (1, Pose()), (6, Pose(leans: 55))]), [0, 0, 3])
    }

    func testAPersonWhoTurnsRoundTakesThePhoneAlong() {
        XCTAssertEqual(held([(1, Pose(raised: 70)), (1, Pose(faces: 90, raised: 70)), (1, Pose(faces: 90)), (1, Pose(faces: 90, spun: 90))]), [0, 0, 0, 1])
        XCTAssertEqual(held([0, 15, 30, 45, 60].map { (seconds: 4.0, to: Pose(faces: $0)) }), [0, 0, 0, 0, 0])
    }

    func testAPhoneAtRestIsHeldAsBeforeHoweverItsReadingsDrift() {
        var way = HeldWay(turn: 0)
        for at in 0...1000 {
            way.next(Pose(faces: 0.4 * Double(at)).reading, time: 0.02 * Double(at), turning: 0.01)
            XCTAssertEqual(way.turn, 0)
        }
        // (and a turn after that still counts)
        for at in 1...50 { way.next(Pose(faces: 400, spun: 1.8 * Double(at)).reading, time: 20 + 0.02 * Double(at), turning: 1.5) }
        XCTAssertEqual(way.turn, 1)
    }

    func testOpenedSidewaysUpsideDownOrFlat() {
        XCTAssertEqual(held([(1, Pose(raised: 70, spun: 90)), (1, Pose(raised: 10, spun: 90))]), [1, 1])
        XCTAssertEqual(held([(1, Pose(raised: 70)), (1, Pose(raised: 70, spun: 180))]), [0, 2])
        XCTAssertEqual(held([(1, Pose()), (1, Pose(spun: -90))], screen: 1), [1, 0])
        XCTAssertEqual(held([(1, Pose()), (1, Pose(spun: 90))], screen: 3), [3, 0])
    }
}
