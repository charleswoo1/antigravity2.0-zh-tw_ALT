const fs = require('fs');
const path = require('path');
const child_process = require('child_process');
const crypto = require('crypto');
const asar = require('@electron/asar');
const {
    getCompatibilityEntry,
    getVerifiedVersions,
    isVerifiedVersion,
    loadCompatibilityProfile
} = require('./compatibility');

const PROJECT_ID = 'antigravity2-zh-hant-tw';
const PROJECT_NAME = 'Antigravity 2.0 繁體中文 ALT 版';
const PRODUCT_NAME_EN = 'Antigravity 2.0 Traditional Chinese ALT';
const EDITION = 'ALT';
const ENGINE_VERSION = '2.40.0-alt.1';
const OFFICIAL_UNPACK_DIR = 'node_modules/chrome-devtools-mcp';
const SIGNATURE = 'ZH-HANT-TW';

const SIGNATURE_START = '/* --- ANTIGRAVITY ZH-HANT-TW LOCALIZATION START --- */';
const SIGNATURE_END = '/* --- ANTIGRAVITY ZH-HANT-TW LOCALIZATION END --- */';

function sha256File(filePath) {
    return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function reportEngineError(options, code, message, details = {}) {
    console.error(`[錯誤] ${message}`);
    if (options && typeof options.onError === 'function') {
        options.onError({ code, message, modified: false, ...details });
    }
}

function isAuditApprovedCandidate(asarPath, version, auditReport) {
    return Boolean(auditReport &&
        auditReport.status === 'PASS' &&
        auditReport.noMutation === true &&
        auditReport.upstreamVersion === version &&
        auditReport.archive &&
        auditReport.archive.sha256 === sha256File(asarPath));
}

function resolveAsarCli() {
    const candidates = [
        path.join(__dirname, 'node_modules', '@electron', 'asar', 'bin', 'asar.mjs'),
        path.join(__dirname, 'node_modules', '@electron', 'asar', 'bin', 'asar.js')
    ];
    for (const localAsarPath of candidates) {
        if (fs.existsSync(localAsarPath)) return localAsarPath;
    }
    return null;
}

function runAsarCommand(action, args) {
    const asarCli = resolveAsarCli();
    if (!asarCli) {
        console.error('[錯誤] 找不到本地 @electron/asar CLI。');
        console.error('  發行套件可能不完整，請重新下載 ALT 安裝程式。');
        return { success: false, stdout: '', stderr: '內建 @electron/asar 不存在' };
    }

    const nodeExe = process.execPath;
    const cmd = `"${nodeExe}" "${asarCli}" ${action} ${args.map(a => `"${a}"`).join(' ')}`;
    return runCommandSync(cmd);
}

function inspectAsar(asarPath) {
    try {
        asar.uncache(asarPath);
        const packageJson = JSON.parse(asar.extractFile(asarPath, 'package.json').toString('utf-8'));
        const preload = asar.extractFile(asarPath, path.join('dist', 'preload.js')).toString('utf-8');
        let wizardPresent = false;
        let wizardLocalized = false;
        try {
            const wizardPreload = asar.extractFile(
                asarPath,
                path.join('dist', 'ideInstall', 'wizardPreload.js')
            ).toString('utf-8');
            wizardPresent = true;
            wizardLocalized = wizardPreload.includes(SIGNATURE_START) && wizardPreload.includes(SIGNATURE_END);
        } catch (e) {}
        return {
            version: packageJson.version || '',
            localized: preload.includes(SIGNATURE_START) && preload.includes(SIGNATURE_END),
            wizardPresent,
            wizardLocalized
        };
    } catch (e) {
        return { version: '', localized: false, error: e.message };
    }
}

function createOrRefreshBackup(asarPath, bakPath) {
    const current = inspectAsar(asarPath);
    if (!current.version) {
        console.error(`[錯誤] 無法讀取目前 app.asar 的版本：${current.error || '未知錯誤'}`);
        return false;
    }

    if (current.localized && !fs.existsSync(bakPath)) {
        console.error('[錯誤] 目前 app.asar 已含中文化內容，但找不到官方備份。');
        console.error('  請先重新安裝或更新 Antigravity，以取得官方 app.asar 後再執行。');
        return false;
    }

    if (fs.existsSync(bakPath)) {
        const backup = inspectAsar(bakPath);
        if (backup.version === current.version && !backup.localized) {
            console.log(`[備份] 已有相同版本的官方備份（Antigravity ${backup.version}），本次沿用。`);
            return true;
        }

        if (current.localized) {
            console.error(`[錯誤] 目前 app.asar 已中文化，但既有備份版本不符（目前 ${current.version}，備份 ${backup.version || '無法辨識'}）。`);
            console.error('  為避免以中文化檔案覆蓋官方備份，請先更新或重新安裝 Antigravity。');
            return false;
        }

        console.log(`[備份] 偵測到版本變更（${backup.version || '未知'} → ${current.version}），正在更新官方備份...`);
    } else {
        console.log(`[備份] 正在建立 Antigravity ${current.version} 官方 app.asar 備份...`);
    }

    try {
        fs.copyFileSync(asarPath, bakPath);
        const verified = inspectAsar(bakPath);
        if (verified.version !== current.version || verified.localized) {
            console.error('[錯誤] 備份驗證失敗。');
            return false;
        }
        console.log('[備份] 備份完成並已驗證版本。');
        return true;
    } catch (e) {
        console.error(`[錯誤] 備份失敗：${e.message}`);
        return false;
    }
}

function injectTranslationFile(filePath, label, translationJs) {
    if (!fs.existsSync(filePath)) return false;
    const original = fs.readFileSync(filePath, 'utf-8');
    const cleaned = cleanJsContent(original);
    fs.writeFileSync(filePath, cleaned + '\n' + translationJs, 'utf-8');
    const verified = fs.readFileSync(filePath, 'utf-8');
    if (!verified.includes(SIGNATURE_START) || !verified.includes(SIGNATURE_END)) {
        throw new Error(`${label} 中文化注入驗證失敗`);
    }
    console.log(`[修改] ${label} 注入完成。`);
    return true;
}

function replaceArchiveSafely(newAsarPath, asarPath, options = {}) {
    const previousPath = `${asarPath}.pre-localization`;
    if (fs.existsSync(previousPath)) {
        throw new Error(`偵測到未處理的交易檔案：${previousPath}`);
    }
    if (!fs.existsSync(asarPath)) throw new Error(`找不到要替換的 archive：${asarPath}`);
    const originalHash = sha256File(asarPath);

    fs.renameSync(asarPath, previousPath);
    try {
        if (options.faultInjection === 'after-original-move') throw new Error('fault injection: after-original-move');
        fs.renameSync(newAsarPath, asarPath);
        if (options.faultInjection === 'after-replacement') throw new Error('fault injection: after-replacement');
        if (!fs.existsSync(asarPath)) throw new Error('替換後找不到 app.asar');
        if (typeof options.validateReplacement === 'function' && !options.validateReplacement(asarPath)) {
            throw new Error('替換後完整性驗證失敗');
        }
        if (options.faultInjection === 'post-verification') throw new Error('fault injection: post-verification');
        fs.unlinkSync(previousPath);
    } catch (e) {
        if (fs.existsSync(asarPath)) fs.unlinkSync(asarPath);
        if (fs.existsSync(previousPath)) fs.renameSync(previousPath, asarPath);
        if (!fs.existsSync(asarPath) || sha256File(asarPath) !== originalHash) {
            throw new Error(`${e.message}; 緊急 rollback 完整性驗證失敗`);
        }
        throw e;
    }
}

function checkEnvironment() {
    const asarCli = resolveAsarCli();
    if (!asarCli) {
        console.error('');
        console.error('╔══════════════════════════════════════════════════════════╗');
        console.error('║  [環境檢查] 找不到內建 @electron/asar CLI                ║');
        console.error('║                                                          ║');
        console.error('║  發行套件可能不完整，請重新下載 ALT 安裝程式。            ║');
        console.error('╚══════════════════════════════════════════════════════════╝');
        console.error('');
        return false;
    }
    console.log(`[環境檢查] 本地 asar CLI 已就緒：${asarCli}`);
    return true;
}

function normalizeText(text) {
    if (!text) return '';
    return text
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/[\u2018\u2019]/g, "'")
        .replace(/[\u201C\u201D]/g, '"');
}

function loadDictionary() {
    const totalMap = {};
    const dictsDir = path.join(__dirname, 'dicts');

    if (!fs.existsSync(dictsDir)) {
        console.warn(`[警告] 找不到字典目錄：${dictsDir}`);
        return totalMap;
    }

    const files = fs.readdirSync(dictsDir).filter(file => file.endsWith('.json')).sort();

    for (const file of files) {
        try {
            const filePath = path.join(dictsDir, file);
            const fileContent = fs.readFileSync(filePath, 'utf-8');
            const data = JSON.parse(fileContent);

            for (const [k, v] of Object.entries(data)) {
                const normK = normalizeText(k);
                if (normK) totalMap[normK] = v;
            }
        } catch (e) {
            console.warn(`[警告] 無法讀取字典檔：${file}`);
            console.warn(e.message);
        }
    }

    return totalMap;
}

function generateJs() {
    const fullDict = loadDictionary();
    const longEntries = Object.entries(fullDict).sort((a, b) => b[0].length - a[0].length);

    const dictJson = JSON.stringify(fullDict, null, 4);
    const entriesJson = JSON.stringify(longEntries);

    const jsSource = `${SIGNATURE_START}
(() => {
    if (window.__ANTIGRAVITY_ZH_TW_LOADED__) return;
    window.__ANTIGRAVITY_ZH_TW_LOADED__ = true;

    const injectStyle = () => {
        if (!document.getElementById('ag-zh-hant-tooltip-style')) {
            const style = document.createElement('style');
            style.id = 'ag-zh-hant-tooltip-style';
            style.textContent = \`
                .react-tooltip-content-wrapper:not([data-ag-tooltip-ready="true"]),
                [class*="react-tooltip" i]:not([data-ag-tooltip-ready="true"]) {
                    visibility: hidden !important;
                    opacity: 0 !important;
                }
            \`;
            const parent = document.head || document.documentElement;
            if (parent) parent.appendChild(style);
        }
    };
    injectStyle();

    const map = new Map(Object.entries(DICT_PLACEHOLDER));
    const lowerMap = new Map();
    for (const [k, v] of map.entries()) lowerMap.set(k.toLowerCase(), v);

    const splitMap = new Map();
    let maxSplitKeyLength = 0;
    for (const [key, translated] of map.entries()) {
        if (key.length >= 12 && key !== translated) {
            splitMap.set(key.replace(/\\s+/g, '').toLowerCase(), translated);
            maxSplitKeyLength = Math.max(maxSplitKeyLength, key.length);
        }
    }

    const longEntries = REPLACEMENT_ENTRIES_PLACEHOLDER;
    const done = new WeakSet();

    const tooltipPortalSelectors = [
        '.react-tooltip-content-wrapper', '[class*="react-tooltip" i]',
        '[role="tooltip"]', '[data-radix-popper-content-wrapper]',
        '[data-radix-tooltip-content]', '[data-slot="tooltip-content"]',
        '[data-side][data-align]', '.tooltip', '.Tooltip',
        '.tooltip-content', '.tooltipContent', '.popover',
        '.popover-content', '.PopoverContent'
    ];

    const BLOCKED_CLASSES = ['monaco-editor', 'editor-container', 'terminal', 'output-view', 'debug-console', 'code-view', 'artifact-container', 'suggest-widget'];
    const BLOCKED_TAGS = ['SCRIPT', 'STYLE', 'CODE', 'PRE', 'INPUT', 'TEXTAREA', 'SVG', 'CANVAS', 'SYMBOL', 'PATH'];

    function norm(s) {
        if (!s) return '';
        return s.replace(/\\s+/g, ' ').replace(/[\\u2018\\u2019]/g, "'").replace(/[\\u201C\\u201D]/g, '"').trim();
    }

    function isInBlockedZone(node) {
        let curr = node.nodeType === Node.TEXT_NODE ? node.parentElement : node;

        while (curr) {
            if (curr.nodeType === Node.ELEMENT_NODE) {
                const tag = curr.tagName.toUpperCase();
                if (BLOCKED_TAGS.includes(tag)) return true;
                const editable = curr.getAttribute('contenteditable');
                if (editable !== null && editable.toLowerCase() !== 'false') return true;

                const className = curr.className || '';
                if (typeof className === 'string' && BLOCKED_CLASSES.some(cls => className.includes(cls))) {
                    return true;
                }
            }

            curr = curr.parentElement || (curr.parentNode && curr.parentNode.host);
        }

        return false;
    }

    function translateUsageDuration(value) {
        const units = { day: '天', days: '天', hour: '小時', hours: '小時', minute: '分鐘', minutes: '分鐘', second: '秒', seconds: '秒' };
        const parts = value.split(/,\\s*|\\s+and\\s+/i);
        const translated = [];
        for (const part of parts) {
            const match = part.trim().match(/^(\\d+)\\s+(days?|hours?|minutes?|seconds?)$/i);
            if (!match) return null;
            translated.push(match[1] + ' ' + units[match[2].toLowerCase()]);
        }
        return translated.length ? translated.join('、') : null;
    }

    function translateString(originalVal) {
        if (!originalVal || typeof originalVal !== 'string') return originalVal;
        const valNorm = norm(originalVal);
        if (!valNorm) return originalVal;
        
        const valLower = valNorm.toLowerCase();
        let newVal = originalVal;

        if (map.has(valNorm)) {
            newVal = map.get(valNorm);
        } else if (lowerMap.has(valLower)) {
            newVal = lowerMap.get(valLower);
        } else {
            for (const [key, translated] of longEntries) {
                if (key.length > 20 && valNorm.includes(key)) {
                    newVal = newVal.split(key).join(translated);
                }
            }
        }
        if (newVal === originalVal) {
            const usageMatch = valNorm.match(/^You have used some of your (weekly|5-hour) limit, it will fully refresh in (.+)\\.$/i);
            if (usageMatch) {
                const duration = translateUsageDuration(usageMatch[2]);
                if (duration) {
                    const limit = usageMatch[1].toLowerCase() === 'weekly' ? '每週' : '五小時';
                    newVal = '您已使用部分' + limit + '用量，將於 ' + duration + '後完全重置。';
                }
            }
        }
        if (newVal === originalVal) {
            const deleteProjectMatch = valNorm.match(/^Permanently delete (.+?) including (\\d+) active conversations? and (\\d+) archived conversations?\\.$/);
            if (deleteProjectMatch) {
                newVal = '永久刪除 ' + deleteProjectMatch[1] + '，包括 ' + deleteProjectMatch[2] + ' 個進行中對話以及 ' + deleteProjectMatch[3] + ' 個已封存對話。';
            } else {
                const deleteProjectPrefixMatch = valNorm.match(/^Permanently delete (.+)$/);
                const activeConversationsMatch = valNorm.match(/^(\\d+) active conversations?$/);
                const archivedConversationsMatch = valNorm.match(/^(\\d+) archived conversations?$/);

                if (deleteProjectPrefixMatch) {
                    newVal = '永久刪除 ' + deleteProjectPrefixMatch[1];
                } else if (activeConversationsMatch) {
                    newVal = activeConversationsMatch[1] + ' 個進行中對話';
                } else if (archivedConversationsMatch) {
                    newVal = archivedConversationsMatch[1] + ' 個已封存對話';
                } else if (valNorm === 'including') {
                    newVal = '，包括';
                } else if (valNorm === 'and') {
                    newVal = '以及';
                }
            }
        }
        if (newVal === originalVal) {
            const breakdownMatch = valNorm.match(/^Show (\\d+) breakdowns?$/i);
            const showMoreMatch = valNorm.match(/^Show (\\d+) More$/i);
            const toolsCountMatch = valNorm.match(/^(\\d+) tools?$/i);
            const demotedMatch = valNorm.match(/^(\\d+) demoted$/i);
            const excludedMatch = valNorm.match(/^(\\d+) excluded$/i);
            const toolsExcludedMatch = valNorm.match(/^(\\d+) tools? excluded$/i);
            const ruleDemoteTooltipMatch = valNorm.match(/^Exceeded the rules token budget\\. Full rule content \\(([\\d,]+) tokens\\) was replaced with a lightweight file-path pointer in context\\.$/i);
            const mcpAllExcludedTooltipMatch = valNorm.match(/^All tools in this MCP server \\(([\\d,]+) tokens\\) exceeded the customization budget and were excluded from context\\.$/i);
            const mcpSomeExcludedTooltipMatch = valNorm.match(/^(\\d+) tools? in this MCP server \\(([\\d,]+) tokens\\) exceeded the customization budget and were excluded from context\\.$/i);
            const customExcludedTooltipMatch = valNorm.match(/^Exceeded the customization token budget \\(([\\d,]+) tokens\\) and was excluded from context\\.$/i);
            const rulesBudgetExceededMatch = valNorm.match(/^(\\d+) rules? exceeded the rules budget and (?:was|were) demoted from full inline content to a file-path pointer\\.$/i);
            const itemsBudgetExceededMatch = valNorm.match(/^(\\d+) items? in (.+?) exceeded the customization budget and (?:was|were) excluded from context\\.$/i);

            if (breakdownMatch) {
                newVal = '顯示 ' + breakdownMatch[1] + ' 個明細';
            } else if (showMoreMatch) {
                newVal = '再顯示 ' + showMoreMatch[1] + ' 個項目';
            } else if (toolsCountMatch) {
                newVal = toolsCountMatch[1] + ' 個工具';
            } else if (demotedMatch) {
                newVal = demotedMatch[1] + ' 個已降級';
            } else if (excludedMatch) {
                newVal = excludedMatch[1] + ' 個已排除';
            } else if (toolsExcludedMatch) {
                newVal = toolsExcludedMatch[1] + ' 個工具已排除';
            } else if (ruleDemoteTooltipMatch) {
                newVal = '超出規則 Token 預算。完整規則內容 (' + ruleDemoteTooltipMatch[1] + ' 個 Token) 已在上下文中替換為輕量級檔案路徑指標。';
            } else if (mcpAllExcludedTooltipMatch) {
                newVal = '此 MCP 伺服器中的所有工具 (' + mcpAllExcludedTooltipMatch[1] + ' 個 Token) 超出自訂項目預算，已自上下文排除。';
            } else if (mcpSomeExcludedTooltipMatch) {
                newVal = '此 MCP 伺服器中的 ' + mcpSomeExcludedTooltipMatch[1] + ' 個工具 (' + mcpSomeExcludedTooltipMatch[2] + ' 個 Token) 超出自訂項目預算，已自上下文排除。';
            } else if (customExcludedTooltipMatch) {
                newVal = '超出自訂項目 Token 預算 (' + customExcludedTooltipMatch[1] + ' 個 Token)，已自上下文排除。';
            } else if (rulesBudgetExceededMatch) {
                newVal = rulesBudgetExceededMatch[1] + ' 個規則超出規則預算，已由完整內嵌內容降級為檔案路徑指標。';
            } else if (itemsBudgetExceededMatch) {
                const label = translateString(itemsBudgetExceededMatch[2]);
                newVal = label + ' 中的 ' + itemsBudgetExceededMatch[1] + ' 個項目超出自訂項目預算，已自上下文排除。';
            }
        }
        return newVal;
    }

    function translateSidebarAge(node, value) {
        const badge = node.parentElement;
        if (!badge?.matches?.('span[data-screenshot-volatile].tabular-nums') ||
            !badge.closest('[data-testid="conversation-row-sidebar"]')) return value;
        const age = norm(value);
        if (age === 'now') return '剛剛';
        const match = age.match(/^(?:(about|over|almost|less than) )?(\\d+)(mo|[mhdwy])$/);
        if (!match) return value;
        const units = { m: '分鐘', h: '小時', d: '天', w: '週', mo: '個月', y: '年' };
        const qualifiers = { about: '約 ', over: '超過 ', almost: '將近 ', 'less than': '不到 ' };
        return (qualifiers[match[1]] || '') + match[2] + ' ' + units[match[3]] + '前';
    }

    function translateVolumeSliderLabel(el) {
        if (!el.matches?.('input[type="range"]:not([contenteditable])') || !el.closest('[role="dialog"]')) return;
        if (BLOCKED_CLASSES.some(cls => el.className.includes(cls)) || isInBlockedZone(el.parentElement)) return;
        const label = el.getAttribute('aria-label');
        if (label === 'Voice volume' || label === 'Chime volume') {
            el.setAttribute('aria-label', map.get(label));
        }
    }

    function translateAttributes(el) {
        if (!el || el.nodeType !== Node.ELEMENT_NODE) return;
        const tag = el.tagName.toUpperCase();
        if (tag === 'INPUT') translateVolumeSliderLabel(el);
        if (BLOCKED_TAGS.includes(tag)) return;
        if (isInBlockedZone(el)) return;

        for (const attr of ['placeholder', 'title', 'aria-label']) {
            const v = el.getAttribute(attr);
            if (!v) continue;
            const t = norm(v);
            if (map.has(t)) {
                el.setAttribute(attr, map.get(t));
            } else if (lowerMap.has(t.toLowerCase())) {
                el.setAttribute(attr, lowerMap.get(t.toLowerCase()));
            } else if (tag === 'BUTTON' && (attr === 'title' || attr === 'aria-label')) {
                const add = t.match(/^Add shortcut for (.+)$/);
                const assigned = t.match(/^(Shortcut|Remove shortcut) (.+?) for (.+)$/);
                const action = add?.[1] || assigned?.[3];
                const label = action && lowerMap.get(action.toLowerCase());
                if (!label) continue;
                const shortcutLabel = add ? '為「' + label + '」新增快速鍵'
                    : assigned[1] === 'Remove shortcut' ? '移除「' + label + '」的快速鍵 ' + assigned[2]
                    : '「' + label + '」的快速鍵 ' + assigned[2];
                el.setAttribute(attr, shortcutLabel);
            }
        }
    }

    function sweepAttributes(root) {
        if (!root || !root.querySelectorAll) return;
        const els = root.querySelectorAll('[title], [aria-label], [placeholder]');
        for (const el of els) {
            translateAttributes(el);
        }
    }

    function translateSplitTextElement(el) {
        if (!el || el.nodeType !== Node.ELEMENT_NODE) return false;
        if (isInBlockedZone(el)) return false;
        if (el.matches && el.matches('button, input, textarea, select, option, [role="button"], [contenteditable="true"]')) return false;
        if (el.querySelector('button, input, textarea, select, option, a, svg, canvas, [contenteditable]')) return false;

        const normalized = norm(el.textContent || '');
        if (normalized.length < 12 || normalized.length > maxSplitKeyLength) return false;
        const translated = map.get(normalized) || lowerMap.get(normalized.toLowerCase()) || splitMap.get(normalized.replace(/\\s+/g, '').toLowerCase());
        if (!translated || translated === normalized) return false;

        const textNodes = [];
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
            const current = walker.currentNode;
            if (!current.nodeValue || !current.nodeValue.trim()) continue;
            if (isInBlockedZone(current)) return false;
            textNodes.push(current);
        }

        if (textNodes.length < 2 || textNodes.length > 4) return false;

        textNodes[0].nodeValue = translated;
        done.add(textNodes[0]);
        setTimeout(() => done.delete(textNodes[0]), 1000);

        for (let i = 1; i < textNodes.length; i++) {
            textNodes[i].nodeValue = '';
            done.add(textNodes[i]);
            setTimeout(() => done.delete(textNodes[i]), 1000);
        }

        return true;
    }

    function hasTranslatableEnglishText(node) {
        if (!node) return false;
        const text = node.textContent || '';
        if (!text) return false;
        
        for (const [key, translated] of map.entries()) {
            if (key.length >= 3 && key !== translated && text.includes(key)) {
                return true;
            }
        }
        for (const [key, translated] of longEntries) {
            if (key.length >= 3 && key !== translated && text.includes(key)) {
                return true;
            }
        }
        return false;
    }

    function translateTooltipNodeWithReadyCheck(node, attempt = 1) {
        try {
            translateNode(node);
            translateAttributes(node);
            sweepAttributes(node);
        } finally {
            try {
                if (node.nodeType === Node.ELEMENT_NODE) {
                    const checkAndSetReady = () => {
                        let hasEnglish = false;
                        if (node.matches && node.matches('.react-tooltip-content-wrapper, [class*="react-tooltip" i]')) {
                            if (hasTranslatableEnglishText(node)) hasEnglish = true;
                        } else {
                            const subTooltips = node.querySelectorAll('.react-tooltip-content-wrapper, [class*="react-tooltip" i]');
                            for (const t of subTooltips) {
                                if (hasTranslatableEnglishText(t)) hasEnglish = true;
                            }
                        }
                        
                        if (hasEnglish && attempt <= 5) {
                            requestAnimationFrame(() => {
                                translateTooltipNodeWithReadyCheck(node, attempt + 1);
                            });
                        } else {
                            if (node.matches && node.matches('.react-tooltip-content-wrapper, [class*="react-tooltip" i]')) {
                                node.setAttribute('data-ag-tooltip-ready', 'true');
                            }
                            const subTooltips = node.querySelectorAll('.react-tooltip-content-wrapper, [class*="react-tooltip" i]');
                            for (const t of subTooltips) {
                                t.setAttribute('data-ag-tooltip-ready', 'true');
                            }
                        }
                    };
                    checkAndSetReady();
                }
            } catch (e) {}
        }
    }

    function translateTooltipPortals() {
        try {
            const portals = document.querySelectorAll(tooltipPortalSelectors.join(', '));
            for (const portal of portals) {
                if (!isInBlockedZone(portal)) {
                    if (portal.matches('.react-tooltip-content-wrapper, [class*="react-tooltip" i]')) {
                        translateTooltipNodeWithReadyCheck(portal);
                    } else {
                        translateNode(portal);
                        translateAttributes(portal);
                        sweepAttributes(portal);
                    }
                }
            }
        } catch (e) {}
    }

    function translateAroundPointer(e) {
        try {
            let el = e.target;
            while (el && el !== document.body) {
                translateAttributes(el);
                el = el.parentElement;
            }

            if (e.clientX !== undefined && e.clientY !== undefined) {
                const elsUnderPointer = document.elementsFromPoint(e.clientX, e.clientY);
                for (const elem of elsUnderPointer) {
                    translateAttributes(elem);
                }
            }

            requestAnimationFrame(() => {
                sweepAttributes(document.body);
                translateTooltipPortals();
            });
            setTimeout(() => { sweepAttributes(document.body); translateTooltipPortals(); }, 0);
            setTimeout(() => { sweepAttributes(document.body); translateTooltipPortals(); }, 30);
            setTimeout(() => { sweepAttributes(document.body); translateTooltipPortals(); }, 80);
            setTimeout(() => { sweepAttributes(document.body); translateTooltipPortals(); }, 150);
            setTimeout(() => { sweepAttributes(document.body); translateTooltipPortals(); }, 300);
        } catch (err) {}
    }

    function translateNode(node) {
        try {
            if (!node || done.has(node)) return;

            if (node.nodeType === Node.ELEMENT_NODE) {
                translateAttributes(node);
                if (translateSplitTextElement(node)) return;
                if (node.shadowRoot) translateNode(node.shadowRoot);
                for (const child of node.childNodes) translateNode(child);
                return;
            }

            if (node.nodeType === Node.TEXT_NODE) {
                const originalVal = node.nodeValue;
                if (!originalVal || originalVal.trim().length < 1) return;
                if (isInBlockedZone(node)) return;
                if (translateSplitTextElement(node.parentElement)) return;

                const newVal = translateString(translateSidebarAge(node, originalVal));

                if (newVal !== originalVal) {
                    node.nodeValue = newVal;
                    done.add(node);
                    setTimeout(() => done.delete(node), 1000);
                }
            }
        } catch (e) {}
    }

    let portalDebounce = null;
    const observer = new MutationObserver(mutations => {
        let hasChildList = false;
        for (const m of mutations) {
            if (m.type === 'childList') {
                hasChildList = true;
                for (const n of m.addedNodes) {
                    translateNode(n);
                    if (n.nodeType === Node.ELEMENT_NODE) {
                        try {
                            if (n.matches && n.matches('.react-tooltip-content-wrapper, [class*="react-tooltip" i]')) {
                                n.removeAttribute('data-ag-tooltip-ready');
                                translateTooltipNodeWithReadyCheck(n);
                            } else if (n.querySelector && n.querySelector('.react-tooltip-content-wrapper, [class*="react-tooltip" i]')) {
                                const tooltips = n.querySelectorAll('.react-tooltip-content-wrapper, [class*="react-tooltip" i]');
                                for (const t of tooltips) {
                                    t.removeAttribute('data-ag-tooltip-ready');
                                    translateTooltipNodeWithReadyCheck(t);
                                }
                            }

                            if (n.matches && n.matches(tooltipPortalSelectors.join(', '))) {
                                translateNode(n);
                                sweepAttributes(n);
                            } else if (n.querySelector && n.querySelector(tooltipPortalSelectors.join(', '))) {
                                translateTooltipPortals();
                            }
                        } catch(e) {}
                    }
                }
            } else if (m.type === 'characterData') {
                translateNode(m.target);
            } else if (m.type === 'attributes') {
                const el = m.target;
                if (m.attributeName === 'aria-label') translateVolumeSliderLabel(el);
                if (el && el.nodeType === Node.ELEMENT_NODE && !isInBlockedZone(el)) {
                    const attr = m.attributeName;
                    if (attr === 'title' || attr === 'aria-label' || attr === 'placeholder') {
                        const v = el.getAttribute(attr);
                        if (v) {
                            const translated = translateString(v);
                            if (translated !== v) {
                                el.setAttribute(attr, translated);
                            }
                        }
                    }
                }
            }
        }
        if (hasChildList) {
            if (!portalDebounce) {
                portalDebounce = setTimeout(() => {
                    translateTooltipPortals();
                    portalDebounce = null;
                }, 50);
            }
        }
    });

    const obsOpts = { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['title', 'aria-label', 'placeholder'] };

    const startEngine = () => {
        const target = document.body || document.documentElement;
        if (!target) return;

        try {
            observer.observe(target, obsOpts);
            translateNode(target);
            sweepAttributes(target);
        } catch (e) {}
    };

    const origAttachShadow = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function() {
        const sr = origAttachShadow.apply(this, arguments);
        try { observer.observe(sr, obsOpts); } catch (e) {}
        return sr;
    };

    const origSetAttribute = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function(name, value) {
        if (typeof value === 'string' && (name === 'title' || name === 'aria-label' || name === 'placeholder')) {
            if (!isInBlockedZone(this) && !BLOCKED_TAGS.includes(this.tagName.toUpperCase())) {
                const translated = translateString(value);
                return origSetAttribute.call(this, name, translated);
            }
        }
        return origSetAttribute.call(this, name, value);
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', startEngine);
    } else {
        startEngine();
    }

    window.addEventListener('load', startEngine);
    setTimeout(startEngine, 100);
    setTimeout(startEngine, 300);
    setTimeout(startEngine, 1000);
    setTimeout(startEngine, 3000);
    setTimeout(startEngine, 6000);

    document.addEventListener('pointerover', translateAroundPointer, true);
    document.addEventListener('mouseover', translateAroundPointer, true);
    document.addEventListener('focusin', translateAroundPointer, true);
})();
${SIGNATURE_END}`;

    return jsSource
        .replace('DICT_PLACEHOLDER', dictJson)
        .replace('REPLACEMENT_ENTRIES_PLACEHOLDER', entriesJson);
}

function cleanJsContent(content) {
    const regex = new RegExp(escapeRegExp(SIGNATURE_START) + '[\\s\\S]*?' + escapeRegExp(SIGNATURE_END), 'g');
    return content.replace(regex, '');
}

function cleanMenuJsContent(content) {
    const startMark = '/* --- MENU TRANSLATION START --- */';
    const endMark = '/* --- MENU TRANSLATION END --- */';
    let cleaned = content;
    let startIdx = cleaned.indexOf(startMark);
    while (startIdx !== -1) {
        const endIdx = cleaned.indexOf(endMark, startIdx);
        if (endIdx === -1) throw new Error('menu.js 翻譯區塊缺少結束標記');
        cleaned = cleaned.substring(0, startIdx) + cleaned.substring(endIdx + endMark.length);
        startIdx = cleaned.indexOf(startMark);
    }

    const legacyStart = '// ==========================================';
    const legacyEnd = 'translateMenu(menu.items);';
    startIdx = cleaned.indexOf(legacyStart);
    while (startIdx !== -1) {
        const endIdx = cleaned.indexOf(legacyEnd, startIdx);
        if (endIdx === -1) throw new Error('menu.js 舊版翻譯區塊缺少結束標記');
        cleaned = cleaned.substring(0, startIdx) + cleaned.substring(endIdx + legacyEnd.length);
        startIdx = cleaned.indexOf(legacyStart);
    }
    return cleaned;
}

function cleanTrayJsContent(content) {
    const startMark = '/* --- TRAY TRANSLATION START --- */';
    const endMark = '/* --- TRAY TRANSLATION END --- */';
    let startIdx = content.indexOf(startMark);
    let endIdx = content.indexOf(endMark);

    if (startIdx !== -1 && endIdx !== -1 && startIdx < endIdx) {
        content = content.substring(0, startIdx) + content.substring(endIdx + endMark.length);
    }

    const insertStartMark = '/* --- TRAY INSERT TRANSLATION START --- */';
    const insertEndMark = '/* --- TRAY INSERT TRANSLATION END --- */';
    startIdx = content.indexOf(insertStartMark);
    endIdx = content.indexOf(insertEndMark);

    if (startIdx !== -1 && endIdx !== -1 && startIdx < endIdx) {
        content = content.substring(0, startIdx) + content.substring(endIdx + insertEndMark.length);
    }

    return content;
}

function escapeRegExp(string) {
    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function closeWindowsAntigravityProcesses() {
    console.log('[1] 正在關閉 Antigravity，以避免檔案被占用...');

    try {
        child_process.execSync('taskkill /f /im Antigravity.exe /t >nul 2>nul');
    } catch (e) {}

    const start = Date.now();
    while (Date.now() - start < 1500) {}
}

function interpretMacAntigravityProcessResult(result) {
    if (!result || result.error || result.signal) return 'unknown';
    if (result.status === 0) return 'running';
    if (result.status === 1) return 'not-running';
    return 'unknown';
}

function getMacAntigravityProcessState(processRunner = child_process.spawnSync) {
    try {
        const result = processRunner('pgrep', ['-x', 'Antigravity'], {
            encoding: 'utf-8',
            stdio: 'pipe',
            timeout: 5000
        });
        return interpretMacAntigravityProcessResult(result);
    } catch (e) {
        return 'unknown';
    }
}

function ensureMacAntigravitySafeForMutation(options = {}) {
    const platform = options.platform || process.platform;
    if (platform !== 'darwin') return true;
    const state = getMacAntigravityProcessState(options.processRunner);
    if (state === 'running') {
        console.error('[錯誤] 偵測到 Antigravity 仍在執行。請先完全關閉 Antigravity，再重新執行 ALT。');
        return false;
    }
    if (state === 'unknown') {
        console.error('[錯誤] 無法確認 Antigravity 是否仍在執行。為保護官方檔案，ALT 已安全中止；請確認 Antigravity 已完全關閉後再試。');
        return false;
    }

    return true;
}

function ensureAntigravitySafeForMutation(options = {}) {
    const platform = options.platform || process.platform;

    // Compatibility bypass for internal Windows fixture tests only. The normal
    // macOS path always performs the detection guard, even when this flag is set.
    if (options.skipProcessClose && platform !== 'darwin') return true;

    if (platform === 'win32') {
        closeWindowsAntigravityProcesses();
        return true;
    }

    return ensureMacAntigravitySafeForMutation(options);
}

function detectInstallationDir(manualDir) {
    if (manualDir) {
        if (fs.existsSync(manualDir)) {
            return path.resolve(manualDir);
        }

        console.error(`[錯誤] 指定的安裝路徑不存在：${manualDir}`);
        return '';
    }

    const candidates = [];

    if (process.platform === 'win32') {
        const localAppdata = process.env.LOCALAPPDATA;
        if (localAppdata) {
            candidates.push(path.join(localAppdata, 'Programs', 'antigravity'));
        }

        candidates.push('D:\\Antigravity');
        candidates.push('C:\\Program Files\\Antigravity');
    } else if (process.platform === 'darwin') {
        candidates.push('/Applications/Antigravity.app');
        candidates.push(path.join(process.env.HOME || '', 'Applications', 'Antigravity.app'));
    }

    for (const candidate of candidates) {
        if (fs.existsSync(candidate)) {
            console.log(`[偵測] 找到 Antigravity 安裝目錄：${candidate}`);
            return path.resolve(candidate);
        }
    }

    console.error('[錯誤] 找不到 Antigravity 安裝目錄。請使用 --install-dir 指定路徑。');
    return '';
}

function runCommandSync(cmd) {
    try {
        const out = child_process.execSync(cmd, { encoding: 'utf-8', stdio: 'pipe' });
        return { success: true, stdout: out, stderr: '' };
    } catch (e) {
        return { success: false, stdout: e.stdout || '', stderr: e.stderr || e.message };
    }
}

function createMenuTranslationPatch() {
    return `
    /* --- MENU TRANSLATION START --- */
    {
    const translations = {
        'File': '檔案',
        'Edit': '編輯',
        'View': '檢視',
        'Window': '視窗',
        'Help': '說明',
        'New Window': '新增視窗',
        'Create Project': '建立專案',
        'Command Palette': '命令選擇區',
        'Docs': '使用說明',
        'Check for Updates': '檢查更新',
        'Connect to WSL': '連線至 WSL',
        'Reopen Locally': '在本機重新開啟',
        'Toggle Developer Tools': '切換開發者工具',
        'Undo': '復原',
        'Redo': '重做',
        'Cut': '剪下',
        'Copy': '複製',
        'Paste': '貼上',
        'Select All': '全選',
        'Minimize': '最小化',
        'Maximize': '最大化',
        'Close': '關閉',
        'Zoom': '縮放',
        'Reset Zoom': '重設縮放',
        'Zoom In': '放大',
        'Zoom Out': '縮小',
        'Toggle Full Screen': '切換全螢幕',
        'Bring All to Front': '將所有視窗移至最前',
        'Reload': '重新載入',
        'Force Reload': '強制重新載入',
        'Actual Size': '實際大小',
        'Paste and Match Style': '貼上並符合樣式',
        'Delete': '刪除',
        'Substitutions': '替換',
        'Show Substitutions': '顯示替換',
        'Smart Quotes': '智慧引號',
        'Smart Dashes': '智慧破折號',
        'Text Replacement': '文字替換',
        'Speech': '語音',
        'Start Speaking': '開始朗讀',
        'Stop Speaking': '停止朗讀',
        'Close Window': '關閉視窗'
    };

    function translateMenu(items) {
        for (const item of items) {
            const label = item.label || '';
            let cleanLabel = label;
            let mnemonic = '';

            const match = label.match(/&([a-zA-Z])/);
            if (match) {
                mnemonic = '(&' + match[1] + ')';
                cleanLabel = label.replace('&', '');
            }

            if (translations[cleanLabel]) {
                item.label = translations[cleanLabel] + mnemonic;
            } else if (translations[label]) {
                item.label = translations[label];
            }

            if (item.submenu && item.submenu.items) {
                translateMenu(item.submenu.items);
            }
        }
    }

    translateMenu(menu.items);
    }
    /* --- MENU TRANSLATION END --- */
    `;
}

function createTrayCreatePatch(declaration = 'function createTray(actions) {') {
    return `${declaration}
    /* --- TRAY TRANSLATION START --- */
    const translations = {
        'No agents running': '目前沒有執行中的 Agent',
        'Open Antigravity': '開啟 Antigravity',
        'Quit': '結束',
        'Connect to WSL': '連線至 WSL',
        'Reopen Locally': '在本機重新開啟'
    };

    for (const item of actions) {
        if (translations[item.label]) {
            item.label = translations[item.label];
        }
    }
    /* --- TRAY TRANSLATION END --- */`;
}

function createTrayInsertPatch(declaration = 'function insertTrayMenuItem(position, options) {') {
    return `${declaration}
    /* --- TRAY INSERT TRANSLATION START --- */
    const insertTranslations = {
        'Connect to WSL': '連線至 WSL',
        'Reopen Locally': '在本機重新開啟'
    };
    if (options && insertTranslations[options.label]) {
        options.label = insertTranslations[options.label];
    }
    /* --- TRAY INSERT TRANSLATION END --- */`;
}

function install20MutationFlow(resourcesDir, options = {}) {
    const asarPath = path.join(resourcesDir, 'app.asar');
    const bakPath = path.join(resourcesDir, 'app.asar.bak');

    if (!fs.existsSync(asarPath)) {
        reportEngineError(options, 'MISSING_INSTALLATION', `在 resources 目錄中找不到 app.asar：${resourcesDir}`);
        return false;
    }

    if (!checkEnvironment()) {
        return false;
    }

    const installed = inspectAsar(asarPath);
    const verifiedVersions = getVerifiedVersions();
    const verified = isVerifiedVersion(installed.version);
    const controlledCandidate = isAuditApprovedCandidate(asarPath, installed.version, options.candidateAudit);
    if (!verified && !controlledCandidate) {
        reportEngineError(
            options,
            'UNSUPPORTED_VERSION',
            '偵測到的 Antigravity 版本尚未通過 ALT 相容性驗證。',
            {
                detectedVersion: installed.version || '無法辨識',
                supportedVersions: verifiedVersions
            }
        );
        return false;
    }
    const compatibilityEntry = getCompatibilityEntry(installed.version);
    const profile = compatibilityEntry ? compatibilityEntry.profile : options.candidateAudit.profile;
    console.log(`[版本檢查] Antigravity ${installed.version} 已通過${verified ? '已驗證版本' : '受控候選版本'}相容性檢查（profile: ${profile}）。`);

    if (!ensureAntigravitySafeForMutation(options)) return false;

    if (!createOrRefreshBackup(asarPath, bakPath)) return false;

    const tempDir = path.join(__dirname, '_temp_asar');
    if (fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
    }

    console.log('[解包] 正在解包 app.asar...');
    const extractRes = runAsarCommand('extract', [asarPath, tempDir]);
    if (!extractRes.success || !fs.existsSync(tempDir)) {
        console.error('[錯誤] 內建解包工具執行失敗。請重新下載 ALT 安裝程式；若問題持續，請查看執行記錄。');
        console.error(`詳情：${extractRes.stderr}\n${extractRes.stdout}`);
        return false;
    }

    const preloadPath = path.join(tempDir, 'dist', 'preload.js');
    if (!fs.existsSync(preloadPath)) {
        console.error(`[錯誤] 解包後找不到 preload.js：${preloadPath}`);
        fs.rmSync(tempDir, { recursive: true, force: true });
        return false;
    }

    console.log('[修改] 正在注入繁體中文台灣用語字典...');
    const translationJs = generateJs();
    injectTranslationFile(preloadPath, '主介面 preload.js', translationJs);

    const wizardPreloadPath = path.join(tempDir, 'dist', 'ideInstall', 'wizardPreload.js');
    if (fs.existsSync(wizardPreloadPath)) {
        injectTranslationFile(wizardPreloadPath, 'IDE 安裝精靈 wizardPreload.js', translationJs);
    }

    const menuPath = path.join(tempDir, 'dist', 'menu.js');
    if (fs.existsSync(menuPath)) {
        console.log('[修改] 正在注入系統選單文字...');
        const menuContent = fs.readFileSync(menuPath, 'utf-8');
        const menuCleaned = cleanMenuJsContent(menuContent);
        const menuTranslationJs = createMenuTranslationPatch();

        const targetStr = 'electron_1.Menu.setApplicationMenu(menu);';
        const targetCount = menuCleaned.split(targetStr).length - 1;

        if (targetCount > 0) {
            const patchedMenuContent = menuCleaned.split(targetStr).join(menuTranslationJs + '\n    ' + targetStr);
            try {
                new Function(patchedMenuContent);
            } catch (error) {
                throw new Error(`menu.js 中文化後語法驗證失敗：${error.message}`);
            }
            fs.writeFileSync(menuPath, patchedMenuContent, 'utf-8');
            console.log(`[修改] 系統選單文字注入完成（${targetCount} 個套用點）。`);
        } else {
            console.error('[錯誤] 找不到 menu.js 插入點，官方結構可能已變更。');
            fs.rmSync(tempDir, { recursive: true, force: true });
            return false;
        }
    }

    const trayPath = path.join(tempDir, 'dist', 'tray.js');
    if (fs.existsSync(trayPath)) {
        console.log('[修改] 正在注入工作列選單文字...');
        const trayContent = fs.readFileSync(trayPath, 'utf-8');
        const trayCleaned = cleanTrayJsContent(trayContent);

        const trayCreateMatch = trayCleaned.match(/function\s+createTray\s*\([^)]*\)\s*\{/);
        if (!trayCreateMatch) {
            console.error('[錯誤] 找不到 tray.js createTray 插入點，官方結構可能已變更。');
            fs.rmSync(tempDir, { recursive: true, force: true });
            return false;
        }

        const targetCreate = trayCreateMatch[0];
        const replacementCreate = createTrayCreatePatch(targetCreate);
        let trayPatched = trayCleaned.replace(targetCreate, replacementCreate);

        const trayInsertMatch = trayPatched.match(/function\s+insertTrayMenuItem\s*\([^)]*\)\s*\{/);
        if (trayInsertMatch) {
            const targetInsert = trayInsertMatch[0];
            const replacementInsert = createTrayInsertPatch(targetInsert);
            trayPatched = trayPatched.replace(targetInsert, replacementInsert);
        }

        const countAnchor = loadCompatibilityProfile(profile).members['dist/tray.js'].anchors
            .find(anchor => anchor.id === 'tray-count-expression');
        const countRegex = countAnchor
            ? new RegExp(countAnchor.value, countAnchor.flags)
            : /countItem\.label\s*=\s*\([\s\S]*?' running';/g;
        const countLabel = "count > 0 ? `${count} 個 Agent 執行中` : '目前沒有執行中的 Agent';";
        const replacementCount = (countAnchor ? 'return ' : 'countItem.label = ') + countLabel;
        const countMatches = trayPatched.match(countRegex);
        if (countMatches?.length === 1) {
            trayPatched = trayPatched.replace(countRegex, replacementCount);
        } else if (countMatches || !trayPatched.includes(replacementCount)) {
            console.error('[錯誤] 找不到 tray.js Agent 數量文字插入點，官方結構可能已變更。');
            fs.rmSync(tempDir, { recursive: true, force: true });
            return false;
        }

        try {
            new Function(trayPatched);
        } catch (error) {
            throw new Error(`tray.js 中文化後語法驗證失敗：${error.message}`);
        }

        fs.writeFileSync(trayPath, trayPatched, 'utf-8');
        console.log('[修改] 工作列選單文字注入完成。');
    }

    const loadingPath = path.join(tempDir, 'dist', 'loadingOverlay.js');
    if (fs.existsSync(loadingPath) && loadCompatibilityProfile(profile).loadingOverlayMode !== 'logo-only') {
        console.log('[修改] 正在調整啟動畫面文字...');
        let loadingContent = fs.readFileSync(loadingPath, 'utf-8');

        const targetText = '<div class="text">Loading Antigravity</div>';
        const replacementText = '<div class="text">正在啟動 Antigravity...</div>';
        if (loadingContent.includes(targetText)) {
            loadingContent = loadingContent.replace(targetText, replacementText);
        } else if (!loadingContent.includes(replacementText)) {
            console.error('[錯誤] 找不到 loadingOverlay.js 文字插入點，官方結構可能已變更。');
            fs.rmSync(tempDir, { recursive: true, force: true });
            return false;
        }

        fs.writeFileSync(loadingPath, loadingContent, 'utf-8');
        console.log('[修改] 啟動畫面文字調整完成。');
    }

    const newAsarPath = path.join(resourcesDir, 'app.asar.localized.tmp');
    const newUnpackedPath = `${newAsarPath}.unpacked`;
    if (!ensureMacAntigravitySafeForMutation(options)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
        if (fs.existsSync(newAsarPath)) fs.unlinkSync(newAsarPath);
        if (fs.existsSync(newUnpackedPath)) fs.rmSync(newUnpackedPath, { recursive: true, force: true });
        return false;
    }
    console.log('[打包] 正在以官方 unpacked 結構重新打包 app.asar...');
    if (fs.existsSync(newAsarPath)) fs.unlinkSync(newAsarPath);
    if (fs.existsSync(newUnpackedPath)) fs.rmSync(newUnpackedPath, { recursive: true, force: true });
    const packRes = runAsarCommand('pack', ['--unpack-dir', OFFICIAL_UNPACK_DIR, tempDir, newAsarPath]);

    if (!packRes.success) {
        console.error('[錯誤] 打包失敗。');
        console.error(`詳情：${packRes.stderr}\n${packRes.stdout}`);
        fs.rmSync(tempDir, { recursive: true, force: true });
        return false;
    }

    const packed = inspectAsar(newAsarPath);
    const wizardValid = !installed.wizardPresent || (packed.wizardPresent && packed.wizardLocalized);
    if (packed.version !== installed.version || !packed.localized || !wizardValid) {
        console.error(`[錯誤] 打包驗證失敗（版本：${packed.version || '未知'}，主介面簽章：${packed.localized ? '有' : '無'}，安裝精靈簽章：${packed.wizardLocalized ? '有' : '無'}）。`);
        fs.rmSync(tempDir, { recursive: true, force: true });
        if (fs.existsSync(newAsarPath)) fs.unlinkSync(newAsarPath);
        if (fs.existsSync(newUnpackedPath)) fs.rmSync(newUnpackedPath, { recursive: true, force: true });
        return false;
    }

    if (!ensureMacAntigravitySafeForMutation(options)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
        if (fs.existsSync(newAsarPath)) fs.unlinkSync(newAsarPath);
        if (fs.existsSync(newUnpackedPath)) fs.rmSync(newUnpackedPath, { recursive: true, force: true });
        return false;
    }

    try {
        replaceArchiveSafely(newAsarPath, asarPath, {
            faultInjection: options.faultInjection,
            validateReplacement: replacementPath => {
                const replacement = inspectAsar(replacementPath);
                return replacement.version === installed.version &&
                    replacement.localized &&
                    (!installed.wizardPresent || replacement.wizardLocalized);
            }
        });
    } catch (e) {
        console.error(`[錯誤] 無法安全替換 app.asar：${e.message}`);
        fs.rmSync(tempDir, { recursive: true, force: true });
        return false;
    }

    fs.rmSync(tempDir, { recursive: true, force: true });
    if (fs.existsSync(newUnpackedPath)) fs.rmSync(newUnpackedPath, { recursive: true, force: true });

    console.log(`[完成] ${PROJECT_NAME} 已套用至 Antigravity ${packed.version}。`);
    return true;
}

function recoverArchiveAfterFailedInstall(resourcesDir, baseline) {
    const asarPath = path.join(resourcesDir, 'app.asar');
    const previousPath = `${asarPath}.pre-localization`;
    const backupPath = `${asarPath}.bak`;
    const candidatePaths = [previousPath, backupPath];
    try {
        if (fs.existsSync(asarPath) && baseline.sha256 && sha256File(asarPath) === baseline.sha256) {
            return { valid: true, recovered: false, exact: true };
        }
        for (const candidate of candidatePaths) {
            if (!fs.existsSync(candidate)) continue;
            const inspected = inspectAsar(candidate);
            if (!inspected.version || inspected.version !== baseline.version) continue;
            const recoveryTemp = `${asarPath}.recovery.tmp`;
            if (fs.existsSync(recoveryTemp)) fs.unlinkSync(recoveryTemp);
            fs.copyFileSync(candidate, recoveryTemp);
            if (fs.existsSync(asarPath)) fs.unlinkSync(asarPath);
            fs.renameSync(recoveryTemp, asarPath);
            const exact = baseline.sha256 ? sha256File(asarPath) === baseline.sha256 : false;
            if (fs.existsSync(previousPath)) fs.unlinkSync(previousPath);
            return { valid: true, recovered: true, exact, source: path.basename(candidate) };
        }
        const current = fs.existsSync(asarPath) ? inspectAsar(asarPath) : { version: '' };
        return { valid: current.version === baseline.version, recovered: false, exact: false };
    } catch (error) {
        return { valid: false, recovered: false, exact: false, error: error.message };
    }
}

function cleanupFailedInstallArtifacts(resourcesDir) {
    for (const name of [
        'app.asar.localized.tmp',
        'app.asar.localized.tmp.unpacked',
        'app.asar.restore.tmp',
        'app.asar.restore.tmp.unpacked',
        'app.asar.recovery.tmp'
    ]) {
        const target = path.join(resourcesDir, name);
        if (fs.existsSync(target)) fs.rmSync(target, { recursive: true, force: true });
    }
}

function install20(resourcesDir, options = {}) {
    const asarPath = path.join(resourcesDir, 'app.asar');
    const inspected = fs.existsSync(asarPath) ? inspectAsar(asarPath) : { version: '' };
    const baseline = {
        version: inspected.version,
        sha256: fs.existsSync(asarPath) ? sha256File(asarPath) : ''
    };
    let success = false;
    try {
        success = install20MutationFlow(resourcesDir, options);
    } catch (error) {
        console.error(`[錯誤] 安裝交易發生未預期例外：${error.message}`);
    }
    if (!success && baseline.version) {
        const integrity = recoverArchiveAfterFailedInstall(resourcesDir, baseline);
        cleanupFailedInstallArtifacts(resourcesDir);
        if (!integrity.valid) {
            console.error(`[嚴重錯誤] 安裝失敗後無法確認 app.asar 完整性：${integrity.error || '找不到可驗證 archive'}`);
        } else {
            console.error(`[完整性] 安裝未完成；app.asar ${integrity.recovered ? '已自動 rollback' : '仍保持可驗證狀態'}${integrity.exact ? '，SHA-256 與安裝前一致' : ''}。`);
        }
    }
    return success;
}

function restore20(resourcesDir, options = {}) {
    const asarPath = path.join(resourcesDir, 'app.asar');
    const bakPath = path.join(resourcesDir, 'app.asar.bak');

    if (!fs.existsSync(bakPath)) {
        console.log('[提示] 找不到 app.asar.bak，可能尚未套用過本工具，或備份已被移除。');
        return false;
    }

    const backup = inspectAsar(bakPath);
    if (!backup.version || backup.localized) {
        console.error('[錯誤] app.asar.bak 不是可驗證的官方備份，已取消還原。');
        return false;
    }

    if (fs.existsSync(asarPath)) {
        const current = inspectAsar(asarPath);
        if (current.version && current.version !== backup.version) {
            console.error(`[錯誤] 目前版本（${current.version}）與備份版本（${backup.version}）不同，已取消還原。`);
            return false;
        }
    }

    if (!ensureAntigravitySafeForMutation(options)) return false;

    console.log('[還原] 正在還原官方 app.asar...');
    const restoreTempPath = path.join(resourcesDir, 'app.asar.restore.tmp');
    try {
        if (fs.existsSync(restoreTempPath)) fs.unlinkSync(restoreTempPath);
        fs.copyFileSync(bakPath, restoreTempPath);
        const verified = inspectAsar(restoreTempPath);
        if (verified.version !== backup.version || verified.localized) {
            throw new Error('還原暫存檔驗證失敗');
        }

        if (!ensureMacAntigravitySafeForMutation(options)) {
            if (fs.existsSync(restoreTempPath)) fs.unlinkSync(restoreTempPath);
            return false;
        }

        if (fs.existsSync(asarPath)) {
            replaceArchiveSafely(restoreTempPath, asarPath, {
                faultInjection: options.faultInjection,
                validateReplacement: replacementPath => {
                    const replacement = inspectAsar(replacementPath);
                    return replacement.version === backup.version && !replacement.localized;
                }
            });
        } else {
            fs.renameSync(restoreTempPath, asarPath);
        }
        if (!ensureMacAntigravitySafeForMutation(options)) return false;
        fs.unlinkSync(bakPath);
    } catch (e) {
        if (fs.existsSync(restoreTempPath)) fs.unlinkSync(restoreTempPath);
        console.error(`[錯誤] 還原失敗：${e.message}`);
        return false;
    }
    console.log(`[完成] 已還原 Antigravity ${backup.version} 官方 app.asar。`);
    return true;
}

function locateResourcesDir(installDir) {
    const candidates = [
        path.join(installDir, 'resources'),
        path.join(installDir, 'Contents', 'Resources'),
        installDir
    ];

    for (const candidate of candidates) {
        if (fs.existsSync(path.join(candidate, 'app.asar'))) {
            return candidate;
        }
    }

    const normalized = installDir.replace(/\\/g, '/').replace(/\/$/, '');
    if (normalized.endsWith('/resources') && fs.existsSync(installDir)) {
        return installDir;
    }

    return path.join(installDir, 'resources');
}

function printVersion() {
    console.log(`${PROJECT_NAME}`);
    console.log(`Product: ${PRODUCT_NAME_EN}`);
    console.log(`Edition: ${EDITION}`);
    console.log(`Project ID: ${PROJECT_ID}`);
    console.log(`Engine version: ${ENGINE_VERSION}`);
    console.log(`Verified supported Antigravity versions: ${getVerifiedVersions().join(', ')}`);
    console.log(`Signature: ${SIGNATURE}`);
}

function writeErrorSummary(summaryPath, error) {
    if (!summaryPath) return;
    const lines = [
        `錯誤代碼：${error.code || 'ENGINE_FAILURE'}`,
        `原因：${error.message || '中文化引擎執行失敗。'}`
    ];
    if (error.detectedVersion) lines.push(`偵測版本：${error.detectedVersion}`);
    if (Array.isArray(error.supportedVersions)) lines.push(`已驗證版本：${error.supportedVersions.join(', ')}`);
    if (error.modified === false) lines.push('Antigravity 未被修改。');
    else lines.push('請查看完整記錄確認 Antigravity 狀態。');
    fs.mkdirSync(path.dirname(summaryPath), { recursive: true });
    fs.writeFileSync(summaryPath, `${lines.join('\n')}\n`, 'utf-8');
}

function main() {
    let restore = false;
    let manualDir = '';
    let skipProcessClose = false;
    let errorSummaryPath = '';
    let lastError = null;

    const args = process.argv.slice(2);

    for (let i = 0; i < args.length; i++) {
        if (args[i] === '--huifu' || args[i] === '--restore') {
            restore = true;
        } else if (args[i] === '--install-dir') {
            manualDir = args[i + 1] || '';
            i++;
        } else if (args[i] === '--skip-process-close') {
            skipProcessClose = true;
        } else if (args[i] === '--error-summary') {
            errorSummaryPath = path.resolve(args[i + 1] || '');
            i++;
        } else if (args[i] === '--version' || args[i] === '-v') {
            printVersion();
            return;
        }
    }

    if (errorSummaryPath && fs.existsSync(errorSummaryPath)) fs.unlinkSync(errorSummaryPath);
    const onError = error => {
        lastError = error;
        writeErrorSummary(errorSummaryPath, error);
    };

    const installDir = detectInstallationDir(manualDir);
    if (!installDir) {
        onError({ code: 'MISSING_INSTALLATION', message: '找不到 Antigravity 安裝目錄。', modified: false });
        process.exitCode = 1;
        return;
    }
    const resourcesDir = locateResourcesDir(installDir);

    if (!fs.existsSync(resourcesDir)) {
        onError({ code: 'MISSING_INSTALLATION', message: `無法定位有效的 resources 目錄：${resourcesDir}`, modified: false });
        process.exitCode = 1;
        return;
    }

    const asarPath = path.join(resourcesDir, 'app.asar');
    const bakPath = path.join(resourcesDir, 'app.asar.bak');

    if (!fs.existsSync(asarPath) && !(restore && fs.existsSync(bakPath))) {
        onError({ code: 'MISSING_INSTALLATION', message: '找不到 app.asar。本工具僅支援 Antigravity 2.0。', modified: false });
        process.exitCode = 1;
        return;
    }

    const options = { skipProcessClose, onError };
    let success;
    if (restore) {
        console.log(`====== 正在還原 ${PROJECT_NAME} ======`);
        success = restore20(resourcesDir, options);
    } else {
        console.log(`====== 正在套用 ${PROJECT_NAME} ======`);
        success = install20(resourcesDir, options);
    }
    if (!success && !lastError) onError({ code: 'ENGINE_FAILURE', message: '中文化引擎執行失敗，請查看完整記錄。', modified: null });
    process.exitCode = success ? 0 : 1;
}

if (require.main === module) main();

module.exports = {
    SIGNATURE_START,
    SIGNATURE_END,
    EDITION,
    ENGINE_VERSION,
    getVerifiedVersions,
    isAuditApprovedCandidate,
    interpretMacAntigravityProcessResult,
    getMacAntigravityProcessState,
    ensureMacAntigravitySafeForMutation,
    ensureAntigravitySafeForMutation,
    cleanJsContent,
    generateJs,
    injectTranslationFile,
    replaceArchiveSafely,
    recoverArchiveAfterFailedInstall,
    inspectAsar,
    install20,
    restore20
};
