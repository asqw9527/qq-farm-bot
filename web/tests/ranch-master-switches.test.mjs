import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
// This repository runs its tests with Node's built-in runner.
// eslint-disable-next-line test/no-import-node-test
import test from 'node:test'

const backend = readFileSync(new URL('../../core/src/config/ranch-automation.ts', import.meta.url), 'utf8')
const form = readFileSync(new URL('../src/components/settings/AutomationSettingsForm.vue', import.meta.url), 'utf8')
const settingsStore = readFileSync(new URL('../src/stores/setting.ts', import.meta.url), 'utf8')

function readArrayBody(source, marker) {
  const start = source.indexOf(marker)
  assert.notEqual(start, -1, `未找到 ${marker}`)
  const bracket = source.indexOf('[', start)
  const end = source.indexOf('\n]', bracket)
  assert.notEqual(end, -1, `未找到 ${marker} 的数组结束`)
  return source.slice(bracket, end)
}

function readStringArray(source, marker) {
  return [...readArrayBody(source, marker).matchAll(/'([a-z0-9_]+)'/g)].map(match => match[1])
}

function readTupleKeys(source, marker) {
  return [...readArrayBody(source, marker).matchAll(/^\s*\['([a-z0-9_]+)'/gm)].map(match => match[1])
}

const ownKeys = readStringArray(backend, 'export const RANCH_OWN_ACTION_KEYS')
const rewardKeys = readStringArray(backend, 'export const RANCH_REWARD_ACTION_KEYS')
const friendKeys = readStringArray(backend, 'export const RANCH_FRIEND_ACTION_KEYS')

test('牧场分组总开关在前端都有入口，且子动作门控与后端一致', () => {
  for (const master of ['ranch_enabled', 'ranch_own_enabled', 'ranch_reward_enabled', 'ranch_friend_enabled']) {
    assert.ok(form.includes(`v-model="settings.automation.${master}"`), `表单缺少 ${master} 总开关`)
    assert.ok(settingsStore.includes(`${master}?: boolean`), `类型定义缺少 ${master}`)
  }

  const uiOwnKeys = readStringArray(form, 'const ranchOwnKeys')
  const uiRewardKeys = readStringArray(form, 'const ranchRewardKeys')
  assert.deepEqual([...uiOwnKeys].sort(), [...ownKeys].sort(), '自家牧场动作分组与后端不一致')
  assert.deepEqual([...uiRewardKeys].sort(), [...rewardKeys].sort(), '每日奖励动作分组与后端不一致')

  const uiSwitches = readTupleKeys(form, 'const ranchSwitches = [')
  const uiFriendSwitches = readTupleKeys(form, 'const ranchFriendSwitches = [')
  for (const key of [...ownKeys, ...rewardKeys]) {
    assert.ok(uiSwitches.includes(key), `表单缺少牧场动作开关 ${key}`)
  }
  for (const key of friendKeys) {
    assert.ok(uiFriendSwitches.includes(key), `表单缺少好友动作开关 ${key}`)
  }
  assert.ok(form.includes('ranchOwnKeys.has(key)'), '自家动作未按分组总开关禁用')
  assert.ok(form.includes('ranchRewardKeys.has(key)'), '每日奖励动作未按分组总开关禁用')
})
