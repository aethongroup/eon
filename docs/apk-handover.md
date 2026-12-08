# Handover to the APK agent: permissions and fullscreen (8 December 2026)

The shell changed in two ways. Both are in source only: nothing here was built or run on a device, so the
four checks at the bottom are the gate, not a formality.

## What changed

**Permissions.** The manifest now declares two: `INTERNET` and `POST_NOTIFICATIONS`. Camera, microphone,
location and their `uses-feature` lines are gone, because no feature in the app uses them and a dialog the
person cannot act on is noise. `MainActivity` keeps a queue that raises the real system dialog for
`POST_NOTIFICATIONS` 900 ms after the first launch and again at the moment of use, released one at a time
from `onRequestPermissionsResult`. A permission refused with no rationale left is skipped and is the only
state the page reports as `denied`, which is the one case where a line pointing at App info is correct.
The old request map also carried `READ_CONTACTS`, `READ_MEDIA_*` and `READ_EXTERNAL_STORAGE`, none of them
declared: those requests are refused instantly with no dialog, so they could only ever fail silently. They
are gone.

**Fullscreen.** `goFullscreen()` hides the system bars rather than drawing under them: on API 30+ it calls
`setDecorFitsSystemWindows(false)` and hides `WindowInsets.Type.systemBars()` with
`BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE`; below 30 it sets the immersive-sticky flags. It runs on launch, on
resume and on window focus, because a dialog or the notification shade brings the bars back. The page pads by
`env(safe-area-inset-*)`, so the cutout, the rounded corners and the gesture area still hold content clear.

## Not done, deliberately

No `WebChromeClient` subclass overriding `onPermissionRequest`. There are no Capacitor sources or SDK in this
environment, so the superclass constructor cannot be verified, and a wrong one breaks the build. Capacitor's
own client grants video and audio capture when the app holds the permission. If capture is ever added, confirm
`BridgeWebChromeClient(Bridge)` from the Capacitor sources first, then map `RESOURCE_VIDEO_CAPTURE` and
`RESOURCE_AUDIO_CAPTURE`, hold the request and grant it from `onRequestPermissionsResult`.

## Build

Build from `android/` as usual. Do not bump the version for this: the desktop and APK artifacts stay on
1.12.7 until a rebuilt bundle can back a bump. `android/www/eon.js` is identical to `web/public/eon.js`, and a
test fails if it drifts.

## The four checks for the gate

1. Clean install, first launch: exactly one system dialog appears (notifications on Android 13+), and no
   screen, card or banner in the app lists permissions. Nothing else is asked.
2. A notification scheduled from the app appears in the shade. Then revoke notifications in App info and
   trigger the same action: the app asks with the system dialog at that moment instead of dropping the
   notification silently. Refuse it permanently: the app stays quiet and the Device access page is the only
   place that points at App info.
3. Bars hidden at launch, still hidden after the notification shade is pulled down and dismissed and after
   the keyboard opens and closes, and a swipe from the edge brings them back temporarily.
4. At 360 px wide, with the bars hidden and the keyboard open: the composer lifts above the keyboard, SEND is
   reachable, and nothing sits under the gesture area or the cutout.

Also worth logging once: `location.origin` at first paint. It should be `https://appassets.androidplatform.net`
(Capacitor 6 default, since `capacitor.config.json` sets no `androidScheme`). If it is ever `file://`, media
capture is refused before Android is asked, and the shell needs `WebViewAssetLoader` plus a localStorage copy
from the old origin.
