// HandOverPlugin.swift: hands a finished file over to the iPhone or iPad (Dec 24, 2026).
//
// "Save to Files" and "Print" in the app's Export menu open Apple's own screens for it. A web view has neither
// (Share PDF… uses Capacitor's Share plugin, as on Android). The file itself is in the app's cache; it goes nowhere
// but where the person sends it.

import Capacitor
import UIKit

@objc(HandOverPlugin)
final class HandOverPlugin: CAPPlugin, CAPBridgedPlugin, UIDocumentPickerDelegate {
    let identifier = "HandOverPlugin"
    let jsName = "HandOver"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "save", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "print", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "about", returnType: CAPPluginReturnPromise)
    ]

    private var saving: CAPPluginCall?

    /// Asks where in Files (iCloud Drive, On My iPad, OneDrive…) a copy of the file should go. Answers { saved }.
    @objc func save(_ call: CAPPluginCall) {
        guard let file = file(of: call) else { return }
        DispatchQueue.main.async {
            guard self.saving == nil, let screen = self.bridge?.viewController else { return call.reject("A file is being saved already.") }
            self.saving = call
            let picker = UIDocumentPickerViewController(forExporting: [file], asCopy: true)
            picker.delegate = self
            screen.present(picker, animated: true)
        }
    }

    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) { finishSaving(true) }

    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) { finishSaving(false) }

    private func finishSaving(_ saved: Bool) {
        saving?.resolve(["saved": saved])
        saving = nil
    }

    /// Opens Apple's print screen for a PDF. Answers { printed }.
    @objc func print(_ call: CAPPluginCall) {
        guard let file = file(of: call) else { return }
        DispatchQueue.main.async {
            guard UIPrintInteractionController.canPrint(file), let view = self.bridge?.viewController?.view else { return call.reject("This file can't be printed.") }
            let printer = UIPrintInteractionController.shared
            let job = UIPrintInfo.printInfo()
            job.jobName = file.deletingPathExtension().lastPathComponent
            job.outputType = .general
            printer.printInfo = job
            printer.printingItem = file
            let done: UIPrintInteractionController.CompletionHandler = { _, printed, error in
                if let error { call.reject("The file couldn't be printed.", nil, error) } else { call.resolve(["printed": printed]) }
            }
            // (an iPad wants to know where on the screen its print panel belongs)
            if UIDevice.current.userInterfaceIdiom == .pad {
                printer.present(from: CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1), in: view, animated: true, completionHandler: done)
            } else {
                printer.present(animated: true, completionHandler: done)
            }
        }
    }

    /// Whether this is a test build: one from Xcode or from TestFlight, not from the App Store.
    @objc func about(_ call: CAPPluginCall) {
        call.resolve(["testBuild": TestBuild.isOne])
    }

    // The file a call names, as the Filesystem plugin named it when it was written.
    private func file(of call: CAPPluginCall) -> URL? {
        guard let address = call.getString("uri"), let file = URL(string: address), file.isFileURL, FileManager.default.fileExists(atPath: file.path) else {
            call.reject("There is no such file.")
            return nil
        }
        return file
    }
}

/// Who needs the screen to stay on: the camera, the sending of files, the work the scanner is doing. It may go to sleep once
/// none of them does, so that one ending doesn't put it to sleep under another. Used on the main thread only.
enum ScreenAwake {
    private static var reasons = Set<String>()

    static func keep(for reason: String, on: Bool) {
        if on { reasons.insert(reason) } else { reasons.remove(reason) }
        UIApplication.shared.isIdleTimerDisabled = !reasons.isEmpty
    }
}

/// Keeps the screen on while pages are cleaned or a PDF is made: an iPhone or iPad that goes to sleep stops the app.
/// (As StayAwakePlugin.kt on Android.)
@objc(StayAwakePlugin)
final class StayAwakePlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "StayAwakePlugin"
    let jsName = "StayAwake"
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "set", returnType: CAPPluginReturnPromise)]

    /// on: true keeps the screen on, false lets it go to sleep again.
    @objc func set(_ call: CAPPluginCall) {
        let keepOn = call.getBool("on", false)
        DispatchQueue.main.async {
            ScreenAwake.keep(for: "work", on: keepOn)
            call.resolve()
        }
    }
}

/// Whether this is a test build: one from Xcode or from TestFlight, not from the App Store.
enum TestBuild {
    static var isOne: Bool {
        #if DEBUG || targetEnvironment(simulator)
        return true
        #else
        return Bundle.main.appStoreReceiptURL?.lastPathComponent == "sandboxReceipt"
        #endif
    }
}
