const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { WxLoginService } = require('../dist/services/wx-login/service');
const deviceIdentity = require('../dist/services/wx-login/device-identity');

/** 与 service.ts 内部 CookieJar 同接口的测试替身。 */
function makeJar() {
    const buckets = new Map();
    const key = (h) => String(h || '').toLowerCase().replace(/^\./, '');
    const jar = {
        set(host, name, value, domain) {
            const k = key(domain || host);
            if (!k) return;
            if (!buckets.has(k)) buckets.set(k, new Map());
            buckets.get(k).set(name, value);
        },
        get(host, name) {
            const k = key(host);
            for (const [d, b] of buckets) if (k === d || k.endsWith(`.${d}`) && b.has(name)) return b.get(name);
            return undefined;
        },
        entries(host) {
            const k = key(host);
            const out = new Map();
            for (const [d, b] of buckets) {
                if (k === d || k.endsWith(`.${d}`)) for (const [n, v] of b) out.set(n, v);
            }
            return out;
        },
        header(url) {
            let host = '';
            try { host = new URL(url).hostname; } catch { return ''; }
            return [...jar.entries(host)].map(([n, v]) => `${n}=${v}`).join('; ');
        },
        absorb() {},
        clear() { buckets.clear(); },
    };
    return jar;
}

function mockFetch(calls, responses) {
    return async (url, init = {}) => {
        calls.push({ url: String(url), headers: new Headers(init.headers || {}) });
        const body = responses.shift();
        assert.notEqual(body, undefined, 'mock fetch 收到超出预期的请求');
        return { status: 200, headers: new Headers(), arrayBuffer: async () => Buffer.from(body) };
    };
}

test('confirm 走 syzs_oauth 回调，昵称取自回调凭据，不再查询 user_info', async () => {
    const originalFetch = global.fetch;
    const calls = [];
    const responses = [
        '{}', // 回调页
        JSON.stringify({ code: 0, ext_info: { list_s: { login_buffer: { value: ['login-buffer'] } } } }), // loginBuffer
    ];
    global.fetch = mockFetch(calls, responses);
    try {
        const cookies = makeJar();
        // 回调凭据来自响应/Jar：手工预置 openid + token 模拟回调写入。
        cookies.set('yybadaccess.3g.qq.com', 'openid', 'openid-value');
        cookies.set('yybadaccess.3g.qq.com', 'accesstoken', 'access-token-value');
        cookies.set('yybadaccess.3g.qq.com', 'refreshtoken', 'refresh-token-value');
        cookies.set('yybadaccess.3g.qq.com', 'nickname', 'wechat-nickname');
        const session = { cookies, uuid: 'uuid', state: '12.34567890123456', oauthCode: 'oauth-code' };

        const result = await new WxLoginService().confirm(session);

        assert.deepEqual(calls.map((call) => new URL(call.url).pathname), [
            '/syzslogin/syzs_oauth',
            '/pc_yyb_auth/pcyyb_get_wx_login_buffer_auth',
        ]);
        assert.equal(result.loginBuffer, 'login-buffer');
        assert.equal(result.openid, 'openid-value');
        assert.equal(session.nickname, 'wechat-nickname');
        // 回调必须带官方 UA / Referer / sec-ch，否则网关判设备身份失败。
        const callbackHeaders = calls[0].headers;
        assert.match(callbackHeaders.get('user-agent'), /SYZSAppClient/);
        assert.equal(callbackHeaders.get('referer'), 'https://open.weixin.qq.com/');
        assert.equal(callbackHeaders.get('sec-fetch-site'), 'same-site');
    } finally {
        global.fetch = originalFetch;
    }
});

test('createQrSession 注入设备 Cookie、state 为浮点串、带官方 UA/Referer', async () => {
    const originalFetch = global.fetch;
    const originalEnv = process.env.WX_DEVICE_IDENTITY_FILE;
    const idFile = path.join(os.tmpdir(), `wx-id-${Date.now()}.json`);
    fs.writeFileSync(idFile, JSON.stringify({
        source: 'imported',
        cookies: {
            guid: '579a81963ee7f715bdb3c3a32663fc7a',
            qimei36: '4bf7d0a981d944aed0a9e62930001921a218',
            'yybClient-id': '09991659-493c-426e-9568-08eb82b60f14',
        },
    }));
    process.env.WX_DEVICE_IDENTITY_FILE = idFile;
    deviceIdentity.resetDeviceIdentityCache();

    const calls = [];
    const responses = [
        '<html><script>qrcode("/connect/qrcode/abc123")</script></html>', // 二维码页
        'QR-IMAGE', // 二维码图片
    ];
    global.fetch = mockFetch(calls, responses);
    try {
        const { session, qr } = await new WxLoginService().createQrSession();

        assert.equal(qr.toString(), 'QR-IMAGE');
        assert.match(session.state, /^\d+\.\d{14}$/, 'state 必须是官方浮点串');
        const page = calls[0];
        const pageUrl = new URL(page.url);
        assert.equal(pageUrl.pathname, '/connect/qrconnect');
        assert.match(pageUrl.searchParams.get('href') || '', /^data:text\/css;base64,/, '必须带官方内嵌样式参数 href');
        assert.equal(page.headers.get('referer'), 'https://pcnew.syzs.qq.com/');
        assert.match(page.headers.get('user-agent'), /SYZSAppClient/);
        assert.equal(page.headers.get('sec-fetch-user'), '?1', '必须带官方 iframe 导航请求头');
        assert.equal(page.headers.get('sec-fetch-dest'), 'iframe');
        const cookie = page.headers.get('cookie') || '';
        assert.match(cookie, /guid=579a8196/, '必须注入 guid 设备身份');
        assert.match(cookie, /qimei36=4bf7d0a9/, '必须注入 qimei36 设备身份');
        assert.match(cookie, /yybClient-id=09991659/, '必须注入客户端标识');
        assert.match(cookie, /appid=wxef99873dbfab493c/, '必须注入官方 appid Cookie');
        // 二维码图片请求也带官方 UA。
        assert.match(calls[1].headers.get('user-agent'), /SYZSAppClient/);
    } finally {
        global.fetch = originalFetch;
        deviceIdentity.resetDeviceIdentityCache();
        if (originalEnv === undefined) delete process.env.WX_DEVICE_IDENTITY_FILE;
        else process.env.WX_DEVICE_IDENTITY_FILE = originalEnv;
        try { fs.unlinkSync(idFile); } catch {}
    }
});

test('设备身份缺失 guid 时重新生成，不把残缺身份发到网关', () => {
    const originalEnv = process.env.WX_DEVICE_IDENTITY_FILE;
    const idFile = path.join(os.tmpdir(), `wx-id-bad-${Date.now()}.json`);
    fs.writeFileSync(idFile, JSON.stringify({ cookies: { qimei36: 'abc' } }));
    process.env.WX_DEVICE_IDENTITY_FILE = idFile;
    deviceIdentity.resetDeviceIdentityCache();
    try {
        const cookies = deviceIdentity.getGameassistDeviceCookies();
        assert.equal(cookies.guid.length, 32, '应重新生成 32 位 guid');
        assert.equal(cookies.qimei36.length, 36, '应重新生成 36 位 qimei36');
        assert.equal(deviceIdentity.describeDeviceIdentity().present, true);
    } finally {
        deviceIdentity.resetDeviceIdentityCache();
        if (originalEnv === undefined) delete process.env.WX_DEVICE_IDENTITY_FILE;
        else process.env.WX_DEVICE_IDENTITY_FILE = originalEnv;
        try { fs.unlinkSync(idFile); } catch {}
    }
});
