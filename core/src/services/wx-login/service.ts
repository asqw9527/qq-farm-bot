import crypto from 'node:crypto';
import { getNativeWxLoginCode } from './native-protocol';

/**
 * 微信扫码登录（gameassist / 腾讯手游助手渠道）。
 *
 * 背景：原实现借用 PC 应用宝内部 OAuth（pcyyb_oauth，AppID wxd44977328b36e647），
 * 该入口已对外部关闭，对任何 code 都返回 403 / -107 RC_NO_AUTH_ERR。
 * 手游助手与应用宝同宿主（hostAppId 同样是 wxd44977328b36e647），换到的
 * loginBuffer 与原原生协议完全兼容，因此只替换扫码/回调链路，其余保持不变。
 *
 * 对外 API（createQrSession / poll / confirm / issueCode / destroy）与
 * WxLoginSession 的公开字段均未改变，controller 与前端无需修改。
 */

const QR_CONNECT_URL = 'https://open.weixin.qq.com/connect/qrconnect';
const QR_IMAGE_BASE = 'https://open.weixin.qq.com/connect/qrcode/';
const QR_POLL_URL = 'https://long.open.weixin.qq.com/connect/l/qrconnect';
const YYB_HOST = 'https://yybadaccess.3g.qq.com';
/** 手游助手回调端点（替代已关闭的 /pc_yyb/pcyyb_oauth）。 */
const CALLBACK_URL = `${YYB_HOST}/syzslogin/syzs_oauth`;
const LOGIN_BUFFER_URL = `${YYB_HOST}/pc_yyb_auth/pcyyb_get_wx_login_buffer_auth`;
const USER_INFO_URL = `${YYB_HOST}/pc_yyb/pcyyb_get_user_info`;
/** 手游助手的网站应用 AppID；宿主 AppID 仍是 wxd44977328b36e647。 */
const OAUTH_APP_ID = 'wxef99873dbfab493c';
const HOST_APP_ID = 'wxd44977328b36e647';
const USER_AGENT = 'Mozilla/5.0';
const LOGIN_BUFFER_ACCESS_KEY = 'wgrdg373hy26ww2';
const DEFAULT_EXPIRES_IN_SECONDS = 30 * 86400;

export type ScanStatus = 'waiting' | 'scanned' | 'authorized' | 'cancelled' | 'expired';

export interface WxLoginSession {
    /** 按域名分组的 cookie 罐（扫码横跨 open.weixin.qq.com 与 yybadaccess.3g.qq.com）。 */
    cookies: CookieJar;
    uuid: string;
    /** OAuth state；手游助手要求纯数字。 */
    state?: string;
    oauthCode?: string;
    openid?: string;
    nickname?: string;
    loginBuffer?: string;
}

/** 按域名分组的 cookie 罐，避免不同域名的同名 cookie 相互串用。 */
class CookieJar {
    private byDomain = new Map<string, Map<string, string>>();

    private domainKey(raw?: string | null): string {
        return String(raw || '').trim().toLowerCase().replace(/^\./, '');
    }

    set(host: string, name: string, value: string, domain?: string | null): void {
        const key = domain ? this.domainKey(domain) : this.domainKey(host);
        if (!key) return;
        let bucket = this.byDomain.get(key);
        if (!bucket) {
            bucket = new Map<string, string>();
            this.byDomain.set(key, bucket);
        }
        bucket.set(name, value);
    }

    get(host: string, name: string): string | undefined {
        const target = this.domainKey(host);
        for (const [domain, bucket] of this.byDomain) {
            if (target === domain || target.endsWith(`.${domain}`)) {
                const value = bucket.get(name);
                if (value !== undefined) return value;
            }
        }
        return undefined;
    }

    entries(host: string): Map<string, string> {
        const target = this.domainKey(host);
        const out = new Map<string, string>();
        for (const [domain, bucket] of this.byDomain) {
            if (target === domain || target.endsWith(`.${domain}`)) {
                for (const [name, value] of bucket) out.set(name, value);
            }
        }
        return out;
    }

    header(rawUrl: string): string {
        let host = '';
        try { host = new URL(rawUrl).hostname; } catch { return ''; }
        return Array.from(this.entries(host), ([name, value]) => `${name}=${value}`).join('; ');
    }

    absorb(rawUrl: string, headers: Headers): void {
        let host = '';
        try { host = new URL(rawUrl).hostname; } catch { return; }
        const values = typeof (headers as any).getSetCookie === 'function'
            ? (headers as any).getSetCookie()
            : (headers.get('set-cookie') ? [headers.get('set-cookie')] : []);
        for (const raw of values as string[]) {
            const parts = String(raw || '').split(';');
            const pair = parts.shift() || '';
            const separator = pair.indexOf('=');
            if (separator <= 0) continue;
            const name = pair.slice(0, separator).trim();
            // 回调会下发带引号的值（如 scope="snsapi_login,..."），先去掉外层引号。
            const value = pair.slice(separator + 1).trim().replace(/^"([^"]*)"$/, '$1');
            let domain: string | null = null;
            for (const attribute of parts) {
                const index = attribute.indexOf('=');
                if (index > 0 && attribute.slice(0, index).trim().toLowerCase() === 'domain') {
                    domain = attribute.slice(index + 1).trim();
                }
            }
            this.set(host, name, value, domain);
        }
    }

    clear(): void {
        this.byDomain.clear();
    }
}

interface HttpResult {
    status: number;
    body: Buffer;
    headers: Headers;
    url: string;
}

async function request(url: string, jar: CookieJar | null, init: RequestInit = {}, timeout = 35_000): Promise<HttpResult> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
        let currentUrl = url;
        let method = init.method || 'GET';
        let body = init.body;
        for (let redirects = 0; redirects <= 5; redirects++) {
            const headers = new Headers(init.headers);
            if (!headers.has('User-Agent')) headers.set('User-Agent', USER_AGENT);
            const cookie = jar ? jar.header(currentUrl) : '';
            if (!headers.has('Cookie') && cookie) headers.set('Cookie', cookie);
            const response = await fetch(currentUrl, { ...init, method, body, headers, redirect: 'manual', signal: controller.signal });
            if (jar) jar.absorb(currentUrl, response.headers);
            const location = response.headers.get('location');
            if (response.status < 300 || response.status >= 400 || !location) {
                return { status: response.status, body: Buffer.from(await response.arrayBuffer()), headers: response.headers, url: currentUrl };
            }
            currentUrl = new URL(location, currentUrl).toString();
            if (response.status === 303 || ((response.status === 301 || response.status === 302) && method === 'POST')) {
                method = 'GET';
                body = undefined;
            }
        }
        throw new Error('Too many redirects while contacting WeChat');
    } finally {
        clearTimeout(timer);
    }
}

function pick(source: any, ...keys: string[]): string {
    if (!source || typeof source !== 'object') return '';
    for (const key of keys) {
        const value = source[key];
        if (typeof value === 'string' && value.trim()) return value.trim();
    }
    return '';
}

function pickNumber(source: any, ...keys: string[]): number {
    if (!source || typeof source !== 'object') return 0;
    for (const key of keys) {
        const parsed = Number(source[key]);
        if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
    return 0;
}

/** expireTime 可能是绝对时间（秒/毫秒）或相对秒数，统一折算成相对秒。 */
function toRelativeSeconds(value: number, now: number): number {
    if (!value) return 0;
    if (value > 1e12) return Math.max(1, Math.round((value - now) / 1000));
    if (value > 1e9) return Math.max(1, Math.round(value - now / 1000));
    return Math.round(value);
}

function parseCookieText(raw: string): Map<string, string> {
    const out = new Map<string, string>();
    for (const piece of String(raw || '').split(';')) {
        const index = piece.indexOf('=');
        if (index <= 0) continue;
        out.set(piece.slice(0, index).trim().toLowerCase(), piece.slice(index + 1).trim());
    }
    return out;
}

/** 从页面内联脚本里抠出 document.cookie = "..." 的赋值，兼容单双引号。 */
function cookiesFromHtml(html: string): Map<string, string> {
    const out = new Map<string, string>();
    const pattern = /document\.cookie\s*=\s*["']([^"']+)["']/g;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(html)) !== null) {
        for (const [name, value] of parseCookieText(match[1])) out.set(name, value);
    }
    return out;
}

interface CallbackCredential {
    openid: string;
    accessToken: string;
    refreshToken: string;
    loginType: string;
    scope: string;
    expiresIn: number;
    nickname: string;
}

function buildCallbackCredential(source: Map<string, string>, json: any, now: number): CallbackCredential {
    const merged: Record<string, string> = {};
    for (const [key, value] of source) merged[key] = value;
    const read = (...keys: string[]) => pick(json, ...keys) || pick(merged, ...keys) || '';
    const expiresRaw = pickNumber(json, 'expireTime', 'expires_in', 'expiresIn')
        || Number(pick(merged, 'expiretime', 'expires_in') || 0);
    const expiresIn = toRelativeSeconds(expiresRaw, now) || DEFAULT_EXPIRES_IN_SECONDS;
    return {
        openid: read('openId', 'openid'),
        accessToken: read('accessToken', 'access_token', 'accesstoken'),
        refreshToken: read('refreshToken', 'refresh_token', 'refreshtoken'),
        loginType: read('loginType', 'login_type', 'logintype') || 'WX',
        scope: read('scope'),
        expiresIn,
        nickname: read('nickName', 'nickname', 'nick_name'),
    };
}

function assertScope(scope: string): void {
    if (scope && !scope.includes('snsapi_runtime_pcsdk')) {
        // 少了运行时授权只能拿到普通登录态，换 loginBuffer 会被上游以 10002 拒绝。
        throw new Error('WeChat gameassist callback missing snsapi_runtime_pcsdk scope');
    }
}

function cleanCookieValue(value: unknown): string {
    return String(value || '').replace(/[\r\n;]/g, '');
}

/** 从 loginBuffer（base64 protobuf：1=ticket 2=device 3=hostAppId）读取宿主 AppID。 */
function loginBufferHostAppId(loginBuffer: string): string {
    if (!loginBuffer) return '';
    let raw: Buffer;
    try { raw = Buffer.from(loginBuffer, 'base64'); } catch { return ''; }
    let offset = 0;
    while (offset < raw.length) {
        const tagByte = raw[offset++];
        const field = tagByte >> 3;
        const wire = tagByte & 7;
        if (wire === 0) {
            while (offset < raw.length && raw[offset] & 0x80) offset++;
            offset++;
            continue;
        }
        if (wire !== 2 || offset >= raw.length) return '';
        let length = 0n;
        let shift = 0n;
        while (offset < raw.length) {
            const byte = raw[offset++];
            length |= BigInt(byte & 0x7f) << shift;
            if (!(byte & 0x80)) break;
            shift += 7n;
        }
        const size = Number(length);
        if (!Number.isSafeInteger(size) || size < 0 || offset + size > raw.length) return '';
        if (field === 3) return raw.subarray(offset, offset + size).toString('utf8');
        offset += size;
    }
    return '';
}

/** 用 openid + access_token 换 loginBuffer（应用宝与手游助手共用该端点与签名）。 */
async function requestLoginBuffer(identity: CallbackCredential): Promise<string> {
    const payload = JSON.stringify({
        extInfo: {
            listS: {
                unionid: { value: [identity.openid] },
                user_id: { value: [identity.openid] },
                access_token: { value: [identity.accessToken] },
            },
            listI: { user_type: { value: [0] } },
        },
    });
    const timestamp = String(Date.now());
    const nonce = String(crypto.randomInt(1000, 10000));
    const signature = crypto.createHash('md5').update(`${payload}${timestamp}${LOGIN_BUFFER_ACCESS_KEY}${nonce}`).digest('hex');
    const response = await request(LOGIN_BUFFER_URL, null, {
        method: 'POST',
        body: payload,
        headers: {
            'Content-Type': 'application/json',
            'Ual-Access-Businessid': 'pc_yyb_auth',
            'Ual-Access-Timestamp': timestamp,
            'Ual-Access-Nonce': nonce,
            'Ual-Access-Signature': signature,
            'Cookie': `openid=${cleanCookieValue(identity.openid)}; accesstoken=${cleanCookieValue(identity.accessToken)}; refreshtoken=${cleanCookieValue(identity.refreshToken)}`,
        },
    });
    if (response.status < 200 || response.status >= 300) {
        throw new Error(`Unable to obtain WeChat login buffer (HTTP ${response.status})`);
    }
    let data: any;
    try { data = JSON.parse(response.body.toString('utf8')); } catch { throw new Error('WeChat login buffer response is invalid'); }
    if (Number(data?.code) !== 0) throw new Error(`WeChat login buffer rejected (code ${data?.code})`);
    const snake = data?.ext_info?.list_s?.login_buffer?.value;
    const camel = data?.extInfo?.listS?.loginBuffer?.value;
    const value = (Array.isArray(snake) ? snake[0] : undefined) || (Array.isArray(camel) ? camel[0] : undefined) || '';
    const loginBuffer = typeof value === 'string' ? value.trim() : '';
    if (!loginBuffer) throw new Error('WeChat login buffer response is invalid');
    const hostAppId = loginBufferHostAppId(loginBuffer);
    // 解析不出来不算失败（老票据可能未带该字段）；一旦声明了宿主就必须与应用宝宿主一致。
    if (hostAppId && hostAppId !== HOST_APP_ID) {
        throw new Error(`WeChat login buffer host mismatch (${hostAppId})`);
    }
    return loginBuffer;
}

/** 资料查询是 best effort，失败不影响取码。 */
function extractUserInfoNickname(data: unknown): string | undefined {
    if (!data || typeof data !== 'object') return undefined;
    const info = data as Record<string, any>;
    for (const key of ['nick_name', 'nickname', 'nickName']) {
        const value = info[key];
        if (typeof value === 'string' && value.trim()) return value.trim();
    }
    let nested = info.user_info;
    if (typeof nested === 'string') {
        try { nested = JSON.parse(nested); } catch { nested = undefined; }
    }
    return extractUserInfoNickname(nested);
}

async function fetchUserInfo(jar: CookieJar, openid: string, accessToken: string): Promise<unknown> {
    const timestamp = String(Date.now());
    const nonce = String(crypto.randomInt(0, 10000));
    const requestId = String(crypto.randomInt(1000, 10000));
    const signature = crypto.createHash('md5').update(`${timestamp}${nonce}`).digest('hex');
    const response = await request(USER_INFO_URL, jar, {
        headers: {
            'Ual-Access-Access-Token': accessToken,
            'Ual-Access-Login-Type': '2',
            'Ual-Access-Openid': openid,
            'Ual-Access-Businessid': 'pc_yyb',
            'Ual-Access-Guid': 'web',
            'Ual-Access-Nonce': nonce,
            'Ual-Access-Requestid': requestId,
            'Ual-Access-Signature': signature,
            'Ual-Access-Timestamp': timestamp,
        },
    });
    if (response.status < 200 || response.status >= 300) {
        throw new Error(`Unable to obtain WeChat user info (HTTP ${response.status})`);
    }
    return JSON.parse(response.body.toString('utf8'));
}

export class WxLoginService {
    async createQrSession(): Promise<{ session: WxLoginSession; qr: Buffer }> {
        const jar = new CookieJar();
        // 手游助手渠道的 state 只接受纯数字，否则回调页直接报参数错误。
        const state = String(Math.floor(Math.random() * 9e15) + 1e15);
        const redirect = `${CALLBACK_URL}?login_type=wx&domain=1&syzs_prefix=`;
        const params = new URLSearchParams({
            appid: OAUTH_APP_ID,
            redirect_uri: redirect,
            response_type: 'code',
            scope: 'snsapi_login,snsapi_runtime_pcsdk',
            state,
            fast_login: '1',
            self_redirect: 'true',
            style: 'black',
        });
        const page = await request(`${QR_CONNECT_URL}?${params}`, jar);
        if (page.status < 200 || page.status >= 300) throw new Error(`Unable to create WeChat QR session (HTTP ${page.status})`);
        const uuid = /\/connect\/qrcode\/([^"'>\s]+)/.exec(page.body.toString('utf8'))?.[1];
        if (!uuid) throw new Error('Unable to parse the WeChat QR session');
        const qr = await request(`${QR_IMAGE_BASE}${encodeURIComponent(uuid)}`, jar);
        if (qr.status < 200 || qr.status >= 300) throw new Error(`Unable to download WeChat QR image (HTTP ${qr.status})`);
        return { session: { cookies: jar, uuid, state }, qr: qr.body };
    }

    async poll(session: WxLoginSession): Promise<ScanStatus> {
        if (session.oauthCode) return 'authorized';
        const params = new URLSearchParams({ uuid: session.uuid, _: String(Date.now()) });
        const response = await request(`${QR_POLL_URL}?${params}`, session.cookies, {}, 35_000);
        if (response.status < 200 || response.status >= 300) throw new Error(`WeChat QR polling failed (HTTP ${response.status})`);
        const body = response.body.toString('utf8');
        const errcode = /wx_errcode\s*=\s*(\d+)/.exec(body)?.[1];
        if (errcode === '408') return 'waiting';
        if (errcode === '404') return 'scanned';
        if (errcode === '403') return 'cancelled';
        if (errcode === '402') return 'expired';
        if (errcode === '405') {
            const code = /wx_code\s*=\s*'([^']+)'/.exec(body)?.[1];
            if (!code) throw new Error('WeChat authorization response did not include a code');
            session.oauthCode = code;
            return 'authorized';
        }
        throw new Error('Unrecognized WeChat QR polling response');
    }

    async confirm(session: WxLoginSession): Promise<{ openid: string; loginBuffer: string }> {
        if (!session.oauthCode) throw new Error('Waiting for scan authorization');
        const params = new URLSearchParams({
            login_type: 'wx',
            domain: '1',
            syzs_prefix: '',
            code: session.oauthCode,
            state: session.state || '',
        });
        const callback = await request(`${CALLBACK_URL}?${params}`, session.cookies);
        if (callback.status < 200 || callback.status >= 400) {
            throw new Error(`WeChat authorization callback failed (HTTP ${callback.status})`);
        }
        const text = callback.body.toString('utf8');
        let json: any = null;
        if (text.trim().startsWith('{')) {
            try { json = JSON.parse(text); } catch { json = null; }
        }
        const fromHtml = json ? new Map<string, string>() : cookiesFromHtml(text);
        const fromJar = session.cookies.entries(new URL(CALLBACK_URL).hostname);
        const credential = buildCallbackCredential(new Map([...fromHtml, ...fromJar]), json, Date.now());
        if (!credential.openid) throw new Error('WeChat authorization callback did not provide openid');
        if (!credential.accessToken) throw new Error('WeChat authorization callback did not provide access token');
        assertScope(credential.scope);
        const loginBuffer = await requestLoginBuffer(credential);
        let userInfoNickname: string | undefined;
        try {
            const userInfo = await fetchUserInfo(session.cookies, credential.openid, credential.accessToken);
            userInfoNickname = extractUserInfoNickname(userInfo);
        } catch {
            // best effort
        }
        session.cookies.clear();
        session.openid = credential.openid;
        session.nickname = userInfoNickname || credential.nickname;
        session.loginBuffer = loginBuffer;
        return { openid: credential.openid, loginBuffer };
    }

    async issueCode(session: WxLoginSession, appId: string): Promise<string> {
        if (!session.loginBuffer) throw new Error('WeChat login session has not been confirmed');
        return getNativeWxLoginCode(session.loginBuffer, appId);
    }

    destroy(session: WxLoginSession): void {
        session.cookies?.clear();
        session.state = undefined;
        session.oauthCode = undefined;
        session.openid = undefined;
        session.nickname = undefined;
        session.loginBuffer = undefined;
    }
}
