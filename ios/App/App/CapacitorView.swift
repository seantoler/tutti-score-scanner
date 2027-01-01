// CapacitorView.swift: the app's one screen, a web view that shows the scanner (native-www/, the same app as the website).

import Capacitor
import SwiftUI

struct CapacitorView: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> CAPBridgeViewController { ScannerViewController() }

    func updateUIViewController(_ controller: CAPBridgeViewController, context: Context) {}
}

final class ScannerViewController: CAPBridgeViewController {
    // The app's own native parts. (Capacitor finds the ones from its packages by itself.)
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(HandOverPlugin())
        bridge?.registerPluginInstance(StayAwakePlugin())
        bridge?.registerPluginInstance(ScannerCameraPlugin())
        bridge?.registerPluginInstance(FlattenerPlugin())
        bridge?.registerPluginInstance(SendFilesPlugin())
        // The page's own ground, light and dark, so nothing white shows before the scanner is drawn.
        webView?.isOpaque = false
        webView?.backgroundColor = UIColor(named: "Ground")
        webView?.scrollView.backgroundColor = UIColor(named: "Ground")
        view.backgroundColor = UIColor(named: "Ground")
    }
}
