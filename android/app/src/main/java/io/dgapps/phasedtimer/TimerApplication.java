package io.dgapps.phasedtimer;

import android.app.Application;
import io.dgapps.cockpit.api.Cockpit;

public class TimerApplication extends Application {
    @Override public void onCreate() {
        super.onCreate();
        // Cockpit calls this when an APK is ready. Wait through the final beeps even though the UI is idle.
        Cockpit.connect(this, TimerService::canRestart);
    }
}
