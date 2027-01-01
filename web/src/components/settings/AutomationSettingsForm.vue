<script setup lang="ts">
import type { SettingsState } from '@/stores/setting'
import { NCheckbox, NCheckboxGroup } from 'naive-ui/es/checkbox'
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { isTravelActivityActive } from '@/utils/travel-activity-window'
import BaseButton from '@/components/ui/BaseButton.vue'
import BaseInput from '@/components/ui/BaseInput.vue'
import BaseSelect from '@/components/ui/BaseSelect.vue'
import BaseSwitch from '@/components/ui/BaseSwitch.vue'
import HourInput from '@/components/ui/HourInput.vue'
import RanchCubPriority from './RanchCubPriority.vue'

export type AutomationSettingsFormModel = Pick<
  SettingsState,
  | 'automation'
  | 'fertilizerBuyOrganicCount'
  | 'fertilizerBuyOrganicThresholdHours'
  | 'fertilizerBuyNormalCount'
  | 'fertilizerBuyNormalThresholdHours'
  | 'fertilizerBuyCheckIntervalMinutes'
  | 'autoAcceptFriendMinLevel'
  | 'autoAcceptRequireOwnLevel'
  | 'autoAcceptHarvestStealEnabled'
  | 'autoAcceptHarvestStealHarvest'
  | 'autoAcceptHarvestStealSteal'
> & { emailClaimHour: number | string }

const props = withDefaults(defineProps<{
  inRanch?: boolean
  panel?: 'automation' | 'strategy'
  /** 页面级统一保存时隐藏表单自带的底部按钮。 */
  hideSave?: boolean
  ranchAnimalOptions?: Array<{ value: number, label: string, kind: string, shine?: boolean }>
  ranchAnimalOptionsLoading?: boolean
  ranchAnimalOptionsError?: string
  accountId?: string
  connected?: boolean
  saving: boolean
  fertilizerLandTypeOptions: Array<{ label: string, value: string }>
  fertilizerOptions: Array<{ label: string, value: string }>
}>(), { inRanch: false, panel: 'automation', ranchAnimalOptions: () => [], accountId: '', connected: false })

const emit = defineEmits<{
  save: []
  reloadAnimals: []
}>()

const settings = defineModel<AutomationSettingsFormModel>({ required: true })
// 活动窗口要随时钟走：computed 依赖一个每分钟更新的响应式时钟，
// 否则页面一直开着时跨过活动起止点，卡片不会自动出现/消失。
const nowSec = ref(Date.now() / 1000)
let travelWindowTimer: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  travelWindowTimer = setInterval(() => { nowSec.value = Date.now() / 1000 }, 60_000)
})
onUnmounted(() => {
  if (travelWindowTimer)
    clearInterval(travelWindowTimer)
})
const travelActivityActive = computed(() => isTravelActivityActive(nowSec.value))
const ripeningOnly = computed(() => ['normal_ripen', 'organic_ripen'].includes(settings.value.automation.fertilizer ?? 'none'))
const ripeningEnabled = computed(() => ripeningOnly.value || settings.value.automation.fertilizer === 'smart')
const ripeningFertilizerLabel = computed(() => settings.value.automation.fertilizer === 'normal_ripen' ? '普通化肥' : '有机化肥')
const ranchSwitches = [
  ['ranch_harvest', '自动收获'],
  ['ranch_produce', '自动生产'],
  ['ranch_buy', '自动补栏（金券）'],
  ['ranch_activate_shed', '自动解锁一级棚（免费）'],
  ['ranch_upgrade', '自动升级建筑（金券）'],
  ['ranch_sell', '自动出售产物'],
  ['ranch_market_organic_poop', '集市粑粑兑换有机化肥'],
  ['ranch_market_organic_pinecone', '集市松果兑换有机化肥'],
  ['ranch_market_discount_pinecone', '集市只买折扣松果换化肥'],
  ['ranch_clean', '自动清理'],
  ['ranch_grass', '自动补充牧草'],
  ['ranch_grass_buy', '牧草不足时购买（金券）'],
  ['ranch_fill_cans', '自动填充库存罐头'],
  ['ranch_feed_normal', '普通罐头', 'ranch_feed_normal_stage'],
  ['ranch_feed_organic', '有机罐头', 'ranch_feed_organic_stage'],
  ['ranch_lab_auto', '自动培育闪耀幼崽（消耗松果/点券）'],
  ['ranch_shine_stock', '自动放养闪耀幼崽'],
  ['ranch_decor_place', '自动放置闪耀动物装扮'],
  ['ranch_decor_gift', '自动领取闪耀礼包'],
  ['ranch_open_shiny_gift', '每日自动开启闪耀礼包'],
  ['ranch_task', '自动领取任务奖励'],
  ['ranch_illustrated', '自动领取图鉴奖励'],
  ['ranch_share', '每日分享礼包'],
  ['ranch_daily_benefit', '每日商城福利'],
] as const
// 与后端 RANCH_OWN_ACTION_KEYS / RANCH_REWARD_ACTION_KEYS 保持一致：
// 子开关必须同时满足牧场总开关、所属分组总开关和自身开关才生效。
const ranchOwnKeys = new Set<string>([
  'ranch_harvest', 'ranch_produce', 'ranch_buy', 'ranch_activate_shed', 'ranch_upgrade',
  'ranch_sell', 'ranch_market_organic_poop', 'ranch_market_organic_pinecone',
  'ranch_market_discount_pinecone', 'ranch_clean', 'ranch_grass', 'ranch_grass_buy',
  'ranch_fill_cans', 'ranch_feed_normal', 'ranch_feed_organic', 'ranch_lab_auto',
  'ranch_shine_stock', 'ranch_decor_place', 'ranch_decor_gift', 'ranch_open_shiny_gift',
])
const ranchRewardKeys = new Set<string>([
  'ranch_task', 'ranch_illustrated', 'ranch_share', 'ranch_daily_benefit',
])
const ranchFriendSwitches = [
  ['ranch_friend_steal', '自动偷取产物'],
  ['ranch_friend_produce', '自动帮忙生产'],
  ['ranch_friend_clean', '自动清理'],
  ['ranch_stroke', '自动抚摸动物'],
  ['ranch_friend_mosquito', '自动放蚊子'],
] as const
const ranchStrategies = [
  { label: '按已解锁等级', value: 'level' },
  { label: '指定动物', value: 'preferred' },
  { label: '优先背包幼崽', value: 'bag_priority' },
  { label: '自动点亮巨大图鉴', value: 'giant_book' },
]
const ranchFallbackStrategies = ranchStrategies.slice(0, 2)
const ranchFeedStages = [
  { label: '可喂养时就用', value: 'any' },
  { label: '仅最长阶段', value: 'longest' },
  { label: '成长期 · 加速到生产期', value: 'to_production' },
  { label: '成熟期 · 距收获 10 分钟内', value: 'near_harvest' },
]
/** 培育所自动培育方案，与后端 RANCH_LAB_PLANS 一一对应。 */
const RANCH_LAB_PLAN_OPTIONS = [
  { value: 'illustrated', label: '补全极曜图鉴', desc: '自动选最落后的已选动物；五色全部极曜就停止。' },
  { value: 'fixed', label: '固定培育一种动物', desc: '只培育指定动物；本周次数用完或材料不足才停止。' },
]
/** 每周点券培育次数上限，与服务端点券培育次数上限一致。 */
const RANCH_LAB_COUPON_LIMIT_MAX = 3
// 培育所只能培育带闪耀基因的动物；选项来自 /api/ranch/automation-options 的 shine 标记。
const ranchLabAnimalOptions = computed(() => (props.ranchAnimalOptions || []).filter(item => item.shine))
const ranchLabPlanHint = computed(() => RANCH_LAB_PLAN_OPTIONS.find(item => item.value === settings.value.automation.ranch_lab_plan)?.desc || RANCH_LAB_PLAN_OPTIONS[0]?.desc || '')
const ranchLabSelectedIds = computed(() => {
  const saved = settings.value.automation.ranch_lab_animals
  const allIds = ranchLabAnimalOptions.value.map(item => item.value)
  return Array.isArray(saved) && saved.length ? saved.map(Number).filter(id => allIds.includes(id)) : allIds
})
const ranchLabNeedsAnimal = computed(() => settings.value.automation.ranch_lab_plan === 'fixed')
const ranchLabFixedOptions = computed(() => [
  { label: '请选择可培育的闪耀动物', value: 0 },
  ...ranchLabAnimalOptions.value.map(item => ({ label: item.label, value: item.value })),
])

/** 补图鉴模式下至少保留一只参与动物；全选时规范化为空数组（后端语义：全部）。 */
function setRanchLabAnimal(id: number, enabled: boolean) {
  const allIds = ranchLabAnimalOptions.value.map(item => item.value)
  const next = new Set(ranchLabSelectedIds.value)
  if (enabled)
    next.add(id)
  else if (next.size > 1)
    next.delete(id)
  const selected = allIds.filter(value => next.has(value))
  settings.value.automation.ranch_lab_animals = selected.length === allIds.length ? [] : selected
}
</script>

<template>
  <div class="space-y-4">
    <div class="automation-card-layout" :class="{ 'automation-card-layout--single': inRanch }">
      <div v-if="inRanch" class="automation-card-column">
        <section class="farm-card rounded-2xl p-4">
          <div class="mb-4 flex items-start gap-3">
            <div class="h-9 w-9 flex shrink-0 items-center justify-center rounded-lg bg-green-50 text-green-600 dark:bg-green-900/25 dark:text-green-400">
              <span class="i-fa-solid-paw text-xl" />
            </div>
            <div>
              <h4 class="text-base text-gray-900 font-bold dark:text-gray-100">
                {{ panel === 'strategy' ? '养殖策略' : '日常牧场' }}
              </h4>
              <p class="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                {{ panel === 'strategy' ? '按窝和棚的空位补栏' : '管理生产、收获、补栏与每日奖励' }}
              </p>
            </div>
          </div>
          <div v-if="panel === 'automation'" class="mb-3 space-y-2">
            <div class="automation-setting-item">
              <BaseSwitch v-model="settings.automation.ranch_enabled" label="开启牧场自动化总开关" />
            </div>
            <div class="automation-setting-item">
              <BaseSwitch
                v-model="settings.automation.ranch_own_enabled"
                label="开启自家牧场总开关"
                :disabled="!settings.automation.ranch_enabled"
              />
            </div>
            <div class="automation-setting-item">
              <BaseSwitch
                v-model="settings.automation.ranch_reward_enabled"
                label="开启每日奖励总开关"
                :disabled="!settings.automation.ranch_enabled"
              />
            </div>
          </div>
          <div v-if="panel === 'automation'" class="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div
              v-for="[key, label, stageKey] in ranchSwitches"
              :key="key"
              class="automation-setting-item"
              :class="{ 'ranch-feed-setting': stageKey }"
            >
              <BaseSwitch
                v-model="settings.automation[key]"
                :label="stageKey ? `${label}喂养` : label"
                :disabled="!settings.automation.ranch_enabled
                  || (ranchOwnKeys.has(key) && !settings.automation.ranch_own_enabled)
                  || (ranchRewardKeys.has(key) && !settings.automation.ranch_reward_enabled)
                  || (key === 'ranch_grass_buy' && !settings.automation.ranch_grass)"
              />
              <BaseSelect
                v-if="stageKey"
                v-model="settings.automation[stageKey]"
                :label="`${label}使用时机`"
                :aria-label="`${label}使用时机`"
                size="small"
                :options="ranchFeedStages"
                :disabled="!settings.automation.ranch_enabled
                  || (ranchOwnKeys.has(key) && !settings.automation.ranch_own_enabled)
                  || !settings.automation[key]"
              />
            </div>
            <div class="col-span-full text-xs text-gray-500 dark:text-gray-400">
              两种兑换可独立开启；松果按 8 小时、4 小时、1 小时兑换，粑粑按 4 小时、1 小时兑换。到访或货币到账后排队，登录、重连和日常巡查时核对集市状态。
            </div>
            <div class="automation-setting-item">
              <BaseInput v-model.number="settings.automation.ranch_grass_threshold_percent" class="w-full" label="牧草余量不超过（%）时补充" type="number" min="1" max="100" step="1" :disabled="!settings.automation.ranch_enabled || !settings.automation.ranch_own_enabled || !settings.automation.ranch_grass" />
            </div>
            <div class="automation-setting-item">
              <BaseInput v-model.number="settings.automation.ranch_check_minutes" class="w-full" label="巡查间隔（分钟）" type="number" min="1" max="60" step="1" />
            </div>
          </div>
          <div v-if="panel === 'automation'" class="mt-4">
            <h4 class="mb-2 text-sm font-bold">
              好友互动
            </h4>
            <div class="automation-setting-item mb-2">
              <BaseSwitch v-model="settings.automation.ranch_friend_enabled" label="开启好友牧场总开关" :disabled="!settings.automation.ranch_enabled" />
            </div>
            <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div v-for="[key, label] in ranchFriendSwitches" :key="key" class="automation-setting-item">
                <BaseSwitch v-model="settings.automation[key]" :label="label" :disabled="!settings.automation.ranch_enabled || !settings.automation.ranch_friend_enabled" />
              </div>
            </div>
          </div>
          <div v-else class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <BaseSelect v-model="settings.automation.ranch_strategy" label="养殖策略" :options="ranchStrategies" />
            <BaseSelect v-if="settings.automation.ranch_strategy === 'bag_priority'" v-model="settings.automation.ranch_bag_fallback" label="同类幼崽用完后" :options="ranchFallbackStrategies" />
            <BaseSelect v-if="settings.automation.ranch_strategy === 'giant_book'" v-model="settings.automation.ranch_giant_book_fallback" label="无巨大图鉴目标时" :options="ranchFallbackStrategies" />
            <template v-if="settings.automation.ranch_strategy === 'preferred' || settings.automation.ranch_strategy === 'bag_priority' && settings.automation.ranch_bag_fallback === 'preferred'">
              <p v-if="ranchAnimalOptionsLoading" class="col-span-full text-sm text-gray-500 dark:text-gray-400" role="status">
                正在读取牧场动物选项…
              </p>
              <div v-else-if="ranchAnimalOptionsError" class="col-span-full flex flex-wrap items-center gap-2">
                <p class="text-sm text-red-600 dark:text-red-400" role="alert">
                  {{ ranchAnimalOptionsError }}
                </p>
                <BaseButton variant="secondary" size="sm" @click="emit('reloadAnimals')">
                  重试
                </BaseButton>
              </div>
              <template v-else>
                <BaseSelect v-model="settings.automation.ranch_coop_animal" label="窝 · 指定动物" :options="[{ value: 0, label: '不购买' }, ...ranchAnimalOptions.filter(animal => animal.kind === '窝')]" />
                <BaseSelect v-model="settings.automation.ranch_shed_animal" label="棚 · 指定动物" :options="[{ value: 0, label: '不购买' }, ...ranchAnimalOptions.filter(animal => animal.kind === '棚')]" />
              </template>
            </template>
          </div>
          <div v-if="panel === 'strategy'" class="mt-4 space-y-3 border-t pt-4 dark:border-gray-700">
            <div>
              <div class="flex flex-wrap items-center gap-2">
                <h4 class="text-sm text-gray-900 font-bold dark:text-gray-100">
                  自动培育闪耀幼崽（培育所策略）
                </h4>
                <span class="rounded-full bg-amber-100 px-2 py-0.5 text-[0.6875rem] text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">Beta</span>
              </div>
              <p class="mt-1 text-xs text-gray-500 leading-5 dark:text-gray-400">
                目标：把选中的动物五色都培育到极曜。色系和档位要成熟收获后才揭晓，结果是随机的；需在上方日常牧场开启「自动培育闪耀幼崽」后才会执行。
              </p>
            </div>
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div class="space-y-1">
                <BaseSelect
                  v-model="settings.automation.ranch_lab_plan"
                  label="怎么培育"
                  :options="RANCH_LAB_PLAN_OPTIONS"
                  :disabled="saving"
                />
                <p class="text-xs text-gray-500 leading-5 dark:text-gray-400">
                  {{ ranchLabPlanHint }}
                </p>
              </div>
              <div class="space-y-2">
                <div class="automation-setting-item justify-between gap-4">
                  <div class="min-w-0">
                    <div class="text-sm text-gray-800 font-medium leading-5 dark:text-gray-200">
                      松果用完后允许用点券
                    </div>
                    <p class="mt-1 text-xs text-gray-500 leading-5 dark:text-gray-400">
                      每周一、周五刷新。每次先用松果（1000 个）；松果次数用完后才会用点券（30 点券）。每次培育还要扣金券，不花钻石。
                    </p>
                  </div>
                  <BaseSwitch
                    v-model="settings.automation.ranch_lab_allow_coupon"
                    class="shrink-0"
                    :disabled="saving"
                    aria-label="松果用完后允许用点券"
                  />
                </div>
                <BaseInput
                  v-model.number="settings.automation.ranch_lab_coupon_limit"
                  label="每周最多用点券几次"
                  type="number"
                  :min="0"
                  :max="RANCH_LAB_COUPON_LIMIT_MAX"
                  step="1"
                  :disabled="saving || settings.automation.ranch_lab_allow_coupon !== true"
                />
                <p class="text-xs text-gray-500 leading-5 dark:text-gray-400">
                  填 0 等于不用点券；最多填 {{ RANCH_LAB_COUPON_LIMIT_MAX }}。
                </p>
              </div>
            </div>

            <div v-if="settings.automation.ranch_lab_plan === 'illustrated'" class="space-y-2">
              <div class="text-sm text-gray-700 font-medium dark:text-gray-300">
                培育哪些动物
              </div>
              <p v-if="ranchAnimalOptionsLoading" class="text-xs text-gray-500 dark:text-gray-400" role="status">
                正在读取闪耀动物选项…
              </p>
              <p v-else-if="ranchAnimalOptionsError" class="text-xs text-red-600 dark:text-red-400" role="alert">
                {{ ranchAnimalOptionsError }}
              </p>
              <div v-else-if="ranchLabAnimalOptions.length" class="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div
                  v-for="animal in ranchLabAnimalOptions"
                  :key="animal.value"
                  class="automation-setting-item justify-between gap-3"
                >
                  <div class="min-w-0">
                    <div class="text-sm text-gray-800 font-medium dark:text-gray-200">
                      {{ animal.label }}
                    </div>
                    <div class="text-xs text-gray-500 dark:text-gray-400">
                      {{ ranchLabSelectedIds.includes(animal.value) ? '会培育' : '不培育' }}
                    </div>
                  </div>
                  <BaseSwitch
                    :model-value="ranchLabSelectedIds.includes(animal.value)"
                    class="shrink-0"
                    :disabled="saving || (ranchLabSelectedIds.includes(animal.value) && ranchLabSelectedIds.length <= 1)"
                    :aria-label="`是否培育：${animal.label}`"
                    @update:model-value="setRanchLabAnimal(animal.value, !!$event)"
                  />
                </div>
              </div>
              <p v-else class="text-xs text-amber-600 leading-5 dark:text-amber-400">
                动物清单未加载成功，暂无法选择；请刷新或重新进入牧场策略页。
              </p>
              <p v-if="ranchLabAnimalOptions.length" class="text-xs text-gray-500 leading-5 dark:text-gray-400">
                至少留一只。全部勾选就是全部闪耀动物都培育；没解锁的会等解锁后再继续。勾选的动物五色都极曜后才会停止。
              </p>
            </div>

            <div v-if="ranchLabNeedsAnimal" class="space-y-1 sm:max-w-md">
              <BaseSelect
                v-model="settings.automation.ranch_lab_animal"
                label="固定培育的动物"
                placeholder="请选择可培育的闪耀动物"
                :options="ranchLabFixedOptions"
                :disabled="saving"
              />
              <p class="text-xs text-gray-500 leading-5 dark:text-gray-400">
                一直培育这只，直到本周次数用完或材料不足；不看图鉴目标。未选择或尚未解锁时不培育。
              </p>
            </div>

            <div class="border border-gray-100 rounded-lg bg-gray-50/70 p-3 space-y-1 text-xs text-gray-500 leading-5 dark:border-gray-700 dark:bg-gray-900/25 dark:text-gray-400">
              <p>
                怎么选：补全极曜图鉴时每次培育后重新看图鉴，优先选离极曜最远的那只；一样远时先选便宜的。改了方案、动物或点券设置会马上按新设置重新判断。
              </p>
              <p>
                怎么更新图鉴：闪耀幼崽要放养、成熟并收获后才会记录；建议同时开启「自动收获」和「自动放养闪耀幼崽」。
              </p>
              <p>
                和补栏的关系：开启自动放养后，闪耀幼崽先占空位，普通补栏（包括巨大图鉴）会让路；关闭时旧的「按背包库存」仍可能放养闪耀幼崽。
              </p>
            </div>
          </div>
          <RanchCubPriority
            v-if="panel === 'strategy' && settings.automation.ranch_strategy === 'bag_priority'"
            v-model="settings.automation"
            :account-id="accountId"
            :connected="connected"
            class="mt-4"
          />
        </section>
      </div>

      <div v-if="!inRanch" class="automation-card-column">
        <section class="farm-card rounded-2xl p-4">
          <div class="mb-4 flex items-start gap-3">
            <div class="h-9 w-9 flex shrink-0 items-center justify-center rounded-lg bg-green-50 text-green-600 dark:bg-green-900/25 dark:text-green-400">
              <span class="i-carbon-sprout text-xl" />
            </div>
            <div>
              <h4 class="text-base text-gray-900 font-bold dark:text-gray-100">
                日常农场
              </h4>
              <p class="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                管理巡田、种植、任务和产出处理
              </p>
            </div>
          </div>

          <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div class="automation-setting-item">
              <BaseSwitch v-model="settings.automation.farm" class="automation-setting-item" label="自动种植收获" />
            </div>
            <div class="automation-setting-item">
              <BaseSwitch v-model="settings.automation.farm_harvest_tiangong" label="自动收获天工作物" />
            </div>
            <div class="automation-setting-item">
              <BaseSwitch v-model="settings.automation.farm_push" class="automation-setting-item" label="推送触发巡田" />
            </div>
            <div class="automation-setting-item">
              <BaseSwitch v-model="settings.automation.skip_own_weed_bug" class="automation-setting-item" label="巡田时跳过一键务农" />
            </div>
            <div class="automation-setting-item">
              <BaseSwitch v-model="settings.automation.land_upgrade" class="automation-setting-item" label="自动升级土地" />
            </div>
            <div class="automation-setting-item">
              <BaseSwitch v-model="settings.automation.task" class="automation-setting-item" label="自动做任务" />
            </div>
            <div class="automation-setting-item">
              <BaseSwitch v-model="settings.automation.sell" class="automation-setting-item" label="自动卖果实" />
            </div>
            <div class="automation-setting-item">
              <BaseSwitch v-model="settings.automation.fertilizer_gift" class="automation-setting-item" label="自动填充化肥" />
            </div>
            <div class="automation-setting-item">
              <HourInput
                v-model="settings.emailClaimHour"
                class="w-full"
                label="自动邮箱领取（时）"
                help="默认 10 时，每天检查一次；0 时为午夜。加减到边界会循环。"
              />
            </div>
          </div>
        </section>

        <section class="farm-card rounded-2xl p-4">
          <div class="mb-4 flex items-start gap-3">
            <div class="h-9 w-9 flex shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-900/25 dark:text-amber-400">
              <span class="i-carbon-chemistry text-xl" />
            </div>
            <div>
              <h4 class="text-base text-gray-900 font-bold dark:text-gray-100">
                施肥管理
              </h4>
              <p class="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                设置施肥策略、范围和化肥补充
              </p>
            </div>
          </div>

          <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div class="automation-setting-item">
              <BaseSwitch v-model="settings.automation.fertilizer_buy_organic" class="automation-setting-item" label="自动购买有机化肥" />
            </div>
            <div class="automation-setting-item">
              <BaseSwitch v-model="settings.automation.fertilizer_buy_normal" class="automation-setting-item" label="自动购买无机化肥" />
            </div>
            <div class="automation-setting-item">
              <BaseSwitch v-model="settings.automation.fertilizer_multi_season" class="automation-setting-item" label="多季补肥" :disabled="ripeningOnly" />
            </div>
            <div class="automation-setting-item">
              <BaseSwitch v-model="settings.automation.show_manual_fertilizer" class="automation-setting-item" label="显示手动施肥按钮" />
            </div>
          </div>

          <div
            v-if="settings.automation.fertilizer_buy_organic || settings.automation.fertilizer_buy_normal"
            class="mt-3 rounded-lg bg-green-50 p-3 text-sm space-y-3 dark:bg-green-900/20"
          >
            <div v-if="settings.automation.fertilizer_buy_organic" class="space-y-2">
              <div class="text-green-700 font-medium dark:text-green-400">
                有机化肥设置
              </div>
              <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <BaseInput v-model.number="settings.fertilizerBuyOrganicCount" label="购买数量" type="number" min="1" max="10000" />
                <BaseInput v-model.number="settings.fertilizerBuyOrganicThresholdHours" label="触发阈值 (小时)" type="number" min="1" max="990" />
              </div>
            </div>
            <div v-if="settings.automation.fertilizer_buy_normal" class="space-y-2">
              <div class="text-green-700 font-medium dark:text-green-400">
                无机化肥设置
              </div>
              <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <BaseInput v-model.number="settings.fertilizerBuyNormalCount" label="购买数量" type="number" min="1" max="10000" />
                <BaseInput v-model.number="settings.fertilizerBuyNormalThresholdHours" label="触发阈值 (小时)" type="number" min="1" max="990" />
              </div>
            </div>
            <BaseInput v-model.number="settings.fertilizerBuyCheckIntervalMinutes" label="检测间隔 (分钟)" type="number" min="1" max="1440" />
            <p class="text-xs text-gray-500 dark:text-gray-400">
              系统会按检测间隔检查化肥余量，低于阈值时自动购买。两种化肥同时开启时优先购买有机化肥。
            </p>
          </div>

          <div class="mt-3 border border-amber-200 rounded-lg bg-amber-50/60 p-3 dark:border-amber-800/60 dark:bg-amber-900/10">
            <div class="mb-2 text-sm text-amber-800 font-medium dark:text-amber-300">
              施肥范围
            </div>
            <NCheckboxGroup v-model:value="settings.automation.fertilizer_land_types">
              <div class="grid grid-cols-2 gap-2 md:grid-cols-3">
                <NCheckbox
                  v-for="option in fertilizerLandTypeOptions"
                  :key="option.value"
                  :value="option.value"
                >
                  {{ option.label }}
                </NCheckbox>
              </div>
            </NCheckboxGroup>
            <p class="mt-2 text-xs text-gray-500 dark:text-gray-400">
              仅对选中土地类型的地块执行施肥策略。
            </p>
          </div>

          <div class="mt-3 space-y-3">
            <BaseSelect v-model="settings.automation.fertilizer" label="施肥策略" :options="fertilizerOptions" />
            <div
              v-if="ripeningEnabled"
              class="flex flex-wrap gap-4 rounded-lg bg-amber-50 p-3 text-sm dark:bg-amber-900/20"
            >
              <BaseInput
                v-model.number="settings.automation.fertilizer_smart_seconds"
                label="快成熟判定秒数"
                type="number"
                min="30"
                max="3600"
                class="w-40"
              />
              <span class="flex items-end pb-2 text-xs text-gray-500 dark:text-gray-400">
                距离成熟时间 ≤ 此秒数时施{{ ripeningFertilizerLabel }}（默认 300 秒）
              </span>
              <p v-if="ripeningOnly" class="w-full text-xs text-gray-500 dark:text-gray-400">
                只在巡田时催熟，不在播种后提前施肥；每季独立判断，不受「多季补肥」开关影响。
              </p>
            </div>
          </div>
        </section>
      </div>

      <div v-if="!inRanch" class="automation-card-column">
        <section class="farm-card rounded-2xl p-4">
          <div class="mb-4 flex items-start gap-3">
            <div class="h-9 w-9 flex shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-900/25 dark:text-blue-400">
              <span class="i-carbon-user-multiple text-xl" />
            </div>
            <div>
              <h4 class="text-base text-gray-900 font-bold dark:text-gray-100">
                好友互动
              </h4>
              <p class="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                管理好友农场互动和好友申请
              </p>
            </div>
          </div>

          <div class="automation-setting-item">
            <BaseSwitch v-model="settings.automation.friend" class="automation-setting-item" label="自动好友互动" />
          </div>
          <div v-if="settings.automation.friend" class="mt-3 rounded-lg bg-blue-50 p-3 dark:bg-blue-900/20">
            <div class="mb-2 text-xs text-blue-700 font-medium dark:text-blue-300">
              互动行为
            </div>
            <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div class="automation-setting-item">
                <BaseSwitch v-model="settings.automation.friend_steal" class="automation-setting-item" label="自动偷菜" />
              </div>
              <div class="automation-setting-item">
                <BaseSwitch v-model="settings.automation.friend_help" class="automation-setting-item" label="自动帮忙" />
              </div>
              <div class="automation-setting-item">
                <BaseSwitch v-model="settings.automation.friend_bad" class="automation-setting-item" label="自动捣乱" />
              </div>
              <div class="automation-setting-item">
                <BaseSwitch v-model="settings.automation.friend_help_exp_limit" class="automation-setting-item" label="经验满不帮忙" />
              </div>
              <div class="automation-setting-item">
                <BaseSwitch v-model="settings.automation.friend_help_protect_dog_ignore_exp_limit" class="automation-setting-item" label="护主犬经验满仍帮忙" />
              </div>
            </div>
          </div>

          <div class="mt-3 rounded-lg bg-blue-50 p-3 space-y-3 dark:bg-blue-900/20">
            <BaseSwitch v-model="settings.automation.friend_auto_accept" class="automation-setting-item" label="自动通过好友申请" />
            <template v-if="settings.automation.friend_auto_accept">
              <div class="grid grid-cols-1 items-end gap-3 sm:grid-cols-2">
                <BaseInput v-model.number="settings.autoAcceptFriendMinLevel" label="最低等级" type="number" min="0" max="200" />
                <BaseSwitch v-model="settings.autoAcceptRequireOwnLevel" class="automation-setting-item" label="不低于自己等级" />
              </div>
              <p class="text-xs text-gray-500 dark:text-gray-400">
                最低等级设为 0 表示不限制固定等级；开启等级条件时需同时满足所有条件。
              </p>
              <div class="flex flex-wrap items-end gap-3">
                <BaseSwitch v-model="settings.autoAcceptHarvestStealEnabled" class="automation-setting-item" label="收偷比过滤" />
                <BaseInput
                  v-model.number="settings.autoAcceptHarvestStealHarvest"
                  label="收获"
                  type="number"
                  min="0"
                  max="9999"
                  class="w-28"
                  :disabled="!settings.autoAcceptHarvestStealEnabled"
                />
                <span class="pb-2 text-xs text-gray-500 dark:text-gray-400">:</span>
                <BaseInput
                  v-model.number="settings.autoAcceptHarvestStealSteal"
                  label="偷菜"
                  type="number"
                  min="1"
                  max="9999"
                  class="w-28"
                  :disabled="!settings.autoAcceptHarvestStealEnabled"
                />
              </div>
              <p class="text-xs text-gray-500 dark:text-gray-400">
                默认按 8:1 比较收获/偷菜数量，不合格的申请会直接拒绝。
              </p>
            </template>
          </div>
        </section>

        <section class="farm-card rounded-2xl p-4">
          <div class="mb-4 flex items-start gap-3">
            <div class="h-9 w-9 flex shrink-0 items-center justify-center rounded-lg bg-violet-50 text-violet-600 dark:bg-violet-900/25 dark:text-violet-400">
              <span class="i-carbon-store text-xl" />
            </div>
            <div>
              <h4 class="text-base text-gray-900 font-bold dark:text-gray-100">
                神秘商人
              </h4>
              <p class="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                自动购买商品并接收相关提醒
              </p>
            </div>
          </div>

          <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div class="automation-setting-item">
              <BaseSwitch v-model="settings.automation.mystery_shop_auto_buy" class="automation-setting-item" label="自动购买" />
            </div>
            <div class="automation-setting-item">
              <BaseSwitch v-model="settings.automation.mystery_shop_arrival_notify" class="automation-setting-item" label="到货提醒" />
            </div>
            <div class="automation-setting-item sm:col-span-2">
              <BaseSwitch
                v-model="settings.automation.mystery_shop_purchase_notify"
                class="automation-setting-item"
                label="购买提醒"
                :disabled="!settings.automation.mystery_shop_auto_buy"
              />
            </div>
          </div>

          <div v-if="settings.automation.mystery_shop_auto_buy" class="mt-3 rounded-lg bg-gray-50 p-3 space-y-3 dark:bg-gray-800/60">
            <div class="text-sm text-gray-800 font-medium dark:text-gray-200">
              允许使用的货币
            </div>
            <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div class="automation-setting-item">
                <BaseSwitch v-model="settings.automation.mystery_shop_allow_gold" class="automation-setting-item" label="金币" />
              </div>
              <div class="automation-setting-item">
                <BaseSwitch v-model="settings.automation.mystery_shop_allow_coupon" class="automation-setting-item" label="点券" />
              </div>
              <div class="automation-setting-item">
                <BaseSwitch v-model="settings.automation.mystery_shop_allow_gold_bean" class="automation-setting-item" label="金豆豆" />
              </div>
              <div class="automation-setting-item">
                <BaseSwitch v-model="settings.automation.mystery_shop_allow_diamond" class="automation-setting-item" label="钻石" />
              </div>
            </div>
            <p class="text-xs text-gray-500 dark:text-gray-400">
              自动购买会先按标价币种筛选，再检查余额是否足够。提醒使用「系统设置 → 通知设置」中启用的类型和渠道。
            </p>
          </div>
          <p v-else class="mt-3 text-xs text-gray-500 dark:text-gray-400">
            到货提醒可单独开启；购买提醒需先打开自动购买。
          </p>
        </section>
        <section class="farm-card rounded-2xl p-4">
          <div class="mb-4 flex items-start gap-3">
            <div class="h-9 w-9 flex shrink-0 items-center justify-center rounded-lg bg-orange-50 text-orange-600 dark:bg-orange-900/25 dark:text-orange-400">
              <span class="i-carbon-settings-adjust text-xl" />
            </div>
            <div>
              <h4 class="text-base text-gray-900 font-bold dark:text-gray-100">以薯换福</h4>
              <p class="mt-0.5 text-xs text-gray-500 dark:text-gray-400">2026-11-25 ~ 2026-12-09 · 领种子、分享、比价卖薯与收购提成</p>
            </div>
          </div>
          <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <BaseSwitch
                  :model-value="!!settings.automation.yishu_claim_seed"
                  label="自动领取红薯种子"
                  @update:model-value="settings.automation.yishu_claim_seed = $event"
                />
                <BaseSwitch
                  :model-value="!!settings.automation.yishu_share"
                  label="自动分享铺子"
                  @update:model-value="settings.automation.yishu_share = $event"
                />
                <BaseSwitch
                  :model-value="!!settings.automation.yishu_auto_sell"
                  label="自动比价卖薯"
                  @update:model-value="settings.automation.yishu_auto_sell = $event"
                />
                <BaseSwitch
                  :model-value="!!settings.automation.yishu_claim_commission"
                  label="自动领取收购提成"
                  @update:model-value="settings.automation.yishu_claim_commission = $event"
                />
                <BaseSwitch
                  :model-value="!!settings.automation.yishu_sell_fallback_own"
                  label="好友收满时卖给自己"
                  @update:model-value="settings.automation.yishu_sell_fallback_own = $event"
                />
          </div>
          <div class="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <BaseInput
                  :model-value="settings.automation.yishu_scan_friend_limit ?? 0"
                  label="比价好友上限 (1-200)"
                  type="number"
                  min="1" max="200"
                  @update:model-value="settings.automation.yishu_scan_friend_limit = Number($event) || 0"
                />
                <BaseInput
                  :model-value="settings.automation.yishu_scan_interval_minutes ?? 0"
                  label="比价间隔 (分钟)"
                  type="number"
                  min="5" max="720"
                  @update:model-value="settings.automation.yishu_scan_interval_minutes = Number($event) || 0"
                />
                <BaseInput
                  :model-value="settings.automation.yishu_sell_min_count ?? 0"
                  label="起卖蜜薯数量"
                  type="number"
                  min="1" max="10000"
                  @update:model-value="settings.automation.yishu_sell_min_count = Number($event) || 0"
                />
                <BaseInput
                  :model-value="settings.automation.yishu_sell_after_time ?? ''"
                  label="开始售卖时间 (HH:MM)"
                  placeholder="留空为不限时段"
                  @update:model-value="settings.automation.yishu_sell_after_time = String($event ?? '')"
                />
          </div>
          <p class="mt-3 text-xs text-gray-500 dark:text-gray-400">
            到点之后每轮自动任务（10 分钟）按当日最高价卖薯；比价只读、不成交，最终价格以出售回包为准。自动卖薯会占用好友铺子当日额度。
          </p>
        </section>

        <section v-if="travelActivityActive && !inRanch" class="farm-card rounded-2xl p-4">
          <div class="mb-4 flex items-start gap-3">
            <div class="h-9 w-9 flex shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-900/25 dark:text-amber-400">
              <span class="i-carbon-settings-adjust text-xl" />
            </div>
            <div>
              <h4 class="text-base text-gray-900 font-bold dark:text-gray-100">川蜀纪行 · 宠物旅行</h4>
              <p class="mt-0.5 text-xs text-gray-500 dark:text-gray-400">2026-12-11 ~ 2027-01-09 · 领奖、出游、看护换岗与行囊补给</p>
            </div>
          </div>

          <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <BaseSwitch
              :model-value="!!settings.automation.travel_auto_enabled"
              label="启用宠物旅行自动化"
              @update:model-value="settings.automation.travel_auto_enabled = $event"
            />
            <BaseSwitch
              :model-value="!!settings.automation.travel_auto_claim_letter"
              label="自动领取宠物来信"
              :disabled="!settings.automation.travel_auto_enabled"
              @update:model-value="settings.automation.travel_auto_claim_letter = $event"
            />
            <BaseSwitch
              :model-value="!!settings.automation.travel_auto_claim_settle"
              label="自动领取游历结算"
              :disabled="!settings.automation.travel_auto_enabled"
              @update:model-value="settings.automation.travel_auto_claim_settle = $event"
            />
            <BaseSwitch
              :model-value="!!settings.automation.travel_auto_claim_pass"
              label="自动领取战令奖励"
              :disabled="!settings.automation.travel_auto_enabled"
              @update:model-value="settings.automation.travel_auto_claim_pass = $event"
            />
            <BaseSwitch
              :model-value="!!settings.automation.travel_auto_claim_book_progress"
              label="自动领取图鉴进度奖励"
              :disabled="!settings.automation.travel_auto_enabled"
              @update:model-value="settings.automation.travel_auto_claim_book_progress = $event"
            />
            <BaseSwitch
              :model-value="!!settings.automation.travel_auto_activate_collection"
              label="自动激活文创藏品"
              :disabled="!settings.automation.travel_auto_enabled"
              @update:model-value="settings.automation.travel_auto_activate_collection = $event"
            />
            <BaseSwitch
              :model-value="!!settings.automation.travel_auto_start_trip"
              label="自动出发"
              :disabled="!settings.automation.travel_auto_enabled"
              @update:model-value="settings.automation.travel_auto_start_trip = $event"
            />
            <BaseSwitch
              :model-value="!!settings.automation.travel_auto_buy_food"
              label="缺货时自动买行囊食物"
              :disabled="!settings.automation.travel_auto_enabled"
              @update:model-value="settings.automation.travel_auto_buy_food = $event"
            />
            <BaseSwitch
              :model-value="!!settings.automation.travel_auto_guard_swap"
              label="守护中的狗先收回再出游，出发后自动补看护"
              :disabled="!settings.automation.travel_auto_enabled"
              @update:model-value="settings.automation.travel_auto_guard_swap = $event"
            />
          </div>

          <div v-if="settings.automation.travel_auto_enabled && settings.automation.travel_auto_buy_food" class="mt-3 rounded-lg bg-gray-50 p-3 space-y-3 dark:bg-gray-800/60">
            <div class="text-sm text-gray-800 font-medium dark:text-gray-200">购买食物时允许使用的货币</div>
            <div class="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <BaseSwitch
                :model-value="!!settings.automation.travel_auto_buy_allow_gold"
                label="金币"
                @update:model-value="settings.automation.travel_auto_buy_allow_gold = $event"
              />
              <BaseSwitch
                :model-value="!!settings.automation.travel_auto_buy_allow_coupon"
                label="点券"
                @update:model-value="settings.automation.travel_auto_buy_allow_coupon = $event"
              />
              <BaseSwitch
                :model-value="!!settings.automation.travel_auto_buy_allow_diamond"
                label="钻石"
                @update:model-value="settings.automation.travel_auto_buy_allow_diamond = $event"
              />
            </div>
          </div>
          <p class="mt-3 text-xs text-gray-500 dark:text-gray-400">
            只按服务端明确给出的状态发写请求，每 10 分钟一轮；活动结束后开关自动归一化为关闭。点券与钻石默认关闭。
          </p>
        </section>

        <section class="rounded-xl border border-gray-200 p-4 dark:border-gray-700">
          <div class="flex items-center gap-3">
            <div class="flex h-10 w-10 items-center justify-center rounded-lg bg-purple-100 text-purple-600 dark:bg-purple-900/40 dark:text-purple-300">
              <span class="i-carbon-wine-bottle text-xl" />
            </div>
            <div>
              <h4 class="text-base text-gray-900 font-bold dark:text-gray-100">琼酿换万金</h4>
              <p class="mt-0.5 text-xs text-gray-500 dark:text-gray-400">2026-12-18 ~ 2026-12-25 · 每日黑布林种子、三轮酿造与特惠商城</p>
            </div>
          </div>

          <div class="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <BaseSwitch
              :model-value="!!settings.automation.qingmei_auto_claim_seed"
              label="自动领取每日黑布林种子"
              @update:model-value="settings.automation.qingmei_auto_claim_seed = $event"
            />
            <BaseSwitch
              :model-value="!!settings.automation.qingmei_auto_brew_sell"
              label="自动酿造并分享出售"
              @update:model-value="settings.automation.qingmei_auto_brew_sell = $event"
            />
            <BaseSwitch
              :model-value="!!settings.automation.qingmei_auto_buy_coupon"
              label="自动用点券购买每日限购黑布林礼包"
              @update:model-value="settings.automation.qingmei_auto_buy_coupon = $event"
            />
            <BaseSwitch
              :model-value="!!settings.automation.qingmei_auto_buy_diamond"
              label="自动用钻石购买永久限购黑布林礼包"
              @update:model-value="settings.automation.qingmei_auto_buy_diamond = $event"
            />
          </div>
          <p class="mt-3 text-xs text-gray-500 dark:text-gray-400">
            每 10 分钟一轮；点券与钻石购买涉及付费货币，默认关闭，价格与限购以后端实时校验为准。活动结束后开关自动归一化为关闭。
          </p>
        </section>
      </div>
    </div>

    <div v-if="!hideSave" class="flex justify-end gap-2 border-t pt-3 dark:border-gray-700">
      <BaseButton variant="primary" size="sm" :loading="saving" @click="emit('save')">
        保存自动控制
      </BaseButton>
    </div>
  </div>
</template>

<style scoped>
.automation-setting-item {
  display: flex;
  min-height: 42px;
  align-items: center;
  padding: 9px 11px;
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius-control);
  background: color-mix(in srgb, var(--ui-surface-strong) 58%, transparent);
}

.automation-card-layout {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: start;
  gap: 1rem;
}

.automation-card-column {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 1rem;
}

.automation-setting-item {
  display: flex;
  min-height: 42px;
  align-items: center;
  padding: 9px 11px;
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius-control);
  background: color-mix(in srgb, var(--ui-surface-strong) 58%, transparent);
}

.ranch-feed-setting {
  flex-direction: column;
  align-items: stretch;
  gap: 0.5rem;
}

@media (max-width: 1279px) {
  .automation-card-layout {
    display: block;
  }

  .automation-card-column {
    display: contents;
  }

  .automation-card-layout section {
    margin-bottom: 1rem;
  }
}
.automation-card-layout--single {
  display: block;
}
</style>
