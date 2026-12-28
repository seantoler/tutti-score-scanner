// BothPages.swift: PageLooker's look at an open book, both its pages at once (Doop frame 7k; the Android app's BothPages.kt, which
// says why). Each half of the frame is made ready by a FrameReader of its own, the page-corner model looks at one half in each
// look, in turn, and TwoPages (../Outline/TwoPages.c) follows both pages up to the fold they share.
//
// An iPhone held sideways gives its frames and draws its screen as if it were upright, so the frame is turned here the way it
// is held, and the outlines are turned back at the end.

import Foundation

final class BothPages {
    /// What one look came to: both pages as one sheet (as the person sees it), the two calmed outlines (as the screen has them), and
    /// whether the fold is lined up.
    struct Seen {
        var sheet: [Float]?
        var shown: [[Float]?]
        var linedUp: Bool
    }

    private let left = frame_reader_new(), right = frame_reader_new(), whole = frame_reader_new()
    private var pages: OpaquePointer?
    private var calm: [OpaquePointer?] = [nil, nil]
    private var size: (Int32, Int32) = (0, 0)
    private var held = 0
    private var looksLeft = false

    deinit {
        for reader in [left, right, whole] { frame_reader_free(reader) }
        clear()
    }

    private func clear() {
        two_pages_free(pages)
        for follower in calm { outline_follower_free(follower) }
    }

    /// The whole picture as the person sees it, for AutoShutter.
    var gray: UnsafePointer<UInt8>? { frame_reader_gray(whole) }
    var width: Int32 { frame_reader_width(whole) }
    var height: Int32 { frame_reader_height(whole) }

    /// The frame's turn for the person, whose iPhone's top is to the left (1) or to the right (3) while the screen stays as it is.
    static func forThePerson(turn: Int, up: Int) -> Int { (turn + 360 - 90 * up) % 360 }

    /// Whether the picture is wider than tall for the person. `turn`: the clockwise degrees that set the frame upright on the
    /// screen; `up`: how an iPhone is held, in quarter turns (PhotoTurn).
    static func isWide(wide: Int, high: Int, turn: Int, up: Int) -> Bool { (wide > high) != (forThePerson(turn: turn, up: up) % 180 != 0) }

    /// Looks at a frame (blue first, as Apple's cameras give it): nil when it is too small to use. `model` looks at the picture made
    /// for it and answers the corners, or nil for no page.
    func look(at pixels: UnsafePointer<UInt8>, stride: Int, wide: Int, high: Int, turn: Int, up: Int, time: Double,
              picture: UnsafeMutablePointer<Float>?, model: () throws -> [Float]?) throws -> Seen? {
        let turned = Int32(Self.forThePerson(turn: turn, up: up)), half: Float = 0.5 + TWO_PAGES_PAST
        looksLeft.toggle()
        func read(_ reader: OpaquePointer?, _ from: Float, _ to: Float, _ picture: UnsafeMutablePointer<Float>?) -> Bool {
            frame_reader_read_part(reader, pixels, Int32(stride), Int32(wide), Int32(high), turned, true, from, to, picture)
        }
        guard read(left, 0, half, looksLeft ? picture : nil), read(right, 1 - half, 1, looksLeft ? nil : picture), read(whole, 0, 1, nil) else { return nil }
        if size != (width, height) || held != up {
            size = (width, height)
            held = up
            clear()
            pages = two_pages_new(frame_reader_width(left), frame_reader_height(left), width, height)
            calm = [outline_follower_new(width, height), outline_follower_new(width, height)]
        }
        let corners = try model()
        var one = [Float](repeating: 0, count: Int(OUTLINE_NUMBERS)), two = one, sheet = one
        var found = [false, false]
        two_pages_next(pages, frame_reader_gray(left), looksLeft ? corners : nil, frame_reader_gray(right), looksLeft ? nil : corners, gray, time, &one, &two, &found)
        let both = found[0] && found[1]
        if both { two_pages_together(one, two, &sheet) }
        let shown = zip(calm, [found[0] ? one : nil, found[1] ? two : nil]).map { follower, read -> [Float]? in
            var outline = [Float](repeating: 0, count: Int(OUTLINE_NUMBERS))
            return outline_follower_next(follower, read, time, &outline) ? Self.onTheScreen(outline, up: up) : nil
        }
        return Seen(sheet: both ? sheet : nil, shown: shown, linedUp: two_pages_lined_up(pages, time))
    }

    /// An outline's points from the picture as the person sees it to the picture as the screen has it.
    static func onTheScreen(_ outline: [Float], up: Int) -> [Float] {
        guard up != 0 else { return outline }
        var turned = outline
        for k in Swift.stride(from: 0, to: outline.count, by: 2) {
            let across = outline[k], down = outline[k + 1]
            switch up {
            case 1: (turned[k], turned[k + 1]) = (1 - down, across)
            case 2: (turned[k], turned[k + 1]) = (1 - across, 1 - down)
            default: (turned[k], turned[k + 1]) = (down, 1 - across)
            }
        }
        return turned
    }
}
