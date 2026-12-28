const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const SRC = path.join(ROOT, 'src');
const activityCenter = require(path.join(DIST, 'services/activity-center'));
const collections = require(path.join(DIST, 'services/collections'));
const gameConfig = require(path.join(DIST, 'config/gameConfig'));
const workerApiSrc = fs.readFileSync(path.join(DIST, 'core/worker-api.js'), 'utf8');
const dpSrc = fs.readFileSync(path.join(SRC, 'runtime/data-provider.ts'), 'utf8');

function readSource(rel) {
    return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

test('活动中心导出节令答题、批量领取、青梅商城与衣衫换符探测接口', () => {
    assert.equal(typeof activityCenter.answerSolarTerm, 'function');
    assert.equal(typeof activityCenter.claimClaimableSolarTerms, 'function');
    assert.equal(typeof activityCenter.getQingMeiMallOffers, 'function');
    assert.equal(typeof activityCenter.probeYishuHuanfuShop, 'function');
});

test('藏品配置热重载函数已导出且可执行', () => {
    assert.equal(typeof collections.reloadCollectionsConfigs, 'function');
    assert.doesNotThrow(() => collections.reloadCollectionsConfigs());
});

test('worker-api 调用的所有服务方法均存在，且无本地未实现的摆放道具命令', () => {
    const re = /require\('(\.\.\/services\/[^']+)'\)\.(\w+)/g;
    const missing = [];
    let count = 0;
    let m;
    while ((m = re.exec(workerApiSrc))) {
        const mod = require(path.resolve(DIST, 'core', m[1]));
        count += 1;
        if (typeof mod[m[2]] !== 'function') missing.push(`${m[1]}.${m[2]}`);
    }
    assert.ok(count > 140, `预期 140 个以上服务调用，实际 ${count}`);
    assert.deepEqual(missing, []);
    assert.match(workerApiSrc, /case 'answerSolarTerm':/);
    assert.match(workerApiSrc, /case 'getQingMeiMallOffers':/);
    assert.match(workerApiSrc, /case 'probeYishuHuanfuShop':/);
    assert.ok(!workerApiSrc.includes("case 'useSelfFarmPlacementItem'"));
    assert.ok(!workerApiSrc.includes("case 'cleanOwnFarmPlacementItems'"));
});

test('data-provider 调用的命令在 worker-api 中均有分发', () => {
    const cases = new Set([...workerApiSrc.matchAll(/case '([^']+)'/g)].map(m => m[1]));
    cases.add('applyRuntimeConfigSnapshot');
    const calls = [...dpSrc.matchAll(/callWorkerApi\([^,]+,\s*'([^']+)'/g)].map(m => m[1]);
    const missing = [...new Set(calls.filter(name => !cases.has(name)))];
    assert.ok(calls.length > 130, `预期 130 个以上 provider 命令调用，实际 ${calls.length}`);
    assert.deepEqual(missing, []);
});

test('控制器对 provider 的方法调用全部已实现', () => {
    const methods = new Set([...dpSrc.matchAll(/^\s{8}(\w+):\s*(?:\(|async)/gm)].map(m => m[1]));
    const missing = [];
    function walk(dir) {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const p = path.join(dir, entry.name);
            if (entry.isDirectory()) walk(p);
            else if (p.endsWith('.ts')) {
                const txt = fs.readFileSync(p, 'utf8');
                for (const m of txt.matchAll(/ctx\.provider\.(\w+)/g)) {
                    if (!methods.has(m[1])) missing.push(`${path.relative(ROOT, p)}:${m[1]}`);
                }
            }
        }
    }
    walk(path.join(SRC, 'controllers/admin'));
    assert.ok(methods.size > 150, `预期 150 个以上 provider 方法，实际 ${methods.size}`);
    assert.deepEqual(missing, []);
});

test('物品配置中的全部种子图标均能在本地资源中找到', () => {
    const items = JSON.parse(fs.readFileSync(path.join(SRC, 'gameConfig/ItemInfo.json'), 'utf8'));
    const seeds = items.filter(item => Number(item.type) === 5);
    assert.ok(seeds.length > 200, `预期 200 种以上种子，实际 ${seeds.length}`);
    const missing = seeds.filter(item => {
        const image = gameConfig.getItemImageById(item.id);
        if (!image) return true;
        const rel = image.replace(/^\/game-config\//, '');
        return !fs.existsSync(path.join(SRC, 'gameConfig', rel));
    });
    assert.deepEqual(missing.map(item => `${item.id}:${item.name}`), []);
    assert.match(gameConfig.getItemImageById(20017), /\/20017\.png$/);
    assert.match(gameConfig.getItemImageById(40017), /\/40017\.png$/);
});

test('前端引用的活动静态资源与资源清单文件均存在', () => {
    const webRoot = path.join(ROOT, '..', 'web');
    const missingRefs = [];
    for (const dir of ['src', 'public']) {
        const base = path.join(webRoot, dir);
        function walk(current) {
            for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
                const full = path.join(current, entry.name);
                if (entry.isDirectory()) { walk(full); continue; }
                if (!/\.(ts|vue|css)$/.test(entry.name)) continue;
                const txt = fs.readFileSync(full, 'utf8');
                for (const m of txt.matchAll(/['"`](\/activity-assets\/[^'"`?\s${}]+)['"`]/g)) {
                    if (!fs.existsSync(path.join(webRoot, 'public', m[1]))) {
                        missingRefs.push(`${path.relative(webRoot, full)} -> ${m[1]}`);
                    }
                }
            }
        }
        walk(base);
    }
    assert.deepEqual(missingRefs, []);

    const assetBase = path.join(SRC, 'gameConfig/seed_images_named');
    const missingListed = [];
    for (const name of fs.readdirSync(assetBase).filter(n => n.endsWith('.json'))) {
        const data = JSON.parse(fs.readFileSync(path.join(assetBase, name), 'utf8'));
        const entries = Array.isArray(data) ? data : (data.entries || []);
        for (const entry of entries) {
            if (entry.file && !fs.existsSync(path.join(assetBase, entry.file))) {
                missingListed.push(`${name} -> ${entry.file}`);
            }
        }
    }
    assert.deepEqual(missingListed, []);
});
