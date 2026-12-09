/**
 * Bilingual (English / Simplified Chinese) i18n dictionary and helpers for Before AI.
 */

export const MESSAGES = {
  en: {
    brandTitleBefore: 'Before AI',
    brandTitleAfter: 'After AI',
    brandTriggerTitle: 'Easter egg: Click to switch Before AI / After AI mode',
    masterSwitchTitle: 'Global switch',
    masterSwitchAria: 'Enable Before AI',
    statusRunning: 'Active',
    statusPaused: 'Paused',
    statusAfterEgg: 'AI Mode',
    subtitleBefore: '{date} or earlier',
    subtitleAfter: '{date} and later',
    afterBannerText: '✦ After AI Easter Egg: Post-AI era only',
    exitAfterBtn: 'Back to Before AI',
    cutoffLabel: 'Cutoff Date',
    resetBtn: 'Reset',
    resetBtnTitle: 'Reset to default {date}',
    dateError: 'Enter a valid date between 1990-01-01 and 2099-12-31',
    tamperLabel: 'Page Tamper Warning Banner',
    tamperDesc: 'Flag pages updated or published after cutoff date',
    waybackBtn: 'Open {year} Wayback Snapshot',
    waybackUnsupported: 'Not available on internal or archive pages',
    tabUnsupportedNote: 'Internal browser tabs or blank pages cannot be archived or exempted',
    tabAlreadyWayback: 'Already viewing a Wayback Machine snapshot',
    whitelistUnsupported: 'Exemptions unavailable on this page',
    whitelistPause: 'Pause {modeName} on this site',
    whitelistResume: 'Resume {modeName} on this site',
    groupSearch: 'Search Engines',
    groupAcademic: 'Academic & Papers',
    groupCommunity: 'Wiki & Communities',
    groupSelectAll: 'All',
    groupClearAll: 'Clear',
    whitelistSummary: 'Exempted Sites',
    whitelistPlaceholder: 'Enter domain, e.g. example.com',
    whitelistAdd: 'Add',
    whitelistEmpty: 'No exempted sites',
    whitelistInvalidDomain: 'Please enter a valid domain (e.g. example.com)',
    whitelistAlreadyExists: '{domain} is already exempted',
    whitelistRemoveTitle: 'Remove {domain}',
    exportBtn: 'Export',
    importBtn: 'Import',
    modePillAfter: '✦ After AI',
    modePillBefore: '↺ Before AI',
    modePillTitle: 'Toggle Easter egg: search post-AI era only',
    langBtnText: '中文',
    langBtnTitle: 'Switch language to Chinese (简体中文)',
    statusExported: 'Exported before-ai-config.json',
    statusImportBadJson: 'Import failed: invalid JSON file',
    statusImportInvalid: 'Import failed: {error}',
    statusImportedSyncError: 'Imported, but sync failed: {error}',
    statusImported: 'Configuration imported and applied',
    statusSyncError: 'Sync failed: {error}',
    statusWaybackError: 'Unable to open Wayback snapshot',
    statusWhitelistToggleError: 'Failed to toggle site exemption',
    statusSitePaused: 'Paused {modeName} on {host}',
    statusSiteResumed: 'Resumed {modeName} on {host}',
    statusModeAfter: '✦ After AI mode enabled: post-AI era only',
    statusModeBefore: 'Switched back to Before AI time-lock',
    statusInitError: 'Initialization failed: {error}',
    ctxMenuPage: 'Open page in Before AI ({year} snapshot)',
    ctxMenuLink: 'Open link in Before AI ({year} snapshot)',
    wikiBannerAfterCutoff: 'Before AI: This article was created after {date}',
    errInvalidMessage: 'Invalid message',
    errUnknownMessage: 'Unknown message type: {type}',
    errInvalidUrl: 'Invalid page URL',
    errHttpOnly: 'Only http/https pages are supported',
    errResolveHost: 'Unable to resolve current hostname',
    errWaybackUnsupported: 'Current page does not support Wayback snapshot',
    errBridgeFailed: 'Failed to communicate with background service',
  },
  zh: {
    brandTitleBefore: 'Before AI',
    brandTitleAfter: 'After AI',
    brandTriggerTitle: '彩蛋：点击切换 Before AI / After AI 模式',
    masterSwitchTitle: '全局开关',
    masterSwitchAria: '启用 Before AI',
    statusRunning: '运行中',
    statusPaused: '已暂停',
    statusAfterEgg: 'AI 彩蛋',
    subtitleBefore: '{date} 之前',
    subtitleAfter: '{date} 之后',
    afterBannerText: '✦ After AI 彩蛋：仅搜索 AI 时代之后',
    exitAfterBtn: '切回 Before AI',
    cutoffLabel: '时间截止日',
    resetBtn: '重置',
    resetBtnTitle: '恢复默认 {date}',
    dateError: '请输入 1990-01-01 至 2099-12-31 的有效日期',
    tamperLabel: '页面篡改预警横幅',
    tamperDesc: '检测晚于截止日期更新或发布的网页',
    waybackBtn: '用 {year} 快照打开当前页',
    waybackUnsupported: '当前页面不支持快照',
    tabUnsupportedNote: '非普通网页标签页（如系统页或空白页）无法使用快照与豁免',
    tabAlreadyWayback: '当前已在 Wayback Machine 快照页面',
    whitelistUnsupported: '当前页面不支持站点豁免',
    whitelistPause: '在此站点暂停 {modeName}',
    whitelistResume: '恢复此站点的 {modeName}',
    groupSearch: '搜索引擎',
    groupAcademic: '学术论文',
    groupCommunity: '百科与内容社区',
    groupSelectAll: '全选',
    groupClearAll: '取消',
    whitelistSummary: '已豁免站点',
    whitelistPlaceholder: '输入域名，如 example.com',
    whitelistAdd: '添加',
    whitelistEmpty: '暂无豁免站点',
    whitelistInvalidDomain: '请输入有效域名（例如 example.com）',
    whitelistAlreadyExists: '{domain} 已在豁免列表中',
    whitelistRemoveTitle: '移除 {domain}',
    exportBtn: '导出配置',
    importBtn: '导入配置',
    modePillAfter: '✦ After AI',
    modePillBefore: '↺ Before AI',
    modePillTitle: '切换反转彩蛋：只搜索 AI 时代之后的内容',
    langBtnText: 'EN',
    langBtnTitle: 'Switch interface to English',
    statusExported: '已导出配置 before-ai-config.json',
    statusImportBadJson: '导入失败：JSON 文件格式无效',
    statusImportInvalid: '导入失败：{error}',
    statusImportedSyncError: '配置已导入，但后台同步失败：{error}',
    statusImported: '配置已导入并生效',
    statusSyncError: '同步规则失败：{error}',
    statusWaybackError: '无法打开 Wayback 快照',
    statusWhitelistToggleError: '切换当前站点状态失败',
    statusSitePaused: '已在 {host} 暂停 {modeName}',
    statusSiteResumed: '已恢复 {host} 的 {modeName}',
    statusModeAfter: '✦ After AI 彩蛋已开启：只看 AI 时代之后',
    statusModeBefore: '已切换回 Before AI 怀旧时间锁',
    statusInitError: '初始化失败：{error}',
    ctxMenuPage: '用 Before AI 打开当前网页（{year} 快照）',
    ctxMenuLink: '用 Before AI 打开此链接（{year} 快照）',
    wikiBannerAfterCutoff: 'Before AI：此词条创建于 {date} 之后',
    errInvalidMessage: '无效消息',
    errUnknownMessage: '未知消息类型: {type}',
    errInvalidUrl: '无效的页面 URL',
    errHttpOnly: '仅支持 http/https 网页',
    errResolveHost: '无法解析当前域名',
    errWaybackUnsupported: '当前页面不支持快照跳转',
    errBridgeFailed: '与后台通信失败',
  },
};

const GROUP_KEY_MAP = {
  search: 'groupSearch',
  academic: 'groupAcademic',
  community: 'groupCommunity',
};

const SITE_NAME_EN_OVERRIDES = {
  baidu: 'Baidu',
  sogou: 'Sogou',
  so360: '360 Search',
};

/**
 * Resolve effective language ('en' | 'zh') from config setting ('auto' | 'en' | 'zh').
 */
export function resolveLanguage(setting) {
  if (setting === 'en' || setting === 'zh') {
    return setting;
  }

  let uiLang = '';
  try {
    if (typeof chrome !== 'undefined' && typeof chrome.i18n?.getUILanguage === 'function') {
      uiLang = chrome.i18n.getUILanguage() || '';
    }
  } catch {
    // ignore
  }
  if (!uiLang && typeof navigator !== 'undefined' && typeof navigator.language === 'string') {
    uiLang = navigator.language;
  }

  return uiLang.toLowerCase().startsWith('zh') ? 'zh' : 'en';
}

/**
 * Translate a message key with {placeholder} interpolation.
 */
export function t(lang, key, params = {}) {
  const dict = MESSAGES[lang === 'zh' ? 'zh' : 'en'] || MESSAGES.en;
  let template = dict[key] ?? MESSAGES.en[key] ?? key;
  for (const [k, v] of Object.entries(params)) {
    template = template.replaceAll(`{${k}}`, String(v));
  }
  return template;
}

export function getGroupLabel(lang, group) {
  const key = GROUP_KEY_MAP[group.id];
  return key ? t(lang, key) : group.label;
}

export function getSiteName(lang, site) {
  if (lang !== 'zh' && SITE_NAME_EN_OVERRIDES[site.id]) {
    return SITE_NAME_EN_OVERRIDES[site.id];
  }
  return site.name;
}
