// PhotoTurn.swift: which way up a photo is kept, from how the iPhone or iPad is held (the Android app's PhotoTurn.kt).
// Numbers only, nothing of the camera, so it can be tested on its own (ios/App/AppTests/CameraNumbersTest.swift).

import Foundation

enum PhotoTurn {
    /// The photo's turn in quarter turns, counted as the Android app counts them: 0 upright, 1 the device turned left (its
    /// top to the left), 2 upside down, 3 turned right.
    ///
    /// `degrees`: how far the device is turned clockwise from upright, or nil when it lies too flat to tell. `screen`: the way
    /// the screen stands. `before`: the photo's turn up to now. Flat above the page the photo goes the way the screen does.
    static func of(degrees: Double?, screen: Int, before: Int) -> Int {
        guard let degrees else { return screen }
        switch Int(degrees.rounded()) % 360 {
        case 60...119: return 3
        case 150...209: return 2
        case 240...299: return 1
        case 330...359, 0...29: return 0
        default: return before   // (between two of them: no change yet)
        }
    }

    /// How far the device is turned clockwise from upright (0 to 360), from the pull of gravity along its right side (`x`)
    /// and toward its top (`y`), each at most 1; nil within about 27 degrees of lying flat.
    static func degrees(x: Double, y: Double) -> Double? {
        guard hypot(x, y) > 0.45 else { return nil }
        let turned = atan2(x, -y) * 180 / .pi
        return turned < 0 ? turned + 360 : turned
    }

    /// The clockwise turn, in degrees, that sets the camera's own picture upright: it lies on its side when the device stands.
    static func cameraDegrees(_ turn: Int) -> Int { (450 - 90 * turn) % 360 }

    /// The part of a box that is filled from its foot up, as far as `share`, for a phone held so many quarter turns: its foot
    /// is the side that is down, whichever side of the screen that is.
    static func filled(_ box: CGRect, share: CGFloat, turn: Int) -> CGRect {
        let wide = share * box.width, high = share * box.height
        switch turn {
        case 1: return CGRect(x: box.minX, y: box.minY, width: wide, height: box.height)
        case 2: return CGRect(x: box.minX, y: box.minY, width: box.width, height: high)
        case 3: return CGRect(x: box.maxX - wide, y: box.minY, width: wide, height: box.height)
        default: return CGRect(x: box.minX, y: box.maxY - high, width: box.width, height: high)
        }
    }
}
