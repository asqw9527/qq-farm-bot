import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
// This repository runs its tests with Node's built-in runner.
// eslint-disable-next-line test/no-import-node-test
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = relative => fs.readFileSync(path.join(ROOT, relative), 'utf8')
const exists = relative => fs.existsSync(path.join(ROOT, relative))

test('餐厅策略按方案 A 最小挂载到本地设置自动控制页并复用统一保存', () => {
  const view = read('web/src/views/Settings.vue')
  assert.match(view, /import RestaurantStrategyPanel from '@\/components\/settings\/RestaurantStrategyPanel\.vue'/)
  assert.match(view, /<RestaurantStrategyPanel[\s\S]*?v-model="localAutomationSettings\.automation"[\s\S]*?:saving="automationSaving"[\s\S]*?@save="saveAutomationSettings"/)
  // 农场场景保存自动控制时放行餐厅键，牧场场景只提交 ranch_ 前缀键。
  assert.match(view, /Object\.entries\(source\.automation\)\.filter\(\(\[key\]\) => key\.startsWith\('ranch_'\) === inRanch\.value\)/)

  const restaurantView = read('web/src/views/Restaurant.vue')
  assert.doesNotMatch(restaurantView, /RestaurantStrategyPanel/, '餐厅策略只在设置页配置')
  assert.doesNotMatch(restaurantView, /key: 'settings'/)

  const panel = read('web/src/components/settings/RestaurantStrategyPanel.vue')
  assert.match(panel, /defineModel<Record<string, any>>\(\{ required: true \}\)/)
  assert.match(panel, /const MASTER: \[string, string\] = \['restaurant_auto_enabled'/)
  assert.match(panel, /run-automation/)
  assert.match(panel, /emit\('save'\)/, '保存按钮复用设置页统一保存流程')
  assert.doesNotMatch(panel, /saveSettings|fetchSettings|useSettingStore/)
})

test('方案B的账号功能设置面板与配套组件已完全移除', () => {
  const view = read('web/src/views/Settings.vue')
  assert.doesNotMatch(view, /AccountFeatureSettings/)
  assert.doesNotMatch(view, /account-config/)
  assert.doesNotMatch(view, /saveAccountConfigSettings/)

  for (const file of [
    'web/src/components/settings/AccountFeatureSettings.vue',
    'web/src/components/settings/BagSeedPriority.vue',
    'web/src/components/settings/MysteryShopAutomationFields.vue',
    'web/src/components/settings/StrategySettingsTab.vue',
    'web/src/components/settings/StrategyTimingPanel.vue',
    'web/src/components/settings/TravelDogPriority.vue',
    'web/src/constants/activity-windows.ts',
    'web/src/utils/mystery-shop.ts',
    'web/src/utils/ranch.ts',
    'web/src/utils/travel-whitelist.mjs',
    'web/src/utils/visual-viewport.ts',
  ])
    assert.ok(!exists(file), `方案B配套文件应已移除：${file}`)
})

test('牧场设置菜单移除后，牧场策略页承接实验室自动培育策略', () => {
  const form = read('web/src/components/settings/AutomationSettingsForm.vue')
  for (const key of ['ranch_lab_plan', 'ranch_lab_allow_coupon', 'ranch_lab_coupon_limit', 'ranch_lab_animals', 'ranch_lab_animal'])
    assert.ok(form.includes(key), `牧场策略表单缺少 ${key}`)
  assert.match(form, /function setRanchLabAnimal/)
  assert.match(form, /RANCH_LAB_PLAN_OPTIONS/)
  assert.match(form, /RanchCubPriority/)
  assert.doesNotMatch(form, /@\/utils\/ranch/, '牧场实验室选项由表单本地常量维护')

  const ranchView = read('web/src/views/RanchStrategy.vue')
  assert.match(ranchView, /panel="strategy"/)
  assert.match(ranchView, /:ranch-animal-options="ranchAnimalOptions"/)
})
