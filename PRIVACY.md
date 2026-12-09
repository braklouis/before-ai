# Privacy Policy — Before AI

**Effective Date:** December 9, 2026  
**Repository & Source Code:** <https://github.com/braklouis/before-ai>  
**Support & Issues:** <https://github.com/braklouis/before-ai/issues>

---

## English

### 1. Summary: Zero Data Collection
**Before AI collects, stores remotely, transmits, sells, or shares zero personal or browsing data.** There are no user accounts, no telemetry, no analytics SDKs, no remote configuration servers, and no advertisements.

### 2. Local-Only Storage
All preferences remain strictly on your own device using your browser's local extension storage (`chrome.storage.local` / `browser.storage.local`):
- Global on/off toggle
- Active mode (`Before AI` or `After AI`)
- Preferred UI language (`en` / `zh`)
- Cutoff date (default `2022-11-29`)
- Per-site toggle states and custom domain whitelist
- Page Tamper Warning banner preference

### 3. Permissions Usage
- **`declarativeNetRequest`**: Rewrites URL query parameters locally on enabled search engines and academic databases to enforce your selected cutoff date. No browsing history is logged or sent anywhere.
- **`storage`**: Saves your local preferences above.
- **`contextMenus`**: Adds right-click menu entries to open the current page or link in a Wayback Machine snapshot.
- **`webNavigation` & `tabs`**: Appends query date operators on sites requiring query-string updates (Ecosia, Yandex, YouTube, GitHub, StackOverflow), resolves pre-cutoff Wikipedia revisions (`oldid`), and supports one-click current-domain whitelisting in the popup.
- **`scripting`**: Injects a non-blocking banner on Wikipedia articles created after the cutoff date and refreshes fallback quick-bars on supported search/Reddit pages during SPA navigation.
- **Host Permissions & Local Page Detector (`content_detector.js`)**: Date filtering applies strictly to the 27 supported search, academic, and community domains. `content_detector.js` runs locally inside `http://` and `https://` pages solely to inspect publicly declared `<meta>`, JSON-LD, and `<time>` date tags for the optional Page Tamper Warning—making zero network requests and never sending page content off your device.

### 4. External Requests Initiated Directly by Your Browser
Only two features contact an external public service—directly from your browser, with zero intermediary servers:
1. **Wikipedia Time-Lock (`*.wikipedia.org/w/api.php`)**: When you visit a Wikipedia article while Before AI is enabled on Wikipedia, the extension queries Wikipedia's official public MediaWiki API directly to find the last revision (`oldid`) published on or before your cutoff date.
2. **Wayback Machine Snapshot (`web.archive.org`)**: Only when you explicitly click the popup snapshot button, right-click context menu, or press `Alt+Shift+B`, your browser opens the corresponding snapshot URL on the Internet Archive Wayback Machine.

---

## 简体中文

### 1. 核心原则：零数据收集
**Before AI 不收集、不上传、不存储、不出售任何个人数据或浏览记录。** 扩展无账号体系、无统计遥测（Telemetry / Analytics）、无自建后端服务器、无广告。

### 2. 仅限本机存储
你的所有配置均只保存在浏览器本地存储（`chrome.storage.local` / `browser.storage.local`）中，不会同步至任何开发者服务器：
- 全局启用开关
- 当前模式（`Before AI` / `After AI`）
- 界面语言偏好（`en` / `zh`）
- 截止日期（默认 `2022-11-29`）
- 已启用站点开关与域名白名单
- 网页时间篡改提醒（Tamper Warning）开关

### 3. 权限用途说明
- **`declarativeNetRequest`**：仅在已启用的搜索引擎与学术站点上本地重写 URL 查询参数以锁定时间范围，不记录也不上传网址。
- **`storage`**：仅用于在本机保存上述扩展设置。
- **`contextMenus`**：提供右键菜单，一键在 Wayback Machine 中查看当前网页或链接的历史快照。
- **`webNavigation` 与 `tabs`**：为 Ecosia、Yandex、YouTube、GitHub、StackOverflow 补充时间检索算子，为维基百科解析截止日期前的历史版本（`oldid`），并支持弹窗一键将当前网站加入白名单。
- **`scripting`**：在截止日期之后创建的维基百科词条顶部展示非侵入提示条，并在 Reddit / 兜底搜索单页跳转时刷新快捷切换栏。
- **主机权限与本地日期检测（`content_detector.js`）**：时间改写仅作用于受支持的 27 个站点；`content_detector.js` 仅在本地读取网页公开的 `<meta>`、JSON-LD 与 `<time>` 时间标签以提供网页篡改提醒，不发起任何网络请求，也不上传页面内容。

### 4. 仅有的直接外部请求
本扩展无任何自建服务器，仅在以下两种情况由你的浏览器直接访问第三方公开服务：
1. **维基百科历史版本解析（`*.wikipedia.org/w/api.php`）**：开启维基百科时间锁并打开词条时，直接请求维基百科官方公开 API 查找截止日期前的最后一个修订版本（`oldid`）。
2. **Wayback Machine 网页快照（`web.archive.org`）**：仅当你主动点击弹窗按钮、右键菜单或按下快捷键 `Alt+Shift+B` 时，直接打开互联网档案馆的对应历史快照页面。
