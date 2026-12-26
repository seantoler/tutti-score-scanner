// HeldWay.swift: which way an iPhone is held over the page, also while it lies flat above it (Doop frame 7h, Dec 26, 2026).
// The Android app's HeldWay.kt, which says how it works: change both or neither. Numbers only, so it can be tested on its own
// (ios/App/AppTests/CameraNumbersTest.swift).

import Foundation

struct HeldWay {
    /// How the phone is held, in quarter turns as PhotoTurn counts them; at first, the way the screen stands.
    private(set) var turn: Int

    private typealias Direction = (x: Double, y: Double)

    /// Held up: tilted at least 45 degrees from flat.
    private static let steep = 0.7
    /// Lying on its glass, more or less: it says nothing.
    private static let faceDown = -0.5
    /// The phone looks ahead within 60 degrees.
    private static let looksAhead = 0.5
    /// A sideways lean that looks elsewhere is believed after this many seconds.
    private static let believedAfter = 4.0
    /// A new way must last this many seconds.
    private static let settles = 0.25
    /// Seconds in which "ahead" follows a slowly turning phone (most of the way).
    private static let followsIn = 4.0
    private static let longestStep = 0.2
    /// Turned more slowly than this (radians a second, about 3 degrees), the phone is at rest.
    private static let rests = 0.05

    private var ahead: Direction?
    private var last: Double?
    private var lastFlat: Double?   // (how far it was turned at the last reading, lying flat)
    private var steepSince: Double?
    private var wanted: Int
    private var wantedSince = 0.0

    init(turn: Int) {
        self.turn = turn
        wanted = turn
    }

    /// A reading of the phone's place in the room. `r`: nine numbers, row by row, that turn a direction on the phone (to its
    /// right, to its top, out of its glass) into one in the room (two along the floor, then up). `time`: in seconds.
    /// `turning`: how fast the phone is being turned, in radians a second.
    mutating func next(_ r: [Double], time: Double, turning: Double) {
        let passed = last.map { min(Self.longestStep, time - $0) } ?? 0
        last = time
        let isSteep = hypot(r[6], r[7]) >= Self.steep
        if !isSteep { steepSince = nil } else if steepSince == nil { steepSince = time }
        if r[8] < Self.faceDown { return }
        let look = Self.along(-r[2], -r[5])
        guard let before = ahead ?? (isSteep ? look : upSide(r)) else { return }
        ahead = before
        let says = isSteep ? heldUp(r, look, before, time) : flat(r, before, passed, turning)
        if says != wanted {
            wanted = says
            wantedSince = time
        }
        if says != turn, time - wantedSince >= Self.settles { turn = says }
    }

    private mutating func heldUp(_ r: [Double], _ look: Direction?, _ before: Direction, _ time: Double) -> Int {
        lastFlat = nil
        let says = PhotoTurn.of(degrees: Self.degrees(-r[6], r[7]), screen: turn, before: turn)
        let isAhead = look.map { $0.x * before.x + $0.y * before.y >= Self.looksAhead } ?? false
        if says != turn, !isAhead, time - (steepSince ?? time) < Self.believedAfter { return turn }
        if let look { ahead = look }
        return says
    }

    private mutating func flat(_ r: [Double], _ before: Direction, _ passed: Double, _ turning: Double) -> Int {
        let right = before.x * r[0] + before.y * r[3], top = before.x * r[1] + before.y * r[4]
        let turned = Self.degrees(-right, top)
        if let lastFlat, turning < Self.rests {
            ahead = Self.turned(before, by: lastFlat - turned)
            return PhotoTurn.of(degrees: lastFlat, screen: turn, before: turn)
        }
        lastFlat = turned
        // A person who walks round the page slowly takes "ahead" along: it follows the way the phone is held.
        let off = (turned + 90 * Double(turn) + 180).truncatingRemainder(dividingBy: 360) - 180
        if abs(off) < 45 { ahead = Self.turned(before, by: -off * passed / Self.followsIn) }
        return PhotoTurn.of(degrees: turned, screen: turn, before: turn)
    }

    // Flat from the start: the side of the phone that is up on the screen points ahead.
    private func upSide(_ r: [Double]) -> Direction? {
        let (right, top): (Double, Double)
        switch turn {
        case 1: (right, top) = (1, 0)
        case 2: (right, top) = (0, -1)
        case 3: (right, top) = (-1, 0)
        default: (right, top) = (0, 1)
        }
        return Self.along(right * r[0] + top * r[1], right * r[3] + top * r[4])
    }

    private static func turned(_ from: Direction, by degrees: Double) -> Direction {
        let by = degrees * .pi / 180
        return (x: from.x * cos(by) - from.y * sin(by), y: from.x * sin(by) + from.y * cos(by))
    }

    private static func along(_ x: Double, _ y: Double) -> Direction? {
        let long = hypot(x, y)
        guard long >= 0.2 else { return nil }
        return (x: x / long, y: y / long)
    }

    // Clockwise from upright, 0 to 360, in whole degrees as on Android.
    private static func degrees(_ right: Double, _ top: Double) -> Double {
        let turned = (atan2(right, top) * 180 / .pi).rounded()
        return turned < 0 ? turned + 360 : turned
    }
}
