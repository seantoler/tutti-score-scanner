// LevelView.swift: the level guide over the camera's picture (the Android app's LevelView.kt). Two crosses, as in Google's
// camera: one stays in the picture's middle, the other marks the spot straight below the device and moves with the picture as
// it tilts. Brought together, the device is flat above the page, and they turn one color.

import UIKit

/// The guide's colors, from the app's own style sheet (scanner.css, .scanner-camera-native).
struct LevelColors {
    var mark: UIColor
    var level: UIColor
    var shade: UIColor
}

final class LevelView: UIView {
    /// The lens's length as a share of the picture's long side (a phone's main camera is about 0.75).
    var focalShare = 0.75

    /// The way the screen stands, as PhotoTurn counts.
    var quarterTurns = 0

    private static let arm = 14.0, armLevel = 18.0, smooth = 0.7

    private let colors: LevelColors
    private let middle = CrossLayer(), below = CrossLayer()
    private var gravity: (x: Double, y: Double, z: Double)?
    private var level = false

    init(colors: LevelColors) {
        self.colors = colors
        super.init(frame: .zero)
        isUserInteractionEnabled = false
        layer.addSublayer(middle)
        layer.addSublayer(below)
        middle.isHidden = true
        below.isHidden = true
    }

    @available(*, unavailable) required init?(coder: NSCoder) { nil }

    /// What the gravity sensor reads now.
    func show(x: Double, y: Double, z: Double) {
        // Smoothed a little: a hand's shake would make the cross tremble.
        let keep = gravity == nil ? 0 : Self.smooth, last = gravity ?? (0, 0, 0)
        let now = (x: keep * last.x + (1 - keep) * x, y: keep * last.y + (1 - keep) * y, z: keep * last.z + (1 - keep) * z)
        gravity = now
        let place = Level.straightDown(x: now.x, y: now.y, z: now.z, quarterTurns: quarterTurns, focal: focalShare * max(bounds.width, bounds.height))
        // (moved at once: left to itself, a layer glides to each new place and falls behind)
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        defer { CATransaction.commit() }
        guard let place, place.tilted <= Level.shownUpTo else {
            middle.isHidden = true
            below.isHidden = true
            level = false
            return
        }
        level = Level.isLevel(place.tilted, wasLevel: level)
        let center = CGPoint(x: bounds.midX, y: bounds.midY)
        middle.isHidden = false
        middle.position = center
        middle.draw(arm: level ? Self.armLevel : Self.arm, ink: level ? colors.level : colors.mark, shade: colors.shade)
        below.isHidden = level
        below.position = CGPoint(x: center.x + place.right, y: center.y + place.down)
        below.draw(arm: Self.arm, ink: colors.mark, shade: colors.shade)
    }
}

/// One cross: a wider dark line under a light one, so that it shows on white paper and on a dark table alike.
private final class CrossLayer: CALayer {
    private let under = CAShapeLayer(), over = CAShapeLayer()
    private var arm = 0.0

    override init() {
        super.init()
        for (line, width) in [(under, 4.5), (over, 2.0)] {
            line.lineWidth = width
            line.lineCap = .round
            line.fillColor = nil
            addSublayer(line)
        }
    }

    override init(layer: Any) { super.init(layer: layer) }

    @available(*, unavailable) required init?(coder: NSCoder) { nil }

    func draw(arm: Double, ink: UIColor, shade: UIColor) {
        under.strokeColor = shade.cgColor
        over.strokeColor = ink.cgColor
        guard arm != self.arm else { return }
        self.arm = arm
        let cross = CGMutablePath()
        cross.move(to: CGPoint(x: -arm, y: 0))
        cross.addLine(to: CGPoint(x: arm, y: 0))
        cross.move(to: CGPoint(x: 0, y: -arm))
        cross.addLine(to: CGPoint(x: 0, y: arm))
        under.path = cross
        over.path = cross
    }
}
