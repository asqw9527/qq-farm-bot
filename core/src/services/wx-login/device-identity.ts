export {};

/**
 * 微信扫码登录（手游助手 syzs_oauth）设备身份 Cookie。
 *
 * 背景：yybadaccess.3g.qq.com/syzslogin/syzs_oauth 回调除了微信 code 外，还要求请求
 * 携带官方客户端在扫码前就已存在的整套 qq.com Cookie（guid / qimei36 / yybClient-id
 * / _qimei_* 等）。缺这套身份时同一 code 会被网关判 403 -107 RC_NO_AUTH_ERR；
 * 随机 guid 同样通不过网关校验。
 *
 * 身份来源：从本机官方客户端（腾讯手游助手 / 应用宝 PC 端）抓包导入，落到数据目录
 * core/data/wx-device-identity.json（位于 .gitignore 的 core/data/ 下，绝不入库）。
 * 未导入时生成一份随机 Cookie 兜底，保证格式完整、同一安装复用。
 * 可用环境变量 WX_DEVICE_IDENTITY_FILE 指定其他路径。
 *
 * 注意：真实身份文件是设备指纹，绝不能提交到仓库；本文件不含任何真实值。
 */

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID, randomBytes } = require('node:crypto');
const { getDataFile } = require('../../config/runtime-paths');

export const QQ_COOKIE_DOMAIN = 'qq.com';

const IDENTITY_FILE_NAME = 'wx-device-identity.json';

interface StoredIdentity {
    /** 从官方客户端抓包导入的 qq.com Cookie，原样回放（键保留原始大小写）。 */
    cookies: Record<string, string>;
    /** imported = 抓包导入；generated = 随机兜底。 */
    source?: string;
    updatedAt?: number;
}

function identityFilePath(): string {
    return process.env.WX_DEVICE_IDENTITY_FILE
        ? path.resolve(process.env.WX_DEVICE_IDENTITY_FILE)
        : getDataFile(IDENTITY_FILE_NAME);
}

function randomHex(length: number): string {
    return randomBytes(Math.ceil(length / 2)).toString('hex').slice(0, length);
}

/** 未导入抓包身份时的最小可用兜底：字段齐全、每次安装固定复用。 */
function generatedIdentity(): StoredIdentity {
    return {
        cookies: {
            guid: randomHex(32),
            qimei36: randomHex(36),
            'yybClient-id': randomUUID(),
            'nutty_uuid': randomUUID(),
            'pgv_pvid': randomHex(16),
        },
        source: 'generated',
        updatedAt: Date.now(),
    };
}

/** 兼容两种身份文件格式：{ cookies: {...} } 或直接 {...}。 */
function readIdentity(file: string): StoredIdentity | null {
    try {
        if (!fs.existsSync(file)) return null;
        const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
        const raw = parsed && typeof parsed === 'object'
            ? (parsed.cookies && typeof parsed.cookies === 'object' ? parsed.cookies : parsed)
            : null;
        if (!raw || typeof raw !== 'object') return null;
        const cookies: Record<string, string> = {};
        for (const [name, value] of Object.entries(raw)) {
            cookies[String(name)] = value == null ? '' : String(value);
        }
        const guidKey = Object.keys(cookies).find((k) => k.toLowerCase() === 'guid');
        if (!guidKey || !cookies[guidKey]) return null;
        return { cookies, source: parsed.source || 'imported', updatedAt: parsed.updatedAt };
    } catch {
        return null;
    }
}

/** 是否已有本机导入 / 生成的身份文件（界面与诊断用，不读取内容）。 */
export function hasDeviceIdentity(): boolean {
    try {
        return readIdentity(identityFilePath()) !== null;
    } catch {
        return false;
    }
}

/** 只暴露身份文件的来源与是否存在，绝不返回指纹内容。 */
export function describeDeviceIdentity(): { file: string; present: boolean } {
    return { file: identityFilePath(), present: hasDeviceIdentity() };
}

let cachedPath = '';
let cachedCookies: Record<string, string> | null = null;

/**
 * 读取（或首次生成并落盘）本安装的设备身份 Cookie。
 * 文件损坏 / 缺少 guid 时重新生成，避免把不完整身份发到网关。
 */
export function getGameassistDeviceCookies(): Record<string, string> {
    const file = identityFilePath();
    if (cachedCookies && cachedPath === file) return cachedCookies;

    let identity = readIdentity(file);
    if (!identity) {
        identity = generatedIdentity();
        try {
            fs.mkdirSync(path.dirname(file), { recursive: true });
            fs.writeFileSync(file, `${JSON.stringify(identity, null, 2)}\n`, { mode: 0o600 });
        } catch (error: any) {
            console.warn('[wx-login] device identity persist failed', String(error?.message || error).slice(0, 160));
        }
    }
    cachedPath = file;
    cachedCookies = identity.cookies;
    return identity.cookies;
}

/** 清空进程内缓存：替换身份文件后重新加载。 */
export function resetDeviceIdentityCache(): void {
    cachedPath = '';
    cachedCookies = null;
}

/**
 * 把设备身份 Cookie 写进扫码会话的 CookieJar（.qq.com 作用域）。
 * open.weixin.qq.com 与 yybadaccess.3g.qq.com 都是 *.qq.com，会自动带上。
 */
export function seedDeviceCookies(
    jar: { set(host: string, name: string, value: string, domain?: string | null): void },
    cookies: Record<string, string>,
): void {
    for (const [name, value] of Object.entries(cookies)) {
        jar.set(QQ_COOKIE_DOMAIN, name, value, QQ_COOKIE_DOMAIN);
    }
}
