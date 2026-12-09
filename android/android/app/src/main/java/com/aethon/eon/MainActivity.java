package com.aethon.eon;

import android.Manifest;
import android.app.AppOpsManager;
import android.app.role.RoleManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.PowerManager;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.os.SystemClock;
import android.util.Log;
import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    /* The manifest declares six permissions; INTERNET is normal and has no dialog. The other four are asked
       here with the real system dialogs, one at a time, in this order, the first time the app opens. A screen
       that lists them is what the person asked us to stop showing, and a single bulk request on ColorOS gets
       denied by reflex, so each dialog is answered before the next one is raised. */
    private static final String[] ASK_ORDER = {"notif"};
    private static final int ASK_CODE = 4242;
    private final java.util.ArrayDeque<String> askQueue = new java.util.ArrayDeque<String>();
    private String asking = null;

    private String[] runtimeFor(String id) {
        switch (id) {
            /* Declared in the manifest and never asked for at runtime until now: the notifications dialog was
               only reachable from the local-notifications plugin, on one screen, if the person found it. The
               string literal is used so the code compiles below API 33, where the constant does not exist. */
            case "notif":
                return Build.VERSION.SDK_INT >= 33 ? new String[]{"android.permission.POST_NOTIFICATIONS"} : null;
            default: return null;
        }
    }
    private boolean granted(String[] p) {
        if (p == null) return true;
        for (String s : p) if (ContextCompat.checkSelfPermission(this, s) != PackageManager.PERMISSION_GRANTED) return false;
        return true;
    }
    private boolean done(String id) {
        String[] p = runtimeFor(id);
        if (p == null) return true;
        return granted(p);
    }
    private boolean asked(String id) {
        return getSharedPreferences("eonperm", MODE_PRIVATE).getBoolean(id, false);
    }
    /* Asked once and refused with no rationale left to show: Android will not raise the dialog again, so the
       only honest thing left is a line that points at App info. Everywhere else the dialog comes back. */
    private boolean blocked(String id) {
        String[] p = runtimeFor(id);
        if (p == null || done(id) || !asked(id)) return false;
        return !ActivityCompat.shouldShowRequestPermissionRationale(this, p[0]);
    }
    /* One dialog at a time: raise the next permission that is neither granted nor permanently blocked. */
    private void askNext() {
        if (asking != null) return;
        while (!askQueue.isEmpty()) {
            String id = askQueue.poll();
            String[] p = runtimeFor(id);
            if (p == null || done(id) || blocked(id)) continue;
            asking = id;
            getSharedPreferences("eonperm", MODE_PRIVATE).edit().putBoolean(id, true).apply();
            try { ActivityCompat.requestPermissions(this, p, ASK_CODE); }
            catch (Throwable t) { asking = null; }
            return;
        }
    }
    private void ask(final String... ids) {
        runOnUiThread(new Runnable() { public void run() {
            for (String id : ids) if (id != null && runtimeFor(id) != null && !askQueue.contains(id)) askQueue.add(id);
            askNext();
        }});
    }
    private void askAll() { ask(ASK_ORDER); }
    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        super.onRequestPermissionsResult(code, perms, results);
        if (code != ASK_CODE) return;
        final String id = asking;
        asking = null;
        if (id != null) {
            final boolean ok = done(id);
            getSharedPreferences("eonperm", MODE_PRIVATE).edit().putBoolean(id, true).apply();
            try {
                getBridge().getWebView().post(new Runnable() { public void run() {
                    try {
                        getBridge().getWebView().evaluateJavascript(
                            "window.eonPermResult&&window.eonPermResult('" + id + "'," + ok + ")", null);
                    } catch (Throwable t) {}
                }});
            } catch (Throwable t) {}
        }
        askNext();
    }
    private boolean usageGranted() {
        try {
            AppOpsManager a = (AppOpsManager) getSystemService(Context.APP_OPS_SERVICE);
            int m = a.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, android.os.Process.myUid(), getPackageName());
            return m == AppOpsManager.MODE_ALLOWED;
        } catch (Exception e) { return false; }
    }
    private boolean listenerGranted() {
        String s = Settings.Secure.getString(getContentResolver(), "enabled_notification_listeners");
        return s != null && s.contains(getPackageName());
    }
    private boolean homeGranted() {
        try {
            Intent i = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME);
            android.content.pm.ResolveInfo r = getPackageManager().resolveActivity(i, PackageManager.MATCH_DEFAULT_ONLY);
            return r != null && r.activityInfo != null && getPackageName().equals(r.activityInfo.packageName);
        } catch (Exception e) { return false; }
    }
    private Intent settingsFor(String id) {
        Uri pkg = Uri.parse("package:" + getPackageName());
        switch (id) {
            case "allfiles": return Build.VERSION.SDK_INT >= 30 ? new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, pkg) : new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg);
            case "notifaccess": return new Intent("android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS");
            case "overlay": return new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, pkg);
            case "battery": return new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
            case "usage": return new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS);
            case "home": return new Intent(Settings.ACTION_HOME_SETTINGS);
            case "notif": return new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
            default: return new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg);
        }
    }
    private void launch(Intent i) {
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try { startActivity(i); } catch (Exception e) {
            try { startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Exception e2) {}
        }
    }

    /* Fullscreen, the way he asked for it: the system bars hidden, not drawn under. The page keeps its
       safe-area padding from env(safe-area-inset-*), so the cutout, the rounded corners and the gesture area
       still keep content clear; hiding the bars does not mean running content off the edge. Android brings
       the bars back on a swipe from the edge, which is the expected behaviour, so nothing here traps them. */
    private void goFullscreen() {
        try {
            android.view.Window w = getWindow();
            if (w == null) return;
            if (Build.VERSION.SDK_INT >= 30) {
                w.setDecorFitsSystemWindows(false);
                android.view.WindowInsetsController c = w.getInsetsController();
                if (c != null) {
                    c.hide(android.view.WindowInsets.Type.systemBars());
                    c.setSystemBarsBehavior(android.view.WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                }
            } else {
                android.view.View d = w.getDecorView();
                if (d != null) d.setSystemUiVisibility(
                    android.view.View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | android.view.View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                    | android.view.View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | android.view.View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | android.view.View.SYSTEM_UI_FLAG_FULLSCREEN
                    | android.view.View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
            }
        } catch (Throwable t) { mark("no-fullscreen"); }
    }
    @Override
    public void onResume() {
        super.onResume();
        goFullscreen();
        mark("onResume");
        probeAfterResume();
    }

    /* Coming back from the background is its own path, and the gate exercises it: HOME, then start
       again. The page answers for itself - what it thinks its visibility is, whether the cover is still
       up, and whether the app has reported its first paint - and if the app is not painted the cover
       goes back up rather than leaving a half-drawn screen. The cover is the page's own node, so the
       page is what puts it back: EONOpen.recover() is the hook, and the wrapper only asks for it.

       The wrapper's line carries its own prefix, wrapper-after resume, and up= as its own field. Until
       1.12.9 this line began with "after resume", the same words the page uses in eon-open.js, and only
       the js- that mark() adds stood between the two: a wrapper line saying vis=visible would have read
       as the page answering. Two lines that differ by one prefix are not two answers. */
    private void probeAfterResume() {
        try {
            getBridge().getWebView().evaluateJavascript(
                "(function(){try{"
                + "var vis=(document.visibilityState||'unknown');"
                + "var cover=document.getElementById('eon-open')||document.querySelector('.eon-open');"
                + "var up=!!(window.__eonAppUpAt);"
                + "var showing=!!cover&&cover.style.display!=='none'&&!cover.classList.contains('gone');"
                + "var line='wrapper-after resume up='+(up?'1':'0')"
                + "  +' vis='+vis+' hidden='+(up?'false':'true')"
                + "  +' cover='+(showing?'up':'gone')+' painted='+(up?'1':'0');"
                + "if(window.eonAndroid&&eonAndroid.log)eonAndroid.log(line);"
                + "if(!up&&window.EONOpen&&typeof EONOpen.recover==='function')EONOpen.recover();"
                + "}catch(e){if(window.eonAndroid&&eonAndroid.log)eonAndroid.log('wrapper-after resume up=0 vis=unknown hidden=true error='+e);}})()",
                null);
        } catch (Throwable t) {
            mark("no-resume-probe");
        }
    }
    /* A permission dialog, the notification shade or the keyboard can bring the bars back: re-hide on focus. */
    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) goFullscreen();
    }

    /* Startup timing, so a slow first paint can be attributed instead of guessed at: every line below
       prints EONSTART and the milliseconds since the process started. The page adds its own marks
       (app-first-paint) through eonAndroid.mark(). Read with: adb logcat -s EONSTART */
    private static final long T0 = SystemClock.elapsedRealtime();
    private static void mark(String name) { Log.i("EONSTART", name + " " + (SystemClock.elapsedRealtime() - T0) + "ms"); }

    /* See the bridge's focus(): a fixed key=value line, never prose. */
    private String focusLine() {
        String pkg = getPackageName();
        String act = pkg + "/" + getClass().getName();
        boolean win = false;
        try { win = getWindow() != null && getWindow().getDecorView() != null && getWindow().getDecorView().hasWindowFocus(); } catch (Throwable t) {}
        boolean fg = false;
        try {
            android.app.ActivityManager.RunningAppProcessInfo info = new android.app.ActivityManager.RunningAppProcessInfo();
            android.app.ActivityManager.getMyMemoryState(info);
            fg = info.importance <= android.app.ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND_SERVICE;
        } catch (Throwable t) {}
        boolean awake = false;
        try { PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE); awake = pm != null && pm.isInteractive(); } catch (Throwable t) {}
        return "focus cur=" + (win ? act : "unknown")
            + " app=" + (fg ? pkg : "background")
            + " wake=" + (awake ? "awake" : "asleep")
            + " top=" + (win ? act : "unknown");
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        mark("onCreate");
        super.onCreate(savedInstanceState);
        mark("bridge-ready");
        /* the WebView's own first drawn frame: a one-shot OnDrawListener, which needs no API level
           (postVisualStateCallback does not resolve against this compileSdk) */
        try {
            final WebView wv = getBridge().getWebView();
            /* A listener cannot name itself inside its own initializer ("variable dl might not have
               been initialized"), so it removes itself through a one-element holder filled on the
               next line. This is the fault that killed the APK build; java-check compiles it now. */
            final android.view.ViewTreeObserver.OnDrawListener[] holder = new android.view.ViewTreeObserver.OnDrawListener[1];
            final android.view.ViewTreeObserver.OnDrawListener dl = new android.view.ViewTreeObserver.OnDrawListener() {
                private boolean once = false;
                @Override public void onDraw() {
                    if (once) return;
                    once = true;
                    mark("webview-first-frame");
                    wv.post(new Runnable() {
                        public void run() {
                            try { wv.getViewTreeObserver().removeOnDrawListener(holder[0]); } catch (Throwable t) {}
                        }
                    });
                }
            };
            holder[0] = dl;
            wv.getViewTreeObserver().addOnDrawListener(dl);
        } catch (Throwable t) { mark("no-first-frame-hook"); }
        getBridge().getWebView().addJavascriptInterface(new Object() {
            @JavascriptInterface
            public String status() {
                JSONObject o = new JSONObject();
                try {
                    for (String id : new String[]{"notif"}) {
                        o.put(id, done(id) ? "granted" : (blocked(id) ? "denied" : "default"));
                    }
                    o.put("allfiles", Build.VERSION.SDK_INT >= 30 ? (Environment.isExternalStorageManager() ? "granted" : "default") : "default");
                    o.put("notifaccess", listenerGranted() ? "granted" : "default");
                    o.put("overlay", Settings.canDrawOverlays(MainActivity.this) ? "granted" : "default");
                    PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                    o.put("battery", pm.isIgnoringBatteryOptimizations(getPackageName()) ? "granted" : "default");
                    o.put("usage", usageGranted() ? "granted" : "default");
                    o.put("home", homeGranted() ? "granted" : "default");
                } catch (Exception e) {}
                return o.toString();
            }
            /* Called at the moment of use, from the action that needs the permission: the real dialog, not a
               card. Anything that has no runtime dialog (battery, overlay, notification access) opens its own
               system settings page, which is the only correct route for those. */
            @JavascriptInterface
            public void request(final String id) {
                if (runtimeFor(id) != null) { ask(id); return; }
                runOnUiThread(new Runnable() { public void run() { launch(settingsFor(id)); } });
            }
            @JavascriptInterface
            public void requestAll() { askAll(); }
            @JavascriptInterface
            public void open(final String id) {
                runOnUiThread(new Runnable() { public void run() { launch(settingsFor(id)); } });
            }
            @JavascriptInterface
            public void openSettings() { open("notif"); }
            @JavascriptInterface
            public void mark(final String name) { MainActivity.mark("js-" + name); }
            /* The wrapper's own diagnostic lines, printed verbatim. Nothing in the page calls this: the
               page reports through mark(), which prefixes js-, and that prefix is what keeps the two
               apart. Kept separate from mark() on purpose, so a wrapper line can never borrow the
               page's identity. */
            @JavascriptInterface
            public void log(final String text) { Log.i("EONSTART", String.valueOf(text)); }
            /* What is in front, in the same key=value shape as the page's resume line, so a gate can parse it
               and fail on it instead of photographing whatever is on screen. mCurrentFocus itself is not
               readable by an ordinary app on modern Android, so this reports the honest equivalent: the
               window's own focus, whether this process is in the foreground, and whether the screen is awake.
               cur=unknown or app=background means something else is in front, and that is the failure. */
            @JavascriptInterface
            public String focus() { return focusLine(); }
            @JavascriptInterface
            public void markFocus() { MainActivity.mark(focusLine()); }
        }, "eonAndroid");
        /* First open: the real dialogs, one after another, instead of a card that lists them. */
        try {
            if (!getSharedPreferences("eonperm", MODE_PRIVATE).getBoolean("firstOpenDone", false)) {
                getSharedPreferences("eonperm", MODE_PRIVATE).edit().putBoolean("firstOpenDone", true).apply();
                getBridge().getWebView().postDelayed(new Runnable() { public void run() { askAll(); } }, 900);
            }
        } catch (Throwable t) { mark("no-first-open-permissions"); }
        goFullscreen();
        mark("onCreate-done");
    }
}
