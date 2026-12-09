# Before AI 全端构建与商店上架指南

本项目使用同一套纯原生代码（`sites.js`、`storage.js`、`background.js`、`content-reddit.js`、`content_detector.js`、`popup.*`），通过 `scripts/build.mjs` 一键生成 **Chrome / Edge / Brave、Firefox（桌面与 Android）、Safari（macOS 与 iOS）** 三端上架产物。

---

## 一键生成各端构建产物

```bash
node scripts/build.mjs
```

生成产物清单：
- **Chrome / Edge / Brave**：`dist/before-ai-chrome-v1.1.0.zip`（解压包在 `dist/chrome/`）
- **Firefox（AMO 桌面 + Android）**：`dist/before-ai-firefox-v1.1.0.zip`（解压包在 `dist/firefox/`）
- **Safari（macOS + iOS 通用 Xcode 工程）**：`safari/Before AI/Before AI.xcodeproj`

---

## 1. Chrome Web Store & Microsoft Edge Add-ons 上架

### 上传包
- 直接上传 `dist/before-ai-chrome-v1.1.0.zip`（Edge Add-ons 兼容 Chromium MV3，直接上传同一份 ZIP 即可）。

### 权限理由填写参考（Store Review 审核必填）
- **`declarativeNetRequest`**：仅在本地通过动态规则为启用的搜索引擎与学术站点追加截止日期查询参数（如 Google `tbs`、Bing `filters`、百度 `gpc` 等），不读取、不修改、不上传网页正文或用户数据。
- **`storage`**：仅使用 `chrome.storage.local` 在本地保存用户的总开关、截止日期、站点开关、篡改预警开关与域名白名单。
- **`contextMenus`**：提供「用 Before AI 打开当前网页 / 链接（历史快照）」右键菜单，方便跳转到 Wayback Machine。
- **`webNavigation`**：仅用于在 YouTube / GitHub / StackOverflow 搜索 URL 追加日期语法，以及在访问 Wikipedia 词条时查询截至目标日期的修订版本号（`oldid`）。
- **`tabs`**：用于读取当前标签页 URL 执行 Wayback 快照跳转、Wikipedia 重定向与一键白名单刷新。
- **`scripting`**：用于在 Wikipedia 词条创建晚于截止日期时向页面顶部注入提示横幅，以及在 Reddit 搜索 SPA 切换时刷新快捷栏。
- **Host Permissions（列举的搜索、学术、百科与社区域名）**：用于执行上述站点的 URL 参数时间锁与 Wikipedia MediaWiki API 历史版本查询；`content_detector.js` 为静态注册的普通网页元信息本地检查，所有解析均在用户浏览器本地完成，无任何远程上报。

### 隐私声明（Privacy Practices）
- **Single Purpose（单一用途）**：将用户的网页搜索、学术检索、百科与网页阅读锁定在 AI 普及之前的指定截止日期（默认 `2022-11-29`）。
- **Data Collection（数据收集）**：**不收集、不传输、不出售任何用户数据**（全部配置仅存本地 `chrome.storage.local`）。

---

## 2. Firefox Add-ons (AMO) 上架与本地测试

### 清单适配说明（`manifests/firefox.json`）
构建脚本会自动将根 `manifest.json` 合并为 Firefox 专用版本：
- 将 `background.service_worker` 替换为 Firefox MV3 原生支持的 `background.scripts`（`type: "module"`）。
- 声明固定附加组件 ID：`before-ai@braklouis.github.io`（`strict_min_version: "128.0"`，同步兼容 `gecko_android`）。
- 声明 Mozilla 强制要求的隐私数据字段：`data_collection_permissions.required: ["none"]`。

### 本地调试
1. 在 Firefox 地址栏输入 `about:debugging#/runtime/this-firefox`。
2. 点击 **临时载入附加组件...（Load Temporary Add-on...）**。
3. 选择 `dist/firefox/manifest.json` 即可运行调试。

### 提交 AMO 审核
1. 登录 [addons.mozilla.org/developers](https://addons.mozilla.org/developers/)。
2. 选择 **Submit a New Add-on** → 勾选支持的平台（Desktop Firefox 与 Firefox for Android）。
3. 上传 `dist/before-ai-firefox-v1.1.0.zip`（扩展为纯原生无压缩无混淆代码，**无需额外提交源码构建包**）。

---

## 3. Apple App Store（Safari macOS & iOS）上架与本地运行

### 工程位置与生成命令
- 已生成的通用工程：`safari/Before AI/Before AI.xcodeproj`（同时包含 `Before AI (macOS)` 与 `Before AI (iOS)` 两个宿主 App 及对应的 Safari Web Extension 目标）。
- 若后续修改了扩展代码，重新执行 `node scripts/build.mjs --target=safari` 即可自动重新同步资源并覆盖工程。

### 本地运行调试
1. 双击打开 `safari/Before AI/Before AI.xcodeproj`。
2. 在 Xcode 中选中项目根节点 → **Signing & Capabilities**，分别为以下 4 个 Target 选择你的 Apple Developer **Team**（可修改 Bundle Identifier 前缀以免冲突）：
   - `Before AI (macOS)` 与 `Before AI Extension (macOS)`
   - `Before AI (iOS)` 与 `Before AI Extension (iOS)`
3. **macOS 运行**：选择 Scheme `Before AI (macOS)` → Run → 打开 Safari「设置 → 高级 → 为网页开发者显示功能」并在「开发」菜单勾选「允许未签名的扩展」，然后在 Safari「设置 → 扩展」中勾选启用 **Before AI**（并在「网站」权限中按需允许）。
4. **iOS 运行**：选择 Scheme `Before AI (iOS)` 连接真机或模拟器 Run，在 iPhone/iPad「设置 → Safari 浏览器 → 扩展」中开启 **Before AI**。

### 上架 App Store Connect 注意事项
- **App 图标**：`icons/icon-1024.png` 已按 Apple 规范生成为 **1024×1024 无 Alpha 通道不透明 RGB PNG**，如 Xcode Asset Catalog 提示需要指定，可直接拖入 `Shared (App)/Assets.xcassets/AppIcon.appiconset`。
- **App Review 说明**：在 App Store Connect 审核备注中说明本扩展仅在本地改写搜索/学术 URL 与读取公开页面元信息，所有配置通过本地存储保存，无任何账号登录、无跟踪、无服务端数据收集。
- **Archive 发布**：在 Xcode 选择 `Any Mac` / `Any iOS Device (arm64)`，依次执行 **Product → Archive** 并通过 Organizer 上传至 App Store Connect。
