# The two lines that were wrong: aethon-desktop eon-android-src/gate/run.sh at 746bd26^.
APK=${APK:-$(ls "$ROOT"/EON-Android-*.apk 2>/dev/null | head -1)}
adb install "$APK" || fail "the APK did not install"
