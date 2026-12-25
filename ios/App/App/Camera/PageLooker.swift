// PageLooker.swift: looks for the page in the camera's frames, one after another, as fast as the device can (the Android
// app's PageLooker.kt): FrameReader makes the frame small and upright, PageCorners finds the corners, PageKeeper (with
// PageOutline) follows the page's real edges, OutlineFollower keeps the result calm, and AutoShutter says when a photo may
// take itself (all of them in C: ../Outline/).
// A frame that comes while one is still being looked at is passed over, so the outline is never behind by more than one look.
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

/// One look's answer: the outline to show (shares of the upright picture: x, y, x, y …) or nil for none, the picture's
/// proportions, when its frame was there (seconds, the screen's clock), how the looking goes, and what stands in the way of a
/// photo (AUTO_LOOKING to AUTO_READY) with how far its wait has come, 0 to 1.
struct Look {
    var outline: [Float]?
    var wide: Int
    var high: Int
    var frameAt: Double
    var facts: LookFacts?
    var waitsFor = 0
    var filled: Float = 0
}

/// What the camera screen tells the looking: how fast the device turns (radians a second), whether the lens is at rest, that a
/// photo was taken, and that the wait for one starts over. Written on the main thread and read on the looking queue.
final class HowItIsHeld {
    private let lock = NSLock()
    private var speed: Float = 0, rests = true, taken = false, again = false

    /// A reading of the gyroscope, some fifty a second: the fastest of the last moments counts, fading in about a tenth of one.
    func turns(at now: Double) { lock.withLock { speed = max(Float(now), 0.8 * speed) } }
    func lens(rests: Bool) { lock.withLock { self.rests = rests } }
    func photoTaken() { lock.withLock { taken = true } }
    func waitAgain() { lock.withLock { again = true } }
    var turning: Float { lock.withLock { speed } }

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

    private let show: (Look) -> Void
    private let reader = frame_reader_new()
    private var model: OpaquePointer?
    private var keeper: OpaquePointer?
    private var follower: OpaquePointer?
    private let auto = auto_shutter_new()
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
        page_corners_free(model)
        frame_reader_free(reader)
        page_keeper_free(keeper)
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
            show(Look(outline: nil, wide: 1, high: 1, frameAt: frameAt, facts: nil))
        }
    }

    private func see(_ frame: CVPixelBuffer, turn: Int, frameAt: Double) throws {
        let began = CACurrentMediaTime()
        if model == nil { model = try Self.readModel() }
        guard let model else { return }
        guard CVPixelBufferLockBaseAddress(frame, .readOnly) == kCVReturnSuccess else { return }
        let read = CVPixelBufferGetBaseAddress(frame).map { pixels in
            frame_reader_read(reader, pixels.assumingMemoryBound(to: UInt8.self), Int32(CVPixelBufferGetBytesPerRow(frame)),
                              Int32(CVPixelBufferGetWidth(frame)), Int32(CVPixelBufferGetHeight(frame)), Int32(turn), true, page_corners_picture(model))
        }
        CVPixelBufferUnlockBaseAddress(frame, .readOnly)
        guard read == true else { throw CameraProblem("The camera's frames are too small.") }
        let wide = frame_reader_width(reader), high = frame_reader_height(reader)
        if size != (wide, high) {
            size = (wide, high)
            page_keeper_free(keeper)
            outline_follower_free(follower)
            keeper = page_keeper_new(wide, high)
            follower = outline_follower_new(wide, high)
        }
        var corners = [Float](repeating: 0, count: 8), sure: Float = 0
        guard page_corners_look(model, &corners, &sure) else { throw CameraProblem("The page-corner model couldn't look.") }
        var seen = [Float](repeating: 0, count: Int(OUTLINE_NUMBERS)), shown = seen
        let found: [Float]? = sure >= Self.sure ? corners : nil
        let outline: [Float]? = page_keeper_next(keeper, frame_reader_gray(reader), found, frameAt, &seen) ? seen : nil
        let showing = outline_follower_next(follower, outline, frameAt, &shown)
        let now = held.read()
        if now.taken { auto_shutter_taken(auto) }
        if now.again { auto_shutter_again(auto) }
        let waitsFor = auto_shutter_next(auto, frame_reader_gray(reader), wide, high, outline, frameAt, now.turning, now.lensRests)
        show(Look(outline: showing ? shown : nil, wide: Int(wide), high: Int(high), frameAt: frameAt, facts: count(from: began, found: showing),
                  waitsFor: Int(waitsFor), filled: auto_shutter_filled(auto)))
    }

    // The model's file is where `npm run ios` puts the web app's copy of it.
    private static func readModel() throws -> OpaquePointer {
        guard let file = Bundle.main.path(forResource: "public/app/models/page-corners", ofType: "ort") else { throw CameraProblem("The page-corner model isn't in the app.") }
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
