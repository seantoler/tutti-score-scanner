// PageCamera.swift: what the camera screen needs of a camera, and the iPhone's or iPad's own (native plan, step 2 of the
// order since Dec 24, 2026), through Apple's AVFoundation. ScannerCameraPlugin puts it on the screen; PretendCamera stands in
// for it where there is none (GitHub's pretend devices).

import AVFoundation
import ImageIO
import UIKit

/// A photo as the camera gave it: a JPEG that says itself which way is up, and its size standing upright.
struct TakenPhoto {
    var jpeg: Data
    var width: Int
    var height: Int
}

/// One frame for PageLooker: the picture, the clockwise turn that sets it upright, and when it was there (the screen's clock).
typealias FrameTaker = (_ frame: CVPixelBuffer, _ turn: Int, _ frameAt: Double) -> Void

/// A camera. All of it is used on the main thread, and everything it calls back is called there, but for the frames, which
/// come on a queue of their own.
protocol PageCamera: AnyObject {
    /// The camera's live picture, to be laid into the box.
    var picture: CALayer { get }

    /// The size of the photos, standing upright on a device held upright.
    var photoSize: (width: Int, height: Int) { get }

    /// The lens's length as a share of the picture's long side.
    var focalShare: Double? { get }

    /// The lens is moving to a new focus.
    var isFocusing: Bool { get }

    func open(frames: @escaping FrameTaker, done: @escaping (Error?) -> Void)

    /// The way the screen stands (PhotoTurn).
    func screenTurned(to turn: Int)

    /// Takes a photo. `taken`: the picture is taken and the device may move on; `ready`: the photo itself, a moment later.
    func shoot(turn: Int, taken: @escaping () -> Void, ready: @escaping (Result<TakenPhoto, Error>) -> Void)

    /// Focuses on a place (shares of the picture as shown) for a moment, then follows the picture again.
    func focus(at place: CGPoint, done: @escaping (Bool) -> Void)

    func close()
}

struct CameraProblem: LocalizedError {
    var errorDescription: String?
    init(_ words: String) { errorDescription = words }
}

final class DeviceCamera: NSObject, PageCamera {
    /// The engine reads a page at about 12 million pixels, and the web view holds no picture above 16.7 million.
    private static let mostPixels = 17_000_000
    private static let jpegQuality = 0.95

    /// A tapped spot is kept in focus this many seconds; then the camera follows the picture again.
    private static let focusKept = 4.0

    // Starting and stopping takes a while, so it is done off the screen's thread; on one queue for every camera screen, so that
    // one opened again quickly starts after the last one has stopped.
    private static let work = DispatchQueue(label: "camera")

    private let device: AVCaptureDevice
    private let session = AVCaptureSession()
    private let photos = AVCapturePhotoOutput()
    private let small = AVCaptureVideoDataOutput()
    private let looking = DispatchQueue(label: "page looking", qos: .userInitiated)
    private let preview: AVCaptureVideoPreviewLayer
    private var frames: FrameTaker?          // set before the frames start, on the looking queue after that
    private var frameTurn = 90               // on the looking queue
    private var shots: [Int64: Shot] = [:]
    private var focusTap = 0
    private var restarting: NSObjectProtocol?

    var picture: CALayer { preview }
    private(set) var photoSize = (width: 0, height: 0)
    var isFocusing: Bool { device.isAdjustingFocus }

    var focalShare: Double? {
        let across = Double(device.activeFormat.videoFieldOfView)   // of the picture's long side, in degrees
        return across > 1 ? 0.5 / tan(across / 2 * .pi / 180) : nil
    }

    /// Nil when there is no camera at the back.
    static func make() -> DeviceCamera? { AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back).map(DeviceCamera.init(device:)) }

    private init(device: AVCaptureDevice) {
        self.device = device
        preview = AVCaptureVideoPreviewLayer(session: session)
        preview.videoGravity = .resizeAspectFill
        super.init()
    }

    // --- Opening ---------------------------------------------------------------------------------

    func open(frames: @escaping FrameTaker, done: @escaping (Error?) -> Void) {
        looking.sync { self.frames = frames }
        // The system stops a camera now and then (a call, another app's camera) and starts it again by itself; after an error it doesn't.
        restarting = NotificationCenter.default.addObserver(forName: AVCaptureSession.runtimeErrorNotification, object: session, queue: nil) { [weak self] _ in
            Self.work.async { [weak self] in if let self, !self.session.isRunning { self.session.startRunning() } }
        }
        Self.work.async { [self] in
            do {
                try setUp()
                chooseSize()
                follow()
                session.startRunning()
                DispatchQueue.main.async { done(nil) }
            } catch {
                DispatchQueue.main.async { done(error) }
            }
        }
    }

    private func setUp() throws {
        session.beginConfiguration()
        defer { session.commitConfiguration() }
        session.sessionPreset = .photo   // (4:3, the camera's best photos)
        if session.isMultitaskingCameraAccessSupported { session.isMultitaskingCameraAccessEnabled = true }   // (iPad, two apps side by side)
        let input = try AVCaptureDeviceInput(device: device)
        guard session.canAddInput(input), session.canAddOutput(photos) else { throw CameraProblem("This camera can't take photos.") }
        session.addInput(input)
        session.addOutput(photos)
        photos.maxPhotoQualityPrioritization = .balanced
        // The small frames that the page is looked for in. Without them the camera is still worth having.
        if session.canAddOutput(small) {
            session.addOutput(small)
            small.automaticallyConfiguresOutputBufferDimensions = false
            small.deliversPreviewSizedOutputBuffers = true
            small.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA]
            small.alwaysDiscardsLateVideoFrames = true
            small.setSampleBufferDelegate(self, queue: looking)
        }
    }

    // The largest photos within the limit. (Once the camera has taken on its settings: a size that they don't offer would end the app.)
    private func chooseSize() {
        let sizes = device.activeFormat.supportedMaxPhotoDimensions.sorted { Int($0.width) * Int($0.height) < Int($1.width) * Int($1.height) }
        guard let size = sizes.last(where: { Int($0.width) * Int($0.height) <= Self.mostPixels }) ?? sizes.first else { return }
        photos.maxPhotoDimensions = size
        photoSize = (width: Int(min(size.width, size.height)), height: Int(max(size.width, size.height)))
    }

    // The camera keeps focus and brightness on what it sees by itself.
    private func follow() {
        change { device in
            let middle = CGPoint(x: 0.5, y: 0.5)
            if device.isFocusPointOfInterestSupported { device.focusPointOfInterest = middle }
            if device.isFocusModeSupported(.continuousAutoFocus) { device.focusMode = .continuousAutoFocus }
            if device.isExposurePointOfInterestSupported { device.exposurePointOfInterest = middle }
            if device.isExposureModeSupported(.continuousAutoExposure) { device.exposureMode = .continuousAutoExposure }
        }
    }

    private func change(_ settings: (AVCaptureDevice) -> Void) {
        guard (try? device.lockForConfiguration()) != nil else { return }
        settings(device)
        device.unlockForConfiguration()
    }

    func screenTurned(to turn: Int) {
        let degrees = PhotoTurn.cameraDegrees(turn)
        if let connection = preview.connection { Self.turn(connection, degrees) }
        looking.async { self.frameTurn = degrees }
    }

    private static func turn(_ connection: AVCaptureConnection, _ degrees: Int) {
        if #available(iOS 17, *) {
            if connection.isVideoRotationAngleSupported(CGFloat(degrees)) { connection.videoRotationAngle = CGFloat(degrees) }
        } else if connection.isVideoOrientationSupported {
            let ways: [Int: AVCaptureVideoOrientation] = [0: .landscapeRight, 90: .portrait, 180: .landscapeLeft, 270: .portraitUpsideDown]
            connection.videoOrientation = ways[degrees] ?? .portrait
        }
    }

    // --- Photos ----------------------------------------------------------------------------------

    private struct Shot {
        var taken: (() -> Void)?
        var ready: (Result<TakenPhoto, Error>) -> Void
    }

    func shoot(turn: Int, taken: @escaping () -> Void, ready: @escaping (Result<TakenPhoto, Error>) -> Void) {
        guard session.isRunning, let connection = photos.connection(with: .video), connection.isActive else {
            return ready(.failure(CameraProblem("The camera isn't ready.")))
        }
        Self.turn(connection, PhotoTurn.cameraDegrees(turn))
        let settings = AVCapturePhotoSettings(format: [AVVideoCodecKey: AVVideoCodecType.jpeg, AVVideoCompressionPropertiesKey: [AVVideoQualityKey: Self.jpegQuality]])
        settings.maxPhotoDimensions = photos.maxPhotoDimensions
        settings.photoQualityPrioritization = .balanced
        shots[settings.uniqueID] = Shot(taken: taken, ready: ready)
        photos.capturePhoto(with: settings, delegate: self)
    }

    // --- Focus -------------------------------------------------------------------------------------

    func focus(at place: CGPoint, done: @escaping (Bool) -> Void) {
        guard device.isFocusPointOfInterestSupported, device.isFocusModeSupported(.autoFocus) else { return done(false) }
        let spot = preview.captureDevicePointConverted(fromLayerPoint: CGPoint(x: place.x * preview.bounds.width, y: place.y * preview.bounds.height))
        focusTap += 1
        let tap = focusTap
        change { device in
            device.focusPointOfInterest = spot
            device.focusMode = .autoFocus
            if device.isExposurePointOfInterestSupported, device.isExposureModeSupported(.continuousAutoExposure) {
                device.exposurePointOfInterest = spot
                device.exposureMode = .continuousAutoExposure
            }
        }
        // (the lens needs a moment before it says that it is moving)
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) { self.onceFocused(until: CACurrentMediaTime() + 1.5) { done(true) } }
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.focusKept) { if tap == self.focusTap { self.follow() } }
    }

    private func onceFocused(until latest: Double, then: @escaping () -> Void) {
        guard device.isAdjustingFocus, CACurrentMediaTime() < latest else { return then() }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.03) { self.onceFocused(until: latest, then: then) }
    }

    // --- Closing -----------------------------------------------------------------------------------

    func close() {
        if let restarting { NotificationCenter.default.removeObserver(restarting) }
        restarting = nil
        focusTap += 1
        looking.async { self.frames = nil }
        Self.work.async { self.session.stopRunning() }
    }
}

extension DeviceCamera: AVCaptureVideoDataOutputSampleBufferDelegate {
    func captureOutput(_ output: AVCaptureOutput, didOutput sample: CMSampleBuffer, from connection: AVCaptureConnection) {
        guard let frames, let frame = CMSampleBufferGetImageBuffer(sample) else { return }
        // The camera's clock need not be the screen's: the frame's time is told in the screen's.
        let clock = CMClockGetHostTimeClock(), stamp = CMSampleBufferGetPresentationTimeStamp(sample)
        let at = CMSyncConvertTime(stamp, from: session.synchronizationClock ?? clock, to: clock)
        frames(frame, frameTurn, at.isNumeric ? at.seconds : CACurrentMediaTime())
    }
}

extension DeviceCamera: AVCapturePhotoCaptureDelegate {
    // (these come on a queue of the camera's)
    func photoOutput(_ output: AVCapturePhotoOutput, didCapturePhotoFor settings: AVCaptureResolvedPhotoSettings) {
        DispatchQueue.main.async {
            self.shots[settings.uniqueID]?.taken?()
            self.shots[settings.uniqueID]?.taken = nil
        }
    }

    func photoOutput(_ output: AVCapturePhotoOutput, didFinishProcessingPhoto photo: AVCapturePhoto, error: Error?) {
        let result: Result<TakenPhoto, Error>
        if let jpeg = photo.fileDataRepresentation(), error == nil {
            let size = photo.resolvedSettings.photoDimensions
            // The camera's own rows run along the device; the JPEG's note says how it is to be turned (5 to 8: on its side).
            let onItsSide = (photo.metadata[kCGImagePropertyOrientation as String] as? Int ?? 1) >= 5
            let (width, height) = onItsSide ? (size.height, size.width) : (size.width, size.height)
            result = .success(TakenPhoto(jpeg: jpeg, width: Int(width), height: Int(height)))
        } else {
            result = .failure(error ?? CameraProblem("The camera gave no photo."))
        }
        DispatchQueue.main.async { self.finish(photo.resolvedSettings.uniqueID, result) }
    }

    // The last word on every shot, also on one that never became a photo.
    func photoOutput(_ output: AVCapturePhotoOutput, didFinishCaptureFor settings: AVCaptureResolvedPhotoSettings, error: Error?) {
        DispatchQueue.main.async { self.finish(settings.uniqueID, .failure(error ?? CameraProblem("The camera gave no photo."))) }
    }

    private func finish(_ id: Int64, _ result: Result<TakenPhoto, Error>) {
        guard let shot = shots.removeValue(forKey: id) else { return }
        if case .success = result { shot.taken?() }
        shot.ready(result)
    }
}
