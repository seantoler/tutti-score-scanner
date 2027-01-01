package io.github.seantoler.tuttiscorescanner;

import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(ScannerCameraPlugin.class); // the app's own camera
        registerPlugin(FlattenerPlugin.class); // the page-flattening model, run by the phone itself
        registerPlugin(SendFilesPlugin.class); // "Send test files"
        registerPlugin(StayAwakePlugin.class); // the screen stays on while a long PDF is made
        super.onCreate(savedInstanceState);
        // The test build is built for speed, as the real app is (build.gradle), but its web view can still be looked into:
        // GitHub's trial on an emulated phone (tools/phone-test.mjs) works through that door.
        if (getPackageName().endsWith(".test")) WebView.setWebContentsDebuggingEnabled(true);
        EdgeToEdge.enable(this);
    }
}
