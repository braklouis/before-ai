/**
 * Site definitions, date formatting, DNR rule builders, and URL rewrite helpers for Before AI.
 */

export const DEFAULT_CUTOFF_DATE = '2022-11-29';

export const SITE_GROUPS = [
  { id: 'search', label: '搜索引擎' },
  { id: 'academic', label: '学术论文' },
  { id: 'community', label: '百科与内容社区' },
];

export const SITES = [
  // 搜索引擎 (12)
  { id: 'google', name: 'Google', group: 'search', mode: 'dnr' },
  { id: 'kagi', name: 'Kagi', group: 'search', mode: 'dnr' },
  { id: 'bing', name: 'Bing', group: 'search', mode: 'dnr' },
  { id: 'duckduckgo', name: 'DuckDuckGo', group: 'search', mode: 'dnr' },
  { id: 'brave', name: 'Brave Search', group: 'search', mode: 'dnr' },
  { id: 'baidu', name: '百度', group: 'search', mode: 'dnr' },
  { id: 'ecosia', name: 'Ecosia', group: 'search', mode: 'query' },
  { id: 'yandex', name: 'Yandex', group: 'search', mode: 'query' },
  { id: 'yahoo', name: 'Yahoo', group: 'search', mode: 'fallback' },
  { id: 'sogou', name: '搜狗', group: 'search', mode: 'fallback' },
  { id: 'so360', name: '360搜索', group: 'search', mode: 'fallback' },
  { id: 'qwant', name: 'Qwant', group: 'search', mode: 'fallback' },

  // 学术论文 (9)
  { id: 'google_scholar', name: 'Google Scholar', group: 'academic', mode: 'dnr' },
  { id: 'semantic_scholar', name: 'Semantic Scholar', group: 'academic', mode: 'dnr' },
  { id: 'arxiv', name: 'arXiv', group: 'academic', mode: 'dnr' },
  { id: 'pubmed', name: 'PubMed', group: 'academic', mode: 'dnr' },
  { id: 'ieee', name: 'IEEE Xplore', group: 'academic', mode: 'dnr' },
  { id: 'acm', name: 'ACM DL', group: 'academic', mode: 'dnr' },
  { id: 'springer', name: 'Springer Link', group: 'academic', mode: 'dnr' },
  { id: 'jstor', name: 'JSTOR', group: 'academic', mode: 'dnr' },
  { id: 'openalex', name: 'OpenAlex', group: 'academic', mode: 'dnr' },

  // 百科与内容社区 (6)
  { id: 'wikipedia', name: 'Wikipedia', group: 'community', mode: 'wikipedia' },
  { id: 'hn_algolia', name: 'Hacker News', group: 'community', mode: 'dnr' },
  { id: 'youtube', name: 'YouTube', group: 'community', mode: 'query' },
  { id: 'github', name: 'GitHub', group: 'community', mode: 'query' },
  { id: 'stackoverflow', name: 'StackOverflow', group: 'community', mode: 'query' },
  { id: 'reddit', name: 'Reddit', group: 'community', mode: 'reddit' },
];

export const ALL_SITE_IDS = SITES.map((site) => site.id);

const MS_PER_DAY = 86400000;

const WIKI_EXCLUDED_NAMESPACES = new Set([
  'special',
  'file',
  'category',
  'help',
  'talk',
  'user',
  'wikipedia',
  'template',
  'portal',
  'module',
  'draft',
  'mediawiki',
  'media',
  'timedtext',
  'book',
  '特殊',
  '文件',
  '档案',
  '檔案',
  '分类',
  '分類',
  '帮助',
  '幫助',
  '讨论',
  '討論',
  '维基百科',
  '維基百科',
  '用户',
  '用戶',
  '模板',
  '模块',
  '模塊',
  '主题',
  '主題',
  '草稿',
]);

function parseStrictIsoDate(dateStr) {
  if (typeof dateStr !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1990 || year > 2099 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return {
    year,
    month,
    day,
    yyyy: match[1],
    mm: match[2],
    dd: match[3],
  };
}

function hostMatchesWhitelist(hostname, whitelist) {
  if (!hostname || !Array.isArray(whitelist) || whitelist.length === 0) {
    return false;
  }
  const host = hostname.toLowerCase();
  for (const entry of whitelist) {
    if (typeof entry !== 'string' || !entry) continue;
    const d = entry.toLowerCase();
    if (host === d || host.endsWith('.' + d)) {
      return true;
    }
  }
  return false;
}

/**
 * Format a YYYY-MM-DD cutoff date into all engine-specific representations using Date.UTC.
 */
export function formatDateParts(dateStr) {
  const parsed = parseStrictIsoDate(dateStr) || parseStrictIsoDate(DEFAULT_CUTOFF_DATE);
  const { year, month, day, yyyy, mm, dd } = parsed;
  const iso = `${yyyy}-${mm}-${dd}`;
  const usDate = `${mm}/${dd}/${yyyy}`;
  const slashDate = `${yyyy}/${mm}/${dd}`;
  const waybackTimestamp = `${yyyy}${mm}${dd}235959`;
  const wikiRvstart = `${iso}T23:59:59Z`;
  const epochDays = Math.floor(Date.UTC(year, month - 1, day) / MS_PER_DAY);
  const endUnixTs = Math.floor(Date.UTC(year, month - 1, day, 23, 59, 59) / 1000);

  return {
    year,
    month,
    day,
    yyyy,
    mm,
    dd,
    iso,
    usDate,
    slashDate,
    waybackTimestamp,
    wikiRvstart,
    epochDays,
    endUnixTs,
  };
}

/**
 * Compute After AI start date (cutoffDate + 1 day), starting year, and upper bound.
 */
export function getAfterDateRange(dateStr) {
  const parsed = parseStrictIsoDate(dateStr) || parseStrictIsoDate(DEFAULT_CUTOFF_DATE);
  const startMs = Date.UTC(parsed.year, parsed.month - 1, parsed.day) + MS_PER_DAY;
  const startDt = new Date(startMs);
  const sYear = startDt.getUTCFullYear();
  const sMonth = startDt.getUTCMonth() + 1;
  const sDay = startDt.getUTCDate();
  const sYyyy = String(sYear);
  const sMm = String(sMonth).padStart(2, '0');
  const sDd = String(sDay).padStart(2, '0');
  const sIso = `${sYyyy}-${sMm}-${sDd}`;

  const afterYear = (sMonth === 11 && sDay >= 30) || sMonth === 12 ? String(sYear + 1) : sYyyy;

  const upperYear = Math.max(2035, sYear + 10);
  const upperYyyy = String(upperYear);

  return {
    start: {
      year: sYear,
      month: sMonth,
      day: sDay,
      yyyy: sYyyy,
      mm: sMm,
      dd: sDd,
      iso: sIso,
      usDate: `${sMm}/${sDd}/${sYyyy}`,
      slashDate: `${sYyyy}/${sMm}/${sDd}`,
      epochDays: Math.floor(startMs / MS_PER_DAY),
      startUnixTs: Math.floor(startMs / 1000),
    },
    afterYear,
    upper: {
      year: upperYear,
      yyyy: upperYyyy,
      iso: `${upperYyyy}-12-31`,
      slashDate: `${upperYyyy}/12/31`,
      epochDays: Math.floor(Date.UTC(upperYear, 11, 31) / MS_PER_DAY),
      endUnixTs: Math.floor(Date.UTC(upperYear, 11, 31, 23, 59, 59) / 1000),
    },
  };
}

const DNR_SITE_SPECS = [
  {
    id: 'google',
    matchRegex: '^https?://(www\\.)?google\\.[a-z]{2,3}(\\.[a-z]{2})?/search\\?([^#]*&)?q=',
    allowRegex: '^https?://(www\\.)?google\\.[a-z]{2,3}(\\.[a-z]{2})?/search\\?([^#]*&)?tbs=',
    getParams: (d, mode, after) => [
      {
        key: 'tbs',
        value: mode === 'after' ? 'cdr:1,cd_min:' + after.start.usDate : 'cdr:1,cd_max:' + d.usDate,
      },
    ],
  },
  {
    id: 'kagi',
    matchRegex: '^https?://kagi\\.com/search\\?([^#]*&)?q=',
    allowRegex: '^https?://kagi\\.com/search\\?([^#]*&)?(to_date|from_date|dr)=',
    getParams: (d, mode, after) =>
      mode === 'after'
        ? [{ key: 'from_date', value: after.start.iso }]
        : [{ key: 'to_date', value: d.iso }],
  },
  {
    id: 'bing',
    matchRegex: '^https?://(www|cn|m)\\.bing\\.com/search\\?([^#]*&)?q=',
    allowRegex: '^https?://(www|cn|m)\\.bing\\.com/search\\?([^#]*&)?filters=',
    getParams: (d, mode, after) => [
      {
        key: 'filters',
        value:
          mode === 'after'
            ? 'ex1:%22ez5_' + after.start.epochDays + '_' + after.upper.epochDays + '%22'
            : 'ex1:%22ez5_1_' + d.epochDays + '%22',
      },
    ],
  },
  {
    id: 'duckduckgo',
    matchRegex: '^https?://(www\\.)?duckduckgo\\.com/\\?([^#]*&)?q=',
    allowRegex: '^https?://(www\\.)?duckduckgo\\.com/\\?([^#]*&)?df=',
    getParams: (d, mode, after) => [
      {
        key: 'df',
        value: mode === 'after' ? after.start.iso + '..' + after.upper.iso : '1990-01-01..' + d.iso,
      },
    ],
  },
  {
    id: 'brave',
    matchRegex: '^https?://search\\.brave\\.com/search\\?([^#]*&)?q=',
    allowRegex: '^https?://search\\.brave\\.com/search\\?([^#]*&)?tf=',
    getParams: (d, mode, after) => [
      {
        key: 'tf',
        value: mode === 'after' ? after.start.iso + 'to' + after.upper.iso : '1990-01-01to' + d.iso,
      },
    ],
  },
  {
    id: 'baidu',
    matchRegex: '^https?://(www|m)\\.baidu\\.com/s\\?',
    allowRegex: '^https?://(www|m)\\.baidu\\.com/s\\?([^#]*&)?gpc=',
    getParams: (d, mode, after) => [
      {
        key: 'gpc',
        value:
          mode === 'after'
            ? 'stf%3D' + after.start.startUnixTs + '%2C' + after.upper.endUnixTs + '%7Cstftype%3D2'
            : 'stf%3D946656000%2C' + d.endUnixTs + '%7Cstftype%3D2',
      },
    ],
  },
  {
    id: 'google_scholar',
    matchRegex: '^https?://scholar\\.google\\.[a-z]{2,3}(\\.[a-z]{2})?/scholar\\?',
    allowRegex: '^https?://scholar\\.google\\.[a-z]{2,3}(\\.[a-z]{2})?/scholar\\?([^#]*&)?(as_yhi|as_ylo)=',
    getParams: (d, mode, after) =>
      mode === 'after'
        ? [{ key: 'as_ylo', value: after.afterYear }]
        : [{ key: 'as_yhi', value: d.yyyy }],
  },
  {
    id: 'semantic_scholar',
    matchRegex: '^https?://www\\.semanticscholar\\.org/search\\?',
    allowRegex: '^https?://www\\.semanticscholar\\.org/search\\?([^#]*&)?year(\\[|%5b)[01](\\]|%5d)=',
    getParams: (d, mode, after) =>
      mode === 'after'
        ? [
            { key: 'year%5B0%5D', value: after.afterYear },
            { key: 'year%5B1%5D', value: '' },
          ]
        : [
            { key: 'year%5B0%5D', value: '' },
            { key: 'year%5B1%5D', value: d.yyyy },
          ],
  },
  {
    id: 'arxiv',
    matchRegex: '^https?://arxiv\\.org/search(/[^?#]*)?\\?',
    allowRegex:
      '^https?://arxiv\\.org/search(/[^?#]*)?\\?([^#]*&)?(date-to_date|date-from_date|date-filter_by)=',
    getParams: (d, mode, after) =>
      mode === 'after'
        ? [
            { key: 'date-filter_by', value: 'date_range' },
            { key: 'date-from_date', value: after.start.iso },
          ]
        : [
            { key: 'date-filter_by', value: 'date_range' },
            { key: 'date-to_date', value: d.iso },
          ],
  },
  {
    id: 'pubmed',
    matchRegex: '^https?://pubmed\\.ncbi\\.nlm\\.nih\\.gov/\\?([^#]*&)?term=',
    allowRegex: '^https?://pubmed\\.ncbi\\.nlm\\.nih\\.gov/\\?([^#]*&)?filter=',
    getParams: (d, mode, after) => [
      {
        key: 'filter',
        value:
          mode === 'after'
            ? 'dates.' + after.start.slashDate + '-' + after.upper.slashDate
            : 'dates.1000/1/1-' + d.slashDate,
      },
    ],
  },
  {
    id: 'ieee',
    matchRegex: '^https?://ieeexplore\\.ieee\\.org/search/searchresult\\.jsp\\?',
    allowRegex: '^https?://ieeexplore\\.ieee\\.org/search/searchresult\\.jsp\\?([^#]*&)?ranges=',
    getParams: (d, mode, after) => [
      {
        key: 'ranges',
        value:
          mode === 'after'
            ? after.afterYear + '_' + after.upper.yyyy + '_Year'
            : '1800_' + d.yyyy + '_Year',
      },
    ],
  },
  {
    id: 'acm',
    matchRegex: '^https?://dl\\.acm\\.org/action/doSearch\\?',
    allowRegex: '^https?://dl\\.acm\\.org/action/doSearch\\?([^#]*&)?(BeforeYear|AfterYear)=',
    getParams: (d, mode, after) =>
      mode === 'after'
        ? [{ key: 'AfterYear', value: after.afterYear }]
        : [{ key: 'BeforeYear', value: d.yyyy }],
  },
  {
    id: 'springer',
    matchRegex: '^https?://link\\.springer\\.com/search\\?',
    allowRegex: '^https?://link\\.springer\\.com/search\\?([^#]*&)?(dateTo|dateFrom)=',
    getParams: (d, mode, after) =>
      mode === 'after'
        ? [
            { key: 'dateFrom', value: after.afterYear },
            { key: 'dateTo', value: after.upper.yyyy },
          ]
        : [
            { key: 'dateFrom', value: '1800' },
            { key: 'dateTo', value: d.yyyy },
          ],
  },
  {
    id: 'jstor',
    matchRegex: '^https?://www\\.jstor\\.org/action/doBasicSearch\\?',
    allowRegex: '^https?://www\\.jstor\\.org/action/doBasicSearch\\?([^#]*&)?(ed|sd)=',
    getParams: (d, mode, after) =>
      mode === 'after'
        ? [{ key: 'sd', value: after.afterYear }]
        : [{ key: 'ed', value: d.yyyy }],
  },
  {
    id: 'openalex',
    matchRegex: '^https?://openalex\\.org/works([?#]|$)',
    allowRegex: '^https?://openalex\\.org/works\\?([^#]*&)?filter=',
    getParams: (d, mode, after) => [
      {
        key: 'filter',
        value:
          mode === 'after'
            ? 'from_publication_date:' + after.start.iso
            : 'to_publication_date:' + d.iso,
      },
    ],
  },
  {
    id: 'hn_algolia',
    matchRegex: '^https?://hn\\.algolia\\.com/(\\?|$)',
    allowRegex: '^https?://hn\\.algolia\\.com/\\?([^#]*&)?(dateEnd|dateStart|dateRange)=',
    getParams: (d, mode, after) =>
      mode === 'after'
        ? [
            { key: 'dateRange', value: 'custom' },
            { key: 'dateStart', value: String(after.start.startUnixTs) },
          ]
        : [
            { key: 'dateRange', value: 'custom' },
            { key: 'dateEnd', value: String(d.endUnixTs) },
          ],
  },
];

/**
 * Build declarativeNetRequest rules for all enabled DNR sites.
 */
export function buildDynamicRules(config) {
  if (!config || !config.enabled) {
    return [];
  }

  const mode = config.mode === 'after' ? 'after' : 'before';
  const d = formatDateParts(config.cutoffDate);
  const after = getAfterDateRange(config.cutoffDate);
  const sites = config.sites || {};
  const whitelist = Array.isArray(config.whitelist)
    ? config.whitelist.filter((item) => typeof item === 'string' && item.length > 0)
    : [];

  const rules = [];

  DNR_SITE_SPECS.forEach((spec, idx) => {
    if (sites[spec.id] === false || !(spec.id in sites)) {
      return;
    }

    const redirectId = (idx + 1) * 10 + 1;
    const allowId = (idx + 1) * 10 + 2;

    const redirectCondition = {
      regexFilter: spec.matchRegex,
      isUrlFilterCaseSensitive: false,
      resourceTypes: ['main_frame'],
    };

    if (whitelist.length > 0) {
      redirectCondition.excludedRequestDomains = [...whitelist];
    }

    rules.push({
      id: redirectId,
      priority: 1,
      action: {
        type: 'redirect',
        redirect: {
          transform: {
            queryTransform: {
              addOrReplaceParams: spec.getParams(d, mode, after),
            },
          },
        },
      },
      condition: redirectCondition,
    });

    rules.push({
      id: allowId,
      priority: 2,
      action: {
        type: 'allow',
      },
      condition: {
        regexFilter: spec.allowRegex,
        isUrlFilterCaseSensitive: false,
        resourceTypes: ['main_frame'],
      },
    });
  });

  return rules;
}

/**
 * Rewrite search query URLs for Ecosia, Yandex, YouTube, GitHub, and StackOverflow by appending a cutoff operator.
 */
export function rewriteQuerySiteUrl(urlString, config) {
  if (!config || !config.enabled) {
    return null;
  }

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
  if (hostMatchesWhitelist(hostname, config.whitelist)) {
    return null;
  }

  const mode = config.mode === 'after' ? 'after' : 'before';
  const sites = config.sites || {};
  const d = formatDateParts(config.cutoffDate);
  const afterRange = mode === 'after' ? getAfterDateRange(config.cutoffDate) : null;
  const afterStart = afterRange ? afterRange.start : null;

  if (
    (hostname === 'www.ecosia.org' || hostname === 'ecosia.org') &&
    (url.pathname === '/search' || url.pathname === '/search/')
  ) {
    if (!sites.ecosia) return null;
    const raw = url.searchParams.get('q');
    if (!raw || !raw.trim()) return null;
    if (/(^|\s)(before|after):/i.test(raw)) return null;
    const operator = mode === 'after' ? `after:${afterStart.iso}` : `before:${d.iso}`;
    url.searchParams.set('q', `${raw.trim()} ${operator}`);
    return url.toString();
  }

  if (
    /^(?:www\.|m\.)?(?:yandex\.(?:com|ru|by|kz|ua|com\.tr)|ya\.ru)$/.test(hostname) &&
    /^\/search(?:\/touch)?\/?$/.test(url.pathname)
  ) {
    if (!sites.yandex) return null;
    const raw = url.searchParams.get('text');
    if (!raw || !raw.trim()) return null;
    if (/(^|\s)date:/i.test(raw)) return null;
    const operator =
      mode === 'after'
        ? `date:${afterRange.start.yyyy}${afterRange.start.mm}${afterRange.start.dd}..${afterRange.upper.yyyy}1231`
        : `date:19900101..${d.yyyy}${d.mm}${d.dd}`;
    url.searchParams.set('text', `${raw.trim()} ${operator}`);
    return url.toString();
  }

  if (
    (hostname === 'www.youtube.com' || hostname === 'm.youtube.com') &&
    url.pathname === '/results'
  ) {
    if (!sites.youtube) return null;
    const raw = url.searchParams.get('search_query');
    if (!raw || !raw.trim()) return null;
    if (/(^|\s)(before|after):/i.test(raw)) return null;
    const operator = mode === 'after' ? `after:${afterStart.iso}` : `before:${d.iso}`;
    url.searchParams.set('search_query', `${raw.trim()} ${operator}`);
    return url.toString();
  }

  if (hostname === 'github.com' && url.pathname === '/search') {
    if (!sites.github) return null;
    const raw = url.searchParams.get('q');
    if (!raw || !raw.trim()) return null;
    if (/(^|\s)(created|pushed):/i.test(raw)) return null;
    const operator = mode === 'after' ? `created:>=${afterStart.iso}` : `created:<=${d.iso}`;
    url.searchParams.set('q', `${raw.trim()} ${operator}`);
    return url.toString();
  }

  if (
    (hostname === 'stackoverflow.com' || hostname === 'www.stackoverflow.com') &&
    url.pathname === '/search'
  ) {
    if (!sites.stackoverflow) return null;
    const raw = url.searchParams.get('q');
    if (!raw || !raw.trim()) return null;
    if (/(^|\s)created:/i.test(raw)) return null;
    const operator = mode === 'after' ? `created:${afterStart.iso}..` : `created:..${d.iso}`;
    url.searchParams.set('q', `${raw.trim()} ${operator}`);
    return url.toString();
  }

  return null;
}

function isExcludedWikiTitle(title) {
  const colonIdx = title.indexOf(':');
  if (colonIdx <= 0) return false;
  const nsRaw = title.slice(0, colonIdx).trim().replace(/ /g, '_');
  const nsLower = nsRaw.toLowerCase();
  if (WIKI_EXCLUDED_NAMESPACES.has(nsLower) || WIKI_EXCLUDED_NAMESPACES.has(nsRaw)) {
    return true;
  }
  if (/_talk$/i.test(nsLower) || /_讨论$/.test(nsRaw) || /_討論$/.test(nsRaw)) {
    return true;
  }
  return false;
}

/**
 * Parse a Wikipedia article URL for time-travel revision lookup, or return null if excluded.
 */
export function parseWikipediaArticleUrl(urlString) {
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
  const hostMatch = /^([a-z0-9-]+)(?:\.m)?\.wikipedia\.org$/i.exec(hostname);
  if (!hostMatch) {
    return null;
  }

  const lang = hostMatch[1].toLowerCase();
  if (lang === 'www' || lang === 'm') {
    return null;
  }

  if (url.searchParams.has('oldid') || url.searchParams.has('diff')) {
    return null;
  }

  const action = url.searchParams.get('action');
  if (action && action.toLowerCase() !== 'view') {
    return null;
  }

  let rawTitle = '';
  if (url.pathname.startsWith('/wiki/')) {
    rawTitle = url.pathname.slice('/wiki/'.length);
  } else if (url.pathname === '/w/index.php') {
    const paramTitle = url.searchParams.get('title');
    if (!paramTitle) return null;
    rawTitle = encodeURIComponent(paramTitle.replace(/ /g, '_'));
  } else {
    return null;
  }

  if (!rawTitle) {
    return null;
  }

  let decoded;
  try {
    decoded = decodeURIComponent(rawTitle);
  } catch {
    return null;
  }

  const title = decoded.replace(/_/g, ' ').trim();
  if (!title || isExcludedWikiTitle(title)) {
    return null;
  }

  return {
    lang,
    hostname: url.hostname,
    title,
    encodedTitle: rawTitle,
    hash: url.hash || '',
  };
}

/**
 * Build the MediaWiki API URL to fetch the latest revision on or before cutoffDate.
 */
export function buildWikipediaApiUrl(lang, title, cutoffDate) {
  const { iso } = formatDateParts(cutoffDate);
  return `https://${lang}.wikipedia.org/w/api.php?action=query&prop=revisions&titles=${encodeURIComponent(title)}&rvlimit=1&rvstart=${iso}T23:59:59Z&rvdir=older&redirects=1&format=json&origin=*`;
}

/**
 * Build the historical Wikipedia revision URL for a given revid.
 */
export function buildWikipediaRevisionUrl(hostname, title, revid, hash) {
  const safeTitle = encodeURIComponent(String(title).replace(/ /g, '_'));
  return `https://${hostname}/w/index.php?title=${safeTitle}&oldid=${revid}${hash || ''}`;
}

/**
 * Remove oldid and diff query parameters from a Wikipedia URL.
 */
export function stripWikipediaOldid(urlString) {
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
  if (!hostname.endsWith('.wikipedia.org')) {
    return null;
  }

  url.searchParams.delete('oldid');
  url.searchParams.delete('diff');
  return url.toString();
}

/**
 * Build a Wayback Machine snapshot URL for an http/https target URL.
 */
export function buildWaybackUrl(urlString, cutoffDate) {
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
  if (hostname === 'web.archive.org' || hostname.endsWith('.web.archive.org')) {
    return null;
  }

  const { waybackTimestamp } = formatDateParts(cutoffDate);
  return `https://web.archive.org/web/${waybackTimestamp}/${url.toString()}`;
}

/**
 * Build Google and Kagi site:reddit.com fallback search URLs constrained by cutoffDate and mode.
 */
export function buildRedditFallbackUrls(query, cutoffDate, mode = 'before') {
  const isAfter = mode === 'after';
  const d = formatDateParts(cutoffDate);
  const afterStart = isAfter ? getAfterDateRange(cutoffDate).start : null;
  const trimmed = typeof query === 'string' ? query.trim() : '';
  const scopedQuery = trimmed ? `site:reddit.com ${trimmed}` : 'site:reddit.com';

  const googleUrl = new URL('https://www.google.com/search');
  googleUrl.searchParams.set('q', scopedQuery);
  googleUrl.searchParams.set(
    'tbs',
    isAfter ? `cdr:1,cd_min:${afterStart.usDate}` : `cdr:1,cd_max:${d.usDate}`
  );

  const kagiUrl = new URL('https://kagi.com/search');
  kagiUrl.searchParams.set('q', scopedQuery);
  if (isAfter) {
    kagiUrl.searchParams.set('from_date', afterStart.iso);
  } else {
    kagiUrl.searchParams.set('to_date', d.iso);
  }

  return {
    googleUrl: googleUrl.toString(),
    kagiUrl: kagiUrl.toString(),
  };
}

/**
 * Check whether a URL is a Reddit search page (www.reddit.com or old.reddit.com).
 */
export function isRedditSearchUrl(urlString) {
  let url;
  try {
    url = new URL(urlString);
  } catch {
    return false;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return false;
  }

  const hostname = url.hostname.toLowerCase();
  return (
    (hostname === 'www.reddit.com' || hostname === 'old.reddit.com') &&
    url.pathname.startsWith('/search')
  );
}

/**
 * Detect search engines without native URL/query date filters (Yahoo, Sogou, 360 Search, Qwant).
 * Returns { id, query } when on a search results URL with a non-empty query, otherwise null.
 */
export function detectFallbackSearchEngine(urlString) {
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
