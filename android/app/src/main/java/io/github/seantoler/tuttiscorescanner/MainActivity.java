package io.github.seantoler.tuttiscorescanner;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(ScannerCameraPlugin.class); // the app's own camera
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
