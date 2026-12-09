(function () {
  'use strict';

  const BAR_ID = 'before-ai-reddit-bar';
  const DEFAULT_CUTOFF_DATE = '2022-11-29';
  const STORAGE_KEYS = ['enabled', 'mode', 'language', 'cutoffDate', 'sites', 'whitelist'];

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

  if (typeof window.__beforeAiRedditRender === 'function') {
    window.__beforeAiRedditRender();
    return;
  }

  let dismissedUrl = null;
  let renderSeq = 0;

  /**
   * Check whether the current page is a Reddit search URL.
   * @returns {boolean}
   */
  function isRedditSearchLocation() {
    const host = location.hostname.toLowerCase();
    const isRedditHost = host === 'www.reddit.com' || host === 'old.reddit.com' || host === 'reddit.com';
    const isSearchPath = location.pathname === '/search' || location.pathname.startsWith('/search/');
    return isRedditHost && isSearchPath;
  }

  /**
   * Check whether a hostname matches any entry in the whitelist (exact or subdomain).
   * @param {string} hostname
   * @param {string[]} whitelist
   * @returns {boolean}
   */
  function isHostWhitelistedLocal(hostname, whitelist) {
    if (!hostname || !Array.isArray(whitelist)) return false;
    const host = hostname.toLowerCase();
    return whitelist.some((raw) => {
      if (typeof raw !== 'string') return false;
      const entry = raw.trim().toLowerCase();
      if (!entry) return false;
      return host === entry || host.endsWith('.' + entry);
    });
  }

  /**
   * Validate YYYY-MM-DD cutoff date string; fall back to default if invalid.
   * @param {unknown} raw
   * @returns {string}
   */
  function resolveCutoffDate(raw) {
    if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      return raw;
    }
    return DEFAULT_CUTOFF_DATE;
  }

  function getNextIsoDate(isoDate) {
    const [y, m, d] = isoDate.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d) + 86400000);
    const yyyy = String(dt.getUTCFullYear());
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  /**
   * Build Google and Kagi Reddit fallback search URLs constrained by cutoffDate and mode.
   * @param {string} query
   * @param {string} cutoffDate
   * @param {'before' | 'after'} mode
   * @returns {{ googleUrl: string, kagiUrl: string, displayDate: string }}
   */
  function buildFallbackUrls(query, cutoffDate, mode) {
    const isAfter = mode === 'after';
    const trimmed = typeof query === 'string' ? query.trim() : '';
    const siteQuery = trimmed ? `site:reddit.com ${trimmed}` : 'site:reddit.com';
    const targetIso = isAfter ? getNextIsoDate(cutoffDate) : cutoffDate;
    const [yyyy, mm, dd] = targetIso.split('-');

    const google = new URL('https://www.google.com/search');
    google.searchParams.set('q', siteQuery);
    google.searchParams.set(
      'tbs',
      isAfter ? `cdr:1,cd_min:${mm}/${dd}/${yyyy}` : `cdr:1,cd_max:${mm}/${dd}/${yyyy}`
    );

    const kagi = new URL('https://kagi.com/search');
    kagi.searchParams.set('q', siteQuery);
    if (isAfter) {
      kagi.searchParams.set('from_date', targetIso);
    } else {
      kagi.searchParams.set('to_date', targetIso);
    }

    return {
      googleUrl: google.toString(),
      kagiUrl: kagi.toString(),
      displayDate: targetIso,
    };
  }

  /**
   * Remove the quick bar host element if present.
   */
  function removeBar() {
    const existing = document.getElementById(BAR_ID);
    if (existing) {
      existing.remove();
    }
  }

  /**
   * Read the current query parameter from location.search.
   * @returns {string}
   */
  function readSearchQuery() {
    try {
      return new URLSearchParams(location.search).get('q') || '';
    } catch {
      return '';
    }
  }

  /**
   * Render or update the Shadow DOM quick bar at the top of the page.
   * @param {string} cutoffDate
   * @param {string} query
   */
  function mountOrUpdateBar(cutoffDate, query, mode, lang) {
    const targetParent = document.body || document.documentElement;
    if (!targetParent) return;

    const isAfter = mode === 'after';
    const isZh = lang === 'zh';
    const { googleUrl, kagiUrl, displayDate } = buildFallbackUrls(query, cutoffDate, mode);

    let host = document.getElementById(BAR_ID);
    if (!host) {
      host = document.createElement('div');
      host.id = BAR_ID;
      host.style.cssText = 'position:relative;z-index:2147483640;display:block;width:100%;';
      targetParent.prepend(host);
    } else if (host.parentNode !== targetParent || targetParent.firstElementChild !== host) {
      targetParent.prepend(host);
    }

    const shadow = host.shadowRoot || host.attachShadow({ mode: 'open' });
    shadow.textContent = '';

    const palette = isAfter
      ? {
          bg: '#EFF6FF',
          ink: '#0F172A',
          border: '#BFDBFE',
          badge: '#1D4ED8',
          accent: '#2563EB',
          accentHover: '#1D4ED8',
          hint: '#475569',
          btnBorder: '#93C5FD',
          btnHoverBg: '#DBEAFE',
          close: '#64748B',
          closeHover: '#DBEAFE',
        }
      : {
          bg: '#FAF8F5',
          ink: '#1C1917',
          border: '#E7E2DA',
          badge: '#9A3412',
          accent: '#B45309',
          accentHover: '#92400E',
          hint: '#57534E',
          btnBorder: '#D6CFC5',
          btnHoverBg: '#F5F0E8',
          close: '#78716C',
          closeHover: '#EDE8E0',
        };

    const style = document.createElement('style');
    style.textContent = `
      :host {
        all: initial;
        display: block;
        width: 100%;
      }
      .bar {
        box-sizing: border-box;
        width: 100%;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 8px 16px;
        background: ${palette.bg};
        color: ${palette.ink};
        border-bottom: 1px solid ${palette.border};
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif;
        font-size: 13px;
        line-height: 1.4;
      }
      .left {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
      }
      .badge {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-weight: 600;
        color: ${palette.badge};
        white-space: nowrap;
      }
      .dot {
        width: 8px;
        height: 8px;
        border-radius: 9999px;
        background: ${palette.accent};
        flex: 0 0 auto;
      }
      .hint {
        color: ${palette.hint};
        font-size: 12px;
      }
      .actions {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
      }
      .btn {
        display: inline-flex;
        align-items: center;
        padding: 4px 10px;
        border-radius: 6px;
        border: 1px solid ${palette.btnBorder};
        background: #FFFFFF;
        color: ${palette.ink};
        text-decoration: none;
        font-size: 12px;
        font-weight: 500;
        cursor: pointer;
        transition: background-color 0.15s ease, border-color 0.15s ease;
      }
      .btn:hover {
        background: ${palette.btnHoverBg};
        border-color: ${palette.accent};
      }
      .btn-primary {
        background: ${palette.accent};
        border-color: ${palette.accent};
        color: #FFFFFF;
      }
      .btn-primary:hover {
        background: ${palette.accentHover};
        border-color: ${palette.accentHover};
      }
      .close {
        appearance: none;
        border: none;
        background: transparent;
        color: ${palette.close};
        font-size: 16px;
        line-height: 1;
        padding: 2px 6px;
        border-radius: 4px;
        cursor: pointer;
      }
      .close:hover {
        background: ${palette.closeHover};
        color: ${palette.ink};
      }
    `;

    const bar = document.createElement('div');
    bar.className = 'bar';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', isAfter ? 'After AI Reddit 快捷搜索栏' : 'Before AI Reddit 快捷搜索栏');

    const left = document.createElement('div');
    left.className = 'left';

    const badge = document.createElement('span');
    badge.className = 'badge';
    const dot = document.createElement('span');
    dot.className = 'dot';
    const label = document.createElement('span');
    label.textContent = isAfter
      ? isZh
        ? `After AI · ${displayDate} 之后`
        : `After AI · From ${displayDate}`
      : isZh
        ? `Before AI · ${displayDate} 之前`
        : `Before AI · Before ${displayDate}`;
    badge.append(dot, label);

    const hint = document.createElement('span');
    hint.className = 'hint';
    hint.textContent = isAfter
      ? isZh
        ? 'Reddit 原生搜索无自定义起止日期，可一键检索 AI 时代之后的讨论'
        : 'Reddit search lacks date range filters; search post-AI discussions via:'
      : isZh
        ? 'Reddit 原生搜索无截止日期筛选，可一键通过外部搜索引擎检索历史讨论'
        : 'Reddit search lacks date cutoff filters; search historical threads via:';

    left.append(badge, hint);

    const actions = document.createElement('div');
    actions.className = 'actions';

    const googleBtn = document.createElement('a');
    googleBtn.className = 'btn btn-primary';
    googleBtn.href = googleUrl;
    googleBtn.target = '_blank';
    googleBtn.rel = 'noopener noreferrer';
    googleBtn.textContent = isZh
      ? isAfter
        ? '用 Google 搜索新贴'
        : '用 Google 搜索旧贴'
      : 'Search Google';

    const kagiBtn = document.createElement('a');
    kagiBtn.className = 'btn';
    kagiBtn.href = kagiUrl;
    kagiBtn.target = '_blank';
    kagiBtn.rel = 'noopener noreferrer';
    kagiBtn.textContent = isZh
      ? isAfter
        ? '用 Kagi 搜索新贴'
        : '用 Kagi 搜索旧贴'
      : 'Search Kagi';

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'close';
    closeBtn.setAttribute('aria-label', isZh ? '关闭快捷栏' : 'Dismiss bar');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => {
      dismissedUrl = location.href;
      removeBar();
    });

    actions.append(googleBtn, kagiBtn, closeBtn);
    bar.append(left, actions);
    shadow.append(style, bar);
  }

  /**
   * Read extension config and render or remove the bar accordingly.
   */
  async function renderBar() {
    const seq = ++renderSeq;

    if (!isRedditSearchLocation() || dismissedUrl === location.href) {
      removeBar();
      return;
    }

    let data = {};
    try {
      data = await chrome.storage.local.get(STORAGE_KEYS);
    } catch {
      return;
    }

    if (seq !== renderSeq) return;

    const enabled = data.enabled !== false;
    const mode = data.mode === 'after' ? 'after' : 'before';
    const lang = resolveUiLang(data.language);
    const redditEnabled = data.sites?.reddit !== false;
    const cutoffDate = resolveCutoffDate(data.cutoffDate);
    const whitelist = Array.isArray(data.whitelist) ? data.whitelist : [];

    if (!enabled || !redditEnabled || isHostWhitelistedLocal(location.hostname, whitelist)) {
      removeBar();
      return;
    }

    if (!isRedditSearchLocation() || dismissedUrl === location.href) {
      removeBar();
      return;
    }

    mountOrUpdateBar(cutoffDate, readSearchQuery(), mode, lang);
  }

  window.__beforeAiRedditRender = function () {
    renderBar();
  };

  chrome.storage.onChanged.addListener((_changes, areaName) => {
    if (areaName !== 'local') return;
    renderBar();
  });

  window.addEventListener('popstate', () => {
    renderBar();
  });

  renderBar();
})();
