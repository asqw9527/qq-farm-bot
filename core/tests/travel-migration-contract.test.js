/**
 * 川蜀纪行 · 宠物旅行接线契约测试（零依赖，node --test 直接可跑）。
 *
 * 迁移自 muyuewang/qq-farm-bot-404 时，服务层/协议层/前端页面是整文件照搬的，
 * 真正容易漏的是「接线层」：worker 的 API 分发、配置键白名单、活动玩法注册表。
 * 这些文件在两侧架构不同，不能用 404 的 worker-api.ts 契约测试代替，所以这里
 * 直接按本仓库的源码结构做静态契约断言，防止再次回退。
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const CORE_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(CORE_ROOT, '..');
const read = (rel) => fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');

const TRAVEL_METHODS = [
    'getTravelActivity', 'getTravelMap', 'getTravelDiaries', 'getTravelPass',
    'getTravelCardHolders', 'claimTravelPass', 'placeTravelItem', 'sendTravelInvite',
    'acceptTravelInvite', 'refuseTravelInvite', 'claimTravelInitialItem',
    'claimTravelLetter', 'claimTravelSettle', 'buyTravelFood', 'unlockTravelCard',
    'withdrawTravelDog', 'deployTravelDog', 'getBookProgress', 'claimBookProgressReward',
];

const TRAVEL_SWITCHES = [
    'travel_auto_enabled', 'travel_auto_claim_letter', 'travel_auto_claim_settle',
    'travel_auto_claim_pass', 'travel_auto_start_trip', 'travel_auto_buy_food',
    'travel_auto_buy_allow_gold', 'travel_auto_buy_allow_coupon',
    'travel_auto_buy_allow_diamond', 'travel_auto_guard_swap',
    'travel_auto_claim_book_progress', 'travel_auto_activate_collection',
];

const TRAVEL_ROUTES = [
    '/api/activity-center/travel',
    '/api/activity-center/travel/trip',
    '/api/activity-center/travel/memory',
    '/api/activity-center/travel/map',
    '/api/activity-center/travel/diaries',
    '/api/activity-center/travel/pass',
    '/api/activity-center/travel/pass/claim',
    '/api/activity-center/travel/book-progress',
    '/api/activity-center/travel/book-progress/claim',
    '/api/activity-center/travel/place',
    '/api/activity-center/travel/invite/send',
    '/api/activity-center/travel/invite/accept',
    '/api/activity-center/travel/invite/refuse',
    '/api/activity-center/travel/initial/claim',
    '/api/activity-center/travel/letter/claim',
    '/api/activity-center/travel/settle/claim',
    '/api/activity-center/travel/food/buy',
    '/api/activity-center/travel/dog/withdraw',
    '/api/activity-center/travel/dog/deploy',
    '/api/activity-center/travel/card/unlock',
    '/api/activity-center/travel/card/holders',
];

test('worker 的 API 分发覆盖全部旅行方法', () => {
    const src = read('core/src/core/worker.ts');
    const cases = new Set([...src.matchAll(/case '([^']+)'/g)].map(match => match[1]));
    for (const method of TRAVEL_METHODS) {
        assert.ok(cases.has(method), `worker.ts 缺少 case '${method}'，前端调用会落到 Unknown method`);
    }
});

test('data-provider 暴露全部旅行方法', () => {
    const src = read('core/src/runtime/data-provider.ts');
    for (const method of TRAVEL_METHODS) {
        assert.match(src, new RegExp(`\\b${method}:\\s*\\(`), `data-provider.ts 缺少 ${method}`);
    }
});

test('自动化开关进入类型、默认值、白名单与期限归一化', () => {
    const types = read('core/src/types/config.ts');
    const store = read('core/src/models/store/shared-state.ts');
    for (const key of TRAVEL_SWITCHES) {
        assert.match(types, new RegExp(`\\b${key}: boolean`), `AutomationConfig 缺少 ${key}`);
        assert.match(store, new RegExp(`\\b${key}: (true|false)`), `DEFAULT_ACCOUNT_CONFIG 缺少 ${key}`);
    }
    // 白名单由默认配置的键推导，新增字段会自动放行；确认没有写死成静态列表。
    assert.match(store, /ALLOWED_AUTOMATION_KEYS[^=]*=\s*new Set\(Object\.keys\(DEFAULT_ACCOUNT_CONFIG\.automation\)\)/);
    assert.match(store, /require\('\.\.\/\.\.\/config\/travel-activity-window'\)/);
    assert.match(store, /normalizeTravelSwitches\(cfg\.automation/);
    assert.match(store, /travel_auto_enabled: false/, '主开关必须默认关闭');
    assert.match(store, /travel_auto_buy_allow_gold: true/);
    assert.match(store, /travel_auto_buy_allow_coupon: false/);
    assert.match(store, /travel_auto_buy_allow_diamond: false/);
});

test('活动玩法注册表绑定川蜀纪行活动 ID', () => {
    const src = read('core/src/services/activity-gameplay-registry.ts');
    assert.match(src, /gameplayKey: 'chuanshu', detailTarget: 'chuanshu'/);
    assert.match(src, /activityIds: \(\) => \['2026122500', '2026122501'\]/);
    assert.match(src, /'chuanshu';/, 'ActivityDetailTarget 应包含 chuanshu');
});

test('后端路由与前端 store 使用同一套接口路径', () => {
    const routes = read('core/src/controllers/admin/activity-center/travel-routes.ts');
    const store = read('web/src/stores/travel.ts');
    for (const route of TRAVEL_ROUTES) {
        assert.ok(routes.includes(route), `travel-routes.ts 缺少 ${route}`);
    }
    // /map 与 /diaries 是后端只读诊断接口，前端从 GET /travel 汇总里取数，
    // 不强求 store 逐一调用；其余路由必须与前端调用一一对应。
    const optionalInStore = new Set([
        '/api/activity-center/travel/map',
        '/api/activity-center/travel/diaries',
    ]);
    for (const route of TRAVEL_ROUTES.filter(item => !optionalInStore.has(item))) {
        // 前端的 accept/refuse 共用模板字符串，单独校验两段路径片段。
        if (route.endsWith('/invite/accept') || route.endsWith('/invite/refuse')) {
            assert.match(store, /\/api\/activity-center\/travel\/invite\/\$\{accept \? 'accept' : 'refuse'\}/);
            continue;
        }
        assert.ok(store.includes(route), `web store 缺少 ${route}`);
    }
    const storePaths = [...store.matchAll(/['`](\/api\/activity-center\/travel[^'`$]*)/g)]
        .map(match => match[1].replace(/\/$/, ''));
    for (const used of storePaths) {
        assert.ok(TRAVEL_ROUTES.includes(used) || used.includes('/invite'), `web store 调用了未挂载的路径 ${used}`);
    }
});

test('前后端活动窗口字面量保持一致', () => {
    const core = read('core/src/config/travel-activity-window.ts');
    const web = read('web/src/utils/travel-activity-window.ts');
    const pick = (src, name) => {
        const match = new RegExp(`${name}\\s*=\\s*(\\d+)`).exec(src);
        assert.ok(match, `缺少 ${name}`);
        return match[1];
    };
    for (const name of ['TRAVEL_ACTIVITY_BEGIN_SEC', 'TRAVEL_ACTIVITY_END_SEC']) {
        assert.equal(pick(core, name), pick(web, name), `${name} 前后端不一致`);
    }
});

test('协议文档存在且被文档索引收录', () => {
    assert.ok(fs.existsSync(path.join(REPO_ROOT, 'docs/travel-protocols.md')));
    assert.match(read('docs/README.md'), /travel-protocols\.md/);
});

test('上线后实网修复已落地（结算兜底 / 邀请重试 / 只读并发）', () => {
    const travel = read('core/src/services/activity-center/travel.ts');
    const auto = read('core/src/services/travel-auto.ts');
    const proto = read('core/src/proto/travelpb.proto');
    const worker = read('core/src/core/worker.ts');
    // 归家待结算时 cities 可能缺失；1049003 自动补领并重发，且不能重入互斥队列。
    assert.match(travel, /function journeyInProgress\(/);
    assert.match(travel, /code=1049003/);
    assert.match(travel, /async function claimSettleOnce\(/);
    // 邀请列表串行 + 退避重试，失败时回传 degraded，pending 字段要有 proto 定义。
    assert.match(travel, /INVITES_RETRY_DELAYS/);
    assert.match(travel, /degraded/);
    assert.match(proto, /int64 pending = 2;/);
    // 自动选狗按加点循环、看护不再排除休息中的狗。
    assert.match(auto, /canTravelIgnoringGuard/);
    assert.match(auto, /pickTripDog/);
    // 保留本仓库独有的活动窗口门控，并允许单测注入时间。
    assert.match(auto, /isTravelActivityActive\(nowSec\)/);
    assert.match(auto, /nowSec = Date\.now\(\) \/ 1000/);
    // 面板只读接口跳过自动化互斥队列。
    assert.match(worker, /READ_ONLY_PANEL_METHODS/);
    assert.match(worker, /await dispatchPanelMethod\(\)/);
});

test('前端 DTO 放行 chuanshu 且能表达待响应邀请', () => {
    const dto = read('web/src/stores/activity-center.ts');
    const store = read('web/src/stores/travel.ts');
    const tab = read('web/src/components/activity/gameplays/chuanshu/ChuanshuTripTab.vue');
    assert.match(dto, /'yishuhuanfu', 'chuanshu'\]/, 'detailTarget / gameplayTargets 白名单应包含 chuanshu');
    assert.match(dto, /gameplayKey === 'chuanshu' \|\| normalizedDetailTarget === 'chuanshu'/);
    assert.match(dto, /'chuanshu' \| 'trip'/, 'ActivityTabKey 应包含 chuanshu');
    assert.match(store, /pending: boolean/);
    assert.match(store, /degraded\?: boolean/);
    assert.match(store, /next\.invites\?\.degraded/);
    assert.match(tab, /row\.pending/);
});

test('设置页川蜀卡片只在农场且活动期内出现，窗口时钟响应式', () => {
    const form = read('web/src/components/settings/AutomationSettingsForm.vue');
    assert.match(form, /v-if="travelActivityActive && !inRanch"/);
    assert.match(form, /const nowSec = ref\(Date\.now\(\) \/ 1000\)/);
    assert.match(form, /onMounted\(/);
    assert.match(form, /onUnmounted\(/);
    assert.match(form, /isTravelActivityActive\(nowSec\.value\)/);
});

test('协议级测试、抓包 fixture 与复现工具齐备', () => {
    for (const rel of [
        'core/tests/travel-protocol.test.js',
        'core/tests/travel-auto.test.js',
        'core/tests/fixtures/travel-capture.json',
        'tools/analyze-har-ws.js',
        'tools/dump-activity-json.js',
        'tools/build-travel-data.js',
        'tools/summarize-travel-tree.js',
    ]) {
        assert.ok(fs.existsSync(path.join(REPO_ROOT, rel)), `缺少 ${rel}`);
    }
    assert.match(read('docs/travel-protocols.md'), /上线后实网修复/);
});
