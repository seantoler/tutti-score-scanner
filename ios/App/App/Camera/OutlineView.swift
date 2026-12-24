// OutlineView.swift: the outline round the page, over the camera's picture and under the level guide (the Android app's
// OutlineView.kt). It draws what PageLooker found at every refresh of the screen, gliding from one look to the next
// (OutlineGlide.c), and stops drawing once nothing moves. Its color and thickness come from the app's style sheet.

import UIKit

final class OutlineView: UIView {
    private let glide = outline_glide_new()
    private let line = CAShapeLayer()
    private var refresh: CADisplayLink?
    private var picture = CGSize(width: 1, height: 1)
    private var drawn = [Float](repeating: 0, count: Int(OUTLINE_NUMBERS))

    init(color: UIColor, thickness: Double) {
        super.init(frame: .zero)
        isUserInteractionEnabled = false
        clipsToBounds = true
        line.strokeColor = color.cgColor
        line.lineWidth = thickness
        line.lineJoin = .round
        line.fillColor = nil
        layer.addSublayer(line)
    }

    @available(*, unavailable) required init?(coder: NSCoder) { nil }

    deinit { outline_glide_free(glide) }

    /// A look is done: the outline as shares of the upright picture, or nil for none; the picture's proportions; and when the
    /// camera's frame was there (seconds, on the clock that the screen's refreshes are timed by too).
    func show(_ outline: [Float]?, wide: Int, high: Int, frameAt: Double) {
        picture = CGSize(width: wide, height: high)
        outline_glide_look(glide, outline, frameAt, CACurrentMediaTime(), Int32(wide), Int32(high))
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
            return rest()
        }
        // the picture fills this view, its middle in the view's middle, as the camera's own layer shows it
        let scale = max(bounds.width / picture.width, bounds.height / picture.height)
        let wide = picture.width * scale, high = picture.height * scale, left = (bounds.width - wide) / 2, top = (bounds.height - high) / 2
        let path = CGMutablePath()
        path.addLines(between: stride(from: 0, to: drawn.count, by: 2).map { CGPoint(x: left + CGFloat(drawn[$0]) * wide, y: top + CGFloat(drawn[$0 + 1]) * high) })
        path.closeSubpath()
        line.path = path
        if !outline_glide_moves(glide, link.timestamp) { rest() }
    }
}
