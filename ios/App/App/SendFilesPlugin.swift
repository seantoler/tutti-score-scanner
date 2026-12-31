// SendFilesPlugin.swift: "Send test files" on an iPhone or iPad (Dec 30, 2026): opens the upload page over the app, with one
// file ready for it. SendFilesPlugin.kt and SendFilesActivity.kt do the same on Android, and say why it is made so.
//
// What the page can ask (app/js/standalone-host.js, sendTestFiles):
//   open({ uri, address })   uri: the file, in the app's cache; address: the upload page's, https. Answer, once the page is closed
//                            again: { given }: whether the upload page took the file. The file is removed then.
//                            Rejected with the code OLD before iOS 18.4, where an app can't hand a web page a file.

import Capacitor
import UIKit
import WebKit

@objc(SendFilesPlugin)
final class SendFilesPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "SendFilesPlugin"
    let jsName = "SendFiles"
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise)]

    @objc func open(_ call: CAPPluginCall) {
        guard #available(iOS 18.4, *) else { return call.reject("A web page can't be handed a file before iOS 18.4.", "OLD") }
        guard TestBuild.isOne else { return call.reject("Only a test build sends test files.") }
        guard let file = call.getString("uri").flatMap(URL.init(string:)), file.isFileURL, FileManager.default.fileExists(atPath: file.path) else { return call.reject("There is no such file.") }
        guard let address = call.getString("address").flatMap(URL.init(string:)), Self.isSafe(address) else { return call.reject("The upload page's address isn't a safe one.") }
        DispatchQueue.main.async {
            guard let screen = self.bridge?.viewController, screen.presentedViewController == nil else { return call.reject("Another screen is open.") }
            let page = SendFilesScreen(address: address, file: file) { given in
                try? FileManager.default.removeItem(at: file)
                call.resolve(["given": given])
            }
            let around = UINavigationController(rootViewController: page)
            around.modalPresentationStyle = .fullScreen
            screen.present(around, animated: true)
        }
    }

    private static func isSafe(_ address: URL) -> Bool {
        #if targetEnvironment(simulator)
        if address.scheme == "data" { return true }   // (the test's own upload page: ScannerTest.swift)
        #endif
        return address.scheme == "https" && address.host != nil
    }
}

/// Whether two web addresses belong to the same site: both host names end in the same two words. The same as SameSite.kt.
enum SameSite {
    static func are(_ one: String?, _ other: String?) -> Bool {
        guard let one, let other else { return false }
        return site(one) == site(other)
    }

    private static func site(_ host: String) -> String { host.lowercased().split(separator: ".").suffix(2).joined(separator: ".") }
}

@available(iOS 18.4, *)
private final class SendFilesScreen: UIViewController, WKNavigationDelegate, WKUIDelegate {
    private let address: URL
    private let file: URL
    private let closed: (Bool) -> Void
    private var given = false
    private let page = WKWebView()
    private let waiting = UIActivityIndicatorView(style: .large)
    private let trouble = UILabel()

    init(address: URL, file: URL, closed: @escaping (Bool) -> Void) {
        self.address = address
        self.file = file
        self.closed = closed
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { fatalError("made in code only") }

    override func viewDidLoad() {
        super.viewDidLoad()
        title = "Send test files"
        view.backgroundColor = .systemBackground
        navigationItem.rightBarButtonItem = UIBarButtonItem(title: "Close", style: .plain, target: self, action: #selector(close))
        trouble.text = "The upload page can't be reached. Check that you're online, then close this and try again."
        trouble.numberOfLines = 0
        trouble.textAlignment = .center
        trouble.isHidden = true
        page.navigationDelegate = self
        page.uiDelegate = self
        for part in [page, waiting, trouble] {
            part.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview(part)
        }
        NSLayoutConstraint.activate([
            page.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            page.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            page.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            page.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            waiting.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            waiting.centerYAnchor.constraint(equalTo: view.centerYAnchor),
            trouble.centerYAnchor.constraint(equalTo: view.centerYAnchor),
            trouble.leadingAnchor.constraint(equalTo: view.readableContentGuide.leadingAnchor),
            trouble.trailingAnchor.constraint(equalTo: view.readableContentGuide.trailingAnchor)
        ])
        waiting.startAnimating()
        page.load(URLRequest(url: address))
    }

    // (a long upload stops when the device goes to sleep)
    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        UIApplication.shared.isIdleTimerDisabled = true
    }

    override func viewDidDisappear(_ animated: Bool) {
        super.viewDidDisappear(animated)
        UIApplication.shared.isIdleTimerDisabled = false
    }

    // Closing stops an upload that is still going, and the app can't tell whether one is: once the page has the file, it asks.
    @objc private func close() {
        guard given else { return leave() }
        let question = UIAlertController(title: "Has the page said it's done?", message: "Closing now stops an upload that is still going.", preferredStyle: .alert)
        question.addAction(UIAlertAction(title: "Close", style: .default) { _ in self.leave() })
        question.addAction(UIAlertAction(title: "Stay", style: .cancel))
        present(question, animated: true)
    }

    private func leave() { dismiss(animated: true) { self.closed(self.given) } }

    /// Hands the page the file when it asks for one.
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        given = true
        completionHandler([file])
    }

    // The page's own moves, such as from a short address to its real one, are let through; a tapped link must stay on the site.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard action.navigationType == .linkActivated, let link = action.request.url, !SameSite.are(link.host, webView.url?.host) else { return decisionHandler(.allow) }
        decisionHandler(.cancel)
        UIApplication.shared.open(link)
    }

    // (a link that would open a window of its own opens here)
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        webView.load(action.request)
        return nil
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { waiting.stopAnimating() }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        waiting.stopAnimating()
        guard (error as NSError).code != NSURLErrorCancelled, webView.url == nil || webView.url == address else { return }
        page.isHidden = true
        trouble.isHidden = false
    }
}
