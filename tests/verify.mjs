import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const sitesMod = await import(new URL('../sites.js', import.meta.url).href);
const storageMod = await import(new URL('../storage.js', import.meta.url).href);

const {
  DEFAULT_CUTOFF_DATE,
  SITE_GROUPS,
  SITES,
  ALL_SITE_IDS,
  formatDateParts,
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
  assert.equal(typeof manifest.name, 'string');
  assert.ok(manifest.name.length > 0);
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

  const expectedHosts = [
    'www.google.com',
    'google.co.uk',
    'google.co.jp',
    'kagi.com',
    'www.bing.com',
    'cn.bing.com',
    'duckduckgo.com',
    'www.duckduckgo.com',
    'search.brave.com',
    'www.baidu.com',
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
  assert.equal(SITES.length, 21);
  assert.equal(ALL_SITE_IDS.length, 21);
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
      urls: ['https://www.baidu.com/s?wd=%E4%BA%BA%E5%B7%A5%E6%99%BA%E8%83%BD'],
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
  assert.deepEqual(STORAGE_KEYS, ['enabled', 'cutoffDate', 'sites', 'whitelist']);
  assert.equal(DEFAULT_CONFIG.enabled, true);
  assert.equal(DEFAULT_CONFIG.cutoffDate, '2022-11-29');
  assert.deepEqual(DEFAULT_CONFIG.whitelist, []);
  assert.equal(Object.keys(DEFAULT_CONFIG.sites).length, 21);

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
    cutoffDate: '2021-06-15',
    sites: { google: false },
    whitelist: ['https://Example.COM/test', 'example.com'],
  });
  assert.equal(normalized.enabled, false);
  assert.equal(normalized.cutoffDate, '2021-06-15');
  assert.equal(normalized.sites.google, false);
  assert.equal(normalized.sites.kagi, true);
  assert.deepEqual(normalized.whitelist, ['example.com']);

  const exported = exportConfigPayload(normalized);
  assert.equal(exported.version, 1);
  const reimported = validateImportedConfig(exported);
  assert.equal(reimported.ok, true);
  assert.deepEqual(reimported.config, {
    enabled: exported.enabled,
    cutoffDate: exported.cutoffDate,
    sites: exported.sites,
    whitelist: exported.whitelist,
  });

  for (const badPayload of [
    null,
    'invalid',
    { enabled: 'yes', cutoffDate: '2022-11-30', sites: {}, whitelist: [] },
    { enabled: true, cutoffDate: '2022-02-31', sites: {}, whitelist: [] },
    { enabled: true, cutoffDate: '2022-11-30', sites: {}, whitelist: 'github.com' },
    { enabled: true, cutoffDate: '2022-11-30', sites: 'bad', whitelist: [] },
  ]) {
    const res = validateImportedConfig(badPayload);
    assert.equal(res.ok, false);
    assert.equal(typeof res.error, 'string');
  }

  for (const jsFile of ['sites.js', 'storage.js', 'background.js', 'content-reddit.js', 'popup.js']) {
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

  for (const msgType of ['SYNC_CONFIG', 'OPEN_WAYBACK', 'TOGGLE_CURRENT_SITE_WHITELIST']) {
    assert.ok(popupJs.includes(msgType), `popup.js missing message type ${msgType}`);
    assert.ok(bgJs.includes(msgType), `background.js missing message type ${msgType}`);
  }
});
