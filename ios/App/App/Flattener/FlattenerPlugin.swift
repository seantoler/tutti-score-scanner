// FlattenerPlugin.swift: runs the page-flattening model on the iPhone or iPad itself instead of inside the web view (the
// Android app's FlattenerPlugin.kt, Dec 27, 2026). Inside the web view Apple's browser leaves it one processor core: on
// Sean's iPad Pro it took 2 to 4.5 of a page's 5 to 8 seconds. The same model file and the same picture give the same
// answer; everything around the model stays in the engine (engine/src/model-flatten.js).
//
// What the page can ask (app/js/standalone-host.js, flattenOnDevice):
//   run({ input })   input: the model's picture, 3 x 712 x 488 32-bit floats as base64 text. Answer: { answers }: the
//                    model's answer for the picture and then for its mirror image, as base64 text; and, for the test log,
//                    cores, milliseconds, powerSaver and heat (0, cool, to 4)
//   warm()           loads the model, so that the first page doesn't wait for it

import Capacitor
import Foundation
import os

@objc(FlattenerPlugin)
final class FlattenerPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "FlattenerPlugin"
    let jsName = "Flattener"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "warm", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "run", returnType: CAPPluginReturnPromise)
    ]

    /// One thing at a time, away from the screen's own work.
    private let queue = DispatchQueue(label: "flattener", qos: .userInitiated)
    private var model: OpaquePointer?
    private static let log = Logger(subsystem: Bundle.main.bundleIdentifier ?? "scanner", category: "flattener")

    deinit { flattener_free(model) }

    @objc func warm(_ call: CAPPluginCall) {
        work(call) {
            _ = try self.ready()
            return [:]
        }
    }

    @objc func run(_ call: CAPPluginCall) {
        let input = call.getString("input")
        work(call) {
            let began = ProcessInfo.processInfo.systemUptime
            guard let input, let bytes = Data(base64Encoded: input), bytes.count == 4 * Int(FLATTENER_PICTURE) else { throw FlattenerProblem("the picture isn't the size it should be") }
            var picture = [Float](repeating: 0, count: Int(FLATTENER_PICTURE)), answers = [Float](repeating: 0, count: 2 * Int(FLATTENER_ANSWER))
            _ = picture.withUnsafeMutableBytes { bytes.copyBytes(to: $0) }
            var problem = [CChar](repeating: 0, count: 500)
            guard flattener_look(try self.ready(), picture, &answers, &problem, Int32(problem.count)) else { throw FlattenerProblem(String(cString: problem)) }
            let device = ProcessInfo.processInfo, milliseconds = Int(1000 * (device.systemUptime - began))
            Self.log.notice("Flattened a page in \(milliseconds) ms on \(Self.cores) cores")   // (tools/iphone-test.mjs looks for it)
            return [
                "answers": answers.withUnsafeBytes { Data($0) }.base64EncodedString(),
                "cores": Self.cores,
                "milliseconds": milliseconds,
                "powerSaver": device.isLowPowerModeEnabled,
                "heat": [ProcessInfo.ThermalState.nominal: 0, .fair: 1, .serious: 3, .critical: 4][device.thermalState] ?? 0
            ]
        }
    }

    private func work(_ call: CAPPluginCall, _ job: @escaping () throws -> [String: Any]) {
        queue.async {
            do {
                call.resolve(try job())
            } catch {
                Self.log.error("The flattening model couldn't run: \(String(describing: error), privacy: .public)")
                call.reject("The flattening model couldn't run: \(error)")
            }
        }
    }

    // The model's file is where `npm run ios` puts the web app's copy of it.
    private func ready() throws -> OpaquePointer {
        if let model { return model }
        guard let file = Bundle.main.path(forResource: "public/app/models/flattener-dewarp", ofType: "onnx") else { throw FlattenerProblem("it isn't in the app") }
        var problem = [CChar](repeating: 0, count: 500)
        guard let read = flattener_new(file, Int32(Self.cores), &problem, Int32(problem.count)) else { throw FlattenerProblem(String(cString: problem)) }
        model = read
        return read
    }

    /// The device's fast cores (2 on an iPhone, 3 or more on an iPad Pro); its slow ones would hold them back.
    private static let cores: Int = {
        var count: Int32 = 0, size = MemoryLayout<Int32>.size
        guard sysctlbyname("hw.perflevel0.physicalcpu", &count, &size, nil, 0) == 0, count > 0 else { return 2 }
        return min(4, Int(count))
    }()
}

private struct FlattenerProblem: Error, CustomStringConvertible {
    let description: String
    init(_ description: String) { self.description = description }
}
