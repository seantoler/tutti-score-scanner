// PageCorners.swift: the page-corner model (app/models/README.md), run by ONNX Runtime on the device's own processor (the
// Android app's PageCorners.kt). It gives the page's four corners in the camera's small picture and how sure it is that a
// page is there. The model comes with the app; nothing is fetched and nothing leaves the device.

import Foundation
import OnnxRuntimeBindings

final class PageCorners {
    /// Where `npm run ios` puts the web app's copy of the model.
    private static let modelFile = "public/app/models/page-corners"
    private static let cores: Int32 = 2

    private let environment: ORTEnv
    private let session: ORTSession
    private let inputName: String
    private let input: ORTValue
    private let numbers: NSMutableData

    /// The picture the model looks at: filled by FrameReader before each look.
    var picture: UnsafeMutablePointer<Float> { numbers.mutableBytes.assumingMemoryBound(to: Float.self) }

    init() throws {
        guard let file = Bundle.main.path(forResource: Self.modelFile, ofType: "ort") else { throw CocoaError(.fileNoSuchFile) }
        environment = try ORTEnv(loggingLevel: .warning)
        let options = try ORTSessionOptions()
        try options.setIntraOpNumThreads(Self.cores)
        // Between looks its threads sleep instead of standing ready, so that cleaning can have the cores.
        try options.addConfigEntry(withKey: "session.intra_op.allow_spinning", value: "0")
        session = try ORTSession(env: environment, modelPath: file, sessionOptions: options)
        guard let name = try session.inputNames().first else { throw CocoaError(.fileReadCorruptFile) }
        inputName = name
        let side = Int(FRAME_MODEL)
        numbers = NSMutableData(length: MemoryLayout<Float>.size * 3 * side * side) ?? NSMutableData()
        input = try ORTValue(tensorData: numbers, elementType: .float, shape: [1, side as NSNumber, side as NSNumber, 3])
    }

    /// The corners as shares of the picture (top left, top right, bottom right, bottom left), and the model's sureness, 0 to 1.
    func look() throws -> (corners: [Float], sure: Float) {
        let answer = try session.run(withInputs: [inputName: input], outputNames: ["coords", "score_logit"], runOptions: nil)
        let corners = try Self.floats(answer["coords"]), score = try Self.floats(answer["score_logit"])
        guard corners.count >= 8, let logit = score.first else { throw CocoaError(.fileReadCorruptFile) }
        return (Array(corners.prefix(8)), 1 / (1 + exp(-logit)))
    }

    private static func floats(_ value: ORTValue?) throws -> [Float] {
        guard let data = try value?.tensorData() else { return [] }
        return Array(UnsafeBufferPointer(start: data.bytes.assumingMemoryBound(to: Float.self), count: data.length / MemoryLayout<Float>.size))
    }
}
