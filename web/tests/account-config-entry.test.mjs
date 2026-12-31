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

test('餐厅策略只在账号功能设置里配置，不在餐厅页重复挂载', () => {
  const feature = read('web/src/components/settings/AccountFeatureSettings.vue')
  assert.match(feature, /restaurant: \{ title: '餐厅'/)
  assert.match(feature, /<RestaurantStrategyPanel[^>]*v-model="automation\.automation"/)
  assert.match(feature, /key === 'restaurant'\)\s*return automation\.value\.automation\.restaurant_auto_enabled === true/)

  const view = read('web/src/views/Restaurant.vue')
  assert.doesNotMatch(view, /RestaurantStrategyPanel/, '餐厅策略只在账号设置里配置')
  assert.doesNotMatch(view, /key: 'settings'/)

  const panel = read('web/src/components/settings/RestaurantStrategyPanel.vue')
  assert.match(panel, /defineModel<Record<string, any>>\(\{ required: true \}\)/)
  assert.match(panel, /run-automation/)
  assert.doesNotMatch(panel, /saveSettings|fetchSettings|useSettingStore/)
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
