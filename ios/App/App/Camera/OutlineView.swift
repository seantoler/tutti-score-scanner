// OutlineView.swift: the outline round the page, over the camera's picture and under the level guide (the Android app's
// OutlineView.kt). It draws what PageLooker found at every refresh of the screen, gliding from one look to the next
// (OutlineGlide.c), and stops drawing once nothing moves. Before a photo takes itself the page fills with color from its foot
// up (Doop frame 7b), also on an iPhone held sideways, whose screen doesn't turn. Colors and thickness come from the app's style sheet.

import UIKit

final class OutlineView: UIView {
    /// The color rises on for so many seconds at most without a look.
    private static let ahead = 0.15

    private let glide = outline_glide_new()
    private let line = CAShapeLayer(), fill = CAShapeLayer(), risen = CALayer()   // (risen: the part of the page that the color has reached)
    private var filled: Float = 0, filledAt = 0.0, turn = 0
    private var refresh: CADisplayLink?
    private var picture = CGSize(width: 1, height: 1)
    private var drawn = [Float](repeating: 0, count: Int(OUTLINE_NUMBERS))

    init(color: UIColor, fillColor: UIColor?, thickness: Double) {
        super.init(frame: .zero)
        isUserInteractionEnabled = false
        clipsToBounds = true
        line.strokeColor = color.cgColor
        line.lineWidth = thickness
        line.lineJoin = .round
        line.fillColor = nil
        fill.fillColor = fillColor?.cgColor
        risen.backgroundColor = UIColor.black.cgColor
        fill.mask = risen
        layer.addSublayer(fill)
        layer.addSublayer(line)
    }

    @available(*, unavailable) required init?(coder: NSCoder) { nil }

    deinit { outline_glide_free(glide) }

    /// A look is done; and how much of the page is to be filled, 0 to 1 (0 while Auto is off). `turn`: which way up is, in
    /// quarter turns (PhotoTurn).
    func show(_ look: Look, filled: Float, turn: Int) {
        picture = CGSize(width: look.wide, height: look.high)
        self.filled = filled
        self.turn = turn
        filledAt = CACurrentMediaTime()
        outline_glide_look(glide, look.outline, look.frameAt, filledAt, Int32(look.wide), Int32(look.high))
        guard refresh == nil, window != nil else { return }
        let link = CADisplayLink(target: self, selector: #selector(draw(at:)))
        link.add(to: .main, forMode: .common)   // (.common: also while a finger moves something on the page)
        refresh = link
    }

    // (a display link keeps what it calls alive, so it must end when this view goes)
    override func willMove(toWindow window: UIWindow?) {
        super.willMove(toWindow: window)
        if window == nil { rest() }
    }

    private func rest() {
        refresh?.invalidate()
        refresh = nil
    }

    @objc private func draw(at link: CADisplayLink) {
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        defer { CATransaction.commit() }
        guard outline_glide_at(glide, link.timestamp, &drawn) else {
            line.path = nil
            fill.path = nil
            return rest()
        }
        // the picture fills this view, its middle in the view's middle, as the camera's own layer shows it
        let scale = max(bounds.width / picture.width, bounds.height / picture.height)
        let wide = picture.width * scale, high = picture.height * scale, left = (bounds.width - wide) / 2, top = (bounds.height - high) / 2
        let path = CGMutablePath()
        let points = stride(from: 0, to: drawn.count, by: 2).map { CGPoint(x: left + CGFloat(drawn[$0]) * wide, y: top + CGFloat(drawn[$0 + 1]) * high) }
        path.addLines(between: points)
        path.closeSubpath()
        line.path = path
        // (between two looks the color rises on at its own pace, so it doesn't climb in steps)
        let rising = filled > 0 && filled < 1, onward = min(Self.ahead, max(0, link.timestamp - filledAt)) / AUTO_HOLD
        let share = CGFloat(rising ? min(1, Double(filled) + onward) : Double(filled))
        fill.path = share > 0 ? path : nil
        risen.frame = PhotoTurn.filled(path.boundingBoxOfPath, share: share, turn: turn)
        if !rising, !outline_glide_moves(glide, link.timestamp) { rest() }
    }
}
