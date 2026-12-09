(function () {
  'use strict';

  const BANNER_ID = 'before-ai-tamper-banner';
  const DEFAULT_CUTOFF_DATE = '2022-11-29';
  const STORAGE_KEYS = ['enabled', 'mode', 'language', 'cutoffDate', 'tamperWarning', 'whitelist'];

  function resolveUiLang(setting) {
    if (setting === 'en' || setting === 'zh') return setting;
    let ui = '';
    try {
      if (typeof chrome !== 'undefined' && typeof chrome.i18n?.getUILanguage === 'function') {
        ui = chrome.i18n.getUILanguage() || '';
      }
    } catch {
      // ignore
    }
    if (!ui && typeof navigator !== 'undefined' && typeof navigator.language === 'string') {
      ui = navigator.language;
    }
    return ui.toLowerCase().startsWith('zh') ? 'zh' : 'en';
  }
  const MIN_VALID_TS = Date.UTC(1990, 0, 1, 0, 0, 0);

  const MODIFIED_META_KEYS = new Set([
    'article:modified_time',
    'og:updated_time',
    'dc.date.modified',
    'last-modified',
  ]);
  const PUBLISHED_META_KEYS = new Set(['article:published_time', 'pubdate']);

  let dismissedUrl = null;
  let evaluateSeq = 0;

  /**
   * Validate YYYY-MM-DD cutoff date string.
   * @param {string} str
   * @returns {boolean}
   */
  function isValidCutoffDate(str) {
    if (typeof str !== 'string') return false;
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str.trim());
    if (!match) return false;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (year < 1990 || year > 2099 || month < 1 || month > 12 || day < 1 || day > 31) {
      return false;
    }
    const dt = new Date(Date.UTC(year, month - 1, day));
    return (
      dt.getUTCFullYear() === year &&
      dt.getUTCMonth() === month - 1 &&
      dt.getUTCDate() === day
    );
  }

  /**
   * Check whether hostname matches any whitelist entry (exact or subdomain).
   * @param {string} hostname
   * @param {string[]} whitelist
   * @returns {boolean}
   */
  function isHostWhitelisted(hostname, whitelist) {
    if (!hostname || !Array.isArray(whitelist) || whitelist.length === 0) return false;
    const host = hostname.trim().replace(/\.+$/, '').toLowerCase();
    for (const rawEntry of whitelist) {
      if (typeof rawEntry !== 'string') continue;
      const entry = rawEntry.trim().replace(/\.+$/, '').toLowerCase();
      if (!entry) continue;
      if (host === entry || host.endsWith('.' + entry)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Determine if the URL should be skipped before inspecting page metadata.
   * @param {string} urlString
   * @returns {boolean}
   */
  function shouldSkipPage(urlString) {
    let url;
    try {
      url = new URL(urlString);
    } catch {
      return true;
    }

    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return true;
    }

    const host = url.hostname.toLowerCase();
    const pathname = url.pathname;

    // Skip Wayback Machine archives
    if (host === 'web.archive.org' || host.endsWith('.web.archive.org')) {
      return true;
    }

    // Skip Wikipedia historical revision pages already pinned with oldid
    if ((host === 'wikipedia.org' || host.endsWith('.wikipedia.org')) && url.searchParams.has('oldid')) {
      return true;
    }

    // Skip Search Engine Result Pages (all supported desktop & mobile iOS Safari engines)
    if (/^(www\.)?google\.[a-z]{2,3}(\.[a-z]{2})?$/i.test(host) && /^\/search(\/|$)/.test(pathname)) {
      return true;
    }
    if (host === 'kagi.com' && /^\/search(\/|$)/.test(pathname)) {
      return true;
    }
    if (
      (host === 'www.bing.com' || host === 'cn.bing.com' || host === 'm.bing.com') &&
      /^\/search(\/|$)/.test(pathname)
    ) {
      return true;
    }
    if ((host === 'www.baidu.com' || host === 'm.baidu.com') && /^\/s(\/|$)/.test(pathname)) {
      return true;
    }
    if ((host === 'duckduckgo.com' || host === 'www.duckduckgo.com') && url.searchParams.has('q')) {
      return true;
    }
    if (host === 'search.brave.com' && /^\/search(\/|$)/.test(pathname)) {
      return true;
    }
    if ((host === 'www.ecosia.org' || host === 'ecosia.org') && /^\/search(\/|$)/.test(pathname)) {
      return true;
    }
    if (
      /^(?:www\.|m\.)?(?:yandex\.(?:com|ru|by|kz|ua|com\.tr)|ya\.ru)$/.test(host) &&
      /^\/search(?:\/touch)?(\/|$)/.test(pathname)
    ) {
      return true;
    }
    if (
      (host === 'search.yahoo.com' || host.endsWith('.search.yahoo.com') || host === 'search.yahoo.co.jp') &&
      /^\/search(?:[;/]|$)/.test(pathname)
    ) {
      return true;
    }
    if (
      (host === 'www.sogou.com' || host === 'm.sogou.com' || host === 'wap.sogou.com') &&
      (/^\/web(\/|$)/.test(pathname) || /^\/sogou(\/|$)/.test(pathname))
    ) {
      return true;
    }
    if ((host === 'www.so.com' || host === 'm.so.com') && /^\/s(\/|$)/.test(pathname)) {
      return true;
    }
    if ((host === 'www.qwant.com' || host === 'qwant.com') && url.searchParams.has('q')) {
      return true;
    }

    return false;
  }

  /**
   * Parse an arbitrary metadata date string or Unix timestamp into { iso, ts }, or null if invalid/out-of-range.
   * @param {unknown} raw
   * @param {number} [nowMs]
   * @returns {{ iso: string, ts: number } | null}
   */
  function parseDateToIso(raw, nowMs = Date.now()) {
    if (raw === null || raw === undefined) return null;

    let ts = NaN;
    let bareDateIso = null;

    if (typeof raw === 'number' && Number.isFinite(raw)) {
      const normalizedMs = raw > 1e12 ? raw : raw >= 1e9 ? raw * 1000 : NaN;
      ts = normalizedMs;
    } else if (typeof raw === 'string') {
      const text = raw.trim();
      if (text.length < 8) return null;

      if (/^\d{10}$/.test(text)) {
        ts = Number(text) * 1000;
      } else {
        const bareMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
        if (bareMatch) {
          const year = Number(bareMatch[1]);
          const month = Number(bareMatch[2]);
          const day = Number(bareMatch[3]);
          const utcMs = Date.UTC(year, month - 1, day, 0, 0, 0);
          const check = new Date(utcMs);
          if (
            check.getUTCFullYear() !== year ||
            check.getUTCMonth() !== month - 1 ||
            check.getUTCDate() !== day
          ) {
            return null;
          }
          ts = utcMs;
          bareDateIso = `${bareMatch[1]}-${bareMatch[2]}-${bareMatch[3]}`;
        } else {
          // Support common "YYYY-MM-DD HH:mm:ss" by converting space to 'T'
          const isoSpaceCandidate = /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/.test(text)
            ? text.replace(/\s+/, 'T')
            : text;
          const parsed = Date.parse(isoSpaceCandidate);
          if (!Number.isFinite(parsed)) {
            return null;
          }
          ts = parsed;
        }
      }
    } else {
      return null;
    }

    if (!Number.isFinite(ts) || ts < MIN_VALID_TS || ts > nowMs) {
      return null;
    }

    const iso = bareDateIso || new Date(ts).toISOString().slice(0, 10);
    return { iso, ts };
  }

  /**
   * Recursively collect dateModified/dateUpdated/datePublished from parsed JSON-LD values.
   * @param {any} node
   * @param {{ modifiedDates: string[], publishedDates: string[] }} out
   * @param {number} nowMs
   * @param {number} depth
   * @param {WeakSet<object>} seen
   */
  function walkJsonLdNode(node, out, nowMs, depth, seen) {
    if (!node || typeof node !== 'object' || depth > 24) return;
    if (seen.has(node)) return;
    seen.add(node);

    if (Array.isArray(node)) {
      for (const item of node) {
        walkJsonLdNode(item, out, nowMs, depth + 1, seen);
      }
      return;
    }

    for (const [key, value] of Object.entries(node)) {
      if (key === 'dateModified' || key === 'dateUpdated') {
        const items = Array.isArray(value) ? value : [value];
        for (const item of items) {
          const parsed = parseDateToIso(item, nowMs);
          if (parsed) out.modifiedDates.push(parsed.iso);
        }
      } else if (key === 'datePublished') {
        const items = Array.isArray(value) ? value : [value];
        for (const item of items) {
          const parsed = parseDateToIso(item, nowMs);
          if (parsed) out.publishedDates.push(parsed.iso);
        }
      } else if (value && typeof value === 'object') {
        walkJsonLdNode(value, out, nowMs, depth + 1, seen);
      }
    }
  }

  /**
   * Extract dates from raw JSON-LD script text strings.
   * @param {string[]} jsonLdTexts
   * @param {number} [nowMs]
   * @returns {{ modifiedDates: string[], publishedDates: string[] }}
   */
  function extractDatesFromJsonLdTexts(jsonLdTexts, nowMs = Date.now()) {
    const out = { modifiedDates: [], publishedDates: [] };
    if (!Array.isArray(jsonLdTexts)) return out;

    for (const rawText of jsonLdTexts) {
      if (typeof rawText !== 'string' || !rawText.trim()) continue;
      try {
        const parsed = JSON.parse(rawText);
        walkJsonLdNode(parsed, out, nowMs, 0, new WeakSet());
      } catch {
        // Ignore malformed JSON-LD blocks
      }
    }
    return out;
  }

  /**
   * Extract dates from meta tag descriptors ({ name, property, httpEquiv, content }).
   * @param {Array<{ name?: string, property?: string, httpEquiv?: string, content?: string }>} metaItems
   * @param {number} [nowMs]
   * @returns {{ modifiedDates: string[], publishedDates: string[] }}
   */
  function extractDatesFromMetaDescriptors(metaItems, nowMs = Date.now()) {
    const out = { modifiedDates: [], publishedDates: [] };
    if (!Array.isArray(metaItems)) return out;

    for (const meta of metaItems) {
      if (!meta) continue;
      const content = typeof meta.content === 'string' ? meta.content : '';
      if (!content.trim()) continue;

      const keys = [meta.property, meta.name, meta.httpEquiv]
        .filter((k) => typeof k === 'string' && k.trim())
        .map((k) => k.trim().toLowerCase());

      for (const key of keys) {
        if (MODIFIED_META_KEYS.has(key)) {
          const parsed = parseDateToIso(content, nowMs);
          if (parsed) out.modifiedDates.push(parsed.iso);
        } else if (PUBLISHED_META_KEYS.has(key)) {
          const parsed = parseDateToIso(content, nowMs);
          if (parsed) out.publishedDates.push(parsed.iso);
        }
      }
    }
    return out;
  }

  /**
   * Extract all metadata dates from a DOM Document.
   * Note: intentionally never inspects document-level HTTP/DOM last-modified timestamp properties.
   * @param {Document} doc
   * @param {number} [nowMs]
   * @returns {{ modifiedDates: string[], publishedDates: string[] }}
   */
  function extractPageDatesFromDocument(doc, nowMs = Date.now()) {
    const modifiedDates = [];
    const publishedDates = [];
    if (!doc) return { modifiedDates, publishedDates };

    // 1. JSON-LD scripts
    const ldScripts = doc.querySelectorAll('script[type="application/ld+json"]');
    const ldTexts = [];
    for (const scriptEl of ldScripts) {
      if (scriptEl.textContent) ldTexts.push(scriptEl.textContent);
    }
    const ldResult = extractDatesFromJsonLdTexts(ldTexts, nowMs);
    modifiedDates.push(...ldResult.modifiedDates);
    publishedDates.push(...ldResult.publishedDates);

    // 2. Meta tags
    const metaNodes = doc.querySelectorAll('meta');
    const metaDescriptors = [];
    for (const el of metaNodes) {
      metaDescriptors.push({
        name: el.getAttribute('name') || '',
        property: el.getAttribute('property') || '',
        httpEquiv: el.getAttribute('http-equiv') || '',
        content: el.getAttribute('content') || '',
      });
    }
    const metaResult = extractDatesFromMetaDescriptors(metaDescriptors, nowMs);
    modifiedDates.push(...metaResult.modifiedDates);
    publishedDates.push(...metaResult.publishedDates);

    // 3. Microdata ([itemprop="dateModified"|"datePublished"])
    for (const el of doc.querySelectorAll('[itemprop="dateModified"]')) {
      const val = el.getAttribute('content') || el.getAttribute('datetime') || '';
      const parsed = parseDateToIso(val, nowMs);
      if (parsed) modifiedDates.push(parsed.iso);
    }
    for (const el of doc.querySelectorAll('[itemprop="datePublished"]')) {
      const val = el.getAttribute('content') || el.getAttribute('datetime') || '';
      const parsed = parseDateToIso(val, nowMs);
      if (parsed) publishedDates.push(parsed.iso);
    }

    // 4. Semantic <time datetime="..."> inside <article> or <header> (excluding nav/aside/footer & duplicates)
    for (const timeEl of doc.querySelectorAll('article time[datetime], header time[datetime]')) {
      if (typeof timeEl.closest === 'function' && timeEl.closest('aside, nav, footer')) {
        continue;
      }
      const itemprop = (timeEl.getAttribute('itemprop') || '').toLowerCase();
      if (itemprop === 'datemodified' || itemprop === 'datepublished') {
        continue;
      }

      const dtAttr = timeEl.getAttribute('datetime') || '';
      const parsed = parseDateToIso(dtAttr, nowMs);
      if (!parsed) continue;

      const hint = `${timeEl.className || ''} ${timeEl.id || ''} ${timeEl.getAttribute('data-testid') || ''}`.toLowerCase();
      if (/modif|updat/.test(hint)) {
        modifiedDates.push(parsed.iso);
      } else {
        publishedDates.push(parsed.iso);
      }
    }

    return { modifiedDates, publishedDates };
  }

  /**
   * Evaluate extracted dates against cutoffDate and decide whether to show warning banner.
   * @param {{ modifiedDates: string[], publishedDates: string[], cutoffDate: string }} params
   */
  function evaluatePageDates({ modifiedDates, publishedDates, cutoffDate, lang = 'zh' }) {
    const validCutoff = isValidCutoffDate(cutoffDate) ? cutoffDate.trim() : DEFAULT_CUTOFF_DATE;

    const sortedMod = Array.isArray(modifiedDates) ? [...modifiedDates].sort() : [];
    const sortedPub = Array.isArray(publishedDates) ? [...publishedDates].sort() : [];

    const modifiedDate = sortedMod.length > 0 ? sortedMod[sortedMod.length - 1] : null;
    const publishedDate = sortedPub.length > 0 ? sortedPub[0] : null;
    const effectiveDate = modifiedDate || publishedDate;

    if (!effectiveDate || effectiveDate <= validCutoff) {
      return {
        triggered: false,
        modifiedDate,
        publishedDate,
        effectiveDate,
        cutoffDate: validCutoff,
        message: '',
      };
    }

    const isEn = lang === 'en';
    let message;
    if (publishedDate && publishedDate <= validCutoff && modifiedDate && modifiedDate > validCutoff) {
      message = isEn
        ? `⚠️ Before AI: Listed as published ${publishedDate}, but modified ${modifiedDate}`
        : `⚠️ Before AI：此页面标注发布于 ${publishedDate}，但实际修改于 ${modifiedDate}`;
    } else {
      message = isEn
        ? `⚠️ Before AI: Page updated/published ${effectiveDate} (after ${validCutoff})`
        : `⚠️ Before AI：检测到此页面更新/发布于 ${effectiveDate}（晚于 ${validCutoff}）`;
    }

    return {
      triggered: true,
      modifiedDate,
      publishedDate,
      effectiveDate,
      cutoffDate: validCutoff,
      message,
    };
  }

  /**
   * Build Wayback Machine snapshot URL for a page URL and cutoff date.
   * @param {string} urlString
   * @param {string} cutoffDate
   * @returns {string}
   */
  function buildWaybackSnapshotUrl(urlString, cutoffDate) {
    const validCutoff = isValidCutoffDate(cutoffDate) ? cutoffDate.trim() : DEFAULT_CUTOFF_DATE;
    const compact = validCutoff.replace(/-/g, '');
    return `https://web.archive.org/web/${compact}235959/${urlString}`;
  }

  function removeBanner() {
    if (typeof document === 'undefined') return;
    const existing = document.getElementById(BANNER_ID);
    if (existing) existing.remove();
  }

  async function addCurrentHostToWhitelist(hostname) {
    const cleanHost = (hostname || '').trim().toLowerCase();
    if (!cleanHost) return;

    if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
      try {
        const res = await chrome.runtime.sendMessage({
          type: 'ADD_SITE_WHITELIST',
          hostname: cleanHost,
        });
        if (res && res.ok) return;
      } catch {
        // Fallback to direct storage update below
      }
    }

    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      const stored = await chrome.storage.local.get(['whitelist']);
      const list = Array.isArray(stored?.whitelist) ? stored.whitelist : [];
      if (!isHostWhitelisted(cleanHost, list)) {
        await chrome.storage.local.set({ whitelist: [...list, cleanHost] });
      }
    }
  }

  function renderBanner({ message, cutoffDate, lang = 'en' }) {
    if (typeof document === 'undefined') return;
    const rootTarget = document.body || document.documentElement;
    if (!rootTarget) return;
    const isEn = lang !== 'zh';

    let host = document.getElementById(BANNER_ID);
    if (!host) {
      host = document.createElement('div');
      host.id = BANNER_ID;
      host.style.cssText = [
        'all: initial !important',
        'position: fixed !important',
        'top: 0 !important',
        'left: 0 !important',
        'width: 100% !important',
        'z-index: 2147483647 !important',
        'display: block !important',
        'pointer-events: auto !important',
      ].join('; ');
      rootTarget.prepend(host);
    }

    const shadow = host.shadowRoot || host.attachShadow({ mode: 'open' });
    shadow.textContent = '';

    const style = document.createElement('style');
    style.textContent = `
      :host {
        all: initial;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
      }
      .bar {
        box-sizing: border-box;
        width: 100%;
        min-height: 38px;
        padding: 6px 14px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        background: #FEF3C7;
        color: #78350F;
        border-bottom: 1px solid #D97706;
        box-shadow: 0 2px 8px rgba(120, 53, 15, 0.14);
        font-size: 12.5px;
        line-height: 1.4;
      }
      .msg {
        font-weight: 600;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .actions {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
      }
      button {
        appearance: none;
        font: inherit;
        font-size: 11.5px;
        font-weight: 600;
        line-height: 1.2;
        border-radius: 5px;
        padding: 4px 10px;
        cursor: pointer;
        white-space: nowrap;
        transition: background-color 0.12s ease, opacity 0.12s ease;
      }
      .btn-primary {
        border: 1px solid #B45309;
        background: #B45309;
        color: #FFFBEB;
      }
      .btn-primary:hover {
        background: #92400E;
        border-color: #92400E;
      }
      .btn-secondary {
        border: 1px solid #D97706;
        background: #FFFBEB;
        color: #78350F;
      }
      .btn-secondary:hover {
        background: #FDE68A;
      }
      .btn-close {
        border: 1px solid transparent;
        background: transparent;
        color: #78350F;
        font-size: 15px;
        padding: 2px 6px;
        line-height: 1;
      }
      .btn-close:hover {
        background: rgba(180, 83, 9, 0.14);
      }
      @media (max-width: 680px) {
        .bar {
          flex-wrap: wrap;
        }
        .msg {
          white-space: normal;
        }
      }
    `;

    const bar = document.createElement('div');
    bar.className = 'bar';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'Before AI 页面修改时间预警');

    const msgEl = document.createElement('span');
    msgEl.className = 'msg';
    msgEl.textContent = message;
    msgEl.title = message;

    const actions = document.createElement('div');
    actions.className = 'actions';

    const waybackBtn = document.createElement('button');
    waybackBtn.type = 'button';
    waybackBtn.className = 'btn-primary';
    waybackBtn.textContent = isEn ? 'View Snapshot' : '查看历史快照';
    waybackBtn.addEventListener('click', () => {
      const snapshotUrl = buildWaybackSnapshotUrl(location.href, cutoffDate);
      window.open(snapshotUrl, '_blank', 'noopener,noreferrer');
    });

    const whitelistBtn = document.createElement('button');
    whitelistBtn.type = 'button';
    whitelistBtn.className = 'btn-secondary';
    whitelistBtn.textContent = isEn ? 'Exempt Site' : '豁免此站点';
    whitelistBtn.addEventListener('click', () => {
      whitelistBtn.disabled = true;
      removeBanner();
      addCurrentHostToWhitelist(location.hostname).catch(() => {});
    });

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'btn-close';
    closeBtn.textContent = '×';
    closeBtn.setAttribute('aria-label', isEn ? 'Dismiss' : '关闭提示');
    closeBtn.addEventListener('click', () => {
      dismissedUrl = location.href;
      removeBanner();
    });

    actions.append(waybackBtn, whitelistBtn, closeBtn);
    bar.append(msgEl, actions);
    shadow.append(style, bar);
  }

  async function runDetector() {
    const seq = ++evaluateSeq;

    if (typeof window === 'undefined' || typeof document === 'undefined' || typeof location === 'undefined') {
      return;
    }

    if (window.top !== window) {
      return;
    }

    if (shouldSkipPage(location.href) || dismissedUrl === location.href) {
      removeBanner();
      return;
    }

    let raw = {};
    try {
      if (typeof chrome !== 'undefined' && chrome.storage?.local) {
        raw = await chrome.storage.local.get(STORAGE_KEYS);
      }
    } catch {
      return;
    }

    if (seq !== evaluateSeq) return;

    const enabled = typeof raw.enabled === 'boolean' ? raw.enabled : true;
    const mode = raw.mode === 'after' ? 'after' : 'before';
    const lang = resolveUiLang(raw.language);
    const tamperWarning = typeof raw.tamperWarning === 'boolean' ? raw.tamperWarning : true;
    const cutoffDate = isValidCutoffDate(raw.cutoffDate) ? raw.cutoffDate.trim() : DEFAULT_CUTOFF_DATE;
    const whitelist = Array.isArray(raw.whitelist) ? raw.whitelist : [];

    if (!enabled || mode === 'after' || !tamperWarning || isHostWhitelisted(location.hostname, whitelist)) {
      removeBanner();
      return;
    }

    const extracted = extractPageDatesFromDocument(document, Date.now());
    const evaluation = evaluatePageDates({
      modifiedDates: extracted.modifiedDates,
      publishedDates: extracted.publishedDates,
      cutoffDate,
      lang,
    });

    if (!evaluation.triggered) {
      removeBanner();
      return;
    }

    renderBanner({
      message: evaluation.message,
      cutoffDate: evaluation.cutoffDate,
      lang,
    });
  }

  if (typeof globalThis !== 'undefined' && globalThis.__BEFORE_AI_DETECTOR_TEST__) {
    globalThis.__BEFORE_AI_DETECTOR_API__ = {
      DEFAULT_CUTOFF_DATE,
      isValidCutoffDate,
      isHostWhitelisted,
      shouldSkipPage,
      parseDateToIso,
      extractDatesFromJsonLdTexts,
      extractDatesFromMetaDescriptors,
      extractPageDatesFromDocument,
      evaluatePageDates,
      buildWaybackSnapshotUrl,
    };
    return;
  }

  if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== 'local') return;
      if (
        changes.enabled ||
        changes.mode ||
        changes.language ||
        changes.tamperWarning ||
        changes.cutoffDate ||
        changes.whitelist
      ) {
        runDetector().catch(() => {});
      }
    });
  }

  runDetector().catch(() => {});
})();
