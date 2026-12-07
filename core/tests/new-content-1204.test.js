const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.resolve(__dirname, '..', '..');
const config = require('../dist/config/gameConfig');

const NEW_PLANTS = [
    [1020441, '红豆', 20441, 40441],
    [1021159, '花椒', 21159, 41159],
    [1021394, '绿萼梅', 21394, 41394],
    [1021467, '腊梅花', 21467, 41467],
    [1022990, '儿菜', 22990, 42990],
    [1026024, '木芙蓉', 26024, 46024],
    [1026086, '鹤望兰', 26086, 46086],
    [1029007, '珙桐', 29007, 49007],
    [1029010, '蒙顶山茶', 29010, 49010],
    [1029011, '川芎', 29011, 49011],
];
const GOLD_PLANTS = [
    [1120441, '黄金·红豆', 1040441],
    [1121159, '黄金·花椒', 1041159],
    [1121394, '黄金·绿萼梅', 1041394],
    [1121467, '黄金·腊梅花', 1041467],
    [1122990, '黄金·儿菜', 1042990],
    [1126024, '黄金·木芙蓉', 1046024],
    [1126086, '黄金·鹤望兰', 1046086],
    [1129007, '黄金·珙桐', 1049007],
    [1129010, '黄金·蒙顶山茶', 1049010],
    [1129011, '黄金·川芎', 1049011],
];
const SUFFIXES = NEW_PLANTS.map(([id]) => String(id - 1020000));

function exists(relative) {
    return fs.existsSync(path.join(ROOT, relative));
}

test('12/04 新增 10 个作物与 10 个黄金变种全部可查询', () => {
    for (const [plantId, name, seedId, fruitId] of NEW_PLANTS) {
        const plant = config.getPlantById(plantId);
        assert.ok(plant, `缺少作物 ${plantId}`);
        assert.equal(plant.name, name);
        assert.equal(plant.seed_id, seedId);
        assert.equal(plant.fruit.id, fruitId);
        assert.equal(plant.fruit.count, 48);
        assert.equal(config.getPlantBySeedId(seedId).id, plantId);
        assert.equal(config.getPlantByFruitId(fruitId).id, plantId);
    }
    for (const [plantId, name, fruitId] of GOLD_PLANTS) {
        const plant = config.getPlantById(plantId);
        assert.ok(plant, `缺少黄金变种 ${plantId}`);
        assert.equal(plant.name, name);
        assert.equal(plant.seed_id, null);
        assert.equal(plant.fruit.id, fruitId);
        assert.equal(plant.fruit.count, 10);
        assert.equal(config.getPlantByFruitId(fruitId).id, plantId);
    }
});

test('新作物的种子、果实与黄金果实图标文件齐全', () => {
    const itemIds = [];
    for (const [, , seedId, fruitId] of NEW_PLANTS) itemIds.push(seedId, fruitId);
    for (const [, , fruitId] of GOLD_PLANTS) itemIds.push(fruitId);
    itemIds.push(6011, 2166);
    for (const itemId of itemIds) {
        assert.ok(
            exists(`core/src/gameConfig/seed_images_named/seed_images/${itemId}.png`),
            `缺少图标 ${itemId}`,
        );
    }
});

test('阶段贴图清单与文件齐全，普通与黄金变种分表解析', () => {
    const manifestPath = path.join(ROOT, 'core/src/gameConfig/plant_images/manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    for (const suffix of SUFFIXES) {
        assert.ok(manifest[`Crop_${suffix}`], `缺少普通作物清单 Crop_${suffix}`);
        assert.ok(manifest[`gold/Crop_${suffix}`], `缺少黄金变种清单 gold/Crop_${suffix}`);
        for (let phase = 1; phase <= 6; phase += 1) {
            assert.ok(exists(`core/src/gameConfig/plant_images/Crop_${suffix}/${phase}.png`));
            assert.ok(exists(`core/src/gameConfig/plant_images/gold/Crop_${suffix}/${phase}.png`));
        }
    }
    assert.match(config.getPlantPhaseImage(1021394, 6), /\/game-config\/plant_images\/Crop_1394\/6\.png$/);
    assert.match(config.getPlantPhaseImage(1121394, 6), /\/game-config\/plant_images\/gold\/Crop_1394\/6\.png$/);
});

test('新物品、图鉴与商店商品已增量合入', () => {
    for (const itemId of [40441, 1040441, 2166, 6011, 41394, 1041394]) {
        assert.ok(config.getItemById(itemId), `缺少物品 ${itemId}`);
    }
    for (const param of [40441, 1040441]) {
        assert.equal(config.getIllustratedTypeByParam(param), param >= 1000000 ? '黄金果实' : '普通果实');
        assert.ok(config.getIllustratedSortByParam(param) > 0);
    }
    const goods = JSON.parse(fs.readFileSync(path.join(ROOT, 'core/src/gameConfig/Goods.json'), 'utf8'));
    for (const goodsId of [30001, 30004, 30020]) {
        assert.ok(goods.some(row => row.id === goodsId), `缺少商品 ${goodsId}`);
    }
});
