import {
  SITE_GROUPS,
  SITES,
  DEFAULT_CUTOFF_DATE,
  formatDateParts,
  getAfterDateRange,
  buildWaybackUrl,
} from './sites.js';
import {
  loadConfig,
  saveConfig,
  isValidCutoffDate,
  normalizeDomain,
  isHostWhitelisted,
  validateImportedConfig,
  exportConfigPayload,
} from './storage.js';
import { resolveLanguage, t, getGroupLabel, getSiteName } from './i18n.js';

const el = {
  body: document.body,
  brandModeTrigger: document.getElementById('brand-mode-trigger'),
  brandTitle: document.getElementById('brand-title'),
  masterSwitchLabel: document.getElementById('master-switch-label'),
  masterToggle: document.getElementById('master-toggle'),
  statusBadge: document.getElementById('status-badge'),
  statusSubtitle: document.getElementById('status-subtitle'),
  afterAiBanner: document.getElementById('after-ai-banner'),
  afterBannerText: document.getElementById('after-banner-text'),
  exitAfterAiBtn: document.getElementById('exit-after-ai-btn'),
  cutoffDateLabel: document.getElementById('cutoff-date-label'),
  cutoffDate: document.getElementById('cutoff-date'),
  resetDateBtn: document.getElementById('reset-date-btn'),
  dateError: document.getElementById('date-error'),
  tamperWarningLabel: document.getElementById('tamper-warning-label'),
  tamperWarningDesc: document.getElementById('tamper-warning-desc'),
  tamperSwitchLabel: document.getElementById('tamper-switch-label'),
  tamperWarningToggle: document.getElementById('tamper-warning-toggle'),
  waybackBtn: document.getElementById('wayback-btn'),
  waybackBtnLabel: document.getElementById('wayback-btn-label'),
  whitelistTabBtn: document.getElementById('whitelist-tab-btn'),
  whitelistTabLabel: document.getElementById('whitelist-tab-label'),
  whitelistTabHost: document.getElementById('whitelist-tab-host'),
  tabActionNote: document.getElementById('tab-action-note'),
  siteGroups: document.getElementById('site-groups'),
  whitelistSummaryTitle: document.getElementById('whitelist-summary-title'),
  whitelistCount: document.getElementById('whitelist-count'),
  whitelistForm: document.getElementById('whitelist-form'),
  whitelistInput: document.getElementById('whitelist-input'),
  whitelistAddBtn: document.getElementById('whitelist-add-btn'),
  whitelistFeedback: document.getElementById('whitelist-feedback'),
  whitelistList: document.getElementById('whitelist-list'),
  exportBtn: document.getElementById('export-btn'),
  importBtn: document.getElementById('import-btn'),
  importFile: document.getElementById('import-file'),
  langToggleBtn: document.getElementById('lang-toggle-btn'),
  modeToggleBtn: document.getElementById('mode-toggle-btn'),
  statusMessage: document.getElementById('status-message'),
};

let currentConfig = null;
let activeTab = null;
let saveQueue = Promise.resolve();
let statusTimer = null;

function getLang() {
  return resolveLanguage(currentConfig?.language);
}

function enqueueOperation(fn) {
  saveQueue = saveQueue.then(fn, fn);
  return saveQueue;
}

async function sendRuntimeMessage(payload) {
  try {
    return await chrome.runtime.sendMessage(payload);
  } catch (err) {
    return { ok: false, error: err?.message || t(getLang(), 'errBridgeFailed') };
  }
}

function showStatusMessage(text, kind = 'success') {
  if (statusTimer) {
    clearTimeout(statusTimer);
    statusTimer = null;
  }
  el.statusMessage.textContent = text;
  el.statusMessage.className = `status-message ${kind === 'error' ? 'is-error' : 'is-success'}`;
  el.statusMessage.hidden = false;

  if (kind === 'success') {
    statusTimer = setTimeout(() => {
      el.statusMessage.hidden = true;
    }, 2800);
  }
}

function clearStatusMessage() {
  if (statusTimer) {
    clearTimeout(statusTimer);
    statusTimer = null;
  }
  el.statusMessage.hidden = true;
}

function showInlineFeedback(target, text, kind = 'error') {
  if (!text) {
    target.textContent = '';
    target.hidden = true;
    return;
  }
  target.textContent = text;
  target.className = `inline-feedback ${kind === 'error' ? 'is-error' : 'is-success'}`;
  target.hidden = false;
}

function parseHttpTabUrl(urlString) {
  if (!urlString || typeof urlString !== 'string') return null;
  try {
    const parsed = new URL(urlString);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (!parsed.hostname) return null;
    return parsed;
  } catch {
    return null;
  }
}

function getSafeCutoffYear(dateStr) {
  try {
    return formatDateParts(dateStr).yyyy;
  } catch {
    return formatDateParts(DEFAULT_CUTOFF_DATE).yyyy;
  }
}

function renderStaticTexts(lang) {
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  el.brandModeTrigger.title = t(lang, 'brandTriggerTitle');
  el.masterSwitchLabel.title = t(lang, 'masterSwitchTitle');
  el.masterToggle.setAttribute('aria-label', t(lang, 'masterSwitchAria'));
  el.afterBannerText.textContent = t(lang, 'afterBannerText');
  el.exitAfterAiBtn.textContent = t(lang, 'exitAfterBtn');
  el.cutoffDateLabel.textContent = t(lang, 'cutoffLabel');
  el.resetDateBtn.textContent = t(lang, 'resetBtn');
  el.resetDateBtn.title = t(lang, 'resetBtnTitle', { date: DEFAULT_CUTOFF_DATE });
  el.tamperWarningLabel.textContent = t(lang, 'tamperLabel');
  el.tamperWarningDesc.textContent = t(lang, 'tamperDesc');
  el.tamperSwitchLabel.title = t(lang, 'tamperLabel');
  el.tamperWarningToggle.setAttribute('aria-label', t(lang, 'tamperLabel'));
  el.whitelistSummaryTitle.textContent = t(lang, 'whitelistSummary');
  el.whitelistInput.placeholder = t(lang, 'whitelistPlaceholder');
  el.whitelistAddBtn.textContent = t(lang, 'whitelistAdd');
  el.exportBtn.textContent = t(lang, 'exportBtn');
  el.importBtn.textContent = t(lang, 'importBtn');
  el.langToggleBtn.textContent = t(lang, 'langBtnText');
  el.langToggleBtn.title = t(lang, 'langBtnTitle');
  el.modeToggleBtn.title = t(lang, 'modePillTitle');
}

function renderHeaderAndDate() {
  const { enabled, mode, cutoffDate, tamperWarning } = currentConfig;
  const lang = getLang();
  const isAfter = mode === 'after';

  renderStaticTexts(lang);

  el.body.classList.toggle('is-disabled', !enabled);
  el.body.classList.toggle('is-after-ai', isAfter);
  el.masterToggle.checked = Boolean(enabled);
  el.tamperWarningToggle.checked = tamperWarning !== false;

  el.brandTitle.textContent = t(lang, isAfter ? 'brandTitleAfter' : 'brandTitleBefore');
  el.statusBadge.textContent = !enabled
    ? t(lang, 'statusPaused')
    : isAfter
      ? t(lang, 'statusAfterEgg')
      : t(lang, 'statusRunning');
  el.statusSubtitle.textContent = isAfter
    ? t(lang, 'subtitleAfter', { date: getAfterDateRange(cutoffDate).start.iso })
    : t(lang, 'subtitleBefore', { date: cutoffDate });

  el.afterAiBanner.hidden = !isAfter;
  el.modeToggleBtn.textContent = t(lang, isAfter ? 'modePillBefore' : 'modePillAfter');
  el.modeToggleBtn.classList.toggle('is-after', isAfter);

  if (el.cutoffDate.value !== cutoffDate) {
    el.cutoffDate.value = cutoffDate;
  }
  el.resetDateBtn.disabled = cutoffDate === DEFAULT_CUTOFF_DATE;
}

function renderTabActions() {
  const lang = getLang();
  const year = getSafeCutoffYear(currentConfig.cutoffDate);
  el.waybackBtnLabel.textContent = t(lang, 'waybackBtn', { year });

  const tabUrl = activeTab?.url || '';
  const parsedHttp = parseHttpTabUrl(tabUrl);
  const waybackUrl = buildWaybackUrl(tabUrl, currentConfig.cutoffDate);

  el.waybackBtn.disabled = !waybackUrl;

  if (!parsedHttp) {
    el.whitelistTabBtn.disabled = true;
    el.whitelistTabBtn.classList.remove('is-whitelisted');
    el.whitelistTabLabel.textContent = t(lang, 'whitelistUnsupported');
    el.whitelistTabHost.textContent = '';
    el.whitelistTabHost.hidden = true;
    el.tabActionNote.textContent = t(lang, 'tabUnsupportedNote');
    el.tabActionNote.hidden = false;
    return;
  }

  const hostname = parsedHttp.hostname.toLowerCase();
  const whitelisted = isHostWhitelisted(hostname, currentConfig.whitelist);
  const modeName = currentConfig.mode === 'after' ? 'After AI' : 'Before AI';

  el.whitelistTabBtn.disabled = false;
  el.whitelistTabBtn.classList.toggle('is-whitelisted', whitelisted);
  el.whitelistTabLabel.textContent = t(
    lang,
    whitelisted ? 'whitelistResume' : 'whitelistPause',
    { modeName }
  );
  el.whitelistTabHost.textContent = hostname;
  el.whitelistTabHost.hidden = false;

  if (!waybackUrl) {
    el.tabActionNote.textContent = t(lang, 'tabAlreadyWayback');
    el.tabActionNote.hidden = false;
  } else {
    el.tabActionNote.textContent = '';
    el.tabActionNote.hidden = true;
  }
}

function buildSiteGroupsDom() {
  const fragment = document.createDocumentFragment();

  for (const group of SITE_GROUPS) {
    const groupSites = SITES.filter((site) => site.group === group.id);

    const card = document.createElement('section');
    card.className = 'group-card';
    card.dataset.groupId = group.id;

    const header = document.createElement('div');
    header.className = 'group-header';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'group-title-wrap';

    const title = document.createElement('h2');
    title.className = 'group-title';
    title.dataset.groupTitle = group.id;
    title.textContent = group.label;

    const count = document.createElement('span');
    count.className = 'group-count';
    count.dataset.groupCount = group.id;

    titleWrap.append(title, count);

    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'group-toggle-btn';
    toggleBtn.dataset.groupToggle = group.id;
    toggleBtn.addEventListener('click', () => handleGroupToggle(group.id));

    header.append(titleWrap, toggleBtn);

    const grid = document.createElement('div');
    grid.className = 'site-grid';

    for (const site of groupSites) {
      const label = document.createElement('label');
      label.className = 'site-item';
      label.title = site.name;
      label.dataset.siteLabel = site.id;

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.className = 'site-checkbox';
      checkbox.dataset.siteId = site.id;
      checkbox.addEventListener('change', () => {
        handleSiteToggle(site.id, checkbox.checked);
      });

      const nameSpan = document.createElement('span');
      nameSpan.className = 'site-name';
      nameSpan.dataset.siteName = site.id;
      nameSpan.textContent = site.name;

      label.append(checkbox, nameSpan);
      grid.appendChild(label);
    }

    card.append(header, grid);
    fragment.appendChild(card);
  }

  el.siteGroups.replaceChildren(fragment);
}

function renderGroups() {
  const lang = getLang();

  for (const group of SITE_GROUPS) {
    const groupSites = SITES.filter((site) => site.group === group.id);
    const groupLabel = getGroupLabel(lang, group);
    let enabledCount = 0;

    const titleEl = el.siteGroups.querySelector(`[data-group-title="${group.id}"]`);
    if (titleEl) {
      titleEl.textContent = groupLabel;
    }

    for (const site of groupSites) {
      const isEnabled = currentConfig.sites[site.id] !== false;
      if (isEnabled) enabledCount += 1;

      const localizedName = getSiteName(lang, site);
      const checkbox = el.siteGroups.querySelector(`input[data-site-id="${site.id}"]`);
      const label = el.siteGroups.querySelector(`label[data-site-label="${site.id}"]`);
      const nameSpan = el.siteGroups.querySelector(`[data-site-name="${site.id}"]`);
      if (checkbox) checkbox.checked = isEnabled;
      if (label) {
        label.classList.toggle('is-unchecked', !isEnabled);
        label.title = localizedName;
      }
      if (nameSpan) {
        nameSpan.textContent = localizedName;
      }
    }

    const countEl = el.siteGroups.querySelector(`[data-group-count="${group.id}"]`);
    if (countEl) {
      countEl.textContent = `${enabledCount}/${groupSites.length}`;
    }

    const toggleBtn = el.siteGroups.querySelector(`[data-group-toggle="${group.id}"]`);
    if (toggleBtn) {
      const allEnabled = enabledCount === groupSites.length;
      const btnText = t(lang, allEnabled ? 'groupClearAll' : 'groupSelectAll');
      toggleBtn.textContent = btnText;
      toggleBtn.setAttribute('aria-label', `${btnText} ${groupLabel}`);
    }
  }
}

function renderWhitelist() {
  const lang = getLang();
  const whitelist = currentConfig.whitelist || [];
  el.whitelistCount.textContent = String(whitelist.length);

  const fragment = document.createDocumentFragment();
  if (whitelist.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'whitelist-empty';
    empty.textContent = t(lang, 'whitelistEmpty');
    fragment.appendChild(empty);
  } else {
    for (const domain of whitelist) {
      const item = document.createElement('li');
      item.className = 'whitelist-item';

      const domainSpan = document.createElement('span');
      domainSpan.className = 'whitelist-domain';
      domainSpan.textContent = domain;
      domainSpan.title = domain;

      const removeTitle = t(lang, 'whitelistRemoveTitle', { domain });
      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'whitelist-remove';
      removeBtn.textContent = '×';
      removeBtn.setAttribute('aria-label', removeTitle);
      removeBtn.title = removeTitle;
      removeBtn.addEventListener('click', () => handleRemoveWhitelist(domain));

      item.append(domainSpan, removeBtn);
      fragment.appendChild(item);
    }
  }

  el.whitelistList.replaceChildren(fragment);
}

function renderAll() {
  if (!currentConfig) return;
  renderHeaderAndDate();
  renderTabActions();
  renderGroups();
  renderWhitelist();
}

async function persistAndSync(partial) {
  return enqueueOperation(async () => {
    currentConfig = await saveConfig(partial);
    const res = await sendRuntimeMessage({ type: 'SYNC_CONFIG' });
    if (res && res.ok === false && res.error) {
      showStatusMessage(t(getLang(), 'statusSyncError', { error: res.error }), 'error');
    }
    renderAll();
    return currentConfig;
  });
}

async function handleMasterToggle() {
  const enabled = el.masterToggle.checked;
  currentConfig = { ...currentConfig, enabled };
  renderHeaderAndDate();
  await persistAndSync({ enabled });
}

async function handleModeSwitch(targetMode) {
  const nextMode =
    targetMode === 'before' || targetMode === 'after'
      ? targetMode
      : currentConfig.mode === 'after'
        ? 'before'
        : 'after';

  currentConfig = { ...currentConfig, mode: nextMode };
  renderAll();
  await persistAndSync({ mode: nextMode });
  showStatusMessage(
    t(getLang(), nextMode === 'after' ? 'statusModeAfter' : 'statusModeBefore'),
    'success'
  );
}

async function handleLanguageToggle() {
  const currentLang = getLang();
  const nextLang = currentLang === 'zh' ? 'en' : 'zh';
  currentConfig = { ...currentConfig, language: nextLang };
  renderAll();
  await persistAndSync({ language: nextLang });
}

async function handleTamperWarningToggle() {
  const tamperWarning = el.tamperWarningToggle.checked;
  currentConfig = { ...currentConfig, tamperWarning };
  renderHeaderAndDate();
  await persistAndSync({ tamperWarning });
}

async function handleDateChange() {
  const raw = el.cutoffDate.value;
  if (!isValidCutoffDate(raw)) {
    showInlineFeedback(el.dateError, t(getLang(), 'dateError'), 'error');
    return;
  }
  showInlineFeedback(el.dateError, '');
  currentConfig = { ...currentConfig, cutoffDate: raw };
  renderHeaderAndDate();
  renderTabActions();
  await persistAndSync({ cutoffDate: raw });
}

async function handleResetDate() {
  showInlineFeedback(el.dateError, '');
  currentConfig = { ...currentConfig, cutoffDate: DEFAULT_CUTOFF_DATE };
  renderHeaderAndDate();
  renderTabActions();
  await persistAndSync({ cutoffDate: DEFAULT_CUTOFF_DATE });
}

async function handleWaybackClick() {
  if (!activeTab?.url) return;
  const waybackUrl = buildWaybackUrl(activeTab.url, currentConfig.cutoffDate);
  if (!waybackUrl) return;

  el.waybackBtn.disabled = true;
  const res = await sendRuntimeMessage({
    type: 'OPEN_WAYBACK',
    url: activeTab.url,
    tabIndex: activeTab.index,
  });
  if (res && res.ok === false) {
    el.waybackBtn.disabled = false;
    showStatusMessage(res.error || t(getLang(), 'statusWaybackError'), 'error');
    return;
  }
  window.close();
}

async function handleToggleCurrentSiteWhitelist() {
  if (!activeTab?.id || !activeTab?.url) return;
  el.whitelistTabBtn.disabled = true;

  const res = await sendRuntimeMessage({
    type: 'TOGGLE_CURRENT_SITE_WHITELIST',
    tabId: activeTab.id,
    url: activeTab.url,
  });

  if (!res || res.ok === false) {
    renderTabActions();
    showStatusMessage(res?.error || t(getLang(), 'statusWhitelistToggleError'), 'error');
    return;
  }

  if (res.config) {
    currentConfig = res.config;
  } else {
    currentConfig = await loadConfig();
  }
  renderAll();
  const modeName = currentConfig.mode === 'after' ? 'After AI' : 'Before AI';
  showStatusMessage(
    t(getLang(), res.whitelisted ? 'statusSitePaused' : 'statusSiteResumed', {
      modeName,
      host: res.hostname || '',
    }),
    'success'
  );
}

async function handleSiteToggle(siteId, checked) {
  const nextSites = { ...currentConfig.sites, [siteId]: checked };
  currentConfig = { ...currentConfig, sites: nextSites };
  renderGroups();
  await persistAndSync({ sites: nextSites });
}

async function handleGroupToggle(groupId) {
  const groupSites = SITES.filter((site) => site.group === groupId);
  const allEnabled = groupSites.every((site) => currentConfig.sites[site.id] !== false);
  const targetState = !allEnabled;

  const nextSites = { ...currentConfig.sites };
  for (const site of groupSites) {
    nextSites[site.id] = targetState;
  }
  currentConfig = { ...currentConfig, sites: nextSites };
  renderGroups();
  await persistAndSync({ sites: nextSites });
}

async function handleAddWhitelist(event) {
  event.preventDefault();
  const lang = getLang();
  const normalized = normalizeDomain(el.whitelistInput.value);
  if (!normalized) {
    showInlineFeedback(el.whitelistFeedback, t(lang, 'whitelistInvalidDomain'), 'error');
    return;
  }

  const existing = currentConfig.whitelist || [];
  if (existing.includes(normalized)) {
    el.whitelistInput.value = '';
    showInlineFeedback(
      el.whitelistFeedback,
      t(lang, 'whitelistAlreadyExists', { domain: normalized }),
      'success'
    );
    return;
  }

  showInlineFeedback(el.whitelistFeedback, '');
  const nextWhitelist = [...existing, normalized];
  currentConfig = { ...currentConfig, whitelist: nextWhitelist };
  el.whitelistInput.value = '';
  renderWhitelist();
  renderTabActions();
  await persistAndSync({ whitelist: nextWhitelist });
}

async function handleRemoveWhitelist(domain) {
  showInlineFeedback(el.whitelistFeedback, '');
  const nextWhitelist = (currentConfig.whitelist || []).filter((item) => item !== domain);
  currentConfig = { ...currentConfig, whitelist: nextWhitelist };
  renderWhitelist();
  renderTabActions();
  await persistAndSync({ whitelist: nextWhitelist });
}

function handleExportConfig() {
  clearStatusMessage();
  const payload = exportConfigPayload(currentConfig);
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const objectUrl = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = 'before-ai-config.json';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);

  showStatusMessage(t(getLang(), 'statusExported'), 'success');
}

async function handleImportFileChange(event) {
  const file = event.target.files?.[0];
  el.importFile.value = '';
  if (!file) return;

  clearStatusMessage();
  let parsed;
  try {
    const text = await file.text();
    parsed = JSON.parse(text);
  } catch {
    showStatusMessage(t(getLang(), 'statusImportBadJson'), 'error');
    return;
  }

  const validation = validateImportedConfig(parsed);
  if (!validation.ok) {
    showStatusMessage(
      t(getLang(), 'statusImportInvalid', { error: validation.error || 'Invalid schema' }),
      'error'
    );
    return;
  }

  await enqueueOperation(async () => {
    currentConfig = await saveConfig(validation.config);
    const res = await sendRuntimeMessage({ type: 'SYNC_CONFIG' });
    if (res && res.ok === false && res.error) {
      showStatusMessage(t(getLang(), 'statusImportedSyncError', { error: res.error }), 'error');
    } else {
      showStatusMessage(t(getLang(), 'statusImported'), 'success');
    }
    showInlineFeedback(el.dateError, '');
    showInlineFeedback(el.whitelistFeedback, '');
    renderAll();
  });
}

function bindEvents() {
  el.brandModeTrigger.addEventListener('click', () => handleModeSwitch());
  el.modeToggleBtn.addEventListener('click', () => handleModeSwitch());
  el.exitAfterAiBtn.addEventListener('click', () => handleModeSwitch('before'));
  el.langToggleBtn.addEventListener('click', handleLanguageToggle);
  el.masterToggle.addEventListener('change', handleMasterToggle);
  el.tamperWarningToggle.addEventListener('change', handleTamperWarningToggle);
  el.cutoffDate.addEventListener('change', handleDateChange);
  el.resetDateBtn.addEventListener('click', handleResetDate);
  el.waybackBtn.addEventListener('click', handleWaybackClick);
  el.whitelistTabBtn.addEventListener('click', handleToggleCurrentSiteWhitelist);
  el.whitelistForm.addEventListener('submit', handleAddWhitelist);
  el.exportBtn.addEventListener('click', handleExportConfig);
  el.importBtn.addEventListener('click', () => {
    el.importFile.click();
  });
  el.importFile.addEventListener('change', handleImportFileChange);
}

async function init() {
  buildSiteGroupsDom();
  bindEvents();

  const [config, tabs] = await Promise.all([
    loadConfig(),
    chrome.tabs.query({ active: true, currentWindow: true }).catch(() => []),
  ]);

  currentConfig = config;
  activeTab = tabs?.[0] || null;
  renderAll();
}

document.addEventListener('DOMContentLoaded', () => {
  init().catch((err) => {
    showStatusMessage(
      t(getLang(), 'statusInitError', { error: err?.message || 'Unknown error' }),
      'error'
    );
  });
});
