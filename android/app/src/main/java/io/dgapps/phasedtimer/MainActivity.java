package io.dgapps.phasedtimer;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.WindowInsets;
import android.webkit.*;
import androidx.webkit.WebViewAssetLoader;

public class MainActivity extends Activity {
    private static final String HOST = "phasedtimer.dgapps.io";
    private WebView web;

    @Override public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        web = new WebView(this);
        web.setBackgroundColor(0xff04060f);
        web.setOnApplyWindowInsetsListener((view, insets) -> {
            int types = WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime();
            var edges = insets.getInsets(types);
            view.setPadding(edges.left, edges.top, edges.right, edges.bottom);
            return new WindowInsets.Builder(insets).setInsets(types, android.graphics.Insets.NONE).build();
        });
        setContentView(web);
        var loader = new WebViewAssetLoader.Builder().setDomain(HOST)
                .addPathHandler("/", new WebViewAssetLoader.AssetsPathHandler(this)).build();
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.addJavascriptInterface(new Controls(), "PhasedTimer");
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (url.getPath().equals("/") || url.getPath().equals("/help")) {
                    url = url.buildUpon().path("/index.html").build();
                }
                return loader.shouldInterceptRequest(url);
            }

            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (HOST.equals(url.getHost()) && "https".equals(url.getScheme())) return false;
                if ("https".equals(url.getScheme())) startActivity(new Intent(Intent.ACTION_VIEW, url));
                return true;
            }
        });
        if (checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[] {android.Manifest.permission.POST_NOTIFICATIONS}, 1);
        }
        web.loadUrl("https://" + HOST + "/");
    }

    @Override protected void onResume() {
        super.onResume();
        web.onResume();
        TimerService.listener = state -> web.evaluateJavascript("window.onTimerState?.(" + state + ")", null);
        TimerService.sync();
    }

    @Override protected void onPause() {
        TimerService.listener = null;
        web.onPause();
        super.onPause();
    }

    @Override protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }

    private class Controls {
        @JavascriptInterface public void start(int hold, int rest, int reps, int countdown, boolean muted, boolean vibration) {
            startForegroundService(new Intent(MainActivity.this, TimerService.class)
                    .putExtra("hold", hold).putExtra("rest", rest).putExtra("reps", reps)
                    .putExtra("countdown", countdown).putExtra("muted", muted).putExtra("vibration", vibration));
        }

        @JavascriptInterface public void stop() {
            stopService(new Intent(MainActivity.this, TimerService.class));
        }

        @JavascriptInterface public void sync() { runOnUiThread(TimerService::sync); }
        @JavascriptInterface public void update(int hold, int rest, int reps) {
            runOnUiThread(() -> TimerService.update(hold, rest, reps));
        }
        @JavascriptInterface public void setMuted(boolean muted) { runOnUiThread(() -> TimerService.setMuted(muted)); }
        @JavascriptInterface public void setVibration(boolean enabled) { runOnUiThread(() -> TimerService.setVibration(enabled)); }
    }
}
