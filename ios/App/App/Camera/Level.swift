// Level.swift: where straight down is in the camera's picture, worked out from the pull of gravity (the Android app's
// Level.kt). Numbers only, so it can be tested on its own (ios/App/AppTests/CameraNumbersTest.swift).

import Foundation

/// The spot straight below the device, from the picture's middle: `right` and `down` in the picture's points, and how far the
/// device is `tilted` from lying flat, in degrees.
struct StraightDown: Equatable {
    var right: Double
    var down: Double
    var tilted: Double
}

enum Level {
    /// The level is shown up to this tilt: past it the device is not being held over a page lying flat.
    static let shownUpTo = 25.0

    /// Level within this many degrees; once level, it stays so until `levelLost`, so the marks don't flicker.
    static let levelWithin = 1.0
    static let levelLost = 1.6

    /// Gravity as Apple gives it (`x` to the right of the upright device, `y` to its top, `z` out of its glass; lying flat
    /// on its back it reads 0, 0, -1) turned into the place in the picture, for a screen turned by `quarterTurns` (as PhotoTurn
    /// counts them) and a lens `focal` points long at the picture's shown size. Nil when the camera isn't facing down at all.
    static func straightDown(x: Double, y: Double, z: Double, quarterTurns: Int, focal: Double) -> StraightDown? {
        guard z < -0.01 else { return nil }
        // (which way is up along the glass, on the screen as it stands)
        let (right, up): (Double, Double)
        switch quarterTurns {
        case 1: (right, up) = (y, -x)
        case 2: (right, up) = (x, y)
        case 3: (right, up) = (-y, x)
        default: (right, up) = (-x, -y)
        }
        let tilted = atan2(hypot(right, up), -z) * 180 / .pi
        return StraightDown(right: focal * right / z, down: -focal * up / z, tilted: tilted)
    }

    static func isLevel(_ tilted: Double, wasLevel: Bool) -> Bool { tilted < (wasLevel ? levelLost : levelWithin) }
}
