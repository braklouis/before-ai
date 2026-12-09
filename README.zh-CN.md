[English](./README.md) | **简体中文**

# Before AI

一个轻量级跨端浏览器扩展（支持 **Chrome / Edge / Brave、Firefox 桌面与 Android、Safari macOS 与 iOS**），内置中英双语界面（默认跟随系统语言，Popup 右下角支持一键 `EN / 中文` 切换），将你的搜索结果、学术检索、维基百科阅读与网页快照默认锁定在 **2022-11-29**（ChatGPT 发布于 2022-11-30，默认截止到前一日以严格排除发布当天；支持自定义截止日期），帮助你获取更纯净的 AI 前时代信息。

---

## 安装指南（全端）

### 1. Chrome / Edge / Brave（推荐直接安装）
1. 前往 [GitHub Releases](https://github.com/braklouis/before-ai/releases) 下载 `before-ai-chrome-v1.3.0.zip`（或最新版本的 Chrome 包）并解压（或执行 `git clone https://github.com/braklouis/before-ai.git`）。
2. 在地址栏打开 `chrome://extensions`（Edge 用 `edge://extensions`，Brave 用 `brave://extensions`）。
3. 开启右上角的 **开发者模式（Developer mode）**。
4. 点击 **加载已解压的扩展程序（Load unpacked）**，选择解压后的文件夹（或克隆的 `before-ai/` 目录）。
5. 安装完成后建议将扩展图标固定到工具栏；开启状态下图标呈琥珀色，徽章显示 `ON`。

### 2. Firefox（桌面版）
1. 前往 [GitHub Releases](https://github.com/braklouis/before-ai/releases) 下载 `before-ai-firefox-v1.3.0.zip`（或最新版本的 Firefox 包）并解压到一个文件夹（或克隆仓库后运行 `node scripts/build.mjs --target=firefox`，产物在 `dist/firefox/`）。
2. 在 Firefox 地址栏打开 `about:debugging#/runtime/this-firefox`。
3. 点击 **临时载入附加组件...（Load Temporary Add-on...）**。
4. 选择解压目录中的 `manifest.json` 即可立即生效。
> 提示：Firefox 正式版限制未签名扩展在重启浏览器后会自动失效，需重新加载；待后续提交 Firefox Add-ons (AMO) 签名上架后即可一键永久安装。

### 3. Safari（iOS / iPadOS & macOS）
- **普通用户**：受 Apple 签名限制，Safari 扩展需要打包签名并上架 **App Store** 后才能直接安装使用（后续将提交 App Store 审核）。
- **开发者本地编译运行（已内置完整 iOS + macOS 通用 Xcode 工程）**：
  1. 克隆本仓库：`git clone https://github.com/braklouis/before-ai.git`。
  2. 用 Xcode 打开 `safari/Before AI/Before AI.xcodeproj`，在 **Signing & Capabilities** 为 4 个 Target 选择你自己的 Apple Developer Team。
  3. **iOS 真机 / 模拟器**：选择 Scheme `Before AI (iOS)` 运行容器 App，按首页分步引导点击 **打开 iOS 系统设置** → 在 **设置 → App → Safari 浏览器 → 扩展 → Before AI** 开启「允许扩展」并将网站权限设为「允许」。
  4. **macOS**：选择 Scheme `Before AI (macOS)` 运行，Safari 需开启「设置 → 高级 → 显示网页开发者功能」并勾选「开发 → 允许未签名的扩展」。

### 自行构建全端上架包

```bash
git clone https://github.com/braklouis/before-ai.git
cd before-ai

# 全量构建 Chrome / Firefox / Safari 产物
node scripts/build.mjs

# 或按平台单独构建
node scripts/build.mjs --target=chrome
node scripts/build.mjs --target=firefox
node scripts/build.mjs --target=safari
```

- Chrome / Firefox 上架压缩包输出在 `dist/`；Safari 工程同步至 `safari/Before AI/Before AI.xcodeproj`（自动注入 iOS 引导页、`PrivacyInfo.xcprivacy` 与 `ITSAppUsesNonExemptEncryption`）。
- **各商店审核与上架详细流程（含 iOS App Store Connect 清单）**：请查看 [PUBLISHING.md](./PUBLISHING.md)。

---

## 支持的 27 个站点与快速验证

### 1. 搜索引擎（12 个，全兼容 iOS Safari 所有内置搜索引擎）
完整覆盖 iOS Safari「设置 → Safari 浏览器 → 搜索引擎」在不同地区提供的所有可选默认引擎（Google、Bing、DuckDuckGo、百度、Ecosia、Yandex、Yahoo、搜狗、360搜索、Qwant）及 Kagi、Brave Search：

- **原生 URL / 搜索语法时间锁（8 个）**：
  - **Google**（含常见国家/地区域名与 iOS 移动端）：搜索任意关键词，地址栏自动附加 `tbs=cdr:1,cd_max:11/29/2022`（或当前截止日期）。
  - **Kagi**：搜索后自动附加 `to_date=2022-11-29`。
  - **Bing**（`www.bing.com` / `cn.bing.com` / `m.bing.com`）：搜索后自动附加 `filters=ex1:%22ez5_1_19325%22`。
  - **DuckDuckGo**（桌面与移动端）：搜索后自动附加 `df=1990-01-01..2022-11-29`。
  - **Brave Search**：搜索后自动附加 `tf=1990-01-01to2022-11-29`。
  - **百度**（`www.baidu.com` / `m.baidu.com`）：搜索后自动附加 `gpc=stf%3D946656000%2C1669766399%7Cstftype%3D2`。
  - **Ecosia**（`ecosia.org` / `www.ecosia.org`）：在 `q` 参数自动追加 `before:2022-11-29`（含防循环检测）。
  - **Yandex**（`yandex.com` / `yandex.ru` / `ya.ru`，桌面端与移动端 `/search/touch/`）：在 `text` 参数自动追加 `date:19900101..20221129`。
- **一键时间锁切换快捷栏（4 个原生不支持自定义日期参数的 iOS 引擎）**：
  - **Yahoo**（`*.search.yahoo.com` / `search.yahoo.co.jp`）、**搜狗**（`www.sogou.com` / `m.sogou.com`）、**360搜索**（`www.so.com` / `m.so.com`）、**Qwant**（`www.qwant.com`）：在结果页顶部注入 Shadow DOM 极简切换条，自动保留当前搜索词，支持一键切到已锁定截止日期的 **百度 / Google / DuckDuckGo / Bing**。

### 2. 学术论文（9 个，DNR URL 参数重写）
- **Google Scholar**：自动附加 `as_yhi=2022`。
- **Semantic Scholar**：自动附加 `year%5B0%5D=&year%5B1%5D=2022`。
- **arXiv**：自动附加 `date-filter_by=date_range&date-to_date=2022-11-29`。
- **PubMed**：自动附加 `filter=dates.1000/1/1-2022/11/29`。
- **IEEE Xplore**：自动附加 `ranges=1800_2022_Year`。
- **ACM DL**：自动附加 `BeforeYear=2022`。
- **Springer Link**：自动附加 `dateFrom=1800&dateTo=2022`。
- **JSTOR**：自动附加 `ed=2022`。
- **OpenAlex**：自动附加 `filter=to_publication_date:2022-11-29`。

### 3. 百科与内容社区（6 个）
- **Wikipedia**（`*.wikipedia.org` 多语言版本，DNR 不适用的动态修订查询）：
  - 访问任意条目（如 `https://en.wikipedia.org/wiki/Python` 或 `https://zh.wikipedia.org/wiki/人工智能`），自动查询 MediaWiki API 并在当前标签页跳转到截止日期前的最后修订版本（`oldid=`，保留 `#hash` 锚点）。
  - 若条目创建于截止日期之后，页面顶部显示不遮挡内容的提示条：`Before AI：此词条创建于 <cutoffDate> 之后`。
  - 特殊页面（`Special:`、`File:`、`Category:`、`特殊:` 等）及已含 `oldid=` / `diff=` 的历史页不会被重复重定向。
- **Hacker News (Algolia)**：搜索后自动附加 `dateRange=custom&dateEnd=1669766399`。
- **YouTube**：在 `www.youtube.com/results?search_query=...` 搜索时自动追加 `before:2022-11-29`（已包含 `before:` 时不重复追加）。
- **GitHub**：在 `github.com/search?q=...` 搜索时自动追加 `created:<=2022-11-29`（已包含 `created:` 或 `pushed:` 时不重复追加）。
- **StackOverflow**：在 `stackoverflow.com/search?q=...` 搜索时自动追加 `created:..2022-11-29`（已包含 `created:` 时不重复追加）。
- **Reddit**：访问 `www.reddit.com/search` 或 `old.reddit.com/search` 时，页面顶部注入隔离样式（Shadow DOM）的快捷横幅，可一键以 `site:reddit.com` + 当前搜索词跳转到 Google 或 Kagi 查看截止日期前的结果。

---

## 核心功能验证指南

1. **Wayback Machine 历史快照**
   - **右键菜单**：在任意 `http/https` 页面空白处右键选择「用 Before AI 打开当前网页（2022 快照）」，或在链接上右键选择「用 Before AI 打开此链接（2022 快照）」。
   - **快捷键**：按 `Alt+Shift+B` 在右侧新标签页打开当前页的 `https://web.archive.org/web/<YYYYMMDD>235959/<url>` 快照（在 `web.archive.org` 或 `chrome://` 等内部页面不会重复跳转）。
   - **Popup 按钮**：点击扩展图标后点击「用 2022 快照打开当前页」。

2. **单站点临时暂停 / 恢复（白名单）**
   - 在任意 `http/https` 页面打开 Popup，点击「在此站点暂停 Before AI」即可将该域名加入白名单并刷新当前标签页（若当前为带 `oldid=` 的 Wikipedia 页面，会自动去掉 `oldid=`/`diff=` 回到最新版）。
   - 再次打开 Popup 点击「恢复此站点的 Before AI」，或展开「已豁免站点」手动添加/删除域名即可恢复。

3. **自定义截止日期与 JSON 配置导入 / 导出**
   - 在 Popup 顶部修改日期（范围 `1990-01-01` 至 `2099-12-31`），点击「重置」可一键恢复 `2022-11-29`。
   - 点击底部「导出配置」可下载 `before-ai-config.json`；点击「导入配置」选择合法 JSON 文件即可校验并恢复全局开关、模式、语言、截止日期、页面篡改预警开关、27 个站点开关与白名单。

4. **页面真实修改时间检测与预警横幅**
   - 仅在打开普通文章/网页（自动跳过搜索引擎结果页、Wayback 快照页、带 `oldid=` 的 Wikipedia 页及白名单站点）且 Popup 中开启「页面篡改预警横幅」（默认开启）时运行。
   - 自动解析页面中的 JSON-LD（含 `@graph`）、Meta 标签（`article:modified_time`、`og:updated_time`、`DC.date.modified`、`last-modified`、`article:published_time`、`pubdate`）、微数据与 `<article>`/`<header>` 内的 `<time datetime>`（不使用易误报的 `document.lastModified`）。
   - 若检测到页面修改时间或发布时间晚于当前截止日期，顶部弹出 Shadow DOM 隔离的预警横幅，提供「查看历史快照」、「豁免此站点」与「×」关闭按钮。

5. **彩蛋模式：After AI（蓝色反转主题）**
   - 点击 Popup 左上角品牌图标或右下角 `✦ After AI` 胶囊按钮即可触发反转彩蛋。
   - 整体界面、工具栏图标与徽章（显示蓝底 `AI`）以及 Reddit 快捷栏切换为科技蓝冷色调，并将所有搜索与学术站点反向锁定为 **仅检索 AI 时代之后**（默认 `2022-11-30` 起，自动放行 Wikipedia 最新词条并暂停篡改预警）；随时可点击顶部提示条一键回归 **Before AI**。

---

## 自动化自检

项目构建完成后，可运行零依赖 Node 测试：

```bash
node --check *.js
node --test tests/verify.mjs
```

---

## 已知局限与不足

1. **搜索引擎时间过滤的固有局限**
   - **老页面被后期改写**：搜索引擎的时间范围主要依据首次收录或宣称的发布时间。许多老域名/老博客在 2023 年后被重新编辑甚至批量用 AI 改写，仍会出现在过滤结果中（此时可配合页顶的「页面篡改预警」或按 `Alt+Shift+B` 打开 Wayback 快照查看当年版本）。
   - **SEO / AI 站群伪造日期**：部分内容农场会在页面中写入虚假的 2022 年前日期以绕过搜索日期筛选。
   - **搜索引擎软回退**：Google、Bing、百度在遇到首页、聚合页、或符合截止日期的结果偏少时，可能放宽条件混入近期更新结果或 AI/聚合卡片。
   - **索引筛选 vs 正文锁定**：URL 时间参数只能筛选搜索索引列表，目前仅 **Wikipedia**（按 `oldid` 锁定修订）与 **Wayback Machine**（按抓取时间锁定存档）能真正锁定当年正文。

2. **页面篡改预警横幅的检测边界**
   - 检测完全基于网页自身公开的 JSON-LD、Meta 与 `<time>` 元数据；若目标站既不标注任何时间、或故意伪造旧日期且省略 `dateModified`，将无法在客户端检出。
   - 为避免绝大多数现代动态/SSR 网页因返回当前加载时间而触发大量误报，扩展刻意禁用了 `document.lastModified`。

3. **跨浏览器分发与站点变动限制**
   - **Firefox**：正式版桌面 Firefox 不允许永久安装未签名扩展，通过 `about:debugging` 临时载入在重启浏览器后会失效，需等待后续提交 Firefox Add-ons (AMO) 签名上架。
   - **Safari**：受 Apple 签名限制，普通用户需等待 App Store 上架安装；当前需开发者通过 Xcode 配置自己的 Team 签名后本地编译运行。
   - **目标站点改版**：各搜索引擎、学术站点或社区若调整 URL 参数或页面 DOM 结构，可能导致对应站点时间锁失效，欢迎提交 Issue 或 PR 共同维护。
