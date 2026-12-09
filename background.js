import {
  buildDynamicRules,
  formatDateParts,
  rewriteQuerySiteUrl,
  parseWikipediaArticleUrl,
  buildWikipediaApiUrl,
  buildWikipediaRevisionUrl,
  stripWikipediaOldid,
  buildWaybackUrl,
  isRedditSearchUrl,
} from './sites.js';
import {
  loadConfig,
  saveConfig,
  normalizeDomain,
  isHostWhitelisted,
  findMatchingWhitelistEntry,
} from './storage.js';

const CONTEXT_MENU_PAGE_ID = 'before-ai-wayback-page';
const CONTEXT_MENU_LINK_ID = 'before-ai-wayback-link';
const WIKI_CACHE_TTL_MS = 5 * 60 * 1000;
const WIKI_CACHE_MAX_ENTRIES = 500;

/** @type {Map<string, { revid: number | null, expiresAt: number }>} */
const wikiRevisionCache = new Map();

/** @type {Map<number, { url: string, lang: string, title: string, cutoffDate: string }>} */
const pendingWikiBanners = new Map();

/** @type {Set<number>} */
const redditBarTabIds = new Set();

let syncChain = Promise.resolve();

/**
 * Remove all existing context menu items safely.
 * @returns {Promise<void>}
 */
function removeAllContextMenus() {
  if (!chrome.contextMenus?.removeAll) return Promise.resolve();
  return new Promise((resolve) => {
    chrome.contextMenus.removeAll(() => {
      void chrome.runtime.lastError;
      resolve();
    });
  });
}

/**
 * Create a single context menu item without throwing on duplicate warnings.
 * @param {chrome.contextMenus.CreateProperties} createProperties
 * @returns {Promise<void>}
 */
function createContextMenu(createProperties) {
  if (!chrome.contextMenus?.create) return Promise.resolve();
  return new Promise((resolve) => {
    chrome.contextMenus.create(createProperties, () => {
      if (chrome.runtime.lastError) {
        console.warn('[Before AI] contextMenus.create:', chrome.runtime.lastError.message);
      }
      resolve();
    });
  });
}

/**
 * Rebuild context menus using the configured cutoff year.
 * @param {string} year
 * @returns {Promise<void>}
 */
async function syncContextMenus(year) {
  if (!chrome.contextMenus?.removeAll || !chrome.contextMenus?.create) return;
  await removeAllContextMenus();
  await createContextMenu({
    id: CONTEXT_MENU_PAGE_ID,
    contexts: ['page'],
    title: `用 Before AI 打开当前网页（${year} 快照）`,
  });
  await createContextMenu({
    id: CONTEXT_MENU_LINK_ID,
    contexts: ['link'],
    title: `用 Before AI 打开此链接（${year} 快照）`,
  });
}

/**
 * Update toolbar icon and badge to reflect enabled state.
 * @param {boolean} enabled
 * @returns {Promise<void>}
 */
async function syncActionState(enabled, mode = 'before') {
  if (!chrome.action) return;
  const isAfter = mode === 'after';
  const iconPaths = !enabled
    ? {
        16: 'icons/icon-off-16.png',
        32: 'icons/icon-off-32.png',
        48: 'icons/icon-off-48.png',
        128: 'icons/icon-off-128.png',
      }
    : isAfter
      ? {
          16: 'icons/icon-after-16.png',
          32: 'icons/icon-after-32.png',
          48: 'icons/icon-after-48.png',
          128: 'icons/icon-after-128.png',
        }
      : {
          16: 'icons/icon-16.png',
          32: 'icons/icon-32.png',
          48: 'icons/icon-48.png',
          128: 'icons/icon-128.png',
        };

  if (typeof chrome.action.setIcon === 'function') {
    try {
      await chrome.action.setIcon({ path: iconPaths });
    } catch (err) {
      console.warn('[Before AI] action.setIcon:', err?.message || err);
    }
  }
  if (typeof chrome.action.setBadgeText === 'function') {
    try {
      await chrome.action.setBadgeText({ text: enabled ? (isAfter ? 'AI' : 'ON') : '' });
    } catch (err) {
      console.warn('[Before AI] action.setBadgeText:', err?.message || err);
    }
  }
  if (enabled && typeof chrome.action.setBadgeBackgroundColor === 'function') {
    try {
      await chrome.action.setBadgeBackgroundColor({ color: isAfter ? '#2563EB' : '#B45309' });
    } catch (err) {
      console.warn('[Before AI] action.setBadgeBackgroundColor:', err?.message || err);
    }
  }
}

/**
 * Execute a full synchronization of DNR rules, toolbar state, and context menus.
 * @returns {Promise<object>}
 */
async function runSync() {
  const config = await loadConfig();
  if (chrome.declarativeNetRequest?.getDynamicRules && chrome.declarativeNetRequest?.updateDynamicRules) {
    try {
      const existingRules = await chrome.declarativeNetRequest.getDynamicRules();
      const removeRuleIds = existingRules.map((rule) => rule.id);
      const addRules = buildDynamicRules(config);

      await chrome.declarativeNetRequest.updateDynamicRules({
        removeRuleIds,
        addRules,
      });
    } catch (err) {
      console.error('[Before AI] updateDynamicRules failed:', err);
    }
  }

  await syncActionState(Boolean(config.enabled), config.mode);
  const { yyyy } = formatDateParts(config.cutoffDate);
  await syncContextMenus(yyyy);

  return config;
}

/**
 * Queue a serialized syncAll operation so concurrent updates never collide.
 * @returns {Promise<object>}
 */
function syncAll() {
  const next = syncChain.then(
    () => runSync(),
    () => runSync(),
  );
  syncChain = next.catch(() => {});
  return next;
}

/**
 * Open a Wayback Machine snapshot tab for a given URL.
 * @param {string} urlString
 * @param {number | undefined} tabIndex
 * @param {string} cutoffDate
 * @returns {Promise<{ ok: boolean, waybackUrl?: string, error?: string }>}
 */
async function openWaybackForUrl(urlString, tabIndex, cutoffDate) {
  const waybackUrl = buildWaybackUrl(urlString, cutoffDate);
  if (!waybackUrl) {
    return { ok: false, error: '当前页面不支持快照跳转' };
  }

  /** @type {chrome.tabs.CreateProperties} */
  const createProps = { url: waybackUrl };
  if (typeof tabIndex === 'number' && Number.isInteger(tabIndex) && tabIndex >= 0) {
    createProps.index = tabIndex + 1;
  }

  await chrome.tabs.create(createProps);
  return { ok: true, waybackUrl };
}

/**
 * Read a cached Wikipedia revision lookup result if still valid.
 * @param {string} cacheKey
 * @returns {{ hit: boolean, revid: number | null }}
 */
function getCachedWikiRevid(cacheKey) {
  const entry = wikiRevisionCache.get(cacheKey);
  if (!entry) {
    return { hit: false, revid: null };
  }
  if (Date.now() > entry.expiresAt) {
    wikiRevisionCache.delete(cacheKey);
    return { hit: false, revid: null };
  }
  return { hit: true, revid: entry.revid };
}

/**
 * Store a Wikipedia revision lookup result in memory with a 5-minute TTL.
 * @param {string} cacheKey
 * @param {number | null} revid
 */
function setCachedWikiRevid(cacheKey, revid) {
  if (wikiRevisionCache.size >= WIKI_CACHE_MAX_ENTRIES) {
    const oldestKey = wikiRevisionCache.keys().next().value;
    if (oldestKey !== undefined) {
      wikiRevisionCache.delete(oldestKey);
    }
  }
  wikiRevisionCache.set(cacheKey, {
    revid,
    expiresAt: Date.now() + WIKI_CACHE_TTL_MS,
  });
}

/**
 * Extract the historical revision ID from a MediaWiki API response.
 * Returns undefined if the article itself is missing/invalid, or null if it exists without older revisions.
 * @param {object} data
 * @returns {number | null | undefined}
 */
function extractWikiRevisionId(data) {
  const pagesObj = data?.query?.pages;
  if (!pagesObj) return undefined;

  const pages = Array.isArray(pagesObj) ? pagesObj : Object.values(pagesObj);
  const page = pages.find(
    (item) => item && !Object.prototype.hasOwnProperty.call(item, 'missing') && item.missing !== true,
  );
  if (!page) return undefined;

  const revid = page.revisions?.[0]?.revid;
  return typeof revid === 'number' ? revid : null;
}

/**
 * Self-contained DOM injector for Wikipedia articles created after cutoffDate.
 * Executed inside the target tab via chrome.scripting.executeScript.
 * @param {string} cutoffDate
 */
function injectWikiBanner(cutoffDate) {
  const BANNER_ID = 'before-ai-wiki-banner';
  if (document.getElementById(BANNER_ID)) return;

  const rootTarget = document.body || document.documentElement;
  if (!rootTarget) return;

  const host = document.createElement('div');
  host.id = BANNER_ID;
  host.style.cssText =
    'position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:2147483647;max-width:calc(100vw - 24px);pointer-events:none;';

  const shadow = host.attachShadow({ mode: 'open' });

  const style = document.createElement('style');
  style.textContent = `
    .banner {
      pointer-events: auto;
      display: inline-flex;
      align-items: center;
      gap: 10px;
      padding: 8px 12px 8px 14px;
      border-radius: 9999px;
      background: #FAF8F5;
      color: #1C1917;
      border: 1px solid #D6CFC5;
      box-shadow: 0 6px 20px rgba(28, 25, 23, 0.14);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif;
      font-size: 13px;
      line-height: 1.4;
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 9999px;
      background: #B45309;
      flex: 0 0 auto;
    }
    .text {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 72vw;
    }
    .close {
      appearance: none;
      border: none;
      background: transparent;
      color: #78716C;
      cursor: pointer;
      font-size: 16px;
      line-height: 1;
      padding: 2px 4px;
      border-radius: 4px;
      flex: 0 0 auto;
    }
    .close:hover {
      background: #EDE8E0;
      color: #1C1917;
    }
  `;

  const banner = document.createElement('div');
  banner.className = 'banner';
  banner.setAttribute('role', 'status');

  const dot = document.createElement('span');
  dot.className = 'dot';

  const text = document.createElement('span');
  text.className = 'text';
  text.textContent = `Before AI：此词条创建于 ${cutoffDate} 之后`;

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'close';
  closeBtn.setAttribute('aria-label', '关闭提示');
  closeBtn.textContent = '×';
  closeBtn.addEventListener('click', () => {
    host.remove();
  });

  banner.append(dot, text, closeBtn);
  shadow.append(style, banner);
  rootTarget.appendChild(host);
}

/**
 * Safely check whether a tab still matches a navigated Wikipedia article.
 * @param {number} tabId
 * @param {{ lang: string, title: string }} parsed
 * @returns {Promise<chrome.tabs.Tab | null>}
 */
async function getMatchingWikiTab(tabId, parsed) {
  let tab;
  try {
    tab = await chrome.tabs.get(tabId);
  } catch {
    return null;
  }

  const candidateUrl = tab.pendingUrl || tab.url;
  if (!candidateUrl) return null;

  const currentParsed = parseWikipediaArticleUrl(candidateUrl);
  if (!currentParsed) return null;
  if (
    currentParsed.lang !== parsed.lang ||
    currentParsed.title.toLowerCase() !== parsed.title.toLowerCase()
  ) {
    return null;
  }
  return tab;
}

/**
 * Inject the Wikipedia post-cutoff banner into a tab.
 * @param {number} tabId
 * @param {string} cutoffDate
 */
async function showWikiBannerInTab(tabId, cutoffDate) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      func: injectWikiBanner,
      args: [cutoffDate],
    });
  } catch (err) {
    console.warn('[Before AI] Failed to inject Wikipedia banner:', err);
  }
}

/**
 * Handle Wikipedia article navigation by redirecting to the historical revision or queueing a banner.
 * @param {number} tabId
 * @param {string} originalUrl
 * @param {{ lang: string, hostname: string, title: string, hash: string }} parsed
 * @param {string} cutoffDate
 */
async function handleWikipediaNavigation(tabId, originalUrl, parsed, cutoffDate) {
  const cacheKey = `${parsed.lang}:${parsed.title}:${cutoffDate}`;
  let { hit, revid } = getCachedWikiRevid(cacheKey);

  if (!hit) {
    const apiUrl = buildWikipediaApiUrl(parsed.lang, parsed.title, cutoffDate);
    let response;
    try {
      response = await fetch(apiUrl);
    } catch {
      return;
    }
    if (!response.ok) return;

    let data;
    try {
      data = await response.json();
    } catch {
      return;
    }

    const extracted = extractWikiRevisionId(data);
    if (extracted === undefined) {
      return;
    }
    revid = extracted;
    setCachedWikiRevid(cacheKey, revid);
  }

  const tab = await getMatchingWikiTab(tabId, parsed);
  if (!tab) return;

  if (typeof revid === 'number') {
    const revisionUrl = buildWikipediaRevisionUrl(parsed.hostname, parsed.title, revid, parsed.hash);
    await chrome.tabs.update(tabId, { url: revisionUrl });
    return;
  }

  pendingWikiBanners.set(tabId, {
    url: originalUrl,
    lang: parsed.lang,
    title: parsed.title,
    cutoffDate,
  });

  if (tab.status === 'complete') {
    pendingWikiBanners.delete(tabId);
    await showWikiBannerInTab(tabId, cutoffDate);
  }
}

/**
 * Handle top-frame before-navigate events for query-rewrite sites and Wikipedia.
 * @param {chrome.webNavigation.WebNavigationParentedCallbackDetails} details
 */
async function handleBeforeNavigate(details) {
  pendingWikiBanners.delete(details.tabId);
  redditBarTabIds.delete(details.tabId);

  const config = await loadConfig();
  if (!config.enabled) return;

  const rewrittenUrl = rewriteQuerySiteUrl(details.url, config);
  if (rewrittenUrl && rewrittenUrl !== details.url) {
    await chrome.tabs.update(details.tabId, { url: rewrittenUrl });
    return;
  }

  if (config.mode !== 'after' && config.sites.wikipedia) {
    const parsed = parseWikipediaArticleUrl(details.url);
    if (parsed && !isHostWhitelisted(parsed.hostname, config.whitelist)) {
      await handleWikipediaNavigation(details.tabId, details.url, parsed, config.cutoffDate);
    }
  }
}

/**
 * Handle top-frame SPA history transitions for query-rewrite sites and Reddit search.
 * @param {chrome.webNavigation.WebNavigationTransitionCallbackDetails} details
 */
async function handleHistoryStateUpdated(details) {
  const config = await loadConfig();
  if (!config.enabled) return;

  const rewrittenUrl = rewriteQuerySiteUrl(details.url, config);
  if (rewrittenUrl && rewrittenUrl !== details.url) {
    await chrome.tabs.update(details.tabId, { url: rewrittenUrl });
    return;
  }

  if (isRedditSearchUrl(details.url) && config.sites.reddit) {
    let hostname = '';
    try {
      hostname = new URL(details.url).hostname.toLowerCase();
    } catch {
      return;
    }

    if (!isHostWhitelisted(hostname, config.whitelist)) {
      redditBarTabIds.add(details.tabId);
      await chrome.scripting.executeScript({
        target: { tabId: details.tabId },
        files: ['content-reddit.js'],
      });
      return;
    }
  }

  if (redditBarTabIds.has(details.tabId)) {
    redditBarTabIds.delete(details.tabId);
    try {
      await chrome.scripting.executeScript({
        target: { tabId: details.tabId },
        func: () => {
          document.getElementById('before-ai-reddit-bar')?.remove();
        },
      });
    } catch {
      // Tab may have navigated to a non-permitted URL or closed.
    }
  }
}

/**
 * Handle top-frame completion to show any pending Wikipedia post-cutoff banner.
 * @param {chrome.webNavigation.WebNavigationFramedCallbackDetails} details
 */
async function handleWebNavigationCompleted(details) {
  const pending = pendingWikiBanners.get(details.tabId);
  if (!pending) return;

  const parsed = parseWikipediaArticleUrl(details.url);
  const matchesArticle =
    details.url === pending.url ||
    (parsed &&
      parsed.lang === pending.lang &&
      parsed.title.toLowerCase() === pending.title.toLowerCase());

  pendingWikiBanners.delete(details.tabId);
  if (!matchesArticle) return;

  await showWikiBannerInTab(details.tabId, pending.cutoffDate);
}

/**
 * Toggle whitelist status for a tab's hostname, sync rules, and reload or un-oldid the tab.
 * @param {number | undefined} tabId
 * @param {string} urlString
 */
async function handleToggleCurrentSiteWhitelist(tabId, urlString) {
  let parsedUrl;
  try {
    parsedUrl = new URL(urlString);
  } catch {
    return { ok: false, error: '无效的页面 URL' };
  }

  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    return { ok: false, error: '仅支持 http/https 网页' };
  }

  const hostname = parsedUrl.hostname.toLowerCase();
  const config = await loadConfig();
  const matchedEntry = findMatchingWhitelistEntry(hostname, config.whitelist);

  let whitelisted;
  let nextWhitelist;

  if (matchedEntry) {
    nextWhitelist = config.whitelist.filter((entry) => entry !== matchedEntry);
    whitelisted = false;
  } else {
    const normalized = normalizeDomain(hostname);
    if (!normalized) {
      return { ok: false, error: '无法解析当前域名' };
    }
    nextWhitelist = Array.from(new Set([...config.whitelist, normalized]));
    whitelisted = true;
  }

  const updatedConfig = await saveConfig({ whitelist: nextWhitelist });
  await syncAll();

  if (typeof tabId === 'number' && Number.isInteger(tabId)) {
    if (whitelisted && parsedUrl.hostname.toLowerCase().endsWith('.wikipedia.org') && parsedUrl.searchParams.has('oldid')) {
      const stripped = stripWikipediaOldid(urlString);
      if (stripped && stripped !== urlString) {
        await chrome.tabs.update(tabId, { url: stripped });
      } else {
        await chrome.tabs.reload(tabId);
      }
    } else {
      await chrome.tabs.reload(tabId);
    }
  }

  return {
    ok: true,
    whitelisted,
    hostname,
    config: updatedConfig,
  };
}

async function handleAddSiteWhitelist(hostnameInput) {
  const normalized = normalizeDomain(hostnameInput);
  if (!normalized) {
    return { ok: false, error: '无法解析当前域名' };
  }

  const config = await loadConfig();
  if (!isHostWhitelisted(normalized, config.whitelist)) {
    const nextWhitelist = Array.from(new Set([...config.whitelist, normalized]));
    await saveConfig({ whitelist: nextWhitelist });
    await syncAll();
  }

  return {
    ok: true,
    hostname: normalized,
    whitelisted: true,
  };
}

/**
 * Handle runtime messages from the extension popup and content scripts.
 * @param {any} message
 * @returns {Promise<object>}
 */
async function handleRuntimeMessage(message) {
  if (!message || typeof message.type !== 'string') {
    return { ok: false, error: '无效消息' };
  }

  switch (message.type) {
    case 'SYNC_CONFIG': {
      await syncAll();
      return { ok: true };
    }
    case 'OPEN_WAYBACK': {
      const config = await loadConfig();
      return openWaybackForUrl(message.url, message.tabIndex, config.cutoffDate);
    }
    case 'TOGGLE_CURRENT_SITE_WHITELIST': {
      return handleToggleCurrentSiteWhitelist(message.tabId, message.url);
    }
    case 'ADD_SITE_WHITELIST': {
      return handleAddSiteWhitelist(message.hostname);
    }
    default:
      return { ok: false, error: `未知消息类型: ${message.type}` };
  }
}

// Register all Chrome event listeners synchronously at the top level for reliable MV3 wakeup.

chrome.runtime.onInstalled.addListener((details) => {
  (async () => {
    // Migrate 1.0.0 default cutoffDate (2022-11-30) to 2022-11-29 so ChatGPT launch day is excluded.
    if (details?.reason === 'update' && details.previousVersion === '1.0.0') {
      const current = await loadConfig();
      if (current.cutoffDate === '2022-11-30') {
        await saveConfig({ cutoffDate: '2022-11-29' });
      }
    }
    await syncAll();
  })().catch((err) => {
    console.error('[Before AI] onInstalled syncAll failed:', err);
  });
});

if (chrome.runtime?.onStartup) {
  chrome.runtime.onStartup.addListener(() => {
    syncAll().catch((err) => {
      console.error('[Before AI] onStartup syncAll failed:', err);
    });
  });
}

chrome.storage.onChanged.addListener((_changes, areaName) => {
  if (areaName !== 'local') return;
  syncAll().catch((err) => {
    console.error('[Before AI] storage.onChanged syncAll failed:', err);
  });
});

if (chrome.contextMenus?.onClicked) {
  chrome.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId !== CONTEXT_MENU_PAGE_ID && info.menuItemId !== CONTEXT_MENU_LINK_ID) {
      return;
    }

    const targetUrl =
      info.menuItemId === CONTEXT_MENU_LINK_ID ? info.linkUrl : info.pageUrl || tab?.url;
    if (!targetUrl) return;

    loadConfig()
      .then((config) => openWaybackForUrl(targetUrl, tab?.index, config.cutoffDate))
      .catch((err) => {
        console.error('[Before AI] contextMenus.onClicked failed:', err);
      });
  });
}

if (chrome.commands?.onCommand) {
  chrome.commands.onCommand.addListener((command) => {
    if (command !== 'open-wayback') return;

    Promise.all([
      loadConfig(),
      chrome.tabs.query({ active: true, currentWindow: true }),
    ])
      .then(([config, tabs]) => {
        const activeTab = tabs[0];
        if (!activeTab?.url) return null;
        return openWaybackForUrl(activeTab.url, activeTab.index, config.cutoffDate);
      })
      .catch((err) => {
        console.error('[Before AI] commands.onCommand failed:', err);
      });
  });
}

chrome.webNavigation.onBeforeNavigate.addListener((details) => {
  if (details.frameId !== 0) return;
  handleBeforeNavigate(details).catch((err) => {
    console.error('[Before AI] onBeforeNavigate failed:', err);
  });
});

chrome.webNavigation.onHistoryStateUpdated.addListener((details) => {
  if (details.frameId !== 0) return;
  handleHistoryStateUpdated(details).catch((err) => {
    console.error('[Before AI] onHistoryStateUpdated failed:', err);
  });
});

chrome.webNavigation.onCompleted.addListener((details) => {
  if (details.frameId !== 0) return;
  handleWebNavigationCompleted(details).catch((err) => {
    console.error('[Before AI] onCompleted failed:', err);
  });
});

chrome.tabs.onRemoved.addListener((tabId) => {
  pendingWikiBanners.delete(tabId);
  redditBarTabIds.delete(tabId);
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  handleRuntimeMessage(message)
    .then((result) => sendResponse(result))
    .catch((err) => {
      console.error('[Before AI] onMessage failed:', err);
      sendResponse({ ok: false, error: err?.message || '内部错误' });
    });
  return true;
});
