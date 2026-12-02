const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

/**
 * 新增的两类「写操作」接口在本项目多用户体系下的权限契约。
 * 这两处如果退化成只要登录就能调用，普通用户就能改全局资源 / 操作别人的账号，
 * 所以钉住静态接线，避免后续重构时把校验悄悄摘掉。
 */
const CORE = path.resolve(__dirname, '..');
const read = relative => fs.readFileSync(path.join(CORE, relative), 'utf8');

test('官方资源热同步会写覆盖层并热重载，必须仅管理员可触发', () => {
    const routes = read('src/controllers/admin/game-resource-sync-routes.ts');
    assert.match(routes, /requireAdmin/, '路由必须引入 requireAdmin');
    assert.match(
        routes,
        /app\.use\('\/api\/system\/game-resources', authRequired, requireAdmin\)/,
        'authRequired 先解析身份，再由 requireAdmin 挡住普通用户',
    );
    const adminIndex = read('src/controllers/admin/index.ts');
    assert.match(adminIndex, /mountGameResourceSyncRoutes\(app, ctx\)/, '路由必须挂载');
    assert.match(adminIndex, /express\.static\(overlayDir/, '覆盖层静态目录必须优先于内置目录');
});

test('口令码批量兑换只接受当前登录用户可见的账号', () => {
    const routes = read('src/controllers/admin/giftcode-routes.ts');
    assert.match(routes, /getAccountIds\(ctx, req as any\)/, '必须用可见账号列表过滤 accountIds');
    assert.match(routes, /status\(403\)/, '越权账号必须返回 403');
    assert.match(routes, /MAX_ACCOUNTS_PER_REQUEST = 20/, '批量上限不能丢');
});

test('热同步的覆盖层解析与热重载链路完整', () => {
    const runtimePaths = read('src/config/runtime-paths.ts');
    assert.match(runtimePaths, /getGameConfigOverlayDir/);
    assert.match(runtimePaths, /resolveGameConfigFile/);
    const gameConfig = read('src/config/gameConfig.ts');
    assert.match(gameConfig, /getGameConfigStats/);
    assert.match(gameConfig, /scanPngIds\(path\.join\(overlayDir, 'seed_images_named', 'seed_images'\)/);
    const provider = read('src/runtime/data-provider.ts');
    assert.match(provider, /reloadAllGameConfigs/);
    const worker = read('src/core/worker.ts');
    assert.match(worker, /reloadCollectionsConfigs/, 'Worker 重载时藏品表要同步刷新');
    const settings = read('../web/src/views/Settings.vue');
    assert.match(settings, /GameResourceSyncPanel/);
    assert.match(settings, /v-if="isAdmin"/, '系统级同步面板不对普通用户展示');
});
