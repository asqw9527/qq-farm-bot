import crypto from 'node:crypto';
import { getNativeWxLoginCode } from './native-protocol';
import { getGameassistDeviceCookies, seedDeviceCookies } from './device-identity';

/**
 * 微信扫码登录（gameassist / 腾讯手游助手渠道）。
 *
 * 背景：原实现借用 PC 应用宝内部 OAuth（pcyyb_oauth，AppID wxd44977328b36e647），
 * 该入口已对外部关闭，对任何 code 都返回 403 / -107 RC_NO_AUTH_ERR。
 * 手游助手（AppID wxef99873dbfab493c）共用 yybadaccess 的 loginBuffer 端点，
 * 换到的票据与原原生协议完全兼容，因此只替换扫码/回调链路，其余保持不变。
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
/** 手游助手的网站应用 AppID。 */
const OAUTH_APP_ID = 'wxef99873dbfab493c';
/**
 * 官方手游助手客户端 UA（2026-12-21 抓包）。网关会校验请求形态，
 * 随机 UA / 纯 'Mozilla/5.0' 无法过 syzs_oauth 回调的设备校验。
 * UA 版本需与设备 Cookie 里的 androws_version 保持一致，否则回调判 -107。
 */
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0 CefView/1.0 (Windows; en-us) SYZSAppClient/6.10.7710.597 Safari/537.36';
const QR_REFERER = 'https://pcnew.syzs.qq.com/';
const AUTH_REFERER = 'https://open.weixin.qq.com/';
const BROWSER_ACCEPT = 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7';
/** 官方手游助手扫码页注入的深色二维码样式（抓包原样，网关会校验请求形态）。 */
const QR_HREF = 'data:text/css;base64,CmJvZHkge2JhY2tncm91bmQtY29sb3I6ICMxYTFhMWE7fQouaW1wb3dlckJveCB7YmFja2dyb3VuZC1jb2xvcjogIzFhMWExYTt9Ci5pbXBvd2VyQm94IC5xcmNvZGUge3dpZHRoOiAxNjBweDttYXJnaW4tdG9wOjI1cHg7fQouaW1wb3dlckJveCAudGl0bGUge3dpc3BsYXk6IG5vbmU7fQouaW1wb3dlckJveCAuaW5mbyB7d2lkdGg6IDIwNnB4O2NvbG9yOiByZ2JhKDI1NSwgMjU1LCAyNTUsIDAuNTUpO30KLnN0YXR1c19pY29uIHtkaXNwbGF5OiBub25lfQouaW1wb3dlckJveCAuc3RhdHVzIHt0ZXh0LWFsaWduOiBjZW50ZXI7Y29sb3I6IHJnYmEoMjU1LCAyNTUsIDI1NSwgMC41NSk7fQouanNfcXVpY2tfbG9naW4ge21hcmdpbi10b3A6IDIwcHh9Ci5qc19xdWlja19sb2dpbl9uaWNrbmFtZS5xbG9naW5fdXNlcl9uaWNrbmFtZSB7Y29sb3I6IHJnYmEoMjU1LCAyNTUsIDI1NSwgMC45KTt9Cg==';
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
    // 不对票据里的宿主字段做固定值校验：gameassist 票据声明的宿主就是手游助手
    // AppID（wxef99873dbfab493c），与应用宝不同属正常；原生协议层按票据自洽解析。
    return loginBuffer;
}

export class WxLoginService {
    async createQrSession(): Promise<{ session: WxLoginSession; qr: Buffer }> {
        const jar = new CookieJar();
        // 关键：把官方客户端的整套 qq.com 设备身份 Cookie 预置进 CookieJar。
        // open.weixin.qq.com 与 yybadaccess.3g.qq.com 同属 *.qq.com，后续请求会自动带上。
        // 缺这套身份时同一 code 会被 syzs_oauth 网关判 403 -107 RC_NO_AUTH_ERR。
        seedDeviceCookies(jar, getGameassistDeviceCookies());
        // 官方客户端扫码页携带的 appid Cookie（抓包确认），补齐以免请求形态偏离。
        jar.set('qq.com', 'appid', OAUTH_APP_ID, 'qq.com');
        // 网关要求 state 为官方形状的浮点数字串（官方 JS：100 * Math.random() 后 toFixed）。
        // 纯整数 state 已被网关拒绝，必须保留小数位。
        const state = (Math.random() * 100).toFixed(14);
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
            href: QR_HREF,
        });
        const page = await request(`${QR_CONNECT_URL}?${params}`, jar, {
            headers: {
                'sec-ch-ua': '"Not(A:Brand";v="8", "Chromium";v="144"',
                'sec-ch-ua-mobile': '?0',
                'sec-ch-ua-platform': '"Windows"',
                'Upgrade-Insecure-Requests': '1',
                'User-Agent': USER_AGENT,
                'Accept': BROWSER_ACCEPT,
                'Sec-Fetch-Site': 'same-site',
                'Sec-Fetch-Mode': 'navigate',
                'Sec-Fetch-User': '?1',
                'Sec-Fetch-Dest': 'iframe',
                'Referer': QR_REFERER,
                'Accept-Language': 'en-US,en;q=0.9',
            },
        });
        if (page.status < 200 || page.status >= 300) throw new Error(`Unable to create WeChat QR session (HTTP ${page.status})`);
        const uuid = /\/connect\/qrcode\/([^"'>\s]+)/.exec(page.body.toString('utf8'))?.[1];
        if (!uuid) throw new Error('Unable to parse the WeChat QR session');
        const qr = await request(`${QR_IMAGE_BASE}${encodeURIComponent(uuid)}`, jar, {
            headers: { 'User-Agent': USER_AGENT, 'Referer': QR_REFERER },
        });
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
        const callback = await request(`${CALLBACK_URL}?${params}`, session.cookies, {
            headers: {
                'sec-ch-ua': '"Not(A:Brand";v="8", "Chromium";v="144"',
                'sec-ch-ua-mobile': '?0',
                'sec-ch-ua-platform': '"Windows"',
                'upgrade-insecure-requests': '1',
                'User-Agent': USER_AGENT,
                'Accept': BROWSER_ACCEPT,
                'Referer': AUTH_REFERER,
                'Accept-Language': 'en-US,en;q=0.9',
                'Sec-Fetch-Site': 'same-site',
                'Sec-Fetch-Mode': 'navigate',
                'Sec-Fetch-Dest': 'iframe',
                'Priority': 'u=0, i',
            },
        });
        if (callback.status < 200 || callback.status >= 400) {
            // 诊断：腾讯回调 403 时必须保留响应体（含 errcode / 风控提示），否则无法区分风控与会话失效。
            const preview = callback.body.toString('utf8').slice(0, 4000);
            console.error(`[wx-login] syzs_oauth callback HTTP ${callback.status}: ${preview}`);
            let bizCode = '';
            try {
                const parsed = JSON.parse(preview);
                bizCode = String(parsed?.code ?? parsed?.errcode ?? '');
            }
            catch { /* 非 JSON 响应体不做解析 */ }
            // -107 = RC_NO_AUTH_ERR（设备身份校验失败）；-105 = 手游助手账号登录风险拦截。
            const hint = bizCode === '-107' || /RC_NO_AUTH_ERR/.test(preview)
                ? '：设备身份校验失败（-107），请重新抓包并导入本机真实设备身份 Cookie（tools/wx-import-identity.cjs）'
                : bizCode === '-105'
                    ? '：手游助手账号登录风险（-105），需更换设备身份或改用其他扫码渠道'
                    : '';
            throw new Error(`WeChat authorization callback failed (HTTP ${callback.status}${bizCode ? `, bizCode=${bizCode}` : ''})${hint}`);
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
        session.cookies.clear();
        session.openid = credential.openid;
        // 昵称直接用回调凭据里的值：手游助手与参考项目一致，不再额外查询
        // 应用宝业务域的 user_info（对该渠道票据不适用，且无超时会拖慢扫码）。
        session.nickname = credential.nickname;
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
