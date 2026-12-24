// PretendCamera.swift: stands in for the camera on a pretend iPhone or iPad, which has none. It "films" one picture, moving
// a little as a hand does, so that GitHub can try the whole camera screen: frames, model, outline, photos
// (ios/App/AppTests/ScannerTest.swift). It is only ever built for pretend devices; the real app doesn't contain it.

#if targetEnvironment(simulator)
import CoreVideo
import UIKit

final class PretendCamera: PageCamera {
    private static let wide = 720, high = 960, perSecond = 30.0

    private let photo: CGImage
    private let jpeg: Data
    private let looking = DispatchQueue(label: "page looking", qos: .userInitiated)
    private var ticking: DispatchSourceTimer?
    private var buffers: CVPixelBufferPool?
    private let began = CACurrentMediaTime()

    let picture = CALayer()
    let focalShare: Double? = nil
    let isFocusing = false
    var photoSize: (width: Int, height: Int) { (photo.width, photo.height) }

    /// The picture named by the test, or nil when none is: then this device has no camera.
    static func make() -> PretendCamera? {
        guard let file = ProcessInfo.processInfo.environment["PRETEND_CAMERA"], let jpeg = FileManager.default.contents(atPath: file),
              let photo = UIImage(data: jpeg)?.cgImage else { return nil }
        return PretendCamera(photo: photo, jpeg: jpeg)
    }

    private init(photo: CGImage, jpeg: Data) {
        self.photo = photo
        self.jpeg = jpeg
        picture.contentsGravity = .resizeAspectFill
    }

    func open(frames: @escaping FrameTaker, done: @escaping (Error?) -> Void) {
        let like: [CFString: Any] = [kCVPixelBufferPixelFormatTypeKey: kCVPixelFormatType_32BGRA, kCVPixelBufferWidthKey: Self.wide, kCVPixelBufferHeightKey: Self.high]
        CVPixelBufferPoolCreate(nil, nil, like as CFDictionary, &buffers)
        // (made small once: the photo itself has 14 million pixels)
        guard let still = Self.drawn(photo, wide: Self.wide, high: Self.high) else { return done(CameraProblem("The picture can't be shown.")) }
        let timer = DispatchSource.makeTimerSource(queue: looking)
        timer.schedule(deadline: .now(), repeating: 1 / Self.perSecond, leeway: .milliseconds(2))
        timer.setEventHandler { [weak self] in self?.film(still, frames) }
        timer.resume()
        ticking = timer
        done(nil)
    }

    private static func drawn(_ photo: CGImage, wide: Int, high: Int) -> CGImage? {
        let paper = CGContext(data: nil, width: wide, height: high, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
        paper?.interpolationQuality = .high
        paper?.draw(photo, in: CGRect(x: 0, y: 0, width: wide, height: high))
        return paper?.makeImage()
    }

    // One frame: the picture a little too large, and moving slowly inside its frame.
    private func film(_ still: CGImage, _ frames: FrameTaker) {
        guard let buffers else { return }
        var made: CVPixelBuffer?
        CVPixelBufferPoolCreatePixelBuffer(nil, buffers, &made)
        guard let frame = made else { return }
        let now = CACurrentMediaTime(), time = now - began, wide = CGFloat(Self.wide), high = CGFloat(Self.high)
        CVPixelBufferLockBaseAddress(frame, [])
        let paper = CGContext(data: CVPixelBufferGetBaseAddress(frame), width: Self.wide, height: Self.high, bitsPerComponent: 8, bytesPerRow: CVPixelBufferGetBytesPerRow(frame),
                              space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)
        paper?.translateBy(x: wide / 2 + 0.02 * wide * sin(1.3 * time), y: high / 2 + 0.015 * high * sin(0.9 * time))
        paper?.rotate(by: 0.03 * sin(0.7 * time))
        paper?.scaleBy(x: 1.08, y: 1.08)
        paper?.draw(still, in: CGRect(x: -wide / 2, y: -high / 2, width: wide, height: high))
        let shown = paper?.makeImage()
        CVPixelBufferUnlockBaseAddress(frame, [])
        DispatchQueue.main.async {
            CATransaction.begin()
            CATransaction.setDisableActions(true)
            self.picture.contents = shown
            CATransaction.commit()
        }
        frames(frame, 0, now)
    }

    func screenTurned(to turn: Int) {}

    func shoot(turn: Int, taken: @escaping () -> Void, ready: @escaping (Result<TakenPhoto, Error>) -> Void) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.1, execute: taken)
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { ready(.success(TakenPhoto(jpeg: self.jpeg, width: self.photo.width, height: self.photo.height))) }
    }

    func focus(at place: CGPoint, done: @escaping (Bool) -> Void) { DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { done(true) } }

    func close() {
        ticking?.cancel()
        ticking = nil
    }
}
#endif
