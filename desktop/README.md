# EON desktop 1.1.0
Real Electron app. UI is bundled in renderer/ and loads from file://, never from a website.
- Entities, memory, audit, keys are stored locally (userData/eon-store.json). Signing keys are encrypted with the OS keystore (safeStorage) when available.
- Works offline: create, configure, lifecycle, permissions, signing, squads, export/import.
- Needs the server only for AI thinking, sync, marketplace, developer keys (main process calls the EON API, whitelisted paths only).
- Menu: New entity, All entities, Marketplace, Export/Import backup, Open data folder. Single instance, tray icon.
Build: npm install; npm run dist (electron-builder: NSIS, AppImage, dmg). Icon: icon.png (identity arcs, 512px; make .ico/.icns from eon-icon-1024.png).

## Publishing checksums (every artifact, every platform)
Every artifact uploaded to a release gets its own checksum file named after it, in sha256sum format:
  EON-1.11.8-arm64.dmg.sha256   ->   "<digest>  EON-1.11.8-arm64.dmg"
  EON-1.11.8-x64.dmg.sha256
  EON-Setup.exe.sha256
  EON-1.11.8-x86_64.AppImage.sha256
  EON-1.11.8-amd64.deb.sha256
  EON-Android-1.12.5.apk.sha256
A combined file (EON-macOS.sha256, EON-1.11.8-linux.sha256) is allowed as an extra, never as the only one. The download route serves one platform at a time, so a checksum that names a different file verifies nothing while looking authoritative.

Write them in the release job, after the build and before the upload:
  node tools/release-checksums.mjs write dist --combined EON-1.11.8-all.sha256
Check the local directory (names and bytes) before uploading:
  node tools/release-checksums.mjs verify-dir dist
Check the published release, downloading the real bytes:
  node tools/release-checksums.mjs verify --repo aethongroup/aethon-desktop --tag eon-mac-v1.11.8
Check what the download routes actually serve:
  node tools/release-checksums.mjs routes

## macOS (dmg, arm64 + x64)
A dmg can only be built on a Mac (or a macOS CI runner such as GitHub Actions macos-latest). Nothing in the source is Windows-specific.
  npm install
  npm run dist:mac      # makes EON-1.1.1-arm64.dmg and EON-1.1.1-x64.dmg in dist/
Unsigned build: electron-builder ad-hoc signs it. On first open, users right-click the app > Open (or run: xattr -cr /Applications/EON.app). A paid Apple Developer ID is needed to remove that prompt. Keys use the macOS Keychain through safeStorage.

## Window controls (the reference pattern for the DATUM desktop apps)

The window is frameless on Windows and Linux and hidden-inset on macOS. `main.js` sets exactly one
of the two, by platform, and never both:

    ...(process.platform === 'darwin'
      ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 14, y: 11 } }
      : { frame: false })

`preload.js` draws the bar. On Windows and Linux it adds three 12px dots on the leading edge in the
order close, minimise, maximise; on macOS it draws no dots at all and only pads the brand 84px so
it clears the native traffic lights, which stay the only controls there. All three send one IPC
channel, `win:cmd`, with `min`, `max` or `close`; `main.js` turns `max` into a toggle. The bar is a
drag region and the dots carry `-webkit-app-region:no-drag` so they stay clickable inside it.
Double-clicking the bar toggles maximise.

Measured on 2026-12-06 with EON 1.11.8 and Electron 33.4.11, launched under a 1280x900 X display
with xfwm4, clicking each dot at its own coordinates and reading the window state back: maximise
1280x820 -> 1280x900, again -> back to 1280x820, minimise -> `Map State IsUnMapped`, close -> the
electron processes go from 6 to 0 and the window disappears, double-click the bar -> maximises,
dragging the bar moves the window. That run was on Linux, which takes the same non-darwin branch
Windows takes; the buttons have **not** been clicked on real Windows.
