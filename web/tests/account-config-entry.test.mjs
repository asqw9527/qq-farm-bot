import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
// This repository runs its tests with Node's built-in runner.
// eslint-disable-next-line test/no-import-node-test
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = relative => fs.readFileSync(path.join(ROOT, relative), 'utf8')

test('设置页挂载 404 账号功能设置并提供统一保存', () => {
  const view = read('web/src/views/Settings.vue')
  assert.match(view, /import AccountFeatureSettings from '@\/components\/settings\/AccountFeatureSettings\.vue'/)
  assert.match(view, /key: 'account-config', label: '账号设置'/)
  assert.match(view, /<AccountFeatureSettings\b/)
  assert.match(view, /v-model:strategy="localStrategySettings"/)
  assert.match(view, /v-model:automation="localAutomationSettings"/)
  assert.match(view, /@save="saveAccountConfigSettings"/)
  assert.match(view, /async function saveAccountConfigSettings/)
  assert.match(view, /settingStore\.saveSettings\(accountId, payload\)/)
})

test('餐厅策略按方案 A 挂载到设置自动控制页并复用统一保存，账号设置面板与餐厅页不再重复挂载', () => {
  const view = read('web/src/views/Settings.vue')
  const feature = read('web/src/components/settings/AccountFeatureSettings.vue')
  assert.match(view, /import RestaurantStrategyPanel from '@\/components\/settings\/RestaurantStrategyPanel\.vue'/)
  assert.match(view, /<RestaurantStrategyPanel[\s\S]*?v-model="localAutomationSettings\.automation"[\s\S]*?:saving="automationSaving"[\s\S]*?@save="saveAutomationSettings"/)
  assert.doesNotMatch(feature, /RestaurantStrategyPanel|<RestaurantStrategyPanel/, '餐厅策略已从账号功能设置面板拆出')
  assert.doesNotMatch(feature, /restaurant: \{ title: '餐厅'/, '账号功能设置面板不再保留餐厅模块卡片')

  const restaurantView = read('web/src/views/Restaurant.vue')
  assert.doesNotMatch(restaurantView, /RestaurantStrategyPanel/, '餐厅策略只在设置页配置')
  assert.doesNotMatch(restaurantView, /key: 'settings'/)

  const panel = read('web/src/components/settings/RestaurantStrategyPanel.vue')
  assert.match(panel, /defineModel<Record<string, any>>\(\{ required: true \}\)/)
  assert.match(panel, /run-automation/)
  assert.match(panel, /emit\('save'\)/, '保存按钮复用设置页统一保存流程')
  assert.doesNotMatch(panel, /saveSettings|fetchSettings|useSettingStore/)
})

test('牧场设置菜单已从账号功能设置面板移除，牧场策略页承接实验室自动培育策略', () => {
  const feature = read('web/src/components/settings/AccountFeatureSettings.vue')
  assert.doesNotMatch(feature, /ranch: \{ title: '牧场'/, '账号功能设置面板不再保留牧场模块卡片')
  assert.doesNotMatch(feature, /activeModule === 'ranch'/, '账号功能设置面板不再渲染牧场配置表单')
  assert.doesNotMatch(feature, /RanchCubPriority/, '牧场补栏优先级由牧场策略页维护')

  const form = read('web/src/components/settings/AutomationSettingsForm.vue')
  for (const key of ['ranch_lab_plan', 'ranch_lab_allow_coupon', 'ranch_lab_coupon_limit', 'ranch_lab_animals', 'ranch_lab_animal'])
    assert.ok(form.includes(key), `牧场策略表单缺少 ${key}`)
  assert.match(form, /function setRanchLabAnimal/)
  assert.match(form, /RANCH_LAB_PLAN_OPTIONS/)
  assert.match(form, /RanchCubPriority/)

  const ranchView = read('web/src/views/RanchStrategy.vue')
  assert.match(ranchView, /panel="strategy"/)
  assert.match(ranchView, /:ranch-animal-options="ranchAnimalOptions"/)
})

test('账号功能设置依赖的 404 组件与工具均已迁入', () => {
  const required = [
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
  ]
  for (const file of required)
    assert.ok(fs.existsSync(path.join(ROOT, file)), `缺少迁移文件 ${file}`)
})
