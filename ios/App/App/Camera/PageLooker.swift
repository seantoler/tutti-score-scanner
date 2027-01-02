// PageLooker.swift: looks for the page in the camera's frames, one after another, as fast as the device can (the Android
// app's PageLooker.kt): FrameReader makes the frame small and upright, the page finder (PageCorners.c) marks the page
// in it, MarkedPage makes that an outline, OutlineFollower keeps the result calm, and AutoShutter says when a photo may
// take itself (all of them in C: ../Outline/).
// A frame that comes while one is still being looked at is passed over, so the outline is never behind by more than one look.
// Of an open book both pages are looked for, when the person says so (BothPages, by the page-corner model and the page's edges).
//
// It runs on a queue of its own, off the screen's; only `show` hands the answer on. No frame is ever kept.

import CoreVideo
import Foundation
import QuartzCore
import os

/// What the looking came to lately, for the test build's line under the picture.
struct LookFacts {
    var perSecond: Double
    var milliseconds: Double
    var found: Bool
}

/// One look's answer: the outlines to show (shares of the upright picture: x, y, x, y …), one for each page looked for, nil where
/// there is none; the picture's proportions, when its frame was there (seconds, the screen's clock), how the looking goes, and
/// what stands in the way of a photo (AUTO_LOOKING to AUTO_READY, or PageLooker's fold or sideways) with how far its wait has
/// come, 0 to 1.
struct Look {
    var outlines: [[Float]?]
    var wide: Int
    var high: Int
    var frameAt: Double
    var facts: LookFacts?
    var waitsFor = 0
    var filled: Float = 0
}

/// What the camera screen tells the looking: how fast the device turns (radians a second), whether the lens is at rest, that a
/// photo was taken, that the wait for one starts over, whether both pages of an open book are looked for, and how an iPhone is
/// held whose screen doesn't turn with it (quarter turns, PhotoTurn). Written on the main thread and read on the looking queue.
final class HowItIsHeld {
    private let lock = NSLock()
    private var speed: Float = 0, rests = true, taken = false, again = false, two = false, up = 0

    /// A reading of the gyroscope, some fifty a second: the fastest of the last moments counts, fading in about a tenth of one.
    func turns(at now: Double) { lock.withLock { speed = max(Float(now), 0.8 * speed) } }
    func lens(rests: Bool) { lock.withLock { self.rests = rests } }
    func photoTaken() { lock.withLock { taken = true } }
    func waitAgain() { lock.withLock { again = true } }
    func twoPages(_ on: Bool) { lock.withLock { two = on; again = true } }
    func stands(up: Int) { lock.withLock { self.up = up } }
    var turning: Float { lock.withLock { speed } }

    fileprivate var pages: (two: Bool, up: Int) { lock.withLock { (two, up) } }

    fileprivate func read() -> (turning: Float, lensRests: Bool, taken: Bool, again: Bool) {
        lock.withLock {
            defer { taken = false; again = false }
            return (speed, rests, taken, again)
        }
    }
}

final class PageLooker {
    /// The model is this sure, or there is no page.
    private static let sure: Float = 0.5
    private static let looksKept = 30

    /// What stands in the way of a photo of two pages, beside AutoShutter's reasons: the fold isn't lined up; the iPhone or iPad
    /// should be held sideways.
    static let fold = 8, sideways = 9

    private let show: (Look) -> Void
    private let reader = frame_reader_new()
    private var finder: OpaquePointer?, model: OpaquePointer?   // the page finder; the page-corner model, for two pages
    private let marked = marked_page_new()
    private var follower: OpaquePointer?
    private let auto = auto_shutter_new()
    private let both = BothPages()
    private let held: HowItIsHeld
    private var size: (Int32, Int32) = (0, 0)
    private var broken = false
    private var ended: [Double] = [], took: [Double] = []   // the last looks: when each ended and how long it took (seconds)

    /// `show` is called on the looking queue.
    init(held: HowItIsHeld, show: @escaping (Look) -> Void) {
        self.held = held
        self.show = show
    }

    deinit {
        page_corners_free(finder)
        page_corners_free(model)
        frame_reader_free(reader)
        marked_page_free(marked)
        outline_follower_free(follower)
        auto_shutter_free(auto)
    }

    /// A frame of the camera's (blue, green, red, one more), the clockwise turn that sets it upright, and when it was there.
    func look(at frame: CVPixelBuffer, turn: Int, frameAt: Double) {
        guard !broken else { return }
        do {
            try see(frame, turn: turn, frameAt: frameAt)
        } catch {
            // The camera is worth having without the outline: it is left out, and the log says why.
            Logger(subsystem: "TuttiScoreScanner", category: "PageLooker").error("The page can't be looked for: \(error)")
            broken = true
            show(Look(outlines: [nil], wide: 1, high: 1, frameAt: frameAt, facts: nil))
        }
    }

    private func see(_ frame: CVPixelBuffer, turn: Int, frameAt: Double) throws {
        let began = CACurrentMediaTime()
        let pages = held.pages
        if pages.two {
            if model == nil { model = try Self.readModel("page-corners", "ort") }
            guard let model else { return }
            return try seeBoth(frame, turn: turn, up: pages.up, frameAt: frameAt, began: began, model: model)
        }
        if finder == nil { finder = try Self.readModel("page-finder", "onnx") }
        guard let finder else { return }
        guard CVPixelBufferLockBaseAddress(frame, .readOnly) == kCVReturnSuccess else { return }
        let read = CVPixelBufferGetBaseAddress(frame).map { pixels in
            frame_reader_read(reader, pixels.assumingMemoryBound(to: UInt8.self), Int32(CVPixelBufferGetBytesPerRow(frame)),
                              Int32(CVPixelBufferGetWidth(frame)), Int32(CVPixelBufferGetHeight(frame)), Int32(turn), true, page_corners_picture(finder))
        }
        CVPixelBufferUnlockBaseAddress(frame, .readOnly)
        guard read == true else { throw CameraProblem("The camera's frames are too small.") }
        let wide = frame_reader_width(reader), high = frame_reader_height(reader)
        if size != (wide, high) {
            size = (wide, high)
            outline_follower_free(follower)
            follower = outline_follower_new(wide, high)
            outline_follower_hold_back(follower)
        }
        var places = [Float](repeating: 0, count: Int(PAGE_PLACES * PAGE_PLACES))
        guard page_finder_look(finder, &places) else { throw CameraProblem("The page finder couldn't look.") }
        var seen = [Float](repeating: 0, count: Int(OUTLINE_NUMBERS)), shown = seen
        let outline: [Float]? = marked_page_next(marked, places, wide, high, frameAt, &seen) ? seen : nil
        let showing = outline_follower_next(follower, outline, frameAt, &shown)
        let waitsFor = waits(frame_reader_gray(reader), wide, high, outline, frameAt)
        show(Look(outlines: [showing ? shown : nil], wide: Int(wide), high: Int(high), frameAt: frameAt, facts: count(from: began, found: showing),
                  waitsFor: waitsFor, filled: auto_shutter_filled(auto)))
    }

    private func seeBoth(_ frame: CVPixelBuffer, turn: Int, up: Int, frameAt: Double, began: Double, model: OpaquePointer) throws {
        let wide = CVPixelBufferGetWidth(frame), high = CVPixelBufferGetHeight(frame), lies = turn % 180 != 0
        var look = Look(outlines: [nil, nil], wide: lies ? high : wide, high: lies ? wide : high, frameAt: frameAt, facts: nil, waitsFor: Self.sideways)
        // (two pages side by side need a wide picture)
        guard BothPages.isWide(wide: wide, high: high, turn: turn, up: up) else {
            look.facts = count(from: began, found: false)
            return show(look)
        }
        guard CVPixelBufferLockBaseAddress(frame, .readOnly) == kCVReturnSuccess else { return }
        defer { CVPixelBufferUnlockBaseAddress(frame, .readOnly) }
        guard let pixels = CVPixelBufferGetBaseAddress(frame)?.assumingMemoryBound(to: UInt8.self),
              let seen = try both.look(at: pixels, stride: CVPixelBufferGetBytesPerRow(frame), wide: wide, high: high, turn: turn, up: up, time: frameAt,
                                       picture: page_corners_picture(model), model: { try Self.corners(model) })
        else { throw CameraProblem("The camera's frames are too small.") }
        look.waitsFor = waits(both.gray, both.width, both.height, seen.sheet, frameAt)
        look.outlines = seen.shown
        // (a page that has its photo already, or is being turned, isn't asked to be lined up)
        if seen.linedUp || look.waitsFor == AUTO_TAKEN { look.filled = auto_shutter_filled(auto) } else { look.waitsFor = Self.fold }
        look.facts = count(from: began, found: seen.shown.contains { $0 != nil })
        show(look)
    }

    // What the model sees in the picture made for it: the page's corners, or nil for no page.
    private static func corners(_ model: OpaquePointer) throws -> [Float]? {
        var corners = [Float](repeating: 0, count: 8), sure: Float = 0
        guard page_corners_look(model, &corners, &sure) else { throw CameraProblem("The page-corner model couldn't look.") }
        return sure >= Self.sure ? corners : nil
    }

    // What stands in the way of a photo of what was seen.
    private func waits(_ gray: UnsafePointer<UInt8>?, _ wide: Int32, _ high: Int32, _ outline: [Float]?, _ frameAt: Double) -> Int {
        let now = held.read()
        if now.taken { auto_shutter_taken(auto) }
        if now.again { auto_shutter_again(auto) }
        return Int(auto_shutter_next(auto, gray, wide, high, outline, frameAt, now.turning, now.lensRests))
    }

    // The models' files are where `npm run ios` puts the web app's copies of them.
    private static func readModel(_ name: String, _ kind: String) throws -> OpaquePointer {
        guard let file = Bundle.main.path(forResource: "public/app/models/\(name)", ofType: kind) else { throw CameraProblem("The model \(name) isn't in the app.") }
        var problem = [CChar](repeating: 0, count: 500)
        guard let model = page_corners_new(file, &problem, Int32(problem.count)) else { throw CameraProblem(String(cString: problem)) }
        return model
    }

    private func count(from began: Double, found: Bool) -> LookFacts {
        let now = CACurrentMediaTime()
        ended.append(now)
        took.append(now - began)
        if ended.count > Self.looksKept { ended.removeFirst(); took.removeFirst() }
        let seconds = now - (ended.first ?? now)
        return LookFacts(perSecond: seconds > 0 ? Double(ended.count - 1) / seconds : 0, milliseconds: 1000 * took.reduce(0, +) / Double(took.count), found: found)
    }
}
