import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const sitesMod = await import(new URL('../sites.js', import.meta.url).href);
const storageMod = await import(new URL('../storage.js', import.meta.url).href);
const i18nMod = await import(new URL('../i18n.js', import.meta.url).href);

const {
  DEFAULT_CUTOFF_DATE,
  SITE_GROUPS,
  SITES,
  ALL_SITE_IDS,
  formatDateParts,
  getAfterDateRange,
  buildDynamicRules,
  rewriteQuerySiteUrl,
  parseWikipediaArticleUrl,
  buildWikipediaApiUrl,
  buildWikipediaRevisionUrl,
  stripWikipediaOldid,
  buildWaybackUrl,
  buildRedditFallbackUrls,
  isRedditSearchUrl,
} = sitesMod;

const {
  CONFIG_VERSION,
  STORAGE_KEYS,
  DEFAULT_CONFIG,
  isValidCutoffDate,
  normalizeDomain,
  isHostWhitelisted,
  findMatchingWhitelistEntry,
  normalizeConfig,
  validateImportedConfig,
  exportConfigPayload,
} = storageMod;

const { MESSAGES, resolveLanguage, t, getGroupLabel, getSiteName } = i18nMod;

function readJson(relPath) {
  const fullPath = path.join(ROOT_DIR, relPath);
  return JSON.parse(fs.readFileSync(fullPath, 'utf8'));
}

function simulateAddOrReplaceParams(urlString, params) {
  const hashIndex = urlString.indexOf('#');
  const base = hashIndex >= 0 ? urlString.slice(0, hashIndex) : urlString;
  const hash = hashIndex >= 0 ? urlString.slice(hashIndex) : '';
  const sep = base.includes('?') ? (base.endsWith('?') || base.endsWith('&') ? '' : '&') : '?';
  const query = params.map((p) => `${p.key}=${p.value}`).join('&');
  return `${base}${sep}${query}${hash}`;
}

function hostMatchesPattern(host, pattern) {
  const match = /^(?:\*|https?):\/\/([^/]+)\//.exec(pattern);
  if (!match) return false;
  const patternHost = match[1].toLowerCase();
  const target = host.toLowerCase();
  if (patternHost === '*') return true;
  if (patternHost.startsWith('*.')) {
    const base = patternHost.slice(2);
    return target === base || target.endsWith('.' + base);
  }
  return target === patternHost;
}

test('Test 1: manifest.json & icons integrity', () => {
  const manifest = readJson('manifest.json');
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.name, '__MSG_extName__');
  assert.equal(manifest.default_locale, 'en');
  assert.equal(typeof manifest.version, 'string');

  const requiredPermissions = [
    'declarativeNetRequest',
    'storage',
    'contextMenus',
    'webNavigation',
    'tabs',
    'scripting',
  ];
  for (const perm of requiredPermissions) {
    assert.ok(
      Array.isArray(manifest.permissions) && manifest.permissions.includes(perm),
      `Missing permission: ${perm}`
    );
  }

  const hostPerms = manifest.host_permissions || [];
  assert.ok(Array.isArray(hostPerms) && hostPerms.length > 0, 'host_permissions must be non-empty');
  assert.ok(hostPerms.includes('*://*.wikipedia.org/*'), 'host_permissions must include *://*.wikipedia.org/*');
  assert.equal(hostPerms.includes('<all_urls>'), false, 'host_permissions must not include <all_urls>');

  const expectedHosts = [
    'www.google.com',
    'google.co.uk',
    'google.co.jp',
    'kagi.com',
    'www.bing.com',
    'cn.bing.com',
    'm.bing.com',
    'duckduckgo.com',
    'www.duckduckgo.com',
    'search.brave.com',
    'www.baidu.com',
    'm.baidu.com',
    'www.ecosia.org',
    'ecosia.org',
    'yandex.com',
    'yandex.ru',
    'ya.ru',
    'search.yahoo.com',
    'uk.search.yahoo.com',
    'search.yahoo.co.jp',
    'www.sogou.com',
    'm.sogou.com',
    'www.so.com',
    'm.so.com',
    'www.qwant.com',
    'scholar.google.com',
    'www.semanticscholar.org',
    'arxiv.org',
    'pubmed.ncbi.nlm.nih.gov',
    'ieeexplore.ieee.org',
    'dl.acm.org',
    'link.springer.com',
    'www.jstor.org',
    'openalex.org',
    'hn.algolia.com',
    'en.wikipedia.org',
    'zh.wikipedia.org',
    'www.youtube.com',
    'github.com',
    'stackoverflow.com',
    'www.reddit.com',
    'old.reddit.com',
  ];
  for (const host of expectedHosts) {
    assert.ok(
      hostPerms.some((p) => hostMatchesPattern(host, p)),
      `host_permissions missing coverage for host: ${host}`
    );
  }

  assert.equal(manifest.background?.service_worker, 'background.js');
  assert.equal(manifest.background?.type, 'module');
  assert.equal(manifest.action?.default_popup, 'popup.html');
  assert.ok(manifest.commands?.['open-wayback'], 'Missing open-wayback command');
  assert.ok(
    Array.isArray(manifest.content_scripts) &&
      manifest.content_scripts.some((cs) => Array.isArray(cs.js) && cs.js.includes('content-reddit.js')),
    'Missing content-reddit.js in content_scripts'
  );
  assert.ok(
    manifest.content_scripts.some((cs) => Array.isArray(cs.js) && cs.js.includes('content-search-fallback.js')),
    'Missing content-search-fallback.js in content_scripts'
  );
  assert.ok(
    manifest.content_scripts.some(
      (cs) =>
        Array.isArray(cs.js) &&
        cs.js.includes('content_detector.js') &&
        Array.isArray(cs.matches) &&
        cs.matches.includes('http://*/*') &&
        cs.matches.includes('https://*/*') &&
        cs.run_at === 'document_idle'
    ),
    'Missing content_detector.js (http://*/*, https://*/*, document_idle) in content_scripts'
  );

  const sizes = [16, 32, 48, 128];
  const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  for (const size of sizes) {
    for (const prefix of ['icon', 'icon-off']) {
      const rel = `icons/${prefix}-${size}.png`;
      const abs = path.join(ROOT_DIR, rel);
      assert.ok(fs.existsSync(abs), `Missing icon file: ${rel}`);
      const buf = fs.readFileSync(abs);
      assert.ok(buf.length > 0, `Empty icon file: ${rel}`);
      assert.deepEqual(buf.subarray(0, 8), pngMagic, `Invalid PNG header: ${rel}`);
    }
    assert.equal(manifest.icons?.[String(size)], `icons/icon-${size}.png`);
    assert.equal(manifest.action?.default_icon?.[String(size)], `icons/icon-${size}.png`);
  }

  const svgPath = path.join(ROOT_DIR, 'icons/icon.svg');
  assert.ok(fs.existsSync(svgPath), 'Missing icons/icon.svg');
  const svgContent = fs.readFileSync(svgPath, 'utf8');
  assert.ok(svgContent.trim().length > 0 && svgContent.includes('<svg'), 'Invalid icons/icon.svg');
});

test('Test 2: formatDateParts for default and custom leap-year dates', () => {
  assert.equal(DEFAULT_CUTOFF_DATE, '2022-11-29');
  assert.equal(SITES.length, 27);
  assert.equal(ALL_SITE_IDS.length, 27);
  assert.equal(SITES.filter((s) => s.group === 'search').length, 12);
  assert.equal(SITE_GROUPS.length, 3);

  const dDefault = formatDateParts('2022-11-29');
  assert.equal(dDefault.yyyy, '2022');
  assert.equal(dDefault.mm, '11');
  assert.equal(dDefault.dd, '29');
  assert.equal(dDefault.iso, '2022-11-29');
  assert.equal(dDefault.epochDays, 19325);
  assert.equal(dDefault.endUnixTs, 1669766399);
  assert.equal(dDefault.usDate, '11/29/2022');
  assert.equal(dDefault.slashDate, '2022/11/29');
  assert.equal(dDefault.waybackTimestamp, '20221129235959');
  assert.equal(dDefault.wikiRvstart, '2022-11-29T23:59:59Z');

  const dNextDay = formatDateParts('2022-11-30');
  assert.equal(dNextDay.epochDays, 19326);
  assert.equal(dNextDay.endUnixTs, 1669852799);
  assert.equal(dNextDay.usDate, '11/30/2022');
  assert.equal(dNextDay.slashDate, '2022/11/30');
  assert.equal(dNextDay.waybackTimestamp, '20221130235959');
  assert.equal(dNextDay.wikiRvstart, '2022-11-30T23:59:59Z');

  const dLeap = formatDateParts('2020-02-29');
  assert.equal(dLeap.yyyy, '2020');
  assert.equal(dLeap.mm, '02');
  assert.equal(dLeap.dd, '29');
  assert.equal(dLeap.iso, '2020-02-29');
  assert.equal(dLeap.usDate, '02/29/2020');
  assert.equal(dLeap.slashDate, '2020/02/29');
  assert.equal(dLeap.waybackTimestamp, '20200229235959');
  assert.equal(dLeap.wikiRvstart, '2020-02-29T23:59:59Z');
  assert.equal(dLeap.epochDays, 18321);
  assert.equal(dLeap.endUnixTs, 1583020799);
});

test('Test 3: buildDynamicRules for all 16 DNR sites, RE2 safety, whitelist, and anti-loop', () => {
  const disabledRules = buildDynamicRules({ ...DEFAULT_CONFIG, enabled: false });
  assert.deepEqual(disabledRules, []);

  const rules = buildDynamicRules({ ...DEFAULT_CONFIG, enabled: true, whitelist: [] });
  assert.equal(rules.length, 32, 'Expected 16 redirect + 16 allow rules');

  const ids = rules.map((r) => r.id);
  assert.equal(new Set(ids).size, rules.length, 'Duplicate DNR rule IDs detected');

  const unsupportedRe2Patterns = ['(?!', '(?=', '(?<!', '(?<=', '\\1'];
  for (const rule of rules) {
    const rf = rule.condition?.regexFilter;
    assert.equal(typeof rf, 'string');
    assert.ok(rf.length > 0);
    for (const bad of unsupportedRe2Patterns) {
      assert.ok(!rf.includes(bad), `Rule ${rule.id} contains RE2-unsupported syntax ${bad}: ${rf}`);
    }
    assert.equal(
      'excludedRequestDomains' in (rule.condition || {}),
      false,
      `Rule ${rule.id} must not have excludedRequestDomains when whitelist is empty`
    );

    if (rule.action?.type === 'redirect') {
      const params = rule.action.redirect?.transform?.queryTransform?.addOrReplaceParams;
      assert.ok(Array.isArray(params) && params.length > 0, `Rule ${rule.id} missing addOrReplaceParams`);
      for (const p of params) {
        assert.equal(typeof p.key, 'string');
        assert.equal(typeof p.value, 'string');
        for (const ch of ['[', ']', '"']) {
          assert.ok(!p.key.includes(ch), `Rule ${rule.id} param key contains raw ${ch}: ${p.key}`);
          assert.ok(!p.value.includes(ch), `Rule ${rule.id} param value contains raw ${ch}: ${p.value}`);
        }
      }
    }
  }

  const whitelistedRules = buildDynamicRules({
    ...DEFAULT_CONFIG,
    enabled: true,
    whitelist: ['github.com', 'google.com'],
  });
  const redirectRulesWithWhitelist = whitelistedRules.filter((r) => r.action?.type === 'redirect');
  assert.equal(redirectRulesWithWhitelist.length, 16);
  for (const r of redirectRulesWithWhitelist) {
    assert.deepEqual(r.condition.excludedRequestDomains, ['github.com', 'google.com']);
  }

  const dnrTestCases = [
    {
      site: 'google',
      urls: [
        'https://www.google.com/search?q=%E4%BA%BA%E5%B7%A5%E6%99%BA%E8%83%BD',
        'https://google.co.jp/search?hl=en&q=transformer',
      ],
    },
    {
      site: 'kagi',
      urls: ['https://kagi.com/search?q=%E4%BA%BA%E5%B7%A5%E6%99%BA%E8%83%BD'],
    },
    {
      site: 'bing',
      urls: [
        'https://www.bing.com/search?q=%E4%BA%BA%E5%B7%A5%E6%99%BA%E8%83%BD',
        'https://cn.bing.com/search?q=ai',
        'https://m.bing.com/search?q=ai',
      ],
    },
    {
      site: 'duckduckgo',
      urls: ['https://duckduckgo.com/?q=%E4%BA%BA%E5%B7%A5%E6%99%BA%E8%83%BD&ia=web'],
    },
    {
      site: 'brave',
      urls: ['https://search.brave.com/search?q=%E4%BA%BA%E5%B7%A5%E6%99%BA%E8%83%BD'],
    },
    {
      site: 'baidu',
      urls: [
        'https://www.baidu.com/s?wd=%E4%BA%BA%E5%B7%A5%E6%99%BA%E8%83%BD',
        'https://m.baidu.com/s?word=%E4%BA%BA%E5%B7%A5%E6%99%BA%E8%83%BD',
      ],
    },
    {
      site: 'google_scholar',
      urls: [
        'https://scholar.google.com/scholar?q=%E4%BA%BA%E5%B7%A5%E6%99%BA%E8%83%BD',
        'https://scholar.google.co.uk/scholar?q=attention+is+all+you+need',
      ],
    },
    {
      site: 'semantic_scholar',
      urls: ['https://www.semanticscholar.org/search?q=%E4%BA%BA%E5%B7%A5%E6%99%BA%E8%83%BD'],
    },
    {
      site: 'arxiv',
      urls: [
        'https://arxiv.org/search/?query=%E4%BA%BA%E5%B7%A5%E6%99%BA%E8%83%BD&searchtype=all',
        'https://arxiv.org/search/cs?query=diffusion',
      ],
    },
    {
      site: 'pubmed',
      urls: ['https://pubmed.ncbi.nlm.nih.gov/?term=%E4%BA%BA%E5%B7%A5%E6%99%BA%E8%83%BD'],
    },
    {
      site: 'ieee',
      urls: ['https://ieeexplore.ieee.org/search/searchresult.jsp?newsearch=true&queryText=%E4%BA%BA%E5%B7%A5%E6%99%BA%E8%83%BD'],
    },
    {
      site: 'acm',
      urls: ['https://dl.acm.org/action/doSearch?AllField=%E4%BA%BA%E5%B7%A5%E6%99%BA%E8%83%BD'],
    },
    {
      site: 'springer',
      urls: ['https://link.springer.com/search?query=%E4%BA%BA%E5%B7%A5%E6%99%BA%E8%83%BD'],
    },
    {
      site: 'jstor',
      urls: ['https://www.jstor.org/action/doBasicSearch?Query=%E4%BA%BA%E5%B7%A5%E6%99%BA%E8%83%BD'],
    },
    {
      site: 'openalex',
      urls: [
        'https://openalex.org/works',
        'https://openalex.org/works?page=1&sort=cited_by_count:desc',
      ],
    },
    {
      site: 'hn_algolia',
      urls: [
        'https://hn.algolia.com/',
        'https://hn.algolia.com/?q=%E4%BA%BA%E5%B7%A5%E6%99%BA%E8%83%BD',
      ],
    },
  ];

  const redirectRules = rules.filter((r) => r.priority === 1 && r.action?.type === 'redirect');
  const allowRules = rules.filter((r) => r.priority === 2 && r.action?.type === 'allow');
  const matchedRedirectIds = new Set();

  for (const tc of dnrTestCases) {
    for (const url of tc.urls) {
      const matchingRedirects = redirectRules.filter((r) =>
        new RegExp(r.condition.regexFilter, 'i').test(url)
      );
      assert.equal(
        matchingRedirects.length,
        1,
        `Site ${tc.site} URL ${url} should match exactly 1 priority-1 redirect rule, matched ${matchingRedirects.length}`
      );
      const redirectRule = matchingRedirects[0];
      matchedRedirectIds.add(redirectRule.id);

      const matchingAllowsBefore = allowRules.filter((r) =>
        new RegExp(r.condition.regexFilter, 'i').test(url)
      );
      assert.equal(
        matchingAllowsBefore.length,
        0,
        `Site ${tc.site} initial URL ${url} must NOT match any priority-2 allow rule`
      );

      const params = redirectRule.action.redirect.transform.queryTransform.addOrReplaceParams;
      const rewrittenUrl = simulateAddOrReplaceParams(url, params);
      const pairedAllowRule = allowRules.find((r) => r.id === redirectRule.id + 1);
      assert.ok(pairedAllowRule, `Missing paired priority-2 allow rule for redirect ${redirectRule.id}`);
      assert.ok(
        new RegExp(pairedAllowRule.condition.regexFilter, 'i').test(rewrittenUrl),
        `Site ${tc.site} rewritten URL ${rewrittenUrl} failed to match allow rule ${pairedAllowRule.condition.regexFilter}`
      );
    }
  }

  assert.equal(matchedRedirectIds.size, 16, 'Not all 16 DNR redirect rules were exercised');
});

test('Test 4: rewriteQuerySiteUrl for YouTube, GitHub, and StackOverflow', () => {
  const cfg = { ...DEFAULT_CONFIG, enabled: true, cutoffDate: '2022-11-29', whitelist: [] };

  // English & Chinese queries + #hash preservation
  const ytEn = rewriteQuerySiteUrl('https://www.youtube.com/results?search_query=rust+async#top', cfg);
  assert.ok(ytEn && ytEn.endsWith('#top'));
  assert.equal(new URL(ytEn).searchParams.get('search_query'), 'rust async before:2022-11-29');

  const ytZh = rewriteQuerySiteUrl(
    'https://www.youtube.com/results?search_query=%E4%BA%BA%E5%B7%A5%E6%99%BA%E8%83%BD#results',
    cfg
  );
  assert.ok(ytZh && ytZh.endsWith('#results'));
  assert.ok(ytZh.includes('%E4%BA%BA%E5%B7%A5%E6%99%BA%E8%83%BD'));
  assert.equal(new URL(ytZh).searchParams.get('search_query'), '人工智能 before:2022-11-29');

  const ghZh = rewriteQuerySiteUrl(
    'https://github.com/search?q=%E4%BA%BA%E5%B7%A5%E6%99%BA%E8%83%BD&type=repositories#code',
    cfg
  );
  assert.ok(ghZh && ghZh.endsWith('#code'));
  assert.ok(ghZh.includes('%E4%BA%BA%E5%B7%A5%E6%99%BA%E8%83%BD'));
  assert.equal(new URL(ghZh).searchParams.get('q'), '人工智能 created:<=2022-11-29');

  const soZh = rewriteQuerySiteUrl(
    'https://stackoverflow.com/search?q=%E4%BA%BA%E5%B7%A5%E6%99%BA%E8%83%BD#answers',
    cfg
  );
  assert.ok(soZh && soZh.endsWith('#answers'));
  assert.ok(soZh.includes('%E4%BA%BA%E5%B7%A5%E6%99%BA%E8%83%BD'));
  assert.equal(new URL(soZh).searchParams.get('q'), '人工智能 created:..2022-11-29');

  // Anti-loop (including URL-encoded %3A variants)
  assert.equal(
    rewriteQuerySiteUrl('https://www.youtube.com/results?search_query=ai+before:2022-01-01', cfg),
    null
  );
  assert.equal(
    rewriteQuerySiteUrl('https://www.youtube.com/results?search_query=ai+before%3A2022-01-01', cfg),
    null
  );
  assert.equal(
    rewriteQuerySiteUrl('https://github.com/search?q=llm+created:<=2021-01-01', cfg),
    null
  );
  assert.equal(
    rewriteQuerySiteUrl('https://github.com/search?q=llm+created%3A%3C%3D2021-01-01', cfg),
    null
  );
  assert.equal(
    rewriteQuerySiteUrl('https://github.com/search?q=llm+pushed:<=2021-01-01', cfg),
    null
  );
  assert.equal(
    rewriteQuerySiteUrl('https://github.com/search?q=llm+pushed%3A%3C%3D2021-01-01', cfg),
    null
  );
  assert.equal(
    rewriteQuerySiteUrl('https://stackoverflow.com/search?q=python+created:..2022-01-01', cfg),
    null
  );
  assert.equal(
    rewriteQuerySiteUrl('https://stackoverflow.com/search?q=python+created%3A..2022-01-01', cfg),
    null
  );

  // Empty query, disabled global switch, disabled site, whitelisted host
  assert.equal(rewriteQuerySiteUrl('https://www.youtube.com/results?search_query=', cfg), null);
  assert.equal(rewriteQuerySiteUrl('https://github.com/search?q=%20%20', cfg), null);
  assert.equal(rewriteQuerySiteUrl('https://stackoverflow.com/search', cfg), null);

  assert.equal(
    rewriteQuerySiteUrl('https://github.com/search?q=react', { ...cfg, enabled: false }),
    null
  );
  assert.equal(
    rewriteQuerySiteUrl('https://github.com/search?q=react', {
      ...cfg,
      sites: { ...cfg.sites, github: false },
    }),
    null
  );
  assert.equal(
    rewriteQuerySiteUrl('https://www.youtube.com/results?search_query=react', {
      ...cfg,
      whitelist: ['youtube.com'],
    }),
    null
  );

  // Ecosia & Yandex (desktop + mobile iOS touch)
  const ecosiaZh = rewriteQuerySiteUrl(
    'https://www.ecosia.org/search?q=%E4%BA%BA%E5%B7%A5%E6%99%BA%E8%83%BD',
    cfg
  );
  assert.ok(ecosiaZh && ecosiaZh.includes('%E4%BA%BA%E5%B7%A5%E6%99%BA%E8%83%BD'));
  assert.equal(new URL(ecosiaZh).searchParams.get('q'), '人工智能 before:2022-11-29');
  assert.equal(rewriteQuerySiteUrl(ecosiaZh, cfg), null, 'Ecosia must not loop');
  assert.equal(
    rewriteQuerySiteUrl('https://ecosia.org/search?q=rust', { ...cfg, whitelist: ['ecosia.org'] }),
    null
  );

  const yandexDesktop = rewriteQuerySiteUrl(
    'https://yandex.com/search/?text=%E4%BA%BA%E5%B7%A5%E6%99%BA%E8%83%BD',
    cfg
  );
  assert.ok(yandexDesktop && yandexDesktop.includes('%E4%BA%BA%E5%B7%A5%E6%99%BA%E8%83%BD'));
  assert.equal(
    new URL(yandexDesktop).searchParams.get('text'),
    '人工智能 date:19900101..20221129'
  );
  assert.equal(rewriteQuerySiteUrl(yandexDesktop, cfg), null, 'Yandex must not loop');

  const yandexTouch = rewriteQuerySiteUrl(
    'https://yandex.ru/search/touch/?text=transformer&lr=213',
    cfg
  );
  assert.equal(new URL(yandexTouch).searchParams.get('text'), 'transformer date:19900101..20221129');
  const yaRuTouch = rewriteQuerySiteUrl('https://ya.ru/search/touch/?text=llm', cfg);
  assert.equal(new URL(yaRuTouch).searchParams.get('text'), 'llm date:19900101..20221129');
  assert.equal(
    rewriteQuerySiteUrl('https://yandex.ru/search/touch/?text=ai', { ...cfg, whitelist: ['yandex.ru'] }),
    null
  );
});

test('Test 5: Wikipedia helpers', () => {
  const py = parseWikipediaArticleUrl('https://en.wikipedia.org/wiki/Python');
  assert.ok(py);
  assert.equal(py.lang, 'en');
  assert.equal(py.hostname, 'en.wikipedia.org');
  assert.equal(py.title, 'Python');

  const zhAi = parseWikipediaArticleUrl('https://zh.wikipedia.org/wiki/人工智能');
  assert.ok(zhAi);
  assert.equal(zhAi.lang, 'zh');
  assert.equal(zhAi.title, '人工智能');

  const mobileHash = parseWikipediaArticleUrl('https://en.m.wikipedia.org/wiki/Rust#History');
  assert.ok(mobileHash);
  assert.equal(mobileHash.lang, 'en');
  assert.equal(mobileHash.hostname, 'en.m.wikipedia.org');
  assert.equal(mobileHash.title, 'Rust');
  assert.equal(mobileHash.hash, '#History');

  const rejectedWikiUrls = [
    'https://www.wikipedia.org/',
    'https://www.wikipedia.org/wiki/Main_Page',
    'https://en.wikipedia.org/w/index.php?title=Python&oldid=1124000000',
    'https://en.wikipedia.org/w/index.php?title=Python&diff=prev&oldid=1124000000',
    'https://en.wikipedia.org/wiki/Python?oldid=1124000000',
    'https://en.wikipedia.org/wiki/Python?diff=12345',
    'https://en.wikipedia.org/wiki/Special:RecentChanges',
    'https://en.wikipedia.org/wiki/File:Example.png',
    'https://en.wikipedia.org/wiki/Category:Programming_languages',
    'https://en.wikipedia.org/wiki/Help:Contents',
    'https://en.wikipedia.org/wiki/Talk:Python',
    'https://zh.wikipedia.org/wiki/特殊:最近更改',
    'https://zh.wikipedia.org/wiki/分类:计算机科学',
    'https://zh.wikipedia.org/wiki/维基百科:首页',
  ];
  for (const url of rejectedWikiUrls) {
    assert.equal(parseWikipediaArticleUrl(url), null, `Should reject Wikipedia URL: ${url}`);
  }

  const apiUrl = buildWikipediaApiUrl('zh', '人工智能', '2022-11-29');
  const parsedApi = new URL(apiUrl);
  assert.equal(parsedApi.origin, 'https://zh.wikipedia.org');
  assert.equal(parsedApi.pathname, '/w/api.php');
  assert.equal(parsedApi.searchParams.get('action'), 'query');
  assert.equal(parsedApi.searchParams.get('prop'), 'revisions');
  assert.equal(parsedApi.searchParams.get('titles'), '人工智能');
  assert.equal(parsedApi.searchParams.get('rvlimit'), '1');
  assert.equal(parsedApi.searchParams.get('rvstart'), '2022-11-29T23:59:59Z');
  assert.equal(parsedApi.searchParams.get('rvdir'), 'older');
  assert.equal(parsedApi.searchParams.get('redirects'), '1');
  assert.equal(parsedApi.searchParams.get('format'), 'json');
  assert.equal(parsedApi.searchParams.get('origin'), '*');

  const revUrl = buildWikipediaRevisionUrl('en.m.wikipedia.org', 'Rust language', 1124123456, '#History');
  assert.equal(
    revUrl,
    'https://en.m.wikipedia.org/w/index.php?title=Rust_language&oldid=1124123456#History'
  );

  const stripped = stripWikipediaOldid(
    'https://en.wikipedia.org/w/index.php?title=Python&oldid=1124000000&diff=prev#Syntax'
  );
  assert.ok(stripped);
  const strippedParsed = new URL(stripped);
  assert.equal(strippedParsed.searchParams.get('oldid'), null);
  assert.equal(strippedParsed.searchParams.get('diff'), null);
  assert.equal(strippedParsed.searchParams.get('title'), 'Python');
  assert.equal(strippedParsed.hash, '#Syntax');
});

test('Test 6: Wayback Machine & Reddit helpers', () => {
  assert.equal(
    buildWaybackUrl('https://example.com/article?id=42#top', '2022-11-29'),
    'https://web.archive.org/web/20221129235959/https://example.com/article?id=42#top'
  );
  assert.equal(
    buildWaybackUrl('https://web.archive.org/web/20221129235959/https://example.com', '2022-11-29'),
    null
  );
  assert.equal(buildWaybackUrl('chrome://extensions', '2022-11-29'), null);
  assert.equal(buildWaybackUrl('about:blank', '2022-11-29'), null);

  const redditFallback = buildRedditFallbackUrls('人工智能', '2022-11-29');
  assert.ok(redditFallback && typeof redditFallback.googleUrl === 'string' && typeof redditFallback.kagiUrl === 'string');
  const gUrl = new URL(redditFallback.googleUrl);
  assert.equal(gUrl.hostname, 'www.google.com');
  assert.ok(gUrl.searchParams.get('q')?.includes('site:reddit.com'));
  assert.ok(gUrl.searchParams.get('q')?.includes('人工智能'));
  assert.equal(gUrl.searchParams.get('tbs'), 'cdr:1,cd_max:11/29/2022');

  const kUrl = new URL(redditFallback.kagiUrl);
  assert.equal(kUrl.hostname, 'kagi.com');
  assert.ok(kUrl.searchParams.get('q')?.includes('site:reddit.com'));
  assert.ok(kUrl.searchParams.get('q')?.includes('人工智能'));
  assert.equal(kUrl.searchParams.get('to_date'), '2022-11-29');

  assert.equal(isRedditSearchUrl('https://www.reddit.com/search/?q=ai'), true);
  assert.equal(isRedditSearchUrl('https://old.reddit.com/search?q=ai'), true);
  assert.equal(isRedditSearchUrl('https://www.reddit.com/r/MachineLearning/'), false);
});

test('Test 7: storage.js validation, whitelist, config round-trip, and cross-file syntax check', () => {
  assert.equal(CONFIG_VERSION, 1);
  assert.deepEqual(STORAGE_KEYS, [
    'enabled',
    'mode',
    'language',
    'cutoffDate',
    'tamperWarning',
    'sites',
    'whitelist',
  ]);
  assert.equal(DEFAULT_CONFIG.enabled, true);
  assert.equal(DEFAULT_CONFIG.mode, 'before');
  assert.equal(DEFAULT_CONFIG.language, 'auto');
  assert.equal(DEFAULT_CONFIG.cutoffDate, '2022-11-29');
  assert.equal(DEFAULT_CONFIG.tamperWarning, true);
  assert.deepEqual(DEFAULT_CONFIG.whitelist, []);
  assert.equal(Object.keys(DEFAULT_CONFIG.sites).length, 27);

  assert.equal(isValidCutoffDate('2022-11-30'), true);
  assert.equal(isValidCutoffDate('2020-02-29'), true);
  assert.equal(isValidCutoffDate('1990-01-01'), true);
  assert.equal(isValidCutoffDate('2099-12-31'), true);
  assert.equal(isValidCutoffDate('2022-02-31'), false);
  assert.equal(isValidCutoffDate('2021-02-29'), false);
  assert.equal(isValidCutoffDate('2022/11/30'), false);
  assert.equal(isValidCutoffDate('1989-12-31'), false);
  assert.equal(isValidCutoffDate('2100-01-01'), false);
  assert.equal(isValidCutoffDate(''), false);

  assert.equal(normalizeDomain('  HTTPS://WWW.GitHub.COM:443/user/repo '), 'www.github.com');
  assert.equal(normalizeDomain('Example.ORG/path?a=1'), 'example.org');
  assert.equal(normalizeDomain(''), null);
  assert.equal(normalizeDomain('not a domain!'), null);

  assert.equal(isHostWhitelisted('github.com', ['github.com']), true);
  assert.equal(isHostWhitelisted('gist.github.com', ['github.com']), true);
  assert.equal(isHostWhitelisted('mygithub.com', ['github.com']), false);
  assert.equal(findMatchingWhitelistEntry('docs.github.com', ['google.com', 'github.com']), 'github.com');
  assert.equal(findMatchingWhitelistEntry('example.com', ['github.com']), null);

  const normalized = normalizeConfig({
    enabled: false,
    mode: 'after',
    language: 'en',
    cutoffDate: '2021-06-15',
    tamperWarning: false,
    sites: { google: false },
    whitelist: ['https://Example.COM/test', 'example.com'],
  });
  assert.equal(normalized.enabled, false);
  assert.equal(normalized.mode, 'after');
  assert.equal(normalized.language, 'en');
  assert.equal(normalized.cutoffDate, '2021-06-15');
  assert.equal(normalized.tamperWarning, false);
  assert.equal(normalized.sites.google, false);
  assert.equal(normalized.sites.kagi, true);
  assert.deepEqual(normalized.whitelist, ['example.com']);

  const exported = exportConfigPayload(normalized);
  assert.equal(exported.version, 1);
  assert.equal(exported.mode, 'after');
  assert.equal(exported.language, 'en');
  assert.equal(exported.tamperWarning, false);
  const reimported = validateImportedConfig(exported);
  assert.equal(reimported.ok, true);
  assert.deepEqual(reimported.config, {
    enabled: exported.enabled,
    mode: exported.mode,
    language: exported.language,
    cutoffDate: exported.cutoffDate,
    tamperWarning: exported.tamperWarning,
    sites: exported.sites,
    whitelist: exported.whitelist,
  });

  // Backward compatibility: legacy config without mode/language/tamperWarning defaults cleanly
  const legacyImported = validateImportedConfig({
    version: 1,
    enabled: true,
    cutoffDate: '2022-11-29',
    sites: {},
    whitelist: [],
  });
  assert.equal(legacyImported.ok, true);
  assert.equal(legacyImported.config.mode, 'before');
  assert.equal(legacyImported.config.language, 'auto');
  assert.equal(legacyImported.config.tamperWarning, true);

  for (const badPayload of [
    null,
    'invalid',
    { enabled: 'yes', cutoffDate: '2022-11-30', sites: {}, whitelist: [] },
    { enabled: true, mode: 'sideways', cutoffDate: '2022-11-29', sites: {}, whitelist: [] },
    { enabled: true, language: 'fr', cutoffDate: '2022-11-29', sites: {}, whitelist: [] },
    { enabled: true, tamperWarning: 'yes', cutoffDate: '2022-11-29', sites: {}, whitelist: [] },
    { enabled: true, cutoffDate: '2022-02-31', sites: {}, whitelist: [] },
    { enabled: true, cutoffDate: '2022-11-30', sites: {}, whitelist: 'github.com' },
    { enabled: true, cutoffDate: '2022-11-30', sites: 'bad', whitelist: [] },
  ]) {
    const res = validateImportedConfig(badPayload);
    assert.equal(res.ok, false);
    assert.equal(typeof res.error, 'string');
  }

  for (const jsFile of [
    'sites.js',
    'storage.js',
    'i18n.js',
    'background.js',
    'content-reddit.js',
    'content-search-fallback.js',
    'content_detector.js',
    'popup.js',
  ]) {
    const fullPath = path.join(ROOT_DIR, jsFile);
    assert.ok(fs.existsSync(fullPath), `Missing JS file: ${jsFile}`);
    execFileSync(process.execPath, ['--check', fullPath], { stdio: 'pipe' });
  }

  for (const asset of ['popup.html', 'popup.css', 'README.md']) {
    const fullPath = path.join(ROOT_DIR, asset);
    assert.ok(fs.existsSync(fullPath), `Missing file: ${asset}`);
    assert.ok(fs.statSync(fullPath).size > 0, `Empty file: ${asset}`);
  }

  const popupHtml = fs.readFileSync(path.join(ROOT_DIR, 'popup.html'), 'utf8');
  const popupJs = fs.readFileSync(path.join(ROOT_DIR, 'popup.js'), 'utf8');
  const bgJs = fs.readFileSync(path.join(ROOT_DIR, 'background.js'), 'utf8');

  assert.ok(popupHtml.includes('<script type="module" src="popup.js"></script>'));
  assert.ok(popupHtml.includes('<link rel="stylesheet" href="popup.css">'));

  for (const match of popupJs.matchAll(/document\.getElementById\(['"]([^'"]+)['"]\)/g)) {
    const id = match[1];
    assert.ok(popupHtml.includes(`id="${id}"`), `popup.html missing element id="${id}" referenced in popup.js`);
  }

  const detectorJs = fs.readFileSync(path.join(ROOT_DIR, 'content_detector.js'), 'utf8');
  assert.ok(popupHtml.includes('id="tamper-warning-toggle"'), 'popup.html missing tamper-warning-toggle');
  assert.ok(bgJs.includes('ADD_SITE_WHITELIST'), 'background.js missing ADD_SITE_WHITELIST handler');
  assert.ok(detectorJs.includes('ADD_SITE_WHITELIST'), 'content_detector.js missing ADD_SITE_WHITELIST sender');

  for (const msgType of ['SYNC_CONFIG', 'OPEN_WAYBACK', 'TOGGLE_CURRENT_SITE_WHITELIST']) {
    assert.ok(popupJs.includes(msgType), `popup.js missing message type ${msgType}`);
    assert.ok(bgJs.includes(msgType), `background.js missing message type ${msgType}`);
  }
});

test('Test 8: content_detector.js date extraction, skip rules, evaluation, and lastModified guard', () => {
  const detectorPath = path.join(ROOT_DIR, 'content_detector.js');
  const detectorSource = fs.readFileSync(detectorPath, 'utf8');

  assert.equal(
    /document\s*\.\s*lastModified/i.test(detectorSource),
    false,
    'content_detector.js must never use document.lastModified'
  );

  const sandbox = {
    __BEFORE_AI_DETECTOR_TEST__: true,
    URL,
    Date,
    Set,
    WeakSet,
    Number,
    Array,
    Object,
    String,
    Boolean,
    JSON,
    RegExp,
    Math,
  };
  vm.runInNewContext(detectorSource, sandbox, { filename: 'content_detector.js' });
  const api = sandbox.__BEFORE_AI_DETECTOR_API__;
  assert.ok(api, 'Failed to load content_detector.js test API');

  // Skip rules: Wayback, all desktop/mobile SERPs, Wikipedia oldid; allow normal articles
  const skipUrls = [
    'https://web.archive.org/web/20221129235959/https://example.com',
    'https://www.google.com/search?q=test',
    'https://google.co.jp/search?q=test',
    'https://kagi.com/search?q=test',
    'https://www.bing.com/search?q=test',
    'https://cn.bing.com/search?q=test',
    'https://m.bing.com/search?q=test',
    'https://www.baidu.com/s?wd=test',
    'https://m.baidu.com/s?word=test',
    'https://duckduckgo.com/?q=test',
    'https://search.brave.com/search?q=test',
    'https://www.ecosia.org/search?q=test',
    'https://yandex.ru/search/touch/?text=test',
    'https://search.yahoo.com/search?p=test',
    'https://m.sogou.com/web/searchList.jsp?keyword=test',
    'https://m.so.com/s?q=test',
    'https://www.qwant.com/?q=test',
    'https://en.wikipedia.org/w/index.php?title=Python&oldid=1124000000',
    'chrome://extensions',
  ];
  for (const url of skipUrls) {
    assert.equal(api.shouldSkipPage(url), true, `Expected shouldSkipPage=true for ${url}`);
  }
  assert.equal(api.shouldSkipPage('https://example.com/blog/2021-article'), false);
  assert.equal(api.shouldSkipPage('https://en.wikipedia.org/wiki/Python'), false);

  const fixedNowMs = Date.UTC(2026, 11, 9, 12, 0, 0);

  // Date parsing & invalid/future filtering
  assert.equal(api.parseDateToIso('2022-11-29', fixedNowMs)?.iso, '2022-11-29');
  assert.equal(api.parseDateToIso('2024-05-12T10:20:00Z', fixedNowMs)?.iso, '2024-05-12');
  assert.equal(api.parseDateToIso('1715472000', fixedNowMs)?.iso, '2024-05-12');
  assert.equal(api.parseDateToIso('2029-01-01', fixedNowMs), null, 'Future date must be ignored');
  assert.equal(api.parseDateToIso('2022-02-31', fixedNowMs), null, 'Invalid date must be ignored');
  assert.equal(api.parseDateToIso('not-a-date', fixedNowMs), null);

  // JSON-LD recursive extraction (@graph + malformed block tolerance)
  const ldDates = api.extractDatesFromJsonLdTexts(
    [
      '{ broken json ',
      JSON.stringify({
        '@context': 'https://schema.org',
        '@graph': [
          { '@type': 'WebSite', name: 'Blog' },
          {
            '@type': 'Article',
            datePublished: '2021-04-10T08:00:00Z',
            dateModified: '2024-08-19T14:30:00Z',
          },
        ],
      }),
    ],
    fixedNowMs
  );
  assert.deepEqual(Array.from(ldDates.publishedDates), ['2021-04-10']);
  assert.deepEqual(Array.from(ldDates.modifiedDates), ['2024-08-19']);

  // Meta extraction
  const metaDates = api.extractDatesFromMetaDescriptors(
    [
      { property: 'article:published_time', content: '2020-03-01' },
      { property: 'og:updated_time', content: '2024-01-15T09:00:00Z' },
      { name: 'last-modified', content: 'Wed, 21 Oct 2024 07:28:00 GMT' },
    ],
    fixedNowMs
  );
  assert.deepEqual(Array.from(metaDates.publishedDates), ['2020-03-01']);
  assert.deepEqual(Array.from(metaDates.modifiedDates), ['2024-01-15', '2024-10-21']);

  // Mock DOM extraction (itemprop + article/header <time> + excluding aside/nav/footer)
  const makeNode = ({ attrs = {}, textContent = '', className = '', id = '', inExcludedContainer = false }) => ({
    className,
    id,
    textContent,
    getAttribute(k) {
      return k in attrs ? attrs[k] : null;
    },
    closest(sel) {
      if (inExcludedContainer && /aside|nav|footer/.test(sel)) return {};
      return null;
    },
  });
  const mockDoc = {
    querySelectorAll(selector) {
      if (selector === 'script[type="application/ld+json"]') {
        return [makeNode({ textContent: JSON.stringify({ datePublished: '2021-05-01' }) })];
      }
      if (selector === 'meta') {
        return [makeNode({ attrs: { property: 'article:modified_time', content: '2025-02-10T12:00:00Z' } })];
      }
      if (selector === '[itemprop="dateModified"]') {
        return [makeNode({ attrs: { content: '2024-06-01' } })];
      }
      if (selector === '[itemprop="datePublished"]') {
        return [];
      }
      if (selector === 'article time[datetime], header time[datetime]') {
        return [
          makeNode({ attrs: { datetime: '2025-11-11' }, inExcludedContainer: true }),
          makeNode({ attrs: { datetime: '2025-03-02' }, className: 'updated-at' }),
          makeNode({ attrs: { datetime: '2021-01-02' } }),
        ];
      }
      return [];
    },
  };
  const domDates = api.extractPageDatesFromDocument(mockDoc, fixedNowMs);
  assert.deepEqual(Array.from(domDates.publishedDates), ['2021-05-01', '2021-01-02']);
  assert.deepEqual(Array.from(domDates.modifiedDates), ['2025-02-10', '2024-06-01', '2025-03-02']);

  // Evaluation cases
  const tamperedEval = api.evaluatePageDates({
    publishedDates: ['2021-05-01'],
    modifiedDates: ['2025-03-02'],
    cutoffDate: '2022-11-29',
  });
  assert.equal(tamperedEval.triggered, true);
  assert.equal(
    tamperedEval.message,
    '⚠️ Before AI：此页面标注发布于 2021-05-01，但实际修改于 2025-03-02'
  );

  const postCutoffEval = api.evaluatePageDates({
    publishedDates: ['2024-01-10'],
    modifiedDates: [],
    cutoffDate: '2022-11-29',
  });
  assert.equal(postCutoffEval.triggered, true);
  assert.equal(
    postCutoffEval.message,
    '⚠️ Before AI：检测到此页面更新/发布于 2024-01-10（晚于 2022-11-29）'
  );

  const tamperedEvalEn = api.evaluatePageDates({
    publishedDates: ['2021-05-01'],
    modifiedDates: ['2025-03-02'],
    cutoffDate: '2022-11-29',
    lang: 'en',
  });
  assert.equal(tamperedEvalEn.triggered, true);
  assert.equal(
    tamperedEvalEn.message,
    '⚠️ Before AI: Listed as published 2021-05-01, but modified 2025-03-02'
  );

  const cleanEval = api.evaluatePageDates({
    publishedDates: ['2020-01-01'],
    modifiedDates: ['2022-11-29'],
    cutoffDate: '2022-11-29',
  });
  assert.equal(cleanEval.triggered, false);

  assert.equal(
    api.buildWaybackSnapshotUrl('https://example.com/post?a=1#h', '2022-11-29'),
    'https://web.archive.org/web/20221129235959/https://example.com/post?a=1#h'
  );
});

test('Test 9: Cross-browser packaging (Firefox AMO, Safari Xcode, icons, and runtime guards)', () => {
  const manifest = readJson('manifest.json');
  const version = manifest.version;

  // Background mobile/Safari guards
  const bgSource = fs.readFileSync(path.join(ROOT_DIR, 'background.js'), 'utf8');
  assert.ok(bgSource.includes('chrome.contextMenus?.onClicked'), 'Missing contextMenus.onClicked mobile guard');
  assert.ok(bgSource.includes('chrome.commands?.onCommand'), 'Missing commands.onCommand mobile guard');
  assert.ok(bgSource.includes('chrome.contextMenus?.removeAll'), 'Missing contextMenus.removeAll guard');

  // Firefox override manifest
  const ffOverride = readJson('manifests/firefox.json');
  assert.equal(ffOverride.browser_specific_settings?.gecko?.id, 'before-ai@braklouis.github.io');
  assert.deepEqual(ffOverride.browser_specific_settings?.gecko?.data_collection_permissions, {
    required: ['none'],
  });
  assert.deepEqual(ffOverride.background?.scripts, ['background.js']);
  assert.equal(ffOverride.background?.type, 'module');

  // Safari 1024x1024 opaque RGB icon (color_type === 2, no alpha channel)
  const icon1024Path = path.join(ROOT_DIR, 'icons/icon-1024.png');
  assert.ok(fs.existsSync(icon1024Path), 'Missing icons/icon-1024.png');
  const buf1024 = fs.readFileSync(icon1024Path);
  const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.deepEqual(buf1024.subarray(0, 8), pngMagic, 'Invalid PNG header on icon-1024.png');
  assert.equal(buf1024.readUInt32BE(16), 1024, 'icon-1024.png width must be 1024');
  assert.equal(buf1024.readUInt32BE(20), 1024, 'icon-1024.png height must be 1024');
  assert.equal(buf1024[25], 2, 'icon-1024.png must be opaque RGB (color_type=2) for App Store Connect');

  for (const extraSize of [256, 512]) {
    const p = path.join(ROOT_DIR, `icons/icon-${extraSize}.png`);
    assert.ok(fs.existsSync(p), `Missing icons/icon-${extraSize}.png`);
    const b = fs.readFileSync(p);
    assert.equal(b.readUInt32BE(16), extraSize);
    assert.equal(b.readUInt32BE(20), extraSize);
  }

  for (const afterSize of [16, 32, 48, 128]) {
    const p = path.join(ROOT_DIR, `icons/icon-after-${afterSize}.png`);
    assert.ok(fs.existsSync(p), `Missing icons/icon-after-${afterSize}.png`);
    const b = fs.readFileSync(p);
    assert.deepEqual(b.subarray(0, 8), pngMagic, `Invalid PNG header on icon-after-${afterSize}.png`);
    assert.equal(b.readUInt32BE(16), afterSize);
    assert.equal(b.readUInt32BE(20), afterSize);
  }

  // Build outputs verification
  const buildScript = path.join(ROOT_DIR, 'scripts/build.mjs');
  assert.ok(fs.existsSync(buildScript), 'Missing scripts/build.mjs');
  execFileSync(process.execPath, ['--check', buildScript], { stdio: 'pipe' });

  assert.ok(fs.existsSync(path.join(ROOT_DIR, 'PUBLISHING.md')), 'Missing PUBLISHING.md');
  assert.ok(fs.existsSync(path.join(ROOT_DIR, 'dist/chrome/manifest.json')), 'Missing dist/chrome/manifest.json');

  const ffDistManifest = readJson('dist/firefox/manifest.json');
  assert.equal('service_worker' in (ffDistManifest.background || {}), false, 'Firefox manifest must not have service_worker');
  assert.deepEqual(ffDistManifest.background?.scripts, ['background.js']);
  assert.deepEqual(ffDistManifest.browser_specific_settings?.gecko?.data_collection_permissions, {
    required: ['none'],
  });

  const safariDistManifest = readJson('dist/safari-web-ext/manifest.json');
  assert.equal(safariDistManifest.icons?.['1024'], 'icons/icon-1024.png');

  assert.ok(
    fs.existsSync(path.join(ROOT_DIR, `dist/before-ai-chrome-v${version}.zip`)),
    `Missing Chrome zip dist/before-ai-chrome-v${version}.zip`
  );
  assert.ok(
    fs.existsSync(path.join(ROOT_DIR, `dist/before-ai-firefox-v${version}.zip`)),
    `Missing Firefox zip dist/before-ai-firefox-v${version}.zip`
  );
  assert.ok(
    fs.existsSync(path.join(ROOT_DIR, 'safari/Before AI/Before AI.xcodeproj/project.xcproj')) ||
      fs.existsSync(path.join(ROOT_DIR, 'safari/Before AI/Before AI.xcodeproj/project.pbxproj')),
    'Missing Safari Xcode project'
  );
});

test('Test 10: After AI Easter egg mode (dates, 16 DNR rules + anti-loop, query rewrites, Reddit fallback)', () => {
  const afterRange = getAfterDateRange('2022-11-29');
  assert.equal(afterRange.start.iso, '2022-11-30');
  assert.equal(afterRange.start.usDate, '11/30/2022');
  assert.equal(afterRange.start.slashDate, '2022/11/30');
  assert.equal(afterRange.start.epochDays, 19326);
  assert.equal(afterRange.start.startUnixTs, 1669766400);
  assert.equal(afterRange.afterYear, '2023');
  assert.equal(afterRange.upper.iso, '2035-12-31');

  const afterCfg = {
    ...DEFAULT_CONFIG,
    enabled: true,
    mode: 'after',
    cutoffDate: '2022-11-29',
    whitelist: [],
  };

  const rules = buildDynamicRules(afterCfg);
  assert.equal(rules.length, 32, 'Expected 16 redirect + 16 allow rules in after mode');

  const redirectRules = rules.filter((r) => r.priority === 1 && r.action?.type === 'redirect');
  const allowRules = rules.filter((r) => r.priority === 2 && r.action?.type === 'allow');

  const sampleUrls = [
    'https://www.google.com/search?q=llm',
    'https://kagi.com/search?q=llm',
    'https://www.bing.com/search?q=llm',
    'https://duckduckgo.com/?q=llm',
    'https://search.brave.com/search?q=llm',
    'https://www.baidu.com/s?wd=llm',
    'https://scholar.google.com/scholar?q=llm',
    'https://www.semanticscholar.org/search?q=llm',
    'https://arxiv.org/search/?query=llm',
    'https://pubmed.ncbi.nlm.nih.gov/?term=llm',
    'https://ieeexplore.ieee.org/search/searchresult.jsp?queryText=llm',
    'https://dl.acm.org/action/doSearch?AllField=llm',
    'https://link.springer.com/search?query=llm',
    'https://www.jstor.org/action/doBasicSearch?Query=llm',
    'https://openalex.org/works',
    'https://hn.algolia.com/?q=llm',
  ];

  const paramMap = new Map();
  for (const url of sampleUrls) {
    const matched = redirectRules.filter((r) => new RegExp(r.condition.regexFilter, 'i').test(url));
    assert.equal(matched.length, 1, `After mode URL ${url} must match 1 redirect rule`);
    const rr = matched[0];
    const params = rr.action.redirect.transform.queryTransform.addOrReplaceParams;
    paramMap.set(rr.id, params);

    const rewritten = simulateAddOrReplaceParams(url, params);
    const pairedAllow = allowRules.find((r) => r.id === rr.id + 1);
    assert.ok(pairedAllow, `Missing paired allow rule for redirect ${rr.id}`);
    assert.ok(
      new RegExp(pairedAllow.condition.regexFilter, 'i').test(rewritten),
      `After mode rewritten URL ${rewritten} failed allow rule ${pairedAllow.condition.regexFilter}`
    );
  }

  assert.equal(paramMap.get(11)?.[0]?.value, 'cdr:1,cd_min:11/30/2022');
  assert.equal(paramMap.get(21)?.[0]?.key, 'from_date');
  assert.equal(paramMap.get(21)?.[0]?.value, '2022-11-30');
  assert.equal(paramMap.get(31)?.[0]?.value, 'ex1:%22ez5_19326_24105%22');
  assert.equal(paramMap.get(71)?.[0]?.key, 'as_ylo');
  assert.equal(paramMap.get(71)?.[0]?.value, '2023');
  assert.equal(paramMap.get(151)?.[0]?.value, 'from_publication_date:2022-11-30');
  assert.equal(paramMap.get(161)?.[1]?.key, 'dateStart');
  assert.equal(paramMap.get(161)?.[1]?.value, '1669766400');

  // Query rewrites in after mode
  const ytAfter = rewriteQuerySiteUrl('https://www.youtube.com/results?search_query=%E4%BA%BA%E5%B7%A5%E6%99%BA%E8%83%BD', afterCfg);
  assert.equal(new URL(ytAfter).searchParams.get('search_query'), '人工智能 after:2022-11-30');
  assert.equal(rewriteQuerySiteUrl(ytAfter, afterCfg), null, 'YouTube after: must not loop');

  const ghAfter = rewriteQuerySiteUrl('https://github.com/search?q=agent', afterCfg);
  assert.equal(new URL(ghAfter).searchParams.get('q'), 'agent created:>=2022-11-30');
  assert.equal(rewriteQuerySiteUrl(ghAfter, afterCfg), null, 'GitHub created:>= must not loop');

  const soAfter = rewriteQuerySiteUrl('https://stackoverflow.com/search?q=react', afterCfg);
  assert.equal(new URL(soAfter).searchParams.get('q'), 'react created:2022-11-30..');
  assert.equal(rewriteQuerySiteUrl(soAfter, afterCfg), null, 'StackOverflow created:.. must not loop');

  const ecosiaAfter = rewriteQuerySiteUrl('https://www.ecosia.org/search?q=agent', afterCfg);
  assert.equal(new URL(ecosiaAfter).searchParams.get('q'), 'agent after:2022-11-30');
  assert.equal(rewriteQuerySiteUrl(ecosiaAfter, afterCfg), null, 'Ecosia after: must not loop');

  const yandexAfter = rewriteQuerySiteUrl('https://yandex.com/search/?text=agent', afterCfg);
  assert.equal(new URL(yandexAfter).searchParams.get('text'), 'agent date:20221130..20351231');
  assert.equal(rewriteQuerySiteUrl(yandexAfter, afterCfg), null, 'Yandex after date: must not loop');

  // Reddit fallback in after mode
  const redditAfter = buildRedditFallbackUrls('chatgpt', '2022-11-29', 'after');
  assert.equal(new URL(redditAfter.googleUrl).searchParams.get('tbs'), 'cdr:1,cd_min:11/30/2022');
  assert.equal(new URL(redditAfter.kagiUrl).searchParams.get('from_date'), '2022-11-30');
});

test('Test 11: Bilingual i18n (_locales, i18n.js parity, English README) & iOS Safari App Store packaging', () => {
  const enLocale = readJson('_locales/en/messages.json');
  const zhLocale = readJson('_locales/zh_CN/messages.json');
  for (const key of ['extName', 'extDescription', 'cmdOpenWayback']) {
    assert.ok(enLocale[key]?.message?.length > 0, `Missing _locales/en message: ${key}`);
    assert.ok(zhLocale[key]?.message?.length > 0, `Missing _locales/zh_CN message: ${key}`);
  }

  // Exact key parity between EN and ZH UI dictionaries
  const enKeys = Object.keys(MESSAGES.en).sort();
  const zhKeys = Object.keys(MESSAGES.zh).sort();
  assert.deepEqual(enKeys, zhKeys, 'i18n.js MESSAGES.en and MESSAGES.zh keys must match');

  assert.equal(resolveLanguage('en'), 'en');
  assert.equal(resolveLanguage('zh'), 'zh');
  assert.equal(t('en', 'brandTitleBefore'), 'Before AI');
  assert.equal(t('zh', 'statusRunning'), '运行中');
  assert.equal(getGroupLabel('en', SITE_GROUPS[0]), 'Search Engines');
  assert.equal(getSiteName('en', { id: 'baidu', name: '百度' }), 'Baidu');
  assert.equal(getSiteName('zh', { id: 'baidu', name: '百度' }), '百度');
  assert.equal(getSiteName('en', { id: 'sogou', name: '搜狗' }), 'Sogou');
  assert.equal(getSiteName('en', { id: 'so360', name: '360搜索' }), '360 Search');

  // README.md (English) & README.zh-CN.md
  const readmeEn = fs.readFileSync(path.join(ROOT_DIR, 'README.md'), 'utf8');
  const readmeZh = fs.readFileSync(path.join(ROOT_DIR, 'README.zh-CN.md'), 'utf8');
  assert.ok(readmeEn.includes('README.zh-CN.md') && readmeEn.includes('27 Supported Sites'));
  assert.ok(readmeZh.includes('README.md') && readmeZh.includes('支持的 27 个站点'));

  // safari-overrides & generated Xcode project iOS App Store readiness
  for (const rel of [
    'safari-overrides/Main.html',
    'safari-overrides/Style.css',
    'safari-overrides/Script.js',
    'safari-overrides/ViewController.swift',
    'safari-overrides/PrivacyInfo.xcprivacy',
  ]) {
    assert.ok(fs.existsSync(path.join(ROOT_DIR, rel)), `Missing ${rel}`);
  }

  const iosInfoPlist = fs.readFileSync(path.join(ROOT_DIR, 'safari/Before AI/iOS (App)/Info.plist'), 'utf8');
  const macInfoPlist = fs.readFileSync(path.join(ROOT_DIR, 'safari/Before AI/macOS (App)/Info.plist'), 'utf8');
  assert.ok(iosInfoPlist.includes('ITSAppUsesNonExemptEncryption'), 'iOS Info.plist missing ITSAppUsesNonExemptEncryption');
  assert.ok(macInfoPlist.includes('ITSAppUsesNonExemptEncryption'), 'macOS Info.plist missing ITSAppUsesNonExemptEncryption');

  const appPrivacy = fs.readFileSync(
    path.join(ROOT_DIR, 'safari/Before AI/Shared (App)/Resources/PrivacyInfo.xcprivacy'),
    'utf8'
  );
  const extPrivacy = fs.readFileSync(
    path.join(ROOT_DIR, 'safari/Before AI/Shared (Extension)/Resources/PrivacyInfo.xcprivacy'),
    'utf8'
  );
  assert.ok(appPrivacy.includes('NSPrivacyTracking'));
  assert.ok(extPrivacy.includes('NSPrivacyTracking'));

  const xcprojText = fs.readFileSync(
    path.join(ROOT_DIR, 'safari/Before AI/Before AI.xcodeproj/project.xcproj'),
    'utf8'
  );
  assert.ok(xcprojText.includes('PrivacyInfo.xcprivacy'), 'project.xcproj must reference PrivacyInfo.xcprivacy');

  const swiftVc = fs.readFileSync(path.join(ROOT_DIR, 'safari/Before AI/Shared (App)/ViewController.swift'), 'utf8');
  assert.ok(swiftVc.includes('openSettingsURLString'), 'ViewController.swift missing iOS openSettingsURLString');
  assert.ok(swiftVc.includes('isScrollEnabled = true'), 'ViewController.swift must enable iOS scroll');

  // Dist packages must include _locales, i18n.js, and content-search-fallback.js
  for (const target of ['chrome', 'firefox', 'safari-web-ext']) {
    assert.ok(fs.existsSync(path.join(ROOT_DIR, `dist/${target}/i18n.js`)), `dist/${target} missing i18n.js`);
    assert.ok(
      fs.existsSync(path.join(ROOT_DIR, `dist/${target}/content-search-fallback.js`)),
      `dist/${target} missing content-search-fallback.js`
    );
    assert.ok(
      fs.existsSync(path.join(ROOT_DIR, `dist/${target}/_locales/en/messages.json`)),
      `dist/${target} missing _locales/en`
    );
    assert.ok(
      fs.existsSync(path.join(ROOT_DIR, `dist/${target}/_locales/zh_CN/messages.json`)),
      `dist/${target} missing _locales/zh_CN`
    );
  }
});

test('Test 12: iOS Safari fallback search bar detection & URL generation (Yahoo, Sogou, 360, Qwant)', () => {
  const source = fs.readFileSync(path.join(ROOT_DIR, 'content-search-fallback.js'), 'utf8');
  const sandbox = {
    __BEFORE_AI_SEARCH_FALLBACK_TEST__: true,
    URL,
    Date,
    Number,
    Array,
    Object,
    String,
    Boolean,
    RegExp,
    Math,
  };
  vm.runInNewContext(source, sandbox, { filename: 'content-search-fallback.js' });
  const api = sandbox.__BEFORE_AI_SEARCH_FALLBACK_API__;
  assert.ok(api, 'Failed to load content-search-fallback.js test API');

  const cases = [
    ['https://search.yahoo.com/search?p=chatgpt', 'yahoo', 'chatgpt'],
    ['https://uk.search.yahoo.com/search;_ylt=Awr?p=openai', 'yahoo', 'openai'],
    ['https://search.yahoo.co.jp/search?p=%E4%BA%BA%E5%B7%A5%E7%9F%A5%E8%83%BD', 'yahoo', '人工知能'],
    ['https://www.sogou.com/web?query=%E4%BA%BA%E5%B7%A5%E6%99%BA%E8%83%BD', 'sogou', '人工智能'],
    ['https://m.sogou.com/web/searchList.jsp?keyword=rust', 'sogou', 'rust'],
    ['https://www.so.com/s?q=%E4%BA%BA%E5%B7%A5%E6%99%BA%E8%83%BD', 'so360', '人工智能'],
    ['https://m.so.com/s?q=iphone', 'so360', 'iphone'],
    ['https://www.qwant.com/?q=privacy&t=web', 'qwant', 'privacy'],
  ];
  for (const [url, expectedId, expectedQuery] of cases) {
    const res = api.detectFallbackSearchEngine(url);
    assert.ok(res, `Expected fallback engine detection for ${url}`);
    assert.equal(res.id, expectedId);
    assert.equal(res.query, expectedQuery);
  }
  assert.equal(api.detectFallbackSearchEngine('https://www.qwant.com/'), null);
  assert.equal(api.detectFallbackSearchEngine('https://search.yahoo.com/'), null);

  // Chinese engine (sogou) in Before AI mode -> Baidu primary + Google + Bing
  const sogouBefore = api.buildSearchFallbackTargets('sogou', '人工智能', '2022-11-29', 'before', 'zh');
  assert.equal(sogouBefore.displayDate, '2022-11-29');
  assert.equal(sogouBefore.engineName, '搜狗');
  assert.equal(sogouBefore.targets.length, 3);
  assert.equal(sogouBefore.targets[0].id, 'baidu');
  assert.equal(sogouBefore.targets[0].primary, true);
  assert.equal(
    new URL(sogouBefore.targets[0].url).searchParams.get('gpc'),
    'stf=946656000,1669766399|stftype=2'
  );

  // Global engine (yahoo) in After AI mode -> Google primary + DuckDuckGo + Bing
  const yahooAfter = api.buildSearchFallbackTargets('yahoo', 'chatgpt', '2022-11-29', 'after', 'en');
  assert.equal(yahooAfter.displayDate, '2022-11-30');
  assert.equal(yahooAfter.targets[0].id, 'google');
  assert.equal(new URL(yahooAfter.targets[0].url).searchParams.get('tbs'), 'cdr:1,cd_min:11/30/2022');
  assert.equal(yahooAfter.targets[1].id, 'duckduckgo');
  assert.equal(new URL(yahooAfter.targets[1].url).searchParams.get('df'), '2022-11-30..2035-12-31');
  assert.equal(yahooAfter.targets[2].id, 'bing');
  assert.equal(
    new URL(yahooAfter.targets[2].url).searchParams.get('filters'),
    'ex1:"ez5_19326_24105"'
  );
});
