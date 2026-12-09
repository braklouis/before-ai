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

const el = {
  body: document.body,
  brandModeTrigger: document.getElementById('brand-mode-trigger'),
  brandTitle: document.getElementById('brand-title'),
  masterToggle: document.getElementById('master-toggle'),
  statusBadge: document.getElementById('status-badge'),
  statusSubtitle: document.getElementById('status-subtitle'),
  afterAiBanner: document.getElementById('after-ai-banner'),
  exitAfterAiBtn: document.getElementById('exit-after-ai-btn'),
  cutoffDate: document.getElementById('cutoff-date'),
  resetDateBtn: document.getElementById('reset-date-btn'),
  dateError: document.getElementById('date-error'),
  tamperWarningToggle: document.getElementById('tamper-warning-toggle'),
  waybackBtn: document.getElementById('wayback-btn'),
  waybackBtnLabel: document.getElementById('wayback-btn-label'),
  whitelistTabBtn: document.getElementById('whitelist-tab-btn'),
  whitelistTabLabel: document.getElementById('whitelist-tab-label'),
  whitelistTabHost: document.getElementById('whitelist-tab-host'),
  tabActionNote: document.getElementById('tab-action-note'),
  siteGroups: document.getElementById('site-groups'),
  whitelistCount: document.getElementById('whitelist-count'),
  whitelistForm: document.getElementById('whitelist-form'),
  whitelistInput: document.getElementById('whitelist-input'),
  whitelistFeedback: document.getElementById('whitelist-feedback'),
  whitelistList: document.getElementById('whitelist-list'),
  exportBtn: document.getElementById('export-btn'),
  importBtn: document.getElementById('import-btn'),
  importFile: document.getElementById('import-file'),
  modeToggleBtn: document.getElementById('mode-toggle-btn'),
  statusMessage: document.getElementById('status-message'),
};

let currentConfig = null;
let activeTab = null;
let saveQueue = Promise.resolve();
let statusTimer = null;

function enqueueOperation(fn) {
  saveQueue = saveQueue.then(fn, fn);
  return saveQueue;
}

async function sendRuntimeMessage(payload) {
  try {
    return await chrome.runtime.sendMessage(payload);
  } catch (err) {
    return { ok: false, error: err?.message || '与后台通信失败' };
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

function renderHeaderAndDate() {
  const { enabled, mode, cutoffDate, tamperWarning } = currentConfig;
  const isAfter = mode === 'after';

  el.body.classList.toggle('is-disabled', !enabled);
  el.body.classList.toggle('is-after-ai', isAfter);
  el.masterToggle.checked = Boolean(enabled);
  el.tamperWarningToggle.checked = tamperWarning !== false;

  el.brandTitle.textContent = isAfter ? 'After AI' : 'Before AI';
  el.statusBadge.textContent = !enabled ? '已暂停' : isAfter ? 'AI 彩蛋' : '运行中';
  el.statusSubtitle.textContent = isAfter
    ? `${getAfterDateRange(cutoffDate).start.iso} 之后`
    : `${cutoffDate} 之前`;

  el.afterAiBanner.hidden = !isAfter;
  el.modeToggleBtn.textContent = isAfter ? '↺ Before AI' : '✦ After AI';
  el.modeToggleBtn.classList.toggle('is-after', isAfter);

  if (el.cutoffDate.value !== cutoffDate) {
    el.cutoffDate.value = cutoffDate;
  }
  el.resetDateBtn.disabled = cutoffDate === DEFAULT_CUTOFF_DATE;
}

function renderTabActions() {
  const year = getSafeCutoffYear(currentConfig.cutoffDate);
  el.waybackBtnLabel.textContent = `用 ${year} 快照打开当前页`;

  const tabUrl = activeTab?.url || '';
  const parsedHttp = parseHttpTabUrl(tabUrl);
  const waybackUrl = buildWaybackUrl(tabUrl, currentConfig.cutoffDate);

  el.waybackBtn.disabled = !waybackUrl;

  if (!parsedHttp) {
    el.whitelistTabBtn.disabled = true;
    el.whitelistTabBtn.classList.remove('is-whitelisted');
    el.whitelistTabLabel.textContent = '当前页面不支持站点豁免';
    el.whitelistTabHost.textContent = '';
    el.whitelistTabHost.hidden = true;
    el.tabActionNote.textContent = '非普通网页标签页（如系统页或空白页）无法使用快照与豁免';
    el.tabActionNote.hidden = false;
    return;
  }

  const hostname = parsedHttp.hostname.toLowerCase();
  const whitelisted = isHostWhitelisted(hostname, currentConfig.whitelist);
  const modeName = currentConfig.mode === 'after' ? 'After AI' : 'Before AI';

  el.whitelistTabBtn.disabled = false;
  el.whitelistTabBtn.classList.toggle('is-whitelisted', whitelisted);
  el.whitelistTabLabel.textContent = whitelisted
    ? `恢复此站点的 ${modeName}`
    : `在此站点暂停 ${modeName}`;
  el.whitelistTabHost.textContent = hostname;
  el.whitelistTabHost.hidden = false;

  if (!waybackUrl) {
    el.tabActionNote.textContent = '当前已在 Wayback Machine 快照页面';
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
  for (const group of SITE_GROUPS) {
    const groupSites = SITES.filter((site) => site.group === group.id);
    let enabledCount = 0;

    for (const site of groupSites) {
      const isEnabled = currentConfig.sites[site.id] !== false;
      if (isEnabled) enabledCount += 1;

      const checkbox = el.siteGroups.querySelector(`input[data-site-id="${site.id}"]`);
      const label = el.siteGroups.querySelector(`label[data-site-label="${site.id}"]`);
      if (checkbox) checkbox.checked = isEnabled;
      if (label) label.classList.toggle('is-unchecked', !isEnabled);
    }

    const countEl = el.siteGroups.querySelector(`[data-group-count="${group.id}"]`);
    if (countEl) {
      countEl.textContent = `${enabledCount}/${groupSites.length}`;
    }

    const toggleBtn = el.siteGroups.querySelector(`[data-group-toggle="${group.id}"]`);
    if (toggleBtn) {
      const allEnabled = enabledCount === groupSites.length;
      toggleBtn.textContent = allEnabled ? '取消' : '全选';
      toggleBtn.setAttribute('aria-label', `${allEnabled ? '取消全选' : '全选'} ${group.label}`);
    }
  }
}

function renderWhitelist() {
  const whitelist = currentConfig.whitelist || [];
  el.whitelistCount.textContent = String(whitelist.length);

  const fragment = document.createDocumentFragment();
  if (whitelist.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'whitelist-empty';
    empty.textContent = '暂无豁免站点';
    fragment.appendChild(empty);
  } else {
    for (const domain of whitelist) {
      const item = document.createElement('li');
      item.className = 'whitelist-item';

      const domainSpan = document.createElement('span');
      domainSpan.className = 'whitelist-domain';
      domainSpan.textContent = domain;
      domainSpan.title = domain;

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'whitelist-remove';
      removeBtn.textContent = '×';
      removeBtn.setAttribute('aria-label', `移除 ${domain}`);
      removeBtn.title = `移除 ${domain}`;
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
      showStatusMessage(`同步规则失败：${res.error}`, 'error');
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
    nextMode === 'after'
      ? '✦ After AI 彩蛋已开启：只看 AI 时代之后'
      : '已切换回 Before AI 怀旧时间锁',
    'success'
  );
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
    showInlineFeedback(el.dateError, '请输入 1990-01-01 至 2099-12-31 的有效日期', 'error');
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
    showStatusMessage(res.error || '无法打开 Wayback 快照', 'error');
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
    showStatusMessage(res?.error || '切换当前站点状态失败', 'error');
    return;
  }

  if (res.config) {
    currentConfig = res.config;
  } else {
    currentConfig = await loadConfig();
  }
  renderAll();
  showStatusMessage(
    res.whitelisted
      ? `已在 ${res.hostname || '当前站点'} 暂停 Before AI`
      : `已恢复 ${res.hostname || '当前站点'} 的 Before AI`,
    'success',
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
  const normalized = normalizeDomain(el.whitelistInput.value);
  if (!normalized) {
    showInlineFeedback(el.whitelistFeedback, '请输入有效域名（例如 example.com）', 'error');
    return;
  }

  const existing = currentConfig.whitelist || [];
  if (existing.includes(normalized)) {
    el.whitelistInput.value = '';
    showInlineFeedback(el.whitelistFeedback, `${normalized} 已在豁免列表中`, 'success');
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

  showStatusMessage('已导出配置 before-ai-config.json', 'success');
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
    showStatusMessage('导入失败：JSON 文件格式无效', 'error');
    return;
  }

  const validation = validateImportedConfig(parsed);
  if (!validation.ok) {
    showStatusMessage(`导入失败：${validation.error || '配置结构无效'}`, 'error');
    return;
  }

  await enqueueOperation(async () => {
    currentConfig = await saveConfig(validation.config);
    const res = await sendRuntimeMessage({ type: 'SYNC_CONFIG' });
    if (res && res.ok === false && res.error) {
      showStatusMessage(`配置已导入，但后台同步失败：${res.error}`, 'error');
    } else {
      showStatusMessage('配置已导入并生效', 'success');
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
    showStatusMessage(`初始化失败：${err?.message || '未知错误'}`, 'error');
  });
});
