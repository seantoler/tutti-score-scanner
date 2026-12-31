// ScannerCameraPlugin.swift: the app's own camera on iPhone and iPad (native plan, step 2 of the order since Dec 24, 2026). It
// answers the web page exactly as the Android app's does (ScannerCameraPlugin.kt), so the page's camera screen is the same.
//
// The camera's picture lies behind the web page, inside the web view, and the page leaves a window open where the camera
// screen's picture box is (app/js/standalone-host.js, openNativeCamera). Over the picture, still behind the page, lie the
// outline round the page it finds (PageLooker, OutlineView) and the level guide (LevelView). Everything else on the
// screen is the page's own.
//
// What the page can ask:
//   requestPermissions()         asks the person for the camera: { camera: 'granted' | 'denied' | 'prompt' }
//   start({ x, y, width, height, colors, outline })  shows the picture in that box (the page's own pixels) and answers
//                                { width, height (of the photos) }
//   place({ x, y, width, height })  the box moved
//   shoot()                      takes a photo; answers { id, focusWait } once the picture is taken and the device may move on
//                                (focusWait: the milliseconds spent waiting for the lens)
//   photo({ id })                answers { path, width, height } once that photo is written to the app's own files
//   forget({ path })             the page has the photo: the file goes
//   focusAt({ x, y })            focuses there (shares of the picture) for a moment; answers { worked }
//   auto({ on })                 whether photos take themselves: then the page's outline fills with color before each one
//   pages({ two })               whether both pages of an open book are looked for, each with its outline (Doop frame 7k), or one page
//   looks()                      how the looking for the page goes: { perSecond, milliseconds, found, turned (the way the
//                                screen stands, as PhotoTurn counts), turning (radians a second) }, or {} before the first
//   stop()                       closes the camera, once the photos being taken are written
//
// What it tells the page (addListener):
//   view   { waitsFor }          what stands in the way of a photo, each time that changes: 'looking' (no page), 'taken' (this
//                                page has its photo), 'cut', 'far', 'dark', 'moving', 'focusing', or 'ready'; with two pages
//                                also 'fold' (it isn't lined up with the middle) and 'sideways' (the picture isn't wide)
//   now    {}                    Auto: the page has been in view, still and in focus long enough. The page then asks for the
//                                photo (shoot) as if the round button were pressed.
//   held   { turn }              on an iPhone: how it is held, in quarter turns as PhotoTurn counts them, at first and each time
//                                that changes
//
// A photo is taken at once when the picture is in focus; while the lens is still moving it waits for it, a second at most.
// Photos never leave the device: they are written to the app's own temporary files, and the page takes them from there.
//
// An iPhone's screen stays upright while the camera is open, as on an Android phone, and the page turns each button where it
// stands (Doop frame 7h). An iPad's may turn: the page lays itself out anew and says where its box is, and the picture turns
// with it (Doop frame 7i).

import AVFoundation
import Capacitor
import CoreMotion
import UIKit

@objc(ScannerCameraPlugin)
final class ScannerCameraPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "ScannerCameraPlugin"
    let jsName = "ScannerCamera"
    let pluginMethods: [CAPPluginMethod] = ["checkPermissions", "requestPermissions", "start", "place", "shoot", "photo", "forget", "focusAt", "auto", "pages", "looks", "stop"]
        .map { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }

    /// PageLooker's answers (AutoShutter's, then its own two), as the page hears them.
    private static let waits = ["looking", "taken", "cut", "far", "dark", "moving", "focusing", "ready", "fold", "sideways"]

    /// The longest a photo waits for the lens, in seconds.
    private static let focusWait = 1.0

    private typealias Written = Result<(file: URL, width: Int, height: Int), Error>

    /// A photo on its way: written or failed, and the page's question about it, whichever comes first.
    private struct Shot {
        var written: Written?
        var asked: CAPPluginCall?
    }

    // Everything below is touched on the main thread only.
    private var camera: PageCamera?
    private var box: CameraBox?
    private var facts: LookFacts?
    private var shots: [Int: Shot] = [:]
    private var nextShot = 1
    private var closing = false
    private var takesItself = false   // (Auto is on)
    private var twoPages = false
    private var waitsFor = -1
    private var held = HowItIsHeld()
    private var photoTurn = 0
    private var way: HeldWay?   // (an iPhone's only)
    private var heldSaid = -1
    private var up = 0   // (the turn that the page's buttons stand by: never upside down, as in standalone-host.js)
    private let motion = CMMotionManager()
    private let writer = DispatchQueue(label: "photo writing", qos: .userInitiated)
    private let folder = FileManager.default.temporaryDirectory.appendingPathComponent("camera-photos", isDirectory: true)

    // --- Permission ------------------------------------------------------------------------------

    @objc override func checkPermissions(_ call: CAPPluginCall) { call.resolve(["camera": permission]) }

    @objc override func requestPermissions(_ call: CAPPluginCall) {
        guard permission == "prompt" else { return call.resolve(["camera": permission]) }
        AVCaptureDevice.requestAccess(for: .video) { _ in call.resolve(["camera": self.permission]) }
    }

    private var permission: String {
        #if targetEnvironment(simulator)
        return "granted"   // (no camera there to ask for)
        #else
        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .authorized: return "granted"
        case .notDetermined: return "prompt"
        default: return "denied"
        }
        #endif
    }

    // --- Opening ---------------------------------------------------------------------------------

    @objc func start(_ call: CAPPluginCall) {
        guard permission == "granted" else { return call.reject("The camera isn't allowed for this app.", "REFUSED") }
        DispatchQueue.main.async { self.open(call) }
    }

    private func open(_ call: CAPPluginCall) {
        // Still open, or still closing (a photo is being taken): that camera carries on, in the new box.
        if let box, camera != nil {
            closing = false
            waitsFor = -1
            box.isHidden = false
            put(call)
            stayUpright(true)
            heldSaid = -1
            if way != nil { sayHowItIsHeld() }
            return call.resolve(opened())
        }
        #if targetEnvironment(simulator)
        let found: PageCamera? = PretendCamera.make()
        #else
        let found: PageCamera? = DeviceCamera.make()
        #endif
        guard let camera = found, let page = bridge?.webView else { return call.reject("There is no camera.") }
        closing = false
        facts = nil
        waitsFor = -1
        let held = HowItIsHeld()
        held.twoPages(twoPages)
        self.held = held
        clearOldPhotos()
        heldSaid = -1
        up = 0
        way = isAPhone ? HeldWay(turn: page.window?.windowScene.map { CameraBox.turn(of: $0) } ?? 0) : nil
        stayUpright(true)
        let outline = Self.outline(from: call.getObject("outline")), level = Self.colors(from: call.getObject("colors")).map(LevelView.init(colors:))
        if let share = camera.focalShare { level?.focalShare = share }
        let box = CameraBox(picture: camera.picture, outline: outline, level: level)
        box.screenTurned = { [weak self, weak level] turn in
            level?.quarterTurns = turn
            self?.camera?.screenTurned(to: turn)
        }
        self.camera = camera
        self.box = box
        // Inside the web view, under the page itself, which is clear while the camera is open.
        page.insertSubview(box, at: 0)
        // (all of it: the web view gives its own color to a layer inside it that lies over the camera's picture)
        page.backgroundColor = .clear
        page.scrollView.backgroundColor = .clear
        put(call)
        UIApplication.shared.isIdleTimerDisabled = true   // (the screen stays on)
        let looker = outline.map { _ in
            PageLooker(held: held) { [weak self, weak outline] look in
                DispatchQueue.main.async { if let outline { self?.show(look, outline) } }
            }
        }
        camera.open(frames: { frame, turn, frameAt in looker?.look(at: frame, turn: turn, frameAt: frameAt) }, done: { [weak self] error in
            guard let self, self.camera === camera else { return call.reject("The camera was closed.") }
            if let error {
                self.takeDown()
                return call.reject("The camera couldn't start: \(error.localizedDescription)")
            }
            // (only now has the picture a connection to the camera, which is what is turned)
            camera.screenTurned(to: box.turn)
            if let share = camera.focalShare { level?.focalShare = share }
            self.feelHowItIsHeld()
            call.resolve(self.opened())
        })
    }

    private func opened() -> [String: Any] {
        let size = camera?.photoSize ?? (width: 0, height: 0)
        return ["width": size.width, "height": size.height]
    }

    // A look is done: the outline is drawn, and the page is told what is new.
    private func show(_ look: Look, _ outline: OutlineView) {
        outline.show(look, filled: takesItself ? look.filled : 0, turn: up)
        facts = look.facts
        guard let camera, !closing else { return }
        held.lens(rests: !camera.isFocusing)
        if look.waitsFor != waitsFor {
            waitsFor = look.waitsFor
            notifyListeners("view", data: ["waitsFor": Self.waits[waitsFor]])
        }
        if takesItself, look.filled >= 1 { notifyListeners("now", data: [:]) }
    }

    @objc func auto(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.takesItself = call.getBool("on") ?? false
            self.held.waitAgain()
            call.resolve()
        }
    }

    @objc func pages(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.twoPages = call.getBool("two") ?? false
            self.held.twoPages(self.twoPages)
            call.resolve()
        }
    }

    // Gravity: for the level guide, and for which way up a photo is kept. The gyroscope: a photo that takes itself waits for a calm moment.
    private func feelHowItIsHeld() {
        #if targetEnvironment(simulator)
        if way != nil { return pretendToFeel() }
        #endif
        guard motion.isDeviceMotionAvailable else { return }
        motion.deviceMotionUpdateInterval = 1 / 50
        motion.startDeviceMotionUpdates(to: .main) { [weak self] now, _ in
            guard let self, let box = self.box, let now else { return }
            let pull = now.gravity, turn = now.rotationRate
            let turning = (turn.x * turn.x + turn.y * turn.y + turn.z * turn.z).squareRoot()
            self.held.turns(at: turning)
            box.level?.show(x: pull.x, y: pull.y, z: pull.z)
            if self.way != nil {
                // (Apple's matrix goes from the room to the device; HeldWay asks for the other way, row by row)
                let place = now.attitude.rotationMatrix
                self.way?.next([place.m11, place.m21, place.m31, place.m12, place.m22, place.m32, place.m13, place.m23, place.m33], time: now.timestamp, turning: turning)
                self.sayHowItIsHeld()
            } else {
                self.photoTurn = PhotoTurn.of(degrees: PhotoTurn.degrees(x: pull.x, y: pull.y), screen: box.turn, before: self.photoTurn)
            }
        }
    }

    private func sayHowItIsHeld() {
        guard let way else { return }
        photoTurn = way.turn
        guard !closing, way.turn != heldSaid else { return }
        heldSaid = way.turn
        if way.turn != 2 { up = way.turn }
        held.stands(up: up)
        notifyListeners("held", data: ["turn": way.turn])
    }

    #if targetEnvironment(simulator)
    // A pretend iPhone feels nothing, but knows which way it was turned (ScannerTest.swift turns it).
    private func pretendToFeel() {
        UIDevice.current.beginGeneratingDeviceOrientationNotifications()
        pretending?.invalidate()
        pretending = Timer.scheduledTimer(withTimeInterval: 0.2, repeats: true) { [weak self] _ in
            guard let self, self.box != nil else { return }
            let turn: [UIDeviceOrientation: Int] = [.portrait: 0, .landscapeLeft: 1, .portraitUpsideDown: 2, .landscapeRight: 3]
            self.way = HeldWay(turn: turn[UIDevice.current.orientation] ?? self.photoTurn)
            self.sayHowItIsHeld()
        }
    }

    private var pretending: Timer?
    #endif

    // --- An iPhone's screen stays upright ----------------------------------------------------------

    private var isAPhone: Bool { UIDevice.current.userInterfaceIdiom == .phone }

    private func stayUpright(_ upright: Bool) {
        guard isAPhone else { return }
        AppDelegate.staysUpright = upright
        let window = bridge?.webView?.window
        window?.rootViewController?.setNeedsUpdateOfSupportedInterfaceOrientations()
        if upright { window?.windowScene?.requestGeometryUpdate(.iOS(interfaceOrientations: .portrait)) }
    }

    @objc func looks(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let facts = self.facts else { return call.resolve() }
            #if targetEnvironment(simulator)
            // (for the tests on a pretend device, ScannerTest.swift, which can't look into the page)
            self.bridge?.webView?.accessibilityIdentifier = "\(Int(facts.perSecond)) looks a second, \(Int(facts.milliseconds)) ms each, \(facts.found ? "a page" : "no page") in view; screen turned \(90 * (self.box?.turn ?? 0))°"
            #endif
            call.resolve(["perSecond": facts.perSecond, "milliseconds": facts.milliseconds, "found": facts.found, "turned": self.box?.turn ?? 0, "turning": Double(self.held.turning)])
        }
    }

    // A color of the style sheet: [red, green, blue, opacity].
    private static func color(_ from: JSObject?, _ name: String) -> UIColor? {
        guard let parts = (from?[name] as? [Any])?.compactMap({ ($0 as? NSNumber)?.doubleValue }), parts.count >= 3 else { return nil }
        return UIColor(red: parts[0] / 255, green: parts[1] / 255, blue: parts[2] / 255, alpha: parts.count > 3 ? parts[3] : 1)
    }

    private static func colors(from: JSObject?) -> LevelColors? {
        guard let mark = color(from, "mark"), let level = color(from, "level"), let shade = color(from, "shade") else { return nil }
        return LevelColors(mark: mark, level: level, shade: shade)
    }

    private static func outline(from: JSObject?) -> OutlineView? {
        color(from, "color").map { OutlineView(color: $0, fillColor: color(from, "fill"), thickness: (from?["thickness"] as? NSNumber)?.doubleValue ?? 3) }
    }

    // --- The box ---------------------------------------------------------------------------------

    @objc func place(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.put(call)
            call.resolve()
        }
    }

    private func put(_ call: CAPPluginCall) {
        guard let box, let page = bridge?.webView else { return }
        // Rounded outward to whole points, or a thin line of the ground could show round the picture; what goes past the
        // window is under the page.
        let inset = page.scrollView.adjustedContentInset
        func points(_ name: String) -> CGFloat { CGFloat(call.getDouble(name) ?? 0) }
        let left = points("x") + inset.left, top = points("y") + inset.top, right = left + points("width"), foot = top + points("height")
        box.frame = CGRect(x: floor(left), y: floor(top), width: ceil(right) - floor(left), height: ceil(foot) - floor(top))
    }

    // --- Photos ----------------------------------------------------------------------------------

    @objc func shoot(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let camera = self.camera, !self.closing else { return call.reject("The camera isn't open.") }
            let id = self.nextShot, asked = CACurrentMediaTime()
            self.held.photoTaken()
            self.nextShot += 1
            self.shots[id] = Shot()
            self.onceInFocus(camera, until: asked + Self.focusWait) {
                let waited = 1000 * (CACurrentMediaTime() - asked)
                var told = false
                camera.shoot(turn: self.motion.isDeviceMotionActive || self.way != nil ? self.photoTurn : self.box?.turn ?? 0, taken: {
                    told = true
                    call.resolve(["id": id, "focusWait": waited.rounded()])
                }, ready: { result in
                    if case .failure(let error) = result, !told {
                        self.shots[id] = nil
                        call.reject("The photo couldn't be taken: \(error.localizedDescription)")
                        return self.closeIfDone()
                    }
                    self.write(result, id)
                })
            }
        }
    }

    // Waits while the lens is moving, until `latest`; then goes ahead.
    private func onceInFocus(_ camera: PageCamera, until latest: Double, then: @escaping () -> Void) {
        guard camera.isFocusing, CACurrentMediaTime() < latest else { return then() }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.03) { self.onceInFocus(camera, until: latest, then: then) }
    }

    // The camera's own JPEG, as it came; it says itself which way is up (its EXIF).
    private func write(_ result: Result<TakenPhoto, Error>, _ id: Int) {
        let file = folder.appendingPathComponent("photo-\(Int(Date().timeIntervalSince1970 * 1000))-\(id).jpg")
        writer.async {
            let written: Written
            do {
                let photo = try result.get()
                try FileManager.default.createDirectory(at: self.folder, withIntermediateDirectories: true)
                try photo.jpeg.write(to: file)
                written = .success((file: file, width: photo.width, height: photo.height))
            } catch {
                written = .failure(error)
            }
            DispatchQueue.main.async {
                self.shots[id]?.written = written
                self.finished(id)
            }
        }
    }

    @objc func photo(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let id = call.getInt("id") ?? 0
            guard self.shots[id] != nil else { return call.reject("There is no such photo.") }
            self.shots[id]?.asked = call
            self.finished(id)
        }
    }

    // A photo is written, or failed: the page is told if it has asked, and a camera waiting to close may.
    private func finished(_ id: Int) {
        guard let shot = shots[id], let written = shot.written else { return }
        if let asked = shot.asked {
            shots[id] = nil
            switch written {
            case .success(let photo): asked.resolve(["path": photo.file.path, "width": photo.width, "height": photo.height])
            case .failure(let error): asked.reject("The photo couldn't be kept: \(error.localizedDescription)")
            }
        }
        closeIfDone()
    }

    @objc func forget(_ call: CAPPluginCall) {
        let file = URL(fileURLWithPath: call.getString("path") ?? "").standardizedFileURL
        // (only ever a photo of this camera's)
        if file.deletingLastPathComponent().path == folder.standardizedFileURL.path { try? FileManager.default.removeItem(at: file) }
        call.resolve()
    }

    // Photos the page never took (the app was closed at that moment): old ones go.
    private func clearOldPhotos() {
        let hourAgo = Date().addingTimeInterval(-3600)
        let files = (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: [.contentModificationDateKey])) ?? []
        for file in files where (try? file.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate) ?? .distantPast < hourAgo {
            try? FileManager.default.removeItem(at: file)
        }
    }

    @objc func focusAt(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let camera = self.camera else { return call.resolve(["worked": false]) }
            self.held.waitAgain()
            camera.focus(at: CGPoint(x: call.getDouble("x") ?? 0.5, y: call.getDouble("y") ?? 0.5)) { call.resolve(["worked": $0]) }
        }
    }

    // --- Closing ---------------------------------------------------------------------------------

    @objc func stop(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.closing = true
            self.box?.isHidden = true
            self.closeIfDone()
            call.resolve()
        }
    }

    private func closeIfDone() {
        if closing, shots.values.allSatisfy({ $0.written != nil }) { takeDown() }
    }

    private func takeDown() {
        motion.stopDeviceMotionUpdates()
        camera?.close()
        camera = nil
        box?.removeFromSuperview()
        box = nil
        facts = nil
        photoTurn = 0
        way = nil
        #if targetEnvironment(simulator)
        pretending?.invalidate()
        #endif
        stayUpright(false)
        UIApplication.shared.isIdleTimerDisabled = false
        bridge?.webView?.backgroundColor = UIColor(named: "Ground")
        bridge?.webView?.scrollView.backgroundColor = UIColor(named: "Ground")
    }
}

/// The picture box: the camera's picture, the outline over it, and the level guide on top. It notices when the screen turns.
///
/// It looks for that several times a second: a device turned end over end (from one side to the other, or upside down)
/// leaves the box as large as it was, so nothing is laid out anew. Going by the layout alone, the picture stayed on its
/// head and the level guide ran backwards (Sean's iPad, Dec 25, 2026).
private final class CameraBox: UIView {
    let level: LevelView?
    private let outline: OutlineView?
    private let picture: CALayer
    private(set) var turn = 0
    var screenTurned: ((Int) -> Void)?
    private var watch: CADisplayLink?

    init(picture: CALayer, outline: OutlineView?, level: LevelView?) {
        self.picture = picture
        self.outline = outline
        self.level = level
        super.init(frame: .zero)
        clipsToBounds = true
        isUserInteractionEnabled = false
        backgroundColor = .black
        layer.addSublayer(picture)
        if let outline { addSubview(outline) }
        if let level { addSubview(level) }
    }

    @available(*, unavailable) required init?(coder: NSCoder) { nil }

    override func layoutSubviews() {
        super.layoutSubviews()
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        picture.frame = bounds
        CATransaction.commit()
        outline?.frame = bounds
        level?.frame = bounds
        turn = screenNow
        screenTurned?(turn)
    }

    // (the watch holds on to the box, so it ends when the box leaves the screen)
    override func didMoveToWindow() {
        super.didMoveToWindow()
        watch?.invalidate()
        watch = nil
        guard window != nil else { return }
        let link = CADisplayLink(target: self, selector: #selector(lookAtTheScreen))
        link.preferredFrameRateRange = CAFrameRateRange(minimum: 5, maximum: 20, preferred: 10)
        link.add(to: .main, forMode: .common)
        watch = link
    }

    @objc private func lookAtTheScreen() {
        guard screenNow != turn else { return }
        turn = screenNow
        screenTurned?(turn)
    }

    private var screenNow: Int { window?.windowScene.map { Self.turn(of: $0) } ?? 0 }

    static func turn(of scene: UIWindowScene) -> Int {
        switch scene.interfaceOrientation {
        case .landscapeRight: return 1       // (named after the home button's side: the device's top is to the left)
        case .portraitUpsideDown: return 2
        case .landscapeLeft: return 3
        default: return 0
        }
    }
}
