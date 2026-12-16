#!/usr/bin/env node
/**
 * 把官方客户端抓包得到的 qq.com 设备身份 Cookie 写入本机数据目录。
 *
 * 用法（在服务器项目根目录执行）：
 *   1) 直接粘贴 Cookie 文本（推荐，Fiddler 里 Copy 出来的那一行）：
 *      node tools/wx-import-identity.cjs --cookie "guid=xxx; qimei36=yyy; yybClient-id=zzz; ..."
 *      node tools/wx-import-identity.cjs --cookie-file /tmp/cookie.txt
 *   2) 从 HAR 导入（自动找 qrconnect / syzs_oauth 请求的 Cookie）：
 *      node tools/wx-import-identity.cjs /tmp/syzs-capture.har
 *
 * 输出文件默认为 core/data/wx-device-identity.json（已被 .gitignore 忽略，绝不入库）。
 * 可用 --out 或环境变量 WX_DEVICE_IDENTITY_FILE 指定路径。
 */

const fs = require('node:fs');
const path = require('node:path');

const APP_ROOT = path.resolve(__dirname, '..');
const DEFAULT_OUT = path.join(APP_ROOT, 'core', 'data', 'wx-device-identity.json');

function usage(code = 0) {
    console.error('用法:');
    console.error('  node tools/wx-import-identity.cjs --cookie "guid=...; qimei36=...; ..."');
    console.error('  node tools/wx-import-identity.cjs --cookie-file /tmp/cookie.txt');
    console.error('  node tools/wx-import-identity.cjs /tmp/capture.har');
    console.error('可选: --out <文件>  默认 core/data/wx-device-identity.json');
    process.exit(code);
}

function parseArgs(argv) {
    const result = { cookie: '', cookieFile: '', har: '', out: '' };
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === '--cookie') result.cookie = argv[++i] || '';
        else if (arg === '--cookie-file') result.cookieFile = argv[++i] || '';
        else if (arg === '--out') result.out = argv[++i] || '';
        else if (arg === '-h' || arg === '--help') usage(0);
        else if (arg.startsWith('--')) { console.error(`未知参数: ${arg}`); usage(1); }
        else if (!result.har) result.har = arg;
    }
    return result;
}

/** 把 "a=1; b=2" 解析成对象；跳过空值与明显的非设备字段。 */
function parseCookieText(raw) {
    const out = {};
    for (const piece of String(raw || '').split(';')) {
        const idx = piece.indexOf('=');
        if (idx <= 0) continue;
        const name = piece.slice(0, idx).trim();
        const value = piece.slice(idx + 1).trim().replace(/^"([^"]*)"$/, '$1');
        if (!name || !value) continue;
        out[name] = value;
    }
    return out;
}

/** 从 HAR 里找 qrconnect / syzs_oauth / pcyyb_oauth 请求的 Cookie（优先请求 Cookie 头）。 */
function cookiesFromHar(file) {
    let har;
    try { har = JSON.parse(fs.readFileSync(file, 'utf8')); }
    catch (error) { throw new Error(`无法读取 HAR: ${file} (${error.message})`); }
    const entries = har?.log?.entries;
    if (!Array.isArray(entries)) throw new Error(`HAR 格式异常（缺少 log.entries）: ${file}`);
    const found = {};
    for (const entry of entries) {
        const url = String(entry?.request?.url || '');
        if (!/qrconnect|syzs_oauth|pcyyb_oauth|syzslogin|pc_yyb/.test(url)) continue;
        const headers = Array.isArray(entry?.request?.headers) ? entry.request.headers : [];
        const cookieHeader = headers.find((h) => h && String(h.name).toLowerCase() === 'cookie');
        const fromHeader = parseCookieText(cookieHeader?.value || '');
        const fromArray = {};
        if (Array.isArray(entry?.request?.cookies)) {
            for (const c of entry.request.cookies) {
                if (c && c.name && c.value) fromArray[c.name] = String(c.value);
            }
        }
        const merged = { ...fromHeader, ...fromArray };
        // 选 guid/qimei 命中最多的那条请求，通常就是官方客户端扫码页。
        if (Object.keys(merged).filter((k) => /^(guid|qimei36|_qimei_|yybclient-id|yybClient-id|nutty_uuid|pgv_pvid)$/i.test(k)).length
            > Object.keys(found).length) {
            Object.assign(found, merged);
        }
    }
    return found;
}

/** 规范化关键字段名（HAR 里 yybclient-id 可能全小写）。 */
function normalize(cookies) {
    const out = { ...cookies };
    if (!out['yybClient-id'] && out['yybclient-id']) {
        out['yybClient-id'] = out['yybclient-id'];
        delete out['yybclient-id'];
    }
    return out;
}

function main() {
    const args = parseArgs(process.argv.slice(2));
    if (!args.cookie && !args.cookieFile && !args.har) usage(1);

    let cookies = {};
    if (args.cookie) {
        cookies = parseCookieText(args.cookie);
    } else if (args.cookieFile) {
        let raw;
        try { raw = fs.readFileSync(path.resolve(args.cookieFile), 'utf8'); }
        catch (error) { throw new Error(`无法读取 Cookie 文件: ${error.message}`); }
        // 容忍整份 HAR 被贴进来：若看起来是 JSON 就走 HAR 解析。
        if (raw.trim().startsWith('{')) {
            const tmp = path.join(require('node:os').tmpdir(), `wx-import-${Date.now()}.har`);
            fs.writeFileSync(tmp, raw);
            cookies = cookiesFromHar(tmp);
            fs.unlinkSync(tmp);
        } else {
            cookies = parseCookieText(raw);
        }
    } else {
        cookies = cookiesFromHar(path.resolve(args.har));
    }
    cookies = normalize(cookies);

    const guidKey = Object.keys(cookies).find((k) => k.toLowerCase() === 'guid');
    const qimeiKey = Object.keys(cookies).find((k) => k.toLowerCase() === 'qimei36');
    const missing = [];
    if (!guidKey) missing.push('guid');
    if (!qimeiKey) missing.push('qimei36');
    if (!Object.keys(cookies).some((k) => k.toLowerCase() === 'yybclient-id')) missing.push('yybClient-id');
    if (missing.length) {
        console.error(`未找到关键设备 Cookie: ${missing.join(', ')}`);
        console.error('请确认抓的是手游助手/应用宝打开扫码页时 open.weixin.qq.com/connect/qrconnect 请求的 Cookie。');
        process.exit(1);
    }

    const out = args.out
        ? path.resolve(args.out)
        : (process.env.WX_DEVICE_IDENTITY_FILE ? path.resolve(process.env.WX_DEVICE_IDENTITY_FILE) : DEFAULT_OUT);

    // 以现有文件为底，保留本次抓包未覆盖的字段。
    let base = {};
    try { if (fs.existsSync(out)) base = JSON.parse(fs.readFileSync(out, 'utf8')).cookies || {}; } catch { base = {}; }
    const next = { source: 'imported', updatedAt: Date.now(), cookies: { ...base, ...cookies } };

    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600 });
    console.log('已写入设备身份文件:', out);
    console.log(`设备 Cookie 字段数: ${Object.keys(next.cookies).length}（guid=${cookies[guidKey].slice(0, 8)}… qimei36=${cookies[qimeiKey].slice(0, 8)}…）`);
    console.log('提醒：该文件是设备指纹，已随 core/data/ 被 .gitignore 忽略，切勿提交。');
}

try { main(); }
catch (error) { console.error(error.message); process.exit(1); }
