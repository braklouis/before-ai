(function () {
  'use strict';

  const BAR_ID = 'before-ai-search-fallback-bar';
  const DEFAULT_CUTOFF_DATE = '2022-11-29';
  const STORAGE_KEYS = ['enabled', 'mode', 'language', 'cutoffDate', 'sites', 'whitelist'];
  const MS_PER_DAY = 86400000;

  const ENGINE_NAMES = {
    yahoo: { en: 'Yahoo', zh: 'Yahoo' },
    sogou: { en: 'Sogou', zh: '搜狗' },
    so360: { en: '360 Search', zh: '360搜索' },
    qwant: { en: 'Qwant', zh: 'Qwant' },
  };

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

  let dismissedUrl = null;
  let renderSeq = 0;

  /**
   * Detect whether a URL belongs to Yahoo, Sogou, 360 Search, or Qwant with an active query.
   * @param {string} urlString
   * @returns {{ id: 'yahoo' | 'sogou' | 'so360' | 'qwant', query: string } | null}
   */
  function detectFallbackSearchEngine(urlString) {
    let url;
    try {
      url = new URL(urlString);
    } catch {
      return null;
    }

    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return null;
    }

    const hostname = url.hostname.toLowerCase();
    const pathname = url.pathname;
    const sp = url.searchParams;

    if (
      (hostname === 'search.yahoo.com' ||
        hostname.endsWith('.search.yahoo.com') ||
        hostname === 'search.yahoo.co.jp') &&
      /^\/search(?:[;/]|$)/.test(pathname)
    ) {
      const q = (sp.get('p') || '').trim();
      return q ? { id: 'yahoo', query: q } : null;
    }

    if (
      (hostname === 'www.sogou.com' || hostname === 'm.sogou.com' || hostname === 'wap.sogou.com') &&
      (/^\/web(?:\/|$)/.test(pathname) || /^\/sogou(?:\/|$)/.test(pathname))
    ) {
      const q = (sp.get('query') || sp.get('keyword') || '').trim();
      return q ? { id: 'sogou', query: q } : null;
    }

    if (
      (hostname === 'www.so.com' || hostname === 'm.so.com') &&
      /^\/s(?:\/|$)/.test(pathname)
    ) {
      const q = (sp.get('q') || '').trim();
      return q ? { id: 'so360', query: q } : null;
    }

    if (
      (hostname === 'www.qwant.com' || hostname === 'qwant.com') &&
      (pathname === '/' || /^\/web(?:\/|$)/.test(pathname))
    ) {
      const q = (sp.get('q') || '').trim();
      return q ? { id: 'qwant', query: q } : null;
    }

    return null;
  }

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

  function resolveCutoffDate(raw) {
    if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) {
      const [y, m, d] = raw.trim().split('-').map(Number);
      if (y >= 1990 && y <= 2099 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
        const dt = new Date(Date.UTC(y, m - 1, d));
        if (dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d) {
          return raw.trim();
        }
      }
    }
    return DEFAULT_CUTOFF_DATE;
  }

  function getNextIsoDate(isoDate) {
    const [y, m, d] = isoDate.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d) + MS_PER_DAY);
    const yyyy = String(dt.getUTCFullYear());
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  function getAfterUpperYear(isoDate) {
    const startYear = Number(isoDate.slice(0, 4));
    return Math.max(2035, startYear + 10);
  }

  /**
   * Build 1-tap date-locked fallback search URLs across Google, DuckDuckGo, Bing, and Baidu.
   * @param {'yahoo' | 'sogou' | 'so360' | 'qwant'} engineId
   * @param {string} query
   * @param {string} cutoffDate
   * @param {'before' | 'after'} mode
   * @param {'en' | 'zh'} lang
   */
  function buildSearchFallbackTargets(engineId, query, cutoffDate, mode = 'before', lang = 'en') {
    const validCutoff = resolveCutoffDate(cutoffDate);
    const isAfter = mode === 'after';
    const isZh = lang === 'zh';
    const targetIso = isAfter ? getNextIsoDate(validCutoff) : validCutoff;
    const [yyyy, mm, dd] = targetIso.split('-');
    const year = Number(yyyy);
    const month = Number(mm);
    const day = Number(dd);

    const upperYear = getAfterUpperYear(targetIso);
    const upperIso = `${upperYear}-12-31`;

    const epochDays = Math.floor(Date.UTC(year, month - 1, day) / MS_PER_DAY);
    const upperEpochDays = Math.floor(Date.UTC(upperYear, 11, 31) / MS_PER_DAY);
    const endUnixTs = Math.floor(Date.UTC(year, month - 1, day, 23, 59, 59) / 1000);
    const startUnixTs = Math.floor(Date.UTC(year, month - 1, day, 0, 0, 0) / 1000);
    const upperEndUnixTs = Math.floor(Date.UTC(upperYear, 11, 31, 23, 59, 59) / 1000);

    const trimmedQuery = typeof query === 'string' ? query.trim() : '';

    const google = new URL('https://www.google.com/search');
    google.searchParams.set('q', trimmedQuery);
    google.searchParams.set(
      'tbs',
      isAfter ? `cdr:1,cd_min:${mm}/${dd}/${yyyy}` : `cdr:1,cd_max:${mm}/${dd}/${yyyy}`
    );

    const duckduckgo = new URL('https://duckduckgo.com/');
    duckduckgo.searchParams.set('q', trimmedQuery);
    duckduckgo.searchParams.set('df', isAfter ? `${targetIso}..${upperIso}` : `1990-01-01..${targetIso}`);

    const bing = new URL('https://www.bing.com/search');
    bing.searchParams.set('q', trimmedQuery);
    bing.searchParams.set(
      'filters',
      isAfter ? `ex1:"ez5_${epochDays}_${upperEpochDays}"` : `ex1:"ez5_1_${epochDays}"`
    );

    const baidu = new URL('https://www.baidu.com/s');
    baidu.searchParams.set('wd', trimmedQuery);
    baidu.searchParams.set(
      'gpc',
      isAfter ? `stf=${startUnixTs},${upperEndUnixTs}|stftype=2` : `stf=946656000,${endUnixTs}|stftype=2`
    );

    const urlByTarget = {
      google: { id: 'google', label: 'Google', url: google.toString() },
      duckduckgo: { id: 'duckduckgo', label: 'DuckDuckGo', url: duckduckgo.toString() },
      bing: { id: 'bing', label: 'Bing', url: bing.toString() },
      baidu: { id: 'baidu', label: isZh ? '百度' : 'Baidu', url: baidu.toString() },
    };

    const order =
      engineId === 'sogou' || engineId === 'so360'
        ? ['baidu', 'google', 'bing']
        : ['google', 'duckduckgo', 'bing'];

    const targets = order.map((id, idx) => ({
      ...urlByTarget[id],
      primary: idx === 0,
    }));

    const engineMeta = ENGINE_NAMES[engineId] || { en: engineId, zh: engineId };
    const engineName = isZh ? engineMeta.zh : engineMeta.en;

    return {
      displayDate: targetIso,
      engineName,
      targets,
    };
  }

  if (typeof globalThis !== 'undefined' && globalThis.__BEFORE_AI_SEARCH_FALLBACK_TEST__) {
    globalThis.__BEFORE_AI_SEARCH_FALLBACK_API__ = {
      detectFallbackSearchEngine,
      buildSearchFallbackTargets,
    };
    return;
  }

  if (typeof window !== 'undefined' && typeof window.__beforeAiSearchFallbackRender === 'function') {
    window.__beforeAiSearchFallbackRender();
    return;
  }

  function removeBar() {
    const existing = document.getElementById(BAR_ID);
    if (existing) {
      existing.remove();
    }
  }

  function mountOrUpdateBar(engineId, query, cutoffDate, mode, lang) {
    const targetParent = document.body || document.documentElement;
    if (!targetParent) return;

    const isAfter = mode === 'after';
    const isZh = lang === 'zh';
    const { displayDate, engineName, targets } = buildSearchFallbackTargets(
      engineId,
      query,
      cutoffDate,
      mode,
      lang
    );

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
        gap: 8px 12px;
        padding: 8px 14px;
        background: ${palette.bg};
        color: ${palette.ink};
        border-bottom: 1px solid ${palette.border};
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif;
        font-size: 13px;
        line-height: 1.4;
      }
      .left {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px 8px;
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
        box-sizing: border-box;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-height: 30px;
        padding: 5px 10px;
        border-radius: 6px;
        border: 1px solid ${palette.btnBorder};
        background: #FFFFFF;
        color: ${palette.ink};
        text-decoration: none;
        font-size: 12px;
        font-weight: 500;
        cursor: pointer;
        transition: background-color 0.15s ease, border-color 0.15s ease;
        -webkit-tap-highlight-color: transparent;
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
        font-size: 18px;
        line-height: 1;
        min-width: 28px;
        min-height: 28px;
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
    bar.setAttribute(
      'aria-label',
      isAfter ? 'After AI Search Quick-Switch Bar' : 'Before AI Search Quick-Switch Bar'
    );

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
        ? `${engineName} 不支持自定义起始日期，一键检索 AI 时代之后：`
        : `${engineName} lacks custom date filters — re-search from ${displayDate}:`
      : isZh
        ? `${engineName} 不支持自定义截止日期，一键切到支持时间锁的引擎：`
        : `${engineName} lacks custom date filters — re-search before ${displayDate}:`;

    left.append(badge, hint);

    const actions = document.createElement('div');
    actions.className = 'actions';

    for (const target of targets) {
      const btn = document.createElement('a');
      btn.className = target.primary ? 'btn btn-primary' : 'btn';
      btn.href = target.url;
      btn.textContent = target.label;
      actions.append(btn);
    }

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'close';
    closeBtn.setAttribute('aria-label', isZh ? '关闭快捷栏' : 'Dismiss bar');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => {
      dismissedUrl = location.href;
      removeBar();
    });

    actions.append(closeBtn);
    bar.append(left, actions);
    shadow.append(style, bar);
  }

  async function renderBar() {
    const seq = ++renderSeq;
    const detected = detectFallbackSearchEngine(location.href);

    if (!detected || dismissedUrl === location.href) {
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
    const siteEnabled = data.sites?.[detected.id] !== false;
    const cutoffDate = resolveCutoffDate(data.cutoffDate);
    const whitelist = Array.isArray(data.whitelist) ? data.whitelist : [];

    if (!enabled || !siteEnabled || isHostWhitelistedLocal(location.hostname, whitelist)) {
      removeBar();
      return;
    }

    const currentDetected = detectFallbackSearchEngine(location.href);
    if (!currentDetected || dismissedUrl === location.href) {
      removeBar();
      return;
    }

    mountOrUpdateBar(currentDetected.id, currentDetected.query, cutoffDate, mode, lang);
  }

  window.__beforeAiSearchFallbackRender = function () {
    renderBar();
  };

  if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((_changes, areaName) => {
      if (areaName !== 'local') return;
      renderBar();
    });
  }

  window.addEventListener('popstate', () => {
    renderBar();
  });

  renderBar();
})();
