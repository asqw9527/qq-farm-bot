const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// 89 版（2026-12-01）新作物「金魔方」与同批活动物品的静态配置，
// 解表来自 muyuewang/qq-farm-bot-404 @ 60fa69d，图标补齐自 muyuewang/qq-farm-bot-li。
// 图鉴卡片的名字取 getPlantNameBySeedId()，查不到植株时回退「种子${seedId}」，
// 背包卡片回退「物品${id}」+「物」字占位图，所以名称条目与 <id>.png 必须成对存在。
const configDir = path.join(__dirname, '../src/gameConfig');
const imageDir = path.join(configDir, 'seed_images_named/seed_images');
const items = JSON.parse(fs.readFileSync(path.join(configDir, 'ItemInfo.json'), 'utf8'));
const plants = JSON.parse(fs.readFileSync(path.join(configDir, 'Plant.json'), 'utf8'));
const illustrated = JSON.parse(fs.readFileSync(path.join(configDir, 'Illustrated.json'), 'utf8'));
const itemById = new Map(items.map(row => [Number(row.id), row]));
const plantById = new Map(plants.map(row => [Number(row.id), row]));

const KING_CUBE_ITEMS = [
  [20533, '金魔方种子', 5],
  [40533, '金魔方', 6],
  [2165, '金魔方头像框', 10],
  [101627, '福气金豆礼包', 11],
  [204013, '七彩花弦', 18],
];

function assertIcon(itemId) {
  const file = path.join(imageDir, `${itemId}.png`);
  assert.ok(fs.existsSync(file), `缺少 ${itemId}.png 图标`);
  const buffer = fs.readFileSync(file);
  assert.ok(buffer.length > 1024, `${itemId}.png 文件内容异常`);
  assert.equal(buffer.subarray(1, 4).toString(), 'PNG', `${itemId}.png 不是 PNG`);
}

test('89 版新物品都有中文名、正确类型与专属图标', () => {
  for (const [id, name, type] of KING_CUBE_ITEMS) {
    const item = itemById.get(id);
    assert.ok(item, `ItemInfo 缺少 ${id}`);
    assert.equal(item.name, name, `${id} 名称不匹配`);
    assert.equal(Number(item.type), type, `${id} 类型不匹配`);
    assertIcon(id);
  }
});

test('金魔方种子与果实沿用官方等级、售价与模型资源', () => {
  const seed = itemById.get(20533);
  assert.equal(seed.level, 41);
  assert.equal(seed.sells, '1001:2000');
  assert.equal(seed.asset_name, 'Crop_533');
  assert.equal(seed.interaction_type, 'plant');

  const fruit = itemById.get(40533);
  assert.equal(fruit.level, 41);
  assert.equal(fruit.sells, '1005:6');
  assert.equal(fruit.asset_name, 'Crop_533');
});

test('金魔方植株登记了种子/果实双向映射，图鉴卡片不再回退「种子20533」', () => {
  const plant = plantById.get(1020533);
  assert.ok(plant, 'Plant 缺少金魔方植株');
  assert.equal(plant.name, '金魔方');
  assert.equal(Number(plant.seed_id), 20533);
  assert.equal(Number(plant.fruit.id), 40533);
  assert.equal(Number(plant.fruit.count), 10);
  assert.equal(plant.seasons, 1);
  // 六段各 8640 秒，成熟段为 0，合计 43200 秒（12 小时）
  const seconds = plant.grow_phases.split(';').filter(Boolean)
    .reduce((sum, part) => sum + Number(part.split(':')[1]), 0);
  assert.equal(seconds, 43200);
});

test('金魔方图鉴条目已登记，且既有红薯配置未被全量覆盖', () => {
  const row = illustrated.find(x => Number(x.id) === 4053301);
  assert.ok(row, 'Illustrated 缺少金魔方图鉴');
  assert.equal(Number(row.param), 40533);
  assert.equal(row.illustrated_type, '普通图鉴');
  assert.equal(Number(row.sort), 30040);

  // 增量移植不能把上一轮以薯换福的本地口径回退掉
  assert.equal(itemById.get(1032).type, 19);
  assert.equal(itemById.get(40307).name, '红薯');
  assert.ok(plantById.get(1020307), '红薯植株必须保留');
});
