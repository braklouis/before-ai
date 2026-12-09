(function () {
  'use strict';

  const BAR_ID = 'before-ai-reddit-bar';
  const DEFAULT_CUTOFF_DATE = '2022-11-29';
  const STORAGE_KEYS = ['enabled', 'cutoffDate', 'sites', 'whitelist'];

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

  /**
   * Build Google and Kagi Reddit fallback search URLs constrained before cutoffDate.
   * @param {string} query
   * @param {string} cutoffDate
   * @returns {{ googleUrl: string, kagiUrl: string }}
   */
  function buildFallbackUrls(query, cutoffDate) {
    const trimmed = typeof query === 'string' ? query.trim() : '';
    const siteQuery = trimmed ? `site:reddit.com ${trimmed}` : 'site:reddit.com';
    const [yyyy, mm, dd] = cutoffDate.split('-');

    const google = new URL('https://www.google.com/search');
    google.searchParams.set('q', siteQuery);
    google.searchParams.set('tbs', `cdr:1,cd_max:${mm}/${dd}/${yyyy}`);

    const kagi = new URL('https://kagi.com/search');
    kagi.searchParams.set('q', siteQuery);
    kagi.searchParams.set('to_date', cutoffDate);

    return {
      googleUrl: google.toString(),
      kagiUrl: kagi.toString(),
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
  function mountOrUpdateBar(cutoffDate, query) {
    const targetParent = document.body || document.documentElement;
    if (!targetParent) return;

    const { googleUrl, kagiUrl } = buildFallbackUrls(query, cutoffDate);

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
        background: #FAF8F5;
        color: #1C1917;
        border-bottom: 1px solid #E7E2DA;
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
        color: #9A3412;
        white-space: nowrap;
      }
      .dot {
        width: 8px;
        height: 8px;
        border-radius: 9999px;
        background: #B45309;
        flex: 0 0 auto;
      }
      .hint {
        color: #57534E;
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
        border: 1px solid #D6CFC5;
        background: #FFFFFF;
        color: #1C1917;
        text-decoration: none;
        font-size: 12px;
        font-weight: 500;
        cursor: pointer;
        transition: background-color 0.15s ease, border-color 0.15s ease;
      }
      .btn:hover {
        background: #F5F0E8;
        border-color: #B45309;
      }
      .btn-primary {
        background: #B45309;
        border-color: #B45309;
        color: #FFFFFF;
      }
      .btn-primary:hover {
        background: #92400E;
        border-color: #92400E;
      }
      .close {
        appearance: none;
        border: none;
        background: transparent;
        color: #78716C;
        font-size: 16px;
        line-height: 1;
        padding: 2px 6px;
        border-radius: 4px;
        cursor: pointer;
      }
      .close:hover {
        background: #EDE8E0;
        color: #1C1917;
      }
    `;

    const bar = document.createElement('div');
    bar.className = 'bar';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'Before AI Reddit 快捷搜索栏');

    const left = document.createElement('div');
    left.className = 'left';

    const badge = document.createElement('span');
    badge.className = 'badge';
    const dot = document.createElement('span');
    dot.className = 'dot';
    const label = document.createElement('span');
    label.textContent = `Before AI · ${cutoffDate} 之前`;
    badge.append(dot, label);

    const hint = document.createElement('span');
    hint.className = 'hint';
    hint.textContent = 'Reddit 原生搜索无截止日期筛选，可一键通过外部搜索引擎检索历史讨论';

    left.append(badge, hint);

    const actions = document.createElement('div');
    actions.className = 'actions';

    const googleBtn = document.createElement('a');
    googleBtn.className = 'btn btn-primary';
    googleBtn.href = googleUrl;
    googleBtn.target = '_blank';
    googleBtn.rel = 'noopener noreferrer';
    googleBtn.textContent = '用 Google 搜索旧贴';

    const kagiBtn = document.createElement('a');
    kagiBtn.className = 'btn';
    kagiBtn.href = kagiUrl;
    kagiBtn.target = '_blank';
    kagiBtn.rel = 'noopener noreferrer';
    kagiBtn.textContent = '用 Kagi 搜索旧贴';

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'close';
    closeBtn.setAttribute('aria-label', '关闭快捷栏');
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

    mountOrUpdateBar(cutoffDate, readSearchQuery());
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
