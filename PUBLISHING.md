# Before AI Multi-Platform Build & Store Publishing Guide

Before AI uses a single zero-dependency codebase (`sites.js`, `storage.js`, `i18n.js`, `background.js`, `content-reddit.js`, `content-search-fallback.js`, `content_detector.js`, `popup.*`, `_locales/`) and generates packages for **Chrome / Edge / Brave**, **Firefox (Desktop & Android)**, and **Safari (iOS / iPadOS & macOS)** via `scripts/build.mjs`.

---

## One-Command Build

```bash
node scripts/build.mjs
```

Outputs:
- **Chrome / Edge / Brave**: `dist/before-ai-chrome-v1.3.0.zip` (unpacked in `dist/chrome/`)
- **Firefox (AMO Desktop + Android)**: `dist/before-ai-firefox-v1.3.0.zip` (unpacked in `dist/firefox/`)
- **Safari (iOS + macOS Universal Xcode Project)**: `safari/Before AI/Before AI.xcodeproj`

---

## 1. Chrome Web Store & Microsoft Edge Add-ons

### Package Upload
- Upload `dist/before-ai-chrome-v1.3.0.zip` directly (Edge Add-ons accepts the same Chromium MV3 ZIP).

### Permission Justifications (Store Review)
- **`declarativeNetRequest`**: Rewrites URL query parameters locally for enabled search engines and academic databases to enforce the user's cutoff date (`Before AI` or `After AI` mode). Reads or transmits no page content.
- **`storage`**: Persists user preferences (global toggle, mode, language, cutoff date, tamper warning toggle, enabled sites, whitelist) locally in `chrome.storage.local`.
- **`contextMenus`**: Adds right-click context menus to open pages/links in Wayback Machine snapshots.
- **`webNavigation`**: Appends date query operators for Ecosia, Yandex, YouTube, GitHub, and StackOverflow, and resolves pre-cutoff Wikipedia revision IDs (`oldid`).
- **`tabs`**: Reads active tab URL for Wayback jumps, Wikipedia revision redirects, and one-click domain whitelisting.
- **`scripting`**: Injects a non-blocking banner on Wikipedia articles created after the cutoff date and refreshes the Reddit / search fallback quick bars during SPA navigation.
- **Host Permissions**: Scoped to the 27 supported search, academic, and community domains (including all iOS Safari default search engines); `content_detector.js` runs locally in-page on `http(s)` pages to inspect public metadata tags without any network requests.

### Privacy Practices
- **Single Purpose**: Lock web search, academic lookup, Wikipedia reading, and web snapshots before (or after) the AI era.
- **Data Collection**: **Zero data collected, stored remotely, transmitted, or sold.**

---

## 2. Firefox Add-ons (AMO)

### Manifest Overrides (`manifests/firefox.json`)
`scripts/build.mjs` automatically merges `manifests/firefox.json` into `dist/firefox/manifest.json`:
- Replaces `background.service_worker` with `background.scripts: ["background.js"]` (`type: "module"`).
- Sets fixed extension ID `before-ai@braklouis.github.io` (`strict_min_version: "128.0"`, including `gecko_android`).
- Declares Mozilla's mandatory `data_collection_permissions: { "required": ["none"] }`.

### Local Testing & Submission
1. Test locally via `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…** → select `dist/firefox/manifest.json`.
2. Submit `dist/before-ai-firefox-v1.3.0.zip` at [addons.mozilla.org/developers](https://addons.mozilla.org/developers/) (all code is unminified/unbundled plain JS, so no separate source archive is required).

---

## 3. Apple App Store — Safari (iOS / iPadOS & macOS)

The `safari-overrides/` directory is automatically applied every time `node scripts/build.mjs --target=safari` runs:
- **Container Onboarding UI (`Main.html`, `Style.css`, `Script.js`, `ViewController.swift`)**: Responsive iOS & macOS setup guide with Dark Mode support, bilingual `EN / 中文` switcher, scrollable `WKWebView` on iOS, and a native **Open iOS Settings** button (`UIApplication.openSettingsURLString`).
- **Privacy Manifest (`PrivacyInfo.xcprivacy`)**: Bundled into both `Shared (App)/Resources` and `Shared (Extension)/Resources` (`NSPrivacyTracking = false`, empty `NSPrivacyCollectedDataTypes`, empty `NSPrivacyAccessedAPITypes`).
- **Export Compliance & Display Name (`Info.plist`)**: Automatically sets `ITSAppUsesNonExemptEncryption = false` and `CFBundleDisplayName = Before AI` on both `iOS (App)` and `macOS (App)`.
- **App Store Connect Icon**: `icons/icon-1024.png` is generated as a 1024×1024 opaque RGB PNG (no alpha channel) and populated into `Shared (App)/Assets.xcassets/AppIcon.appiconset`.

### iOS & macOS Xcode Checklist Before Uploading
1. Open `safari/Before AI/Before AI.xcodeproj` in Xcode.
2. Select the root **Before AI** project → **Signing & Capabilities**:
   - Choose your Apple Developer **Team** for all 4 targets:
     - `Before AI (iOS)` (`io.github.braklouis.before-ai` or your own unique bundle ID)
     - `Before AI Extension (iOS)` (`<app-bundle-id>.Extension` — must stay prefixed by the app bundle ID!)
     - `Before AI (macOS)` (`<app-bundle-id>`)
     - `Before AI Extension (macOS)` (`<app-bundle-id>.Extension`)
   - Note: If you change `io.github.braklouis.before-ai` to your own bundle ID, also update `extensionBundleIdentifier` in `Shared (App)/ViewController.swift` to `<your-bundle-id>.Extension`.
3. **Test on Physical iPhone/iPad (Recommended)**:
   - Select scheme `Before AI (iOS)` → Run on device.
   - Tap **Open iOS Settings** → **Apps → Safari → Extensions → Before AI** → turn on **Allow Extension** and allow site permissions.
   - Verify in Safari: tap the Extensions icon in the address bar → **Before AI** → test cutoff date, Google/Bing/Wikipedia, Wayback snapshot, Tamper Warning banner, and After AI mode.
4. **Archive & Upload to App Store Connect**:
   - Select `Before AI (iOS)` with destination **Any iOS Device (arm64)** → **Product → Archive** → **Distribute App → App Store Connect**.
   - Repeat with `Before AI (macOS)` (**Any Mac**) if publishing the macOS companion app as well.

### Suggested App Store Review Notes (English)
> Before AI is a Safari Web Extension that constrains search engines and academic databases to results before a user-selected cutoff date (default 2022-11-29), resolves pre-cutoff Wikipedia revisions via the public MediaWiki API, and opens Wayback Machine snapshots. The companion iOS/macOS app provides setup instructions and a shortcut to Safari Extensions Settings. All settings are stored strictly on-device with zero accounts, zero analytics, and zero third-party tracking.
