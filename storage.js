/**
 * Configuration storage, validation, domain whitelist, and import/export helpers for Before AI.
 */

import { ALL_SITE_IDS, DEFAULT_CUTOFF_DATE } from './sites.js';

export const CONFIG_VERSION = 1;

export const STORAGE_KEYS = [
  'enabled',
  'mode',
  'language',
  'cutoffDate',
  'tamperWarning',
  'sites',
  'whitelist',
];

const defaultSites = {};
for (const siteId of ALL_SITE_IDS) {
  defaultSites[siteId] = true;
}

export const DEFAULT_CONFIG = Object.freeze({
  enabled: true,
  mode: 'before',
  language: 'auto',
  cutoffDate: DEFAULT_CUTOFF_DATE,
  tamperWarning: true,
  sites: Object.freeze(defaultSites),
  whitelist: Object.freeze([]),
});

const LABEL_REGEX = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/**
 * Validate a cutoff date string (strict YYYY-MM-DD, real Gregorian date, 1990-01-01..2099-12-31).
 */
export function isValidCutoffDate(str) {
  if (typeof str !== 'string') return false;
  const trimmed = str.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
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
 * Normalize a user-supplied domain or URL to a lowercase hostname, or return null if invalid.
 */
export function normalizeDomain(input) {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim().toLowerCase();
  if (!trimmed || /\s/.test(trimmed)) return null;

  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed);
  if (!hasScheme && trimmed.includes('@')) {
    return null;
  }

  let candidate = hasScheme ? trimmed : `http://${trimmed}`;
  let url;
  try {
    url = new URL(candidate);
  } catch {
    return null;
  }

  if (url.username || url.password) {
    return null;
  }

  const host = url.hostname.replace(/\.+$/, '').toLowerCase();
  if (!host || host.length > 253) {
    return null;
  }

  const labels = host.split('.');
  if (labels.length < 2) {
    return null;
  }

  for (const label of labels) {
    if (!LABEL_REGEX.test(label)) {
      return null;
    }
  }

  // Reject all-numeric TLDs (e.g., raw IPv4 or malformed numeric labels)
  const tld = labels[labels.length - 1];
  if (/^\d+$/.test(tld)) {
    return null;
  }

  return host;
}

/**
 * Find the matching whitelist entry for a hostname (exact or subdomain match).
 */
export function findMatchingWhitelistEntry(hostname, whitelist) {
  if (typeof hostname !== 'string' || !Array.isArray(whitelist) || whitelist.length === 0) {
    return null;
  }
  const host = hostname.trim().replace(/\.+$/, '').toLowerCase();
  if (!host) return null;

  for (const rawEntry of whitelist) {
    if (typeof rawEntry !== 'string') continue;
    const d = rawEntry.trim().replace(/\.+$/, '').toLowerCase();
    if (!d) continue;
    if (host === d || host.endsWith('.' + d)) {
      return d;
    }
  }
  return null;
}

/**
 * Return true if hostname matches any entry in whitelist (exact or subdomain match).
 */
export function isHostWhitelisted(hostname, whitelist) {
  return findMatchingWhitelistEntry(hostname, whitelist) !== null;
}

/**
 * Normalize an arbitrary config object into a complete, valid Config structure.
 */
export function normalizeConfig(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};

  const enabled = typeof src.enabled === 'boolean' ? src.enabled : DEFAULT_CONFIG.enabled;
  const mode = src.mode === 'after' ? 'after' : DEFAULT_CONFIG.mode;
  const language =
    src.language === 'en' || src.language === 'zh' || src.language === 'auto'
      ? src.language
      : DEFAULT_CONFIG.language;
  const cutoffDate = isValidCutoffDate(src.cutoffDate)
    ? src.cutoffDate.trim()
    : DEFAULT_CONFIG.cutoffDate;
  const tamperWarning =
    typeof src.tamperWarning === 'boolean' ? src.tamperWarning : DEFAULT_CONFIG.tamperWarning;

  const sites = {};
  const rawSites =
    src.sites && typeof src.sites === 'object' && !Array.isArray(src.sites) ? src.sites : {};
  for (const siteId of ALL_SITE_IDS) {
    sites[siteId] = typeof rawSites[siteId] === 'boolean' ? rawSites[siteId] : true;
  }

  const whitelist = [];
  const seen = new Set();
  if (Array.isArray(src.whitelist)) {
    for (const item of src.whitelist) {
      const normalized = normalizeDomain(item);
      if (normalized && !seen.has(normalized)) {
        seen.add(normalized);
        whitelist.push(normalized);
      }
    }
  }

  return {
    enabled,
    mode,
    language,
    cutoffDate,
    tamperWarning,
    sites,
    whitelist,
  };
}

/**
 * Validate an imported JSON config payload and return { ok: true, config } or { ok: false, error }.
 */
export function validateImportedConfig(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: '配置格式无效：必须为 JSON 对象' };
  }

  if ('version' in raw && raw.version !== CONFIG_VERSION) {
    return { ok: false, error: `不支持的配置版本：${String(raw.version)}` };
  }

  const hasKnownKey = STORAGE_KEYS.some((key) => key in raw);
  if (!hasKnownKey) {
    return { ok: false, error: '配置文件缺少有效配置项' };
  }

  if ('enabled' in raw && typeof raw.enabled !== 'boolean') {
    return { ok: false, error: 'enabled 字段必须为布尔值' };
  }

  if ('mode' in raw && raw.mode !== 'before' && raw.mode !== 'after') {
    return { ok: false, error: 'mode 字段必须为 before 或 after' };
  }

  if (
    'language' in raw &&
    raw.language !== 'auto' &&
    raw.language !== 'en' &&
    raw.language !== 'zh'
  ) {
    return { ok: false, error: 'language 字段必须为 auto、en 或 zh' };
  }

  if ('tamperWarning' in raw && typeof raw.tamperWarning !== 'boolean') {
    return { ok: false, error: 'tamperWarning 字段必须为布尔值' };
  }

  if ('cutoffDate' in raw && !isValidCutoffDate(raw.cutoffDate)) {
    return {
      ok: false,
      error: 'cutoffDate 无效，需为 1990-01-01 至 2099-12-31 的 YYYY-MM-DD 日期',
    };
  }

  if ('sites' in raw) {
    if (!raw.sites || typeof raw.sites !== 'object' || Array.isArray(raw.sites)) {
      return { ok: false, error: 'sites 字段必须为对象' };
    }
    for (const [key, val] of Object.entries(raw.sites)) {
      if (typeof val !== 'boolean') {
        return { ok: false, error: `sites.${key} 必须为布尔值` };
      }
    }
  }

  if ('whitelist' in raw) {
    if (!Array.isArray(raw.whitelist)) {
      return { ok: false, error: 'whitelist 字段必须为数组' };
    }
    for (const item of raw.whitelist) {
      if (normalizeDomain(item) === null) {
        return { ok: false, error: `whitelist 包含无效域名：${String(item)}` };
      }
    }
  }

  return {
    ok: true,
    config: normalizeConfig(raw),
  };
}

/**
 * Build a versioned JSON-serializable export payload from a config object.
 */
export function exportConfigPayload(config) {
  const normalized = normalizeConfig(config);
  return {
    version: CONFIG_VERSION,
    enabled: normalized.enabled,
    mode: normalized.mode,
    language: normalized.language,
    cutoffDate: normalized.cutoffDate,
    tamperWarning: normalized.tamperWarning,
    sites: { ...normalized.sites },
    whitelist: [...normalized.whitelist],
  };
}

/**
 * Load config from top-level chrome.storage.local keys.
 */
export async function loadConfig() {
  const raw = await chrome.storage.local.get(STORAGE_KEYS);
  return normalizeConfig(raw);
}

/**
 * Merge partial or full config updates and persist top-level keys to chrome.storage.local.
 */
export async function saveConfig(partialOrFull) {
  const current = await loadConfig();
  const patch =
    partialOrFull && typeof partialOrFull === 'object' && !Array.isArray(partialOrFull)
      ? partialOrFull
      : {};

  const mergedSites =
    patch.sites && typeof patch.sites === 'object' && !Array.isArray(patch.sites)
      ? { ...current.sites, ...patch.sites }
      : { ...current.sites };

  const next = normalizeConfig({
    enabled: 'enabled' in patch ? patch.enabled : current.enabled,
    mode: 'mode' in patch ? patch.mode : current.mode,
    language: 'language' in patch ? patch.language : current.language,
    cutoffDate: 'cutoffDate' in patch ? patch.cutoffDate : current.cutoffDate,
    tamperWarning: 'tamperWarning' in patch ? patch.tamperWarning : current.tamperWarning,
    sites: mergedSites,
    whitelist: 'whitelist' in patch ? patch.whitelist : current.whitelist,
  });

  await chrome.storage.local.set({
    enabled: next.enabled,
    mode: next.mode,
    language: next.language,
    cutoffDate: next.cutoffDate,
    tamperWarning: next.tamperWarning,
    sites: next.sites,
    whitelist: next.whitelist,
  });

  return next;
}
