**English** | [简体中文](./README.zh-CN.md)

# Before AI

A lightweight, zero-dependency cross-browser extension (**Chrome / Edge / Brave, Firefox Desktop & Android, Safari iOS & macOS**) with bilingual UI (**English / Simplified Chinese**, auto-detected with one-click toggle). It locks web search, academic databases, Wikipedia revisions, and web snapshots to **before ChatGPT launched** (default cutoff: **`2022-11-29`**, excluding launch day `2022-11-30`; customizable), helping you browse the pre-AI web.

---

## Installation

### 1. Chrome / Edge / Brave (Recommended)
1. Download `before-ai-chrome-v1.3.0.zip` from [GitHub Releases](https://github.com/braklouis/before-ai/releases) and unzip it (or `git clone https://github.com/braklouis/before-ai.git`).
2. Open `chrome://extensions` (or `edge://extensions` / `brave://extensions`).
3. Enable **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select the extracted folder (or cloned `before-ai/` directory).
5. Pin **Before AI** to your toolbar; active state shows the amber icon with an `ON` badge.

### 2. Firefox (Desktop)
1. Download `before-ai-firefox-v1.3.0.zip` from [GitHub Releases](https://github.com/braklouis/before-ai/releases) and unzip it (or build locally with `node scripts/build.mjs --target=firefox` into `dist/firefox/`).
2. Open `about:debugging#/runtime/this-firefox` in Firefox.
3. Click **Load Temporary Add-on…** and select `manifest.json` from the extracted folder.
> Note: Release Firefox removes temporary unsigned add-ons on browser restart until signed via Firefox Add-ons (AMO).

### 3. Safari (iOS / iPadOS & macOS)
- **End users**: Due to Apple code-signing requirements, Safari extensions must be installed via the **App Store** (App Store release coming soon).
- **Developers (complete iOS + macOS Xcode project included)**:
  1. Clone the repository: `git clone https://github.com/braklouis/before-ai.git`.
  2. Open `safari/Before AI/Before AI.xcodeproj` in Xcode and select your Apple Developer **Team** under **Signing & Capabilities** for all 4 targets.
  3. **iOS / iPadOS**: Select scheme `Before AI (iOS)` and run on a device or simulator. Follow the in-app setup guide (**Settings → Apps → Safari → Extensions → Before AI → Allow Extension** and allow site permissions).
  4. **macOS**: Select scheme `Before AI (macOS)` and run. Enable **Safari → Settings → Advanced → Show features for web developers**, then **Develop → Allow Unsigned Extensions**.

### Build All Platforms Locally

```bash
git clone https://github.com/braklouis/before-ai.git
cd before-ai

# Build Chrome, Firefox, and Safari packages
node scripts/build.mjs

# Or target individual platforms
node scripts/build.mjs --target=chrome
node scripts/build.mjs --target=firefox
node scripts/build.mjs --target=safari
```

- Store-ready ZIPs are output to `dist/`; the universal Xcode project is generated in `safari/Before AI/Before AI.xcodeproj` (automatically injected with iOS onboarding UI, `PrivacyInfo.xcprivacy`, and `ITSAppUsesNonExemptEncryption`).
- For full store submission checklists (including **iOS App Store Connect**), see [PUBLISHING.md](./PUBLISHING.md).

---

## 27 Supported Sites & Quick Verification

### 1. Search Engines (12 — Full iOS Safari Search Engine Compatibility)
All built-in default search engines offered by iOS Safari (`Google`, `Bing`, `DuckDuckGo`, `Baidu`, `Ecosia`, `Yandex`, `Yahoo`, `Sogou`, `360 Search`, `Qwant`) plus `Kagi` and `Brave Search` are supported:

- **Native URL / Query Time-Lock (8 engines)**:
  - **Google** (including major country TLDs & mobile Safari): appends `tbs=cdr:1,cd_max:11/29/2022`.
  - **Kagi**: appends `to_date=2022-11-29`.
  - **Bing** (`www.bing.com` / `cn.bing.com` / `m.bing.com`): appends `filters=ex1:%22ez5_1_19325%22`.
  - **DuckDuckGo** (desktop & mobile): appends `df=1990-01-01..2022-11-29`.
  - **Brave Search**: appends `tf=1990-01-01to2022-11-29`.
  - **Baidu** (`www.baidu.com` / `m.baidu.com`): appends `gpc=stf%3D946656000%2C1669766399%7Cstftype%3D2`.
  - **Ecosia** (`ecosia.org` / `www.ecosia.org`): appends `before:2022-11-29` to `q` (anti-loop protected).
  - **Yandex** (`yandex.com` / `yandex.ru` / `ya.ru`, desktop & mobile `/search/touch/`): appends `date:19900101..20221129` to `text`.
- **1-Tap Quick-Switch Fallback Bar (4 engines without custom date URL parameters)**:
  - **Yahoo** (`*.search.yahoo.com` / `search.yahoo.co.jp`), **Sogou** (`www.sogou.com` / `m.sogou.com`), **360 Search** (`www.so.com` / `m.so.com`), **Qwant** (`www.qwant.com`): injects a clean Shadow DOM top bar carrying your exact search query for 1-tap switching to date-locked **Google / DuckDuckGo / Bing / Baidu**.

### 2. Academic & Papers (9, `declarativeNetRequest` URL rewrite)
- **Google Scholar**: appends `as_yhi=2022`.
- **Semantic Scholar**: appends `year%5B0%5D=&year%5B1%5D=2022`.
- **arXiv**: appends `date-filter_by=date_range&date-to_date=2022-11-29`.
- **PubMed**: appends `filter=dates.1000/1/1-2022/11/29`.
- **IEEE Xplore**: appends `ranges=1800_2022_Year`.
- **ACM Digital Library**: appends `BeforeYear=2022`.
- **Springer Link**: appends `dateFrom=1800&dateTo=2022`.
- **JSTOR**: appends `ed=2022`.
- **OpenAlex**: appends `filter=to_publication_date:2022-11-29`.

### 3. Wiki & Communities (6)
- **Wikipedia** (`*.wikipedia.org` across languages): queries the MediaWiki API and redirects to the last revision (`oldid=`) published on or before your cutoff date (preserving `#hash` anchors); shows a non-blocking banner if an article was created after the cutoff date.
- **Hacker News (Algolia)**: appends `dateRange=custom&dateEnd=1669766399`.
- **YouTube**: appends `before:2022-11-29` to `search_query`.
- **GitHub**: appends `created:<=2022-11-29` to `q`.
- **StackOverflow**: appends `created:..2022-11-29` to `q`.
- **Reddit**: injects an isolated Shadow DOM quick-bar at the top of `/search` pages to jump directly to Google or Kagi `site:reddit.com` results before the cutoff date.

---

## Core Features

1. **Wayback Machine Time-Travel**: Right-click any page/link, press `Alt+Shift+B`, or click the Popup button to open `https://web.archive.org/web/<YYYYMMDD>235959/<url>`.
2. **Per-Site Whitelist**: Pause/resume Before AI on the current domain in one click (automatically strips `oldid=` when resuming Wikipedia), or manage domains manually.
3. **Custom Cutoff Date & JSON Config Import/Export**: Change cutoff dates (`1990-01-01` – `2099-12-31`), switch UI language (`EN` / `中文`), and export/import `before-ai-config.json`.
4. **Page Tamper Warning Banner**: Inspects JSON-LD (`@graph`), `<meta>` tags (`article:modified_time`, `og:updated_time`, `DC.date.modified`, `last-modified`, `article:published_time`, `pubdate`), microdata, and `<article>`/`<header>` `<time>` elements (deliberately ignoring `document.lastModified` to prevent SSR false positives) to flag pre-dated pages rewritten after your cutoff date, with one-click Wayback snapshot & site exemption buttons.
5. **Easter Egg — After AI Mode (Blue Theme)**: Click the top-left brand icon or bottom-right `✦ After AI` pill to invert the entire extension into a cool tech-blue **After AI** mode (`#2563EB` / blue `AI` badge) that searches **only the post-AI era** (`2022-11-30` onward).

---

## Automated Tests

```bash
node --check *.js
node --test tests/verify.mjs
```

---

## Known Limitations

1. **Inherent Search Engine Date Filtering Limits**
   - **Older pages rewritten later**: Search engines often rank by first-crawl or original publication date. Older domains/posts rewritten or replaced with AI content in 2023+ can still appear in filtered results (use the Tamper Warning banner or `Alt+Shift+B` for Wayback Machine snapshots).
   - **Spoofed SEO dates**: Content farms may backdate metadata to bypass search engine filters.
   - **Soft fallbacks**: When matching pre-cutoff results are scarce, Google, Bing, and Baidu may mix in undated or recent cards.
   - **Index filtering vs. page content**: Search URL parameters only filter search indexes; only **Wikipedia** (`oldid`) and **Wayback Machine** lock actual page content.
2. **Tamper Warning Detection Boundaries**
   - Relies strictly on publicly declared JSON-LD, `<meta>`, and `<time>` tags. Pages with no date metadata—or deliberately spoofed old dates with no `dateModified`—cannot be detected client-side. `document.lastModified` is intentionally not used because modern SSR/dynamic pages return the current request timestamp.
3. **Browser Distribution & Target Site Changes**
   - **Firefox**: Unsigned temporary add-ons unload when Firefox restarts until distributed via AMO.
   - **Safari**: Requires App Store distribution for end users, or building via Xcode with a developer Team for local testing.
   - **Upstream site changes**: Search engines or academic portals changing query syntax or DOM structure may require rule updates in `sites.js`—issues and PRs are welcome.
