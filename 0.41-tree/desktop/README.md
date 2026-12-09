# EON desktop 1.1.0
Real Electron app. UI is bundled in renderer/ and loads from file://, never from a website.
- Entities, memory, audit, keys are stored locally (userData/eon-store.json). Signing keys are encrypted with the OS keystore (safeStorage) when available.
- Works offline: create, configure, lifecycle, permissions, signing, squads, export/import.
- Needs the server only for AI thinking, sync, marketplace, developer keys (main process calls the EON API, whitelisted paths only).
- Menu: New entity, All entities, Marketplace, Export/Import backup, Open data folder. Single instance, tray icon.
Build: npm install; npm run dist (electron-builder: NSIS, AppImage, dmg). Icon: icon.png (identity arcs, 512px; make .ico/.icns from eon-icon-1024.png).

## macOS (dmg, arm64 + x64)
A dmg can only be built on a Mac (or a macOS CI runner such as GitHub Actions macos-latest). Nothing in the source is Windows-specific.
  npm install
  npm run dist:mac      # makes EON-1.1.1-arm64.dmg and EON-1.1.1-x64.dmg in dist/
Unsigned build: electron-builder ad-hoc signs it. On first open, users right-click the app > Open (or run: xattr -cr /Applications/EON.app). A paid Apple Developer ID is needed to remove that prompt. Keys use the macOS Keychain through safeStorage.
