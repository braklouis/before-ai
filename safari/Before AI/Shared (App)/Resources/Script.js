const COPY = {
    en: {
        langBtn: '中文',
        heroSubtitle: 'Lock your web search, academic lookup, Wikipedia, and snapshots to before ChatGPT (2022-11-29).',
        macUnknown: 'You can turn on Before AI in Safari Settings → Extensions.',
        macOn: 'Before AI is currently enabled in Safari.',
        macOff: 'Before AI is currently off. Enable it in Safari Extensions.',
        iosSettingsBtn: 'Open iOS Settings',
        macPrefsBtn: 'Open Safari Extensions Settings…',
        iosGuideTitle: 'How to Enable on iPhone & iPad',
        iosSteps: [
            'Open <strong>Settings</strong> → <strong>Apps</strong> → <strong>Safari</strong> → <strong>Extensions</strong> → <strong>Before AI</strong>.',
            'Turn on <strong>Allow Extension</strong>.',
            'Under Permissions, set websites to <strong>Allow</strong> (for search engines &amp; Wikipedia).',
            'Open <strong>Safari</strong>, tap the <strong>Extensions icon</strong> in the address bar, and choose <strong>Before AI</strong> to set your cutoff date, exempt sites, or try the blue <strong>After AI</strong> mode.'
        ],
        macGuideTitle: 'How to Enable on Mac',
        macSteps: [
            'Click <strong>Open Safari Extensions Settings…</strong> above.',
            'Check the box next to <strong>Before AI</strong>.',
            'Allow site permissions when prompted, then click the <strong>Before AI</strong> toolbar icon in Safari.'
        ],
        featuresTitle: 'What It Locks',
        features: [
            '<strong>12 Search Engines (All iOS Safari Engines)</strong>: Google, Bing, DuckDuckGo, Baidu, Ecosia, Yandex, Kagi, Brave + 1-tap switch bar on Yahoo, Sogou, 360 Search &amp; Qwant',
            '<strong>9 Academic Databases</strong>: Google Scholar, Semantic Scholar, arXiv, PubMed, IEEE, ACM, Springer, JSTOR, OpenAlex',
            '<strong>Wikipedia Time-Travel</strong>: Automatically loads the last revision before your cutoff date',
            '<strong>Communities &amp; Wayback</strong>: YouTube, GitHub, StackOverflow, Reddit, Hacker News + 1-tap Wayback Machine snapshots',
            '<strong>Tamper Warning &amp; After AI</strong>: Flags pages updated after your cutoff date, plus an optional blue After AI mode'
        ],
        privacyTitle: '100% Local & Private',
        privacyBody: 'No accounts, no analytics, no remote tracking servers. All rules and settings stay strictly on your device.'
    },
    zh: {
        langBtn: 'EN',
        heroSubtitle: '将网页搜索、学术检索、维基百科与历史快照锁定在 ChatGPT 发布前（默认 2022-11-29）。',
        macUnknown: '请在 Safari「设置 → 扩展」中勾选启用 Before AI。',
        macOn: 'Before AI 当前已在 Safari 中启用。',
        macOff: 'Before AI 当前未启用，请在 Safari 扩展设置中开启。',
        iosSettingsBtn: '打开 iOS 系统设置',
        macPrefsBtn: '打开 Safari 扩展设置…',
        iosGuideTitle: '如何在 iPhone / iPad 上开启',
        iosSteps: [
            '打开手机 <strong>设置</strong> → <strong>App</strong> → <strong>Safari 浏览器</strong> → <strong>扩展</strong> → <strong>Before AI</strong>。',
            '开启 <strong>允许扩展</strong>。',
            '在网站权限中将其设为 <strong>允许</strong>（用于搜索引擎与维基百科）。',
            '打开 <strong>Safari</strong>，点击地址栏旁的 <strong>扩展图标</strong> 选择 <strong>Before AI</strong>，即可设置截止日期、豁免站点或体验蓝色 <strong>After AI</strong> 彩蛋模式。'
        ],
        macGuideTitle: '如何在 Mac 上开启',
        macSteps: [
            '点击上方 <strong>打开 Safari 扩展设置…</strong>。',
            '勾选列表中的 <strong>Before AI</strong>。',
            '按提示允许站点访问权限后，即可点击 Safari 工具栏图标使用。'
        ],
        featuresTitle: '核心能力',
        features: [
            '<strong>12 大搜索引擎（全兼容 iOS Safari 内置引擎）</strong>：Google、Bing、DuckDuckGo、百度、Ecosia、Yandex、Kagi、Brave，并在 Yahoo、搜狗、360搜索、Qwant 提供一键时间锁切换条',
            '<strong>9 大学术数据库</strong>：Google Scholar、Semantic Scholar、arXiv、PubMed、IEEE、ACM、Springer、JSTOR、OpenAlex',
            '<strong>Wikipedia 历史穿越</strong>：自动跳转至截止日期前的最后历史修订版',
            '<strong>内容社区与快照</strong>：支持 YouTube、GitHub、StackOverflow、Reddit、Hacker News 及一键 Wayback 历史快照',
            '<strong>篡改预警与 After AI</strong>：识别标称旧日期但后期改写的网页，并内置蓝色 After AI 反转彩蛋模式'
        ],
        privacyTitle: '100% 本地隐私运行',
        privacyBody: '无账号系统、无埋点统计、无远程服务器上传，所有规则与偏好配置均保存在本机。'
    }
};

let currentLang = (navigator.language || 'en').toLowerCase().startsWith('zh') ? 'zh' : 'en';

function applyLanguage(lang) {
    currentLang = lang === 'zh' ? 'zh' : 'en';
    const d = COPY[currentLang];
    document.documentElement.lang = currentLang === 'zh' ? 'zh-CN' : 'en';

    document.getElementById('lang-btn').textContent = d.langBtn;
    document.getElementById('hero-subtitle').textContent = d.heroSubtitle;
    document.getElementById('mac-unknown').textContent = d.macUnknown;
    document.getElementById('mac-on').textContent = d.macOn;
    document.getElementById('mac-off').textContent = d.macOff;
    document.getElementById('ios-settings-btn').textContent = d.iosSettingsBtn;
    document.getElementById('mac-prefs-btn').textContent = d.macPrefsBtn;
    document.getElementById('ios-guide-title').textContent = d.iosGuideTitle;
    document.getElementById('mac-guide-title').textContent = d.macGuideTitle;
    document.getElementById('features-title').textContent = d.featuresTitle;
    document.getElementById('privacy-title').textContent = d.privacyTitle;
    document.getElementById('privacy-body').textContent = d.privacyBody;

    d.iosSteps.forEach((html, idx) => {
        const el = document.getElementById(`ios-step-${idx + 1}`);
        if (el) el.innerHTML = html;
    });
    d.macSteps.forEach((html, idx) => {
        const el = document.getElementById(`mac-step-${idx + 1}`);
        if (el) el.innerHTML = html;
    });
    d.features.forEach((html, idx) => {
        const el = document.getElementById(`feat-${idx + 1}`);
        if (el) el.innerHTML = html;
    });
}

function show(platform, enabled) {
    document.body.classList.add(`platform-${platform}`);
    if (typeof enabled === 'boolean') {
        document.body.classList.toggle('state-on', enabled);
        document.body.classList.toggle('state-off', !enabled);
    } else {
        document.body.classList.remove('state-on', 'state-off');
    }
}

document.getElementById('lang-btn')?.addEventListener('click', () => {
    applyLanguage(currentLang === 'zh' ? 'en' : 'zh');
});

document.getElementById('mac-prefs-btn')?.addEventListener('click', () => {
    webkit.messageHandlers.controller.postMessage('open-preferences');
});

document.getElementById('ios-settings-btn')?.addEventListener('click', () => {
    webkit.messageHandlers.controller.postMessage('open-settings');
});

applyLanguage(currentLang);
