// AppDelegate.swift: what iOS asks of the app as a whole (made by Capacitor; the camera's upright screen is ours).

import UIKit
import Capacitor

class AppDelegate: NSObject, UIApplicationDelegate {
    /// While an iPhone's camera is open its screen stays upright (ScannerCameraPlugin.swift).
    static var staysUpright = false

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        return true
    }

    func application(
        _ application: UIApplication,
        configurationForConnecting connectingSceneSession: UISceneSession,
        options: UIScene.ConnectionOptions
    ) -> UISceneConfiguration {
        let configuration = UISceneConfiguration(name: nil, sessionRole: connectingSceneSession.role)
        configuration.delegateClass = SceneDelegate.self
        return configuration
    }

    func application(
        _ application: UIApplication,
        supportedInterfaceOrientationsFor window: UIWindow?
    ) -> UIInterfaceOrientationMask {
        Self.staysUpright ? .portrait : ApplicationDelegateProxy.shared.application(application, supportedInterfaceOrientationsFor: window)
    }
}
