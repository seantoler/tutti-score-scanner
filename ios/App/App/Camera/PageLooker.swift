// PageLooker.swift: looks for the page in the camera's frames, one after another, as fast as the device can (the Android
// app's PageLooker.kt): FrameReader makes the frame small and upright, PageCorners finds the corners, PageKeeper (with
// PageOutline) follows the page's real edges, and OutlineFollower keeps the result calm (all of them in C: ../Outline/).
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
/// proportions, when its frame was there (seconds, the screen's clock), and how the looking goes.
struct Look {
    var outline: [Float]?
    var wide: Int
    var high: Int
    var frameAt: Double
    var facts: LookFacts?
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
    private var size: (Int32, Int32) = (0, 0)
    private var broken = false
    private var ended: [Double] = [], took: [Double] = []   // the last looks: when each ended and how long it took (seconds)

    /// `show` is called on the looking queue.
    init(show: @escaping (Look) -> Void) { self.show = show }

    deinit {
        page_corners_free(model)
        frame_reader_free(reader)
        page_keeper_free(keeper)
        outline_follower_free(follower)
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
        show(Look(outline: showing ? shown : nil, wide: Int(wide), high: Int(high), frameAt: frameAt, facts: count(from: began, found: showing)))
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
