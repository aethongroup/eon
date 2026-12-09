# The two lines that were wrong: aethon-desktop eon-android-src/gate/apk-perms.sh at 278d748.
PRIVATE_NS=${PRIVATE_NS:-com.aethon.eon.}
EXTRA=$(comm -23 <(printf '%s\n' "$ACTUAL") <(printf '%s\n' "$ALLOWED") | grep -v "^${PRIVATE_NS}" || true)
