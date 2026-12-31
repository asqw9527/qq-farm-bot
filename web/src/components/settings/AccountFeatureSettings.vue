<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import api from '@/api'
import MysteryShopAutomationFields from '@/components/settings/MysteryShopAutomationFields.vue'
import TravelDogPriority from '@/components/settings/TravelDogPriority.vue'
import StrategySettingsTab from '@/components/settings/StrategySettingsTab.vue'
import StrategyTimingPanel from '@/components/settings/StrategyTimingPanel.vue'
import BaseButton from '@/components/ui/BaseButton.vue'
import BaseInput from '@/components/ui/BaseInput.vue'
import BaseSelect from '@/components/ui/BaseSelect.vue'
import BaseSwitch from '@/components/ui/BaseSwitch.vue'
import { CHARITY_FLOWER_ACTIVITY_WINDOW, CHUANSHU_ACTIVITY_WINDOW, isWithinActivityWindowMs, MILK_TEA_ACTIVITY_WINDOW, MILK_TEA_BUSINESS_WINDOW, PET_DIARY_ACTIVITY_WINDOW, QINGMEI_ACTIVITY_WINDOW, RAIN_POEM_ACTIVITY_WINDOW, SHARE_REWARD_ACTIVITY_WINDOW, WISH_SIGN_ACTIVITY_WINDOW } from '@/constants/activity-windows'
import { useFriendStore } from '@/stores/friend'
import { useAccountStore } from '@/stores/account'
import { mysteryShopSelectionSummary } from '@/utils/mystery-shop'
import { auditTravelWhitelist, cleanedTravelWhitelist, normalizeTravelWhitelist } from '@/utils/travel-whitelist.mjs'

type ModuleKey = 'planting' | 'fertilizer' | 'friends' | 'steal' | 'merchant' | 'rare_shop' | 'activity'

const props = defineProps<{
  currentAccountName: string | null
  currentAccountId: string | number | null | undefined
  loading: boolean
  saving: boolean
  plantingStrategyOptions: any[]
  bagFallbackStrategyOptions: any[]
  strategyPreviewLabel: string | null
  fertilizerLandTypeOptions: any[]
  fertilizerOptions: any[]
}>()

const emit = defineEmits<{
  save: [module: ModuleKey, quiet?: boolean]
}>()

const strategy = defineModel<any>('strategy', { required: true })
const automation = defineModel<any>('automation', { required: true })
const activeModule = ref<ModuleKey | null>(null)
const editSnapshot = ref<{ strategy: any, automation: any } | null>(null)
const qixiFriends = ref<Array<{ gid: number, name: string }>>([])
const SHOW_STAR_ACTIVITY = false
const SHOW_QIXI_ACTIVITY = false
const nowMs = ref(Date.now())
let nowTimer: ReturnType<typeof window.setInterval> | null = null
const showMilkTeaActivity = computed(() => isWithinActivityWindowMs(MILK_TEA_ACTIVITY_WINDOW, nowMs.value))
const showMilkTeaBusiness = computed(() => isWithinActivityWindowMs(MILK_TEA_BUSINESS_WINDOW, nowMs.value))
const milkTeaSettings = computed(() => [
  { key: 'mall_coupon_gift_buy', label: '自动购买点券礼包', detail: '买完奶茶点券礼包剩余限额，余额不足时跳过' },
  { key: 'milk_tea_cashier', label: '自动领取收益', detail: '领取店铺累计营业收益' },
  { key: 'milk_tea_wages', label: '自动领取工资', detail: '领取已结算的打工工资' },
  { key: 'milk_tea_share_daily', label: '自动领取每日快乐值', detail: '领取每日快乐值奖励' },
  { key: 'milk_tea_share_rewards', label: '自动领取快乐值奖励', detail: '领取已达成的快乐值档位奖励' },
  { key: 'milk_tea_fund_rewards', label: '自动领取成长基金奖励', detail: '仅领取已解锁且达到条件的奖励' },
  ...(showMilkTeaBusiness.value
    ? [
        { key: 'milk_tea_upgrade', label: '自动升级店铺', detail: '营业额达到要求后升级' },
        { key: 'milk_tea_craft', label: '自动制作奶茶', detail: '加工全部已解锁配方对应的果实' },
        { key: 'milk_tea_boost', label: '自动使用宣传喇叭', detail: '使用背包中已有的宣传喇叭' },
        { key: 'milk_tea_hire', label: '自动雇佣员工', detail: '按列表顺序选择首个符合类型的空闲好友' },
        { key: 'milk_tea_seed_buy', label: '自动购买已解锁种子', detail: '不使用钻石' },
      ]
    : []),
])

const showRainPoemActivity = computed(() => isWithinActivityWindowMs(RAIN_POEM_ACTIVITY_WINDOW, nowMs.value))
const showCharityFlowerActivity = computed(() => isWithinActivityWindowMs(CHARITY_FLOWER_ACTIVITY_WINDOW, nowMs.value))
const showPetDiaryActivity = computed(() => isWithinActivityWindowMs(PET_DIARY_ACTIVITY_WINDOW, nowMs.value))
const showWishSignActivity = computed(() => isWithinActivityWindowMs(WISH_SIGN_ACTIVITY_WINDOW, nowMs.value))
const showShareRewardActivity = computed(() => isWithinActivityWindowMs(SHARE_REWARD_ACTIVITY_WINDOW, nowMs.value))
const showChuanshuActivity = computed(() => isWithinActivityWindowMs(CHUANSHU_ACTIVITY_WINDOW, nowMs.value))
const showQingMeiActivity = computed(() => isWithinActivityWindowMs(QINGMEI_ACTIVITY_WINDOW, nowMs.value))

const moduleInfo: Record<ModuleKey, { title: string, description: string, icon: string, image: string, tone: string }> = {
  planting: { title: '种植与收获', description: '选种、收获、出售和巡田节奏', icon: 'i-carbon-sprout', image: '/game-config/module_icons/planting.png', tone: 'emerald' },
  fertilizer: { title: '土地与施肥', description: '土地升级、施肥和化肥补充', icon: 'i-carbon-soil-moisture', image: '/game-config/module_icons/fertilizer.png', tone: 'amber' },
  friends: { title: '好友', description: '帮助、捣乱和好友申请', icon: 'i-carbon-user-multiple', image: '/game-config/module_icons/friends-friendship.png', tone: 'sky' },
  steal: { title: '偷菜', description: '偷菜对象、成熟后延迟与好友间隔', icon: 'i-carbon-crop-health', image: '/game-config/module_icons/steal.png', tone: 'lime' },
  merchant: { title: '神秘商人', description: '商品类型、种子要求和货币范围', icon: 'i-carbon-store', image: '/game-config/module_icons/merchant.png', tone: 'orange' },
  rare_shop: { title: '稀有商店', description: '自动购买稀有种子并看广告换架', icon: 'i-carbon-flash', image: '', tone: 'amber' },
  activity: { title: '日常与活动', description: '日常任务、活动奖励和活动道具', icon: 'i-carbon-events', image: '/game-config/module_icons/activity-task.png', tone: 'violet' },
}

const activeInfo = computed(() => activeModule.value ? moduleInfo[activeModule.value] : null)

// 牧场与餐厅已分别回到牧场策略页和设置 → 自动控制页，这里只保留农场侧功能菜单；
// 餐厅与牧场不再以模块卡片重复出现。
const visibleModules = computed(() => Object.entries(moduleInfo))
const fertilizerName = computed(() => (props.fertilizerOptions || []).find(item => item.value === automation.value?.automation?.fertilizer)?.label || '未设置')
const selectedLandNames = computed(() => props.fertilizerLandTypeOptions.filter(item => automation.value.automation.fertilizer_land_types?.includes(item.value)).map(item => item.label))
const selectedLandTypeCount = computed(() => Array.isArray(automation.value.automation.fertilizer_land_types) ? automation.value.automation.fertilizer_land_types.length : 0)
const activityKeys = computed(() => [
  'star_solar_claim',
  ...(showChuanshuActivity.value
    ? ['travel_auto_enabled', 'travel_auto_claim_letter', 'travel_auto_claim_settle', 'travel_auto_claim_pass', 'travel_auto_claim_initial', 'travel_auto_claim_card', 'travel_auto_claim_book_progress', 'travel_auto_activate_collection', 'travel_auto_claim_collection_score', 'travel_auto_invite', 'travel_auto_accept_invite', 'travel_auto_buy_food', 'travel_auto_guard_swap']
    : []),
  ...(showQingMeiActivity.value ? ['qingmei_auto_claim_seed', 'qingmei_auto_brew_sell', 'qingmei_auto_buy_coupon', 'qingmei_auto_buy_diamond'] : []),
  ...(showMilkTeaActivity.value ? ['mall_coupon_gift_buy', 'milk_tea_cashier', 'milk_tea_wages', 'milk_tea_share_daily', 'milk_tea_share_rewards', 'milk_tea_fund_rewards'] : []),
  ...(showMilkTeaBusiness.value ? ['milk_tea_upgrade', 'milk_tea_craft', 'milk_tea_boost', 'milk_tea_hire', 'milk_tea_seed_buy'] : []),
  ...(showRainPoemActivity.value
    ? ['rain_poem_bottle_buy', 'rain_poem_weather_collect', 'rain_poem_summon_use', 'rain_poem_prank_use', 'rain_poem_research_unlock']
    : []),
  ...(showCharityFlowerActivity.value
    ? ['charity_flower_share_claim', 'charity_flower_donate', 'charity_flower_reward_claim', 'charity_flower_public_fund_claim']
    : []),
  ...(showPetDiaryActivity.value
    ? ['pet_diary_adopt', 'pet_diary_feed', 'pet_diary_draw', 'pet_diary_story_claim', 'pet_diary_seed_claim', 'pet_diary_solar_claim', 'pet_diary_treasure_open', 'pet_diary_compensation_claim', 'pet_diary_charm_equip', 'pet_diary_battle']
    : []),
  ...(showWishSignActivity.value ? ['wish_sign_draw', 'wish_sign_claim'] : []),
  ...(showShareRewardActivity.value ? ['share_reward_share', 'share_reward_daily', 'share_reward_milestones'] : []),
])
const activityEnabledCount = computed(() => activityKeys.value.filter(key => automation.value.automation[key]).length)
const starFestivalEnabled = computed(() => ['star_passport_claim', 'star_record_claim'].some(key => automation.value.automation[key]))
const qixiActivityEnabled = computed(() => ['qixi_dew_use', 'qixi_bridge_build', 'qixi_sachet_gift'].some(key => automation.value.automation[key]))
// 按活动分别判断。此前这里复用 activityKeys（含全部活动），只开公益或萌宠时
// 也会被标成「雨落成诗」，标签会失真。
const rainPoemActivityEnabled = computed(() => ['rain_poem_bottle_buy', 'rain_poem_weather_collect', 'rain_poem_summon_use', 'rain_poem_prank_use', 'rain_poem_research_unlock'].some(key => automation.value.automation[key]))
const charityFlowerActivityEnabled = computed(() => ['charity_flower_share_claim', 'charity_flower_donate', 'charity_flower_reward_claim', 'charity_flower_public_fund_claim'].some(key => automation.value.automation[key]))
const petDiaryActivityEnabled = computed(() => ['pet_diary_adopt', 'pet_diary_feed', 'pet_diary_draw', 'pet_diary_story_claim', 'pet_diary_seed_claim', 'pet_diary_solar_claim', 'pet_diary_treasure_open', 'pet_diary_compensation_claim', 'pet_diary_charm_equip', 'pet_diary_battle'].some(key => automation.value.automation[key]))
const wishSignActivityEnabled = computed(() => ['wish_sign_draw', 'wish_sign_claim'].some(key => automation.value.automation[key]))
const shareRewardActivityEnabled = computed(() => ['share_reward_share', 'share_reward_daily', 'share_reward_milestones'].some(key => automation.value.automation[key]))

function intervalTag(min: number, max: number) {
  return `${min}-${max} 秒`
}

function moduleStateLabel(key: ModuleKey) {
  if (key === 'activity')
    return moduleEnabled(key) ? '已配置' : '未开启'
  return moduleEnabled(key) ? '已开启' : '已关闭'
}

function summaryTags(key: ModuleKey) {
  if (key === 'planting') {
    const primaryStrategy = strategy.value.plantingStrategy
    const hasFallback = primaryStrategy === 'bag_priority' || primaryStrategy === 'task_priority'
    const primaryLabel = (props.plantingStrategyOptions || []).find(option => option.value === primaryStrategy)?.label
    return [
      ...(hasFallback ? [primaryLabel || '未设置策略'] : []),
      hasFallback ? `第二策略：${props.strategyPreviewLabel || '等待选种'}` : props.strategyPreviewLabel || '等待选种',
      automation.value.automation.sell ? '卖果实' : '不卖果实',
      strategy.value.prioritize2x2Crops ? '优先 2x2' : '常规占地',
      `巡田 ${intervalTag(strategy.value.intervals.farmMin, strategy.value.intervals.farmMax)}`,
    ]
  }
  if (key === 'fertilizer') {
    return [
      fertilizerName.value,
      selectedLandNames.value.join('、') || '未选土地',
      automation.value.automation.land_upgrade ? '升级土地' : '不升级',
      automation.value.automation.fertilizer_buy_organic || automation.value.automation.fertilizer_buy_normal ? '自动补肥' : '不补肥',
    ]
  }
  if (key === 'friends') {
    return [
      automation.value.automation.friend_help ? '帮助好友' : '不帮助',
      automation.value.automation.friend_auto_accept ? `自动通过 ${automation.value.autoAcceptFriendMinLevel || 0} 级+` : '不自动通过',
      strategy.value.friendQuietHours?.enabled ? '静默时段' : '无静默',
      `好友巡查 ${intervalTag(strategy.value.intervals.friendMin, strategy.value.intervals.friendMax)}`,
    ]
  }
  if (key === 'steal') {
    const blacklistCount = Array.isArray(automation.value.stealBlacklist) ? automation.value.stealBlacklist.length : 0
    const delayMinutes = Number(automation.value.stealMatureDelayMinutes) || 0
    return [
      automation.value.automation.friend_steal ? '偷菜开启' : '偷菜关闭',
      `不偷名单 ${blacklistCount} 位`,
      delayMinutes > 0 ? `成熟后延迟 ${delayMinutes} 分钟` : '无延迟',
    ]
  }
  if (key === 'merchant') {
    const selection = mysteryShopSelectionSummary(automation.value.automation)
    return [
      automation.value.automation.mystery_shop_auto_buy ? '自动购买' : '未开启购买',
      selection.buyTypes.length ? `类型：${selection.buyTypes.join('、')}` : '未选类型',
      selection.buyTypes.includes('种子') && (selection.seedRequirements.join('、') || '未选种子要求'),
      selection.currencies.length ? `货币：${selection.currencies.join('、')}` : '未选货币',
    ].filter(Boolean)
  }
  if (key === 'rare_shop') {
    const currencies = [
      automation.value.automation.rare_shop_allow_gold !== false && '金币',
    ].filter(Boolean)
    return [
      automation.value.automation.rare_shop_auto_refresh === true ? '自动刷新并购买' : '未开启自动购买',
      automation.value.automation.rare_shop_only_locked_mutant_illustrated === true && '仅未解锁超变图鉴',
      currencies.join('、') || '未选货币',
      automation.value.automation.rare_shop_auto_refresh === true && automation.value.automation.rare_shop_purchase_notify === true && '消息推送',
    ].filter(Boolean)
  }
  return [
    automation.value.automation.task ? '自动完成日常任务' : '不做日常',
    automation.value.automation.pet_auto_feed && `宠物看护 ${automation.value.automation.pet_auto_feed_target_days || 3} 天`,
    automation.value.automation.star_solar_claim && '节令小札',
    showChuanshuActivity.value && automation.value.automation.travel_auto_enabled && (automation.value.automation.travel_auto_start_trip === false ? '川蜀纪行·宠物旅行（仅接受同游邀请）' : '川蜀纪行·宠物旅行'),
    showQingMeiActivity.value && (automation.value.automation.qingmei_auto_claim_seed || automation.value.automation.qingmei_auto_brew_sell || automation.value.automation.qingmei_auto_buy_coupon || automation.value.automation.qingmei_auto_buy_diamond) && '琼酿换万金',
    SHOW_STAR_ACTIVITY && starFestivalEnabled.value && '心许千灯星垂野',
    SHOW_QIXI_ACTIVITY && qixiActivityEnabled.value && '鹊桥寄情',
    showRainPoemActivity.value && rainPoemActivityEnabled.value && '雨落成诗',
    showCharityFlowerActivity.value && charityFlowerActivityEnabled.value && '公益小红花',
    showPetDiaryActivity.value && petDiaryActivityEnabled.value && '萌宠成长日记',
    showWishSignActivity.value && wishSignActivityEnabled.value && '秋祈良愿',
    showShareRewardActivity.value && shareRewardActivityEnabled.value && '快乐不独享',
    activityEnabledCount.value === 0 && !starFestivalEnabled.value
    && (!SHOW_QIXI_ACTIVITY || !qixiActivityEnabled.value) && '未开启活动',
  ].filter(Boolean)
}

function moduleEnabled(key: ModuleKey) {
  if (key === 'planting')
    return automation.value.automation.farm
  if (key === 'fertilizer')
    return automation.value.automation.fertilizer !== 'none' || automation.value.automation.land_upgrade
  if (key === 'friends')
    return automation.value.automation.friend
  if (key === 'steal')
    return automation.value.automation.friend && automation.value.automation.friend_steal
  if (key === 'merchant')
    return automation.value.automation.mystery_shop_auto_buy
  if (key === 'rare_shop')
    return automation.value.automation.rare_shop_auto_refresh === true
  return activityEnabledCount.value > 0 || automation.value.automation.pet_auto_feed || automation.value.automation.task
}

function setModuleEnabled(key: ModuleKey, enabled: boolean) {
  if (key === 'planting') {
    automation.value.automation.farm = enabled
  }
  else if (key === 'fertilizer') {
    automation.value.automation.fertilizer = enabled ? (automation.value.automation.fertilizer === 'none' ? 'normal' : automation.value.automation.fertilizer) : 'none'
  }
  else if (key === 'friends') {
    automation.value.automation.friend = enabled
  }
  else if (key === 'steal') {
    automation.value.automation.friend_steal = enabled
    if (enabled)
      automation.value.automation.friend = true
  }
  else if (key === 'merchant') {
    automation.value.automation.mystery_shop_auto_buy = enabled
  }
  else if (key === 'rare_shop') {
    automation.value.automation.rare_shop_auto_refresh = enabled
  }
  else {
    automation.value.automation.task = enabled
    if (!enabled) {
      automation.value.automation.mall_coupon_gift_buy = false
      activityKeys.value.forEach((activityKey) => {
        automation.value.automation[activityKey] = false
      })
    }
  }
  emit('save', key, true)
}

function isFertilizerLandSelected(value: string | number) {
  return Array.isArray(automation.value.automation.fertilizer_land_types)
    && automation.value.automation.fertilizer_land_types.includes(value)
}

function toggleFertilizerLand(value: string | number) {
  const current = Array.isArray(automation.value.automation.fertilizer_land_types)
    ? automation.value.automation.fertilizer_land_types
    : []
  automation.value.automation.fertilizer_land_types = current.includes(value)
    ? current.filter((item: string | number) => item !== value)
    : [...current, value]
}

function qixiPriority() {
  return Array.isArray(automation.value.automation.qixi_friend_priority) ? automation.value.automation.qixi_friend_priority : []
}
function toggleQixiFriend(gid: number) {
  const list = qixiPriority()
  automation.value.automation.qixi_friend_priority = list.includes(gid) ? list.filter((id: number) => id !== gid) : [...list, gid]
}
function moveQixiFriend(index: number, direction: number) {
  const list = [...qixiPriority()]
  const target = index + direction
  if (target < 0 || target >= list.length) {
    return
  }
  const currentValue = list[index]
  list[index] = list[target]
  list[target] = currentValue
  automation.value.automation.qixi_friend_priority = list
}
function friendName(gid: number) {
  return (qixiFriends.value || []).find(item => item.gid === gid)?.name || `好友 ${gid}`
}
async function loadQixiFriends() {
  // 活动已结束、模块被常量关闭时不发请求，避免设置页弹无关的失败提示。
  if (!SHOW_QIXI_ACTIVITY || !props.currentAccountId)
    return
  try {
    // 旧 /api/activity/qixi 会顺带下发好友；新后端把好友列表独立到 /api/friends。
    const { data } = await api.get('/api/friends', {
      headers: { 'x-account-id': props.currentAccountId },
      skipErrorToast: true,
    } as any)
    qixiFriends.value = (Array.isArray(data?.data) ? data.data : [])
      .map((friend: any) => ({ gid: Number(friend?.gid), name: String(friend?.name || friend?.nickname || '') }))
      .filter((friend: any) => Number.isFinite(friend.gid) && friend.gid > 0)
  }
  catch { qixiFriends.value = [] }
}
// ==================== 好友互动自动化（密友玩法） ====================
// 放道具的目标从好友列表勾选，普通好友即可，不必先成为密友；密友关系只影响亲密度额度查询。
const friendStore = useFriendStore()
const { friends: friendList } = storeToRefs(friendStore)
const closeFriendFriendsLoading = ref(false)
const closeFriendFriendsError = ref('')
const closeFriendFriendOptions = computed(() => (friendList.value || [])
  .map((friend: any) => ({
    gid: Number(friend?.gid) || 0,
    label: `${friend?.name || `GID:${friend?.gid}`}（${friend?.gid}）`,
  }))
  .filter(item => item.gid > 0))
/** 拉列表用的账号：优先用设置页传进来的当前账号，避免只认 props 时点了没反应。 */
const closeFriendAccountId = computed(() => String(props.currentAccountId || ''))
function needsCloseFriendList(): boolean {
  return automation.value?.automation?.close_friend_auto_enabled === true
    && automation.value?.automation?.close_friend_auto_place_item === true
}
async function reloadCloseFriendFriends(forceSync = false): Promise<void> {
  if (!needsCloseFriendList()) return
  const accountId = closeFriendAccountId.value
  if (!accountId) {
    closeFriendFriendsError.value = '请先选择账号'
    return
  }
  closeFriendFriendsLoading.value = true
  closeFriendFriendsError.value = ''
  try {
    await friendStore.fetchFriends(accountId, forceSync)
    if (friendStore.friendsError)
      closeFriendFriendsError.value = friendStore.friendsError
    else if (!closeFriendFriendOptions.value.length)
      closeFriendFriendsError.value = '好友列表为空，确认该账号已登录后再刷新'
  }
  catch (error: any) {
    closeFriendFriendsError.value = error?.message || '读取好友列表失败'
  }
  finally {
    closeFriendFriendsLoading.value = false
  }
}
watch([closeFriendAccountId, needsCloseFriendList], () => { void reloadCloseFriendFriends() })

// ==================== 同游白名单（宠物旅行） ====================
// 存的是好友 uid（与密友自动化同一套 id）。空列表 = 谁都不邀请 / 不接受，
// 后端也这么判；界面必须把这点写清楚，避免误以为「不勾 = 全部好友」。
// 白名单是持久化的 uid 数组，不会随好友列表变化自动清理：界面上只渲染「当前账号好友列表」里的人，
// 但数组里可能残留自己或早已不是好友的 uid。计数只报当前好友里真正会生效的条目，
// 失效条目单独提示并可一键清理（后端 travelWhiteList 也会剔除自己）。
const travelFriendFilter = ref('')
const travelFriendLoading = ref(false)
const travelFriendError = ref('')
const travelAvatarErrors = ref<Set<string>>(new Set())
const accountStore = useAccountStore()
const travelFriendAccountId = computed(() => String(props.currentAccountId || ''))
/** 只认属于当前账号的好友列表：friendStore 是全局单例，切号后旧账号的列表不能拿来给新账号勾选/审计。 */
const travelFriendsForAccount = computed(() => (
  travelFriendAccountId.value && friendStore.friendsAccountId === travelFriendAccountId.value
    ? (friendList.value || [])
    : []
))
const travelFriendChoices = computed(() => travelFriendsForAccount.value.map((friend: any) => {
  const uid = String(friend?.gid ?? '')
  const name = String(friend?.name || '').trim() || `GID:${uid}`
  return { uid, name, avatarUrl: String(friend?.avatarUrl || '') }
}).filter(item => /^[1-9]\d{4,19}$/.test(item.uid)))
const filteredTravelFriends = computed(() => {
  const keyword = travelFriendFilter.value.trim().toLowerCase()
  return keyword ? travelFriendChoices.value.filter(item => `${item.name}${item.uid}`.toLowerCase().includes(keyword)) : travelFriendChoices.value
})
/** 当前账号自己的 gid（来自 /api/accounts 的运行时状态；读不到时为空，后端仍会按登录态剔除自己）。 */
const travelSelfGid = computed(() => String((accountStore.currentAccount as any)?.gid ?? '').trim())
/** 好友列表是否已属于当前账号且非空：为空可能只是读取失败，不能据此把白名单条目误判成「已不是好友」。 */
const travelFriendListReady = computed(() => !!travelFriendAccountId.value
  && friendStore.friendsAccountId === travelFriendAccountId.value
  && travelFriendChoices.value.length > 0)
const travelFriendUids = computed(() => travelFriendChoices.value.map(item => item.uid))
const travelInviteAudit = computed(() => auditTravelWhitelist(whitelist('invite'), travelFriendUids.value, travelSelfGid.value, travelFriendListReady.value))
const travelAcceptAudit = computed(() => auditTravelWhitelist(whitelist('accept'), travelFriendUids.value, travelSelfGid.value, travelFriendListReady.value))
const travelInvalidCount = computed(() => travelInviteAudit.value.invalidCount + travelAcceptAudit.value.invalidCount)
/** 失效条目的来源说明：自己的 gid（不能邀请/接受自己）与已不在当前好友列表的 uid。 */
const travelStaleHint = computed(() => {
  const parts: string[] = []
  const selfCount = travelInviteAudit.value.self.length + travelAcceptAudit.value.self.length
  const nonFriendCount = travelInviteAudit.value.nonFriends.length + travelAcceptAudit.value.nonFriends.length
  if (selfCount)
    parts.push(`自己的 ID${travelSelfGid.value ? `（${travelSelfGid.value}）` : ''} ${selfCount} 处`)
  if (nonFriendCount)
    parts.push(`已不在当前好友列表的 uid ${nonFriendCount} 条`)
  return parts.join('、')
})
function whitelist(kind: 'invite' | 'accept'): string[] {
  const key = kind === 'invite' ? 'travel_auto_invite_uids' : 'travel_auto_accept_uids'
  return Array.isArray(automation.value?.automation?.[key]) ? automation.value.automation[key] : []
}
function isWhitelisted(kind: 'invite' | 'accept', uid: string): boolean {
  return whitelist(kind).includes(uid)
}
function toggleWhitelist(kind: 'invite' | 'accept', uid: string, checked: boolean): void {
  const key = kind === 'invite' ? 'travel_auto_invite_uids' : 'travel_auto_accept_uids'
  const next = normalizeTravelWhitelist(whitelist(kind)).filter(item => item !== uid)
  if (checked) next.push(uid)
  automation.value.automation[key] = next
}
/** 批量只作用于当前筛选结果，不会把筛掉的人也顺手勾上。 */
function selectWhitelist(kind: 'invite' | 'accept', checked: boolean): void {
  const visible = filteredTravelFriends.value.map(item => item.uid)
  const key = kind === 'invite' ? 'travel_auto_invite_uids' : 'travel_auto_accept_uids'
  const current = normalizeTravelWhitelist(whitelist(kind))
  automation.value.automation[key] = checked
    ? [...new Set([...current, ...visible])]
    : current.filter(uid => !visible.includes(uid))
}
/** 清理失效条目：去掉自己与已不在好友列表里的 uid。好友列表没读到时不按「非好友」清理，只剔自己。 */
function cleanInvalidWhitelist(): void {
  const self = travelSelfGid.value
  for (const kind of ['invite', 'accept'] as const) {
    const key = kind === 'invite' ? 'travel_auto_invite_uids' : 'travel_auto_accept_uids'
    const current = whitelist(kind)
    const next = travelFriendListReady.value
      ? cleanedTravelWhitelist(current, travelFriendUids.value, self)
      : normalizeTravelWhitelist(current).filter(uid => !(self && self !== '0' && uid === self))
    if (next.length !== current.length || next.some((uid, index) => uid !== current[index]))
      automation.value.automation[key] = next
  }
}
function markTravelAvatarError(uid: string): void {
  travelAvatarErrors.value = new Set([...travelAvatarErrors.value, uid])
}
async function reloadTravelFriends(forceSync = false): Promise<void> {
  const accountId = String(props.currentAccountId || '')
  if (!accountId) {
    travelFriendError.value = '请先选择账号'
    return
  }
  travelFriendLoading.value = true
  travelFriendError.value = ''
  try {
    await friendStore.fetchFriends(accountId, forceSync)
    if (friendStore.friendsError) travelFriendError.value = friendStore.friendsError
    else if (!travelFriendChoices.value.length) travelFriendError.value = '好友列表为空，确认该账号已登录后再刷新'
  }
  catch (error: any) {
    travelFriendError.value = error?.message || '读取好友列表失败'
  }
  finally {
    travelFriendLoading.value = false
  }
}

function finish() {
  if (!activeModule.value)
    return
  emit('save', activeModule.value, true)
  editSnapshot.value = null
  activeModule.value = null
}
function openModule(key: ModuleKey) {
  editSnapshot.value = {
    strategy: JSON.parse(JSON.stringify(strategy.value)),
    automation: JSON.parse(JSON.stringify(automation.value)),
  }
  activeModule.value = key
}
function cancel() {
  if (editSnapshot.value) {
    strategy.value = editSnapshot.value.strategy
    automation.value = editSnapshot.value.automation
  }
  editSnapshot.value = null
  activeModule.value = null
}

onMounted(() => {
  loadQixiFriends()
  void reloadCloseFriendFriends()
  nowTimer = window.setInterval(() => {
    nowMs.value = Date.now()
  }, 60000)
})
onUnmounted(() => {
  if (nowTimer)
    window.clearInterval(nowTimer)
})
watch(() => props.currentAccountId, loadQixiFriends)
// 同游白名单按「当前账号的好友列表」审计有效条目：打开活动卡片（或卡片开着时切号）后，
// 若好友列表还不是当前账号的，先读一次（缓存优先，不强制同步）；读取失败时只剔自己、不误判非好友。
watch([travelFriendAccountId, activeModule, () => automation.value?.automation?.travel_auto_enabled], () => {
  if (activeModule.value !== 'activity' || !automation.value?.automation?.travel_auto_enabled)
    return
  if (friendStore.friendsAccountId !== travelFriendAccountId.value)
    void reloadTravelFriends()
})
</script>

<template>
  <div class="space-y-5">
    <div v-if="loading" class="py-12 text-center text-gray-500">
      <span class="i-svg-spinners-ring-resize mb-2 inline-block text-2xl" /><div>加载中...</div>
    </div>
    <div v-else-if="!currentAccountId" class="py-12 text-center text-gray-500">
      请先选择账号
    </div>
    <template v-else>
      <div class="flex flex-wrap items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
        <span class="text-gray-700 font-medium dark:text-gray-300">账号设置</span>
        <span class="h-1 w-1 rounded-full bg-gray-300 dark:bg-gray-600" />
        <span>{{ currentAccountName ? `正在配置：${currentAccountName}` : '请先在账号管理中选择账号' }}</span>
      </div>

      <div class="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        <article
          v-for="([key, info]) in visibleModules"
          :key="key"
          class="group min-h-[184px] min-w-0 flex flex-col border border-gray-200 rounded-lg bg-white p-4 transition dark:border-gray-700 hover:border-[var(--theme-primary)] dark:bg-gray-800 hover:shadow-sm"
        >
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0 flex items-center gap-3">
              <img v-if="info.image" :src="info.image" alt="" class="h-10 w-10 shrink-0 rounded-lg bg-gray-100 object-contain p-1.5 dark:bg-gray-700">
              <span v-else class="inline-grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-gray-100 text-xl dark:bg-gray-700" :class="info.icon" /><div>
                <h4 class="text-gray-900 font-semibold dark:text-gray-100">
                  {{ info.title }}
                </h4><p class="mt-0.5 text-xs text-gray-500">
                  {{ info.description }}
                </p>
              </div>
            </div>
            <BaseSwitch
              :aria-label="`${info.title}自动化`"
              :model-value="moduleEnabled(key as ModuleKey)"
              :disabled="saving"
              @update:model-value="setModuleEnabled(key as ModuleKey, !!$event)"
            />
          </div>

          <div class="mt-4 min-h-[56px] flex flex-wrap content-start gap-2">
            <span
              v-for="tag in summaryTags(key as ModuleKey)"
              :key="tag"
              class="max-w-full truncate rounded-md bg-gray-50 px-2.5 py-1 text-xs text-gray-600 dark:bg-gray-900/40 dark:text-gray-300"
            >
              {{ tag }}
            </span>
          </div>

          <div class="mt-auto flex items-center justify-between pt-4">
            <span class="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
              <span class="h-2 w-2 rounded-full" :class="moduleEnabled(key as ModuleKey) ? 'bg-green-500' : 'bg-gray-300 dark:bg-gray-600'" />
              {{ moduleStateLabel(key as ModuleKey) }}
            </span>
            <BaseButton variant="secondary" size="sm" @click="openModule(key as ModuleKey)">
              配置
            </BaseButton>
          </div>
        </article>
      </div>
    </template>

    <Teleport to="body">
      <div v-if="activeModule && activeInfo" class="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-gray-950/45 p-3 sm:p-6" @click.self="cancel">
        <section class="max-h-[94vh] max-w-4xl w-full flex flex-col overflow-hidden border border-gray-200 rounded-lg bg-white shadow-2xl dark:border-gray-700 dark:bg-gray-800">
          <header class="flex items-start justify-between gap-4 border-b border-gray-100 px-5 py-4 dark:border-gray-700 sm:px-6">
            <div class="min-w-0 flex items-start gap-3">
              <img v-if="activeInfo.image" :src="activeInfo.image" alt="" class="h-11 w-11 shrink-0 rounded-lg bg-gray-100 object-contain p-1.5 dark:bg-gray-700">
              <span v-else class="inline-grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-gray-100 text-xl dark:bg-gray-700" :class="activeInfo.icon" />
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-2">
                  <h3 class="text-lg text-gray-900 font-semibold dark:text-gray-100">
                    {{ activeInfo.title }}
                  </h3>
                  <span class="rounded-full bg-gray-100 px-2.5 py-1 text-xs text-gray-500 dark:bg-gray-700 dark:text-gray-300">
                    {{ moduleStateLabel(activeModule as ModuleKey) }}
                  </span>
                </div>
                <p class="mt-1 text-sm text-gray-500">
                  {{ activeInfo.description }}
                </p>
              </div>
            </div>
            <button class="rounded-lg p-2 text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700" @click="cancel">
              <span class="i-carbon-close text-xl" />
            </button>
          </header>

          <div class="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">
            <div class="mb-5 flex flex-wrap gap-2">
              <span
                v-for="tag in summaryTags(activeModule as ModuleKey)"
                :key="tag"
                class="max-w-full truncate rounded-md bg-gray-50 px-2.5 py-1 text-xs text-gray-600 dark:bg-gray-900/40 dark:text-gray-300"
              >
                {{ tag }}
              </span>
            </div>

            <div v-if="activeModule === 'planting'" class="space-y-4">
              <section class="border border-gray-100 rounded-lg bg-gray-50/70 p-4 space-y-3 dark:border-gray-700 dark:bg-gray-900/25">
                <div class="text-sm text-gray-700 font-medium dark:text-gray-300">
                  基础功能
                </div>
                <div class="grid gap-3 sm:grid-cols-2">
                  <BaseSwitch v-model="strategy.prioritize2x2Crops" label="优先种植 2×2 作物" />
                  <BaseSwitch v-model="automation.automation.sell" label="卖果实" />
                  <BaseSwitch v-model="automation.automation.golden_bug_clear" label="祛除黄金虫" />
                  <BaseSwitch v-model="automation.automation.farm_auto_clean_interaction_items" label="自动清理自家农场互动道具" />
                  <BaseSwitch v-model="automation.automation.farm_auto_ignite_fireworks" label="自动点燃自家农场烟花" />
                  <BaseSwitch v-model="automation.automation.farm_push" label="推送触发巡田" />
                  <BaseSwitch v-model="automation.automation.farm_illustrated" label="图鉴自动领奖（普通/超变）" />
                  <BaseSwitch v-model="automation.automation.skip_own_weed_bug" label="保留自己农场的草虫" />
                </div>
                <p class="text-xs text-gray-500 leading-5 dark:text-gray-400">
                  自动清理与自动点燃烟花各自独立控制，按约 10 分钟周期巡检自家农场；静默时段不运行，不消耗背包库存。烟花（6001/6002）仅受「自动点燃自家农场烟花」控制。
                </p>
              </section>

              <section class="border border-gray-100 rounded-lg p-4 dark:border-gray-700">
                <StrategySettingsTab
                  v-model:settings="strategy"
                  :current-account-name="null"
                  :current-account-id="currentAccountId"
                  :loading="false"
                  :saving="saving"
                  :show-actions="false"
                  timing-section="planting"
                  title="选种策略与巡田频率"
                  :planting-strategy-options="plantingStrategyOptions"
                  :bag-fallback-strategy-options="bagFallbackStrategyOptions"
                  :strategy-preview-label="strategyPreviewLabel"
                />
              </section>
            </div>

            <div v-else-if="activeModule === 'fertilizer'" class="space-y-5">
              <section class="border border-gray-100 rounded-lg bg-gray-50/70 p-4 space-y-3 dark:border-gray-700 dark:bg-gray-900/25">
                <div class="text-sm text-gray-700 font-medium dark:text-gray-300">
                  基础功能
                </div>
                <div class="grid gap-3 sm:grid-cols-2">
                  <BaseSwitch v-model="automation.automation.land_upgrade" label="升级土地" />
                  <BaseSwitch v-model="automation.automation.fertilizer_gift" label="填充化肥" />
                  <BaseSwitch v-model="automation.automation.open_companion_gift" label="自动打开同气连枝礼包" />
                  <BaseSwitch v-model="automation.automation.fertilizer_buy_organic" label="购买有机肥" />
                  <BaseSwitch v-model="automation.automation.fertilizer_buy_normal" label="购买无机肥" />
                </div>
              </section>

              <section class="border border-gray-100 rounded-lg p-4 space-y-3 dark:border-gray-700">
                <div class="flex items-center justify-between gap-3">
                  <div class="text-sm text-gray-700 font-medium dark:text-gray-300">
                    施肥范围
                  </div>
                  <div class="text-xs text-gray-500 dark:text-gray-400">
                    已选 {{ selectedLandTypeCount }}/{{ fertilizerLandTypeOptions.length }}
                  </div>
                </div>
                <div class="grid grid-cols-2 gap-2 lg:grid-cols-5">
                  <button
                    v-for="option in fertilizerLandTypeOptions"
                    :key="option.value"
                    type="button"
                    class="min-h-11 flex items-center justify-between gap-3 border rounded-lg px-3 py-2 text-left text-sm transition"
                    :class="isFertilizerLandSelected(option.value)
                      ? 'border-[var(--theme-primary)] bg-[color-mix(in_srgb,var(--theme-primary)_10%,transparent)] text-gray-900 shadow-sm dark:text-gray-100'
                      : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300 dark:hover:border-gray-600 dark:hover:bg-gray-700/60'"
                    @click="toggleFertilizerLand(option.value)"
                  >
                    <span class="truncate font-medium">{{ option.label }}</span>
                    <span
                      class="grid h-5 w-5 shrink-0 place-items-center border rounded-full text-xs transition"
                      :class="isFertilizerLandSelected(option.value)
                        ? 'border-[var(--theme-primary)] bg-[var(--theme-primary)] text-white'
                        : 'border-gray-300 text-transparent dark:border-gray-600'"
                    >
                      <span class="i-carbon-checkmark text-sm" />
                    </span>
                  </button>
                </div>
              </section>

              <section class="border border-gray-100 rounded-lg p-4 space-y-3 dark:border-gray-700">
                <div class="grid gap-3 sm:grid-cols-2">
                  <BaseSelect v-model="automation.automation.fertilizer" label="施肥策略" :options="fertilizerOptions" />
                  <BaseInput v-if="['smart', 'normal_ripen', 'organic_ripen'].includes(automation.automation.fertilizer)" v-model.number="automation.automation.fertilizer_smart_seconds" label="临熟判定秒数" type="number" min="30" max="3600" />
                </div>
                <BaseSwitch v-model="automation.automation.fertilizer_multi_season" label="多季补肥" />
              </section>

              <section v-if="automation.automation.fertilizer_buy_organic || automation.automation.fertilizer_buy_normal" class="border border-gray-100 rounded-lg p-4 space-y-3 dark:border-gray-700">
                <div class="text-sm font-medium">
                  自动补肥参数
                </div>
                <div class="grid gap-3 sm:grid-cols-2">
                  <BaseInput v-if="automation.automation.fertilizer_buy_organic" v-model.number="automation.fertilizerBuyOrganicCount" label="有机肥购买数量" type="number" min="1" />
                  <BaseInput v-if="automation.automation.fertilizer_buy_organic" v-model.number="automation.fertilizerBuyOrganicThresholdHours" label="有机肥触发阈值（小时）" type="number" min="1" />
                  <BaseInput v-if="automation.automation.fertilizer_buy_normal" v-model.number="automation.fertilizerBuyNormalCount" label="无机肥购买数量" type="number" min="1" />
                  <BaseInput v-if="automation.automation.fertilizer_buy_normal" v-model.number="automation.fertilizerBuyNormalThresholdHours" label="无机肥触发阈值（小时）" type="number" min="1" />
                  <BaseInput v-model.number="automation.fertilizerBuyCheckIntervalMinutes" label="检测间隔（分钟）" type="number" min="1" />
                </div>
              </section>
            </div>

            <div v-else-if="activeModule === 'friends'" class="space-y-5">
              <section class="border border-gray-100 rounded-lg bg-gray-50/70 p-4 space-y-3 dark:border-gray-700 dark:bg-gray-900/25">
                <div class="text-sm text-gray-700 font-medium dark:text-gray-300">
                  好友互动
                </div>
                <div class="grid gap-3 sm:grid-cols-2">
                  <BaseSwitch v-model="automation.automation.friend_help" label="帮助好友" />
                  <BaseSwitch v-model="automation.automation.friend_bad" label="好友捣乱" />
                  <BaseSwitch v-model="automation.automation.friend_golden_bug" label="放黄金虫" />
                  <BaseSwitch v-model="automation.automation.friend_help_exp_limit" label="经验满只帮护主犬" />
                  <BaseSwitch v-model="automation.automation.friend_close_help_harvest" label="密友4级自动帮收" />
                  <BaseSwitch v-model="automation.automation.friend_close_help_plant" label="密友4级自动帮种（用背包种子）" />
                </div>
              </section>

              <section class="border border-gray-100 rounded-lg p-4 space-y-3 dark:border-gray-700">
                <div class="text-sm text-gray-700 font-medium dark:text-gray-300">
                  好友申请
                </div>
                <div class="grid gap-3 sm:grid-cols-2">
                  <BaseSwitch v-model="automation.automation.friend_auto_accept" label="自动通过好友申请" />
                  <BaseInput v-if="automation.automation.friend_auto_accept" v-model.number="automation.autoAcceptFriendMinLevel" label="自动通过好友最低等级" type="number" min="0" max="200" />
                </div>
              </section>

              <section v-if="automation.automation.friend_golden_bug" class="border border-gray-100 rounded-lg p-4 space-y-3 dark:border-gray-700">
                <div class="text-sm text-gray-700 font-medium dark:text-gray-300">
                  黄金虫策略
                </div>
                <div class="grid gap-3 sm:grid-cols-2">
                  <BaseInput v-model.number="automation.goldenBugKeepCount" label="黄金虫保留数量" type="number" min="0" />
                  <BaseInput v-model.number="automation.goldenBugRoundLimit" label="黄金虫单轮上限" type="number" min="1" />
                </div>
              </section>

              <section class="border border-gray-100 rounded-lg p-4 space-y-3 dark:border-gray-700">
                <div class="flex items-start justify-between gap-3">
                  <div>
                    <div class="text-sm text-gray-700 font-medium dark:text-gray-300">
                      好友互动自动化
                    </div>
                    <p class="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                      对选定好友放农场级互动道具，并领取密友互动与等级提升奖励。
                    </p>
                  </div>
                  <BaseSwitch v-model="automation.automation.close_friend_auto_enabled" label="开启" />
                </div>

                <template v-if="automation.automation.close_friend_auto_enabled">
                  <div class="grid gap-3 rounded bg-gray-50 p-3 sm:grid-cols-2 dark:bg-gray-900/40">
                    <BaseSwitch v-model="automation.automation.close_friend_auto_place_item" label="自动对选定好友放互动道具" />
                    <BaseSwitch v-model="automation.automation.close_friend_auto_claim_reward" label="自动领取互动 / 等级提升奖励" />
                    <BaseInput
                      v-model.number="automation.automation.close_friend_auto_interval_minutes"
                      label="执行间隔（分钟）"
                      type="number"
                      min="5"
                      max="1440"
                    />
                  </div>

                  <div v-if="automation.automation.close_friend_auto_place_item" class="space-y-2">
                    <div class="flex items-center justify-between gap-3">
                      <span class="text-xs text-gray-600 font-medium dark:text-gray-400">
                        选定好友（只有勾选的才会放道具，普通好友即可）
                      </span>
                      <BaseButton
                        size="sm"
                        variant="ghost"
                        :loading="closeFriendFriendsLoading"
                        @click="reloadCloseFriendFriends(true)"
                      >
                        刷新好友
                      </BaseButton>
                    </div>
                    <div
                      v-if="closeFriendFriendOptions.length"
                      class="grid max-h-56 grid-cols-1 gap-1 overflow-auto rounded border border-gray-100 p-2 sm:grid-cols-2 dark:border-gray-700"
                    >
                      <label
                        v-for="option in closeFriendFriendOptions"
                        :key="option.gid"
                        class="flex cursor-pointer items-center gap-1.5 rounded px-1.5 py-1 text-xs text-gray-700 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-700/60"
                      >
                        <input
                          v-model="automation.automation.close_friend_auto_gids"
                          :value="option.gid"
                          type="checkbox"
                          class="h-3.5 w-3.5"
                        >
                        <span class="truncate">{{ option.label }}</span>
                      </label>
                    </div>
                    <p v-else-if="closeFriendFriendsError" class="text-xs text-rose-500 dark:text-rose-400">
                      {{ closeFriendFriendsError }}
                    </p>
                    <p v-else class="text-xs text-gray-500 dark:text-gray-400">
                      没有读到好友列表，点「刷新好友」重试。
                    </p>
                    <p class="text-xs text-gray-500 dark:text-gray-400">
                      每个好友每种道具每轮最多放一个，单轮最多 8 个；放置前会查该好友的每周亲密度额度，额度为 0 或已达同时在场上限就跳过。
                    </p>
                  </div>
                </template>
              </section>

              <section class="border border-gray-100 rounded-lg p-4 dark:border-gray-700">
                <StrategyTimingPanel v-model:settings="strategy" section="friends" />
              </section>
            </div>
            <div v-else-if="activeModule === 'steal'" class="space-y-5">
              <section class="border border-gray-100 rounded-lg bg-gray-50/70 p-4 space-y-3 dark:border-gray-700 dark:bg-gray-900/25">
                <div class="text-sm text-gray-700 font-medium dark:text-gray-300">
                  巡查节奏说明
                </div>
                <p class="text-xs text-gray-500 dark:text-gray-400">
                  偷菜沿用「好友」卡片里的巡查间隔。本卡片决定自动偷谁、什么时候偷：自动偷菜会跳过不偷名单里的好友，手动「偷取」按钮不受该名单影响；设了成熟后延迟时，作物成熟后要等够这段时间，再等下一次巡查来，所以实际偷取会晚于成熟 —— 晚多少取决于这段延迟、当轮巡查跑多久和下一轮的排期，静默时段另算。开关打开即自动运行。
                </p>
                <div class="grid gap-3 sm:grid-cols-2">
                  <BaseInput
                    v-model.number="automation.stealMatureDelayMinutes"
                    label="成熟后延迟（分钟）"
                    type="number"
                    min="0"
                    max="1440"
                  />
                  <BaseInput
                    v-model.number="automation.stealDelaySeconds"
                    label="同一轮两位好友之间的偷菜间隔（秒）"
                    type="number"
                    min="0"
                    max="300"
                  />
                </div>
                <p class="text-xs text-gray-500 dark:text-gray-400">
                  成熟后延迟：作物成熟后要等够这段时间、再等下一次巡查来才偷（0 = 成熟即偷，上限 1440 分钟）。偷菜间隔只把同一轮里连续偷菜摊开，不影响成熟后延迟（0–300 秒）。
                </p>
              </section>
            </div>

            <div v-else-if="activeModule === 'merchant'" class="space-y-4">
              <MysteryShopAutomationFields v-model="automation.automation" />
            </div>

            <div v-else-if="activeModule === 'rare_shop'" class="space-y-4">
              <section class="border border-gray-100 rounded-lg bg-gray-50/70 p-4 space-y-3 dark:border-gray-700 dark:bg-gray-900/25">
                <div>
                  <div class="mb-2 text-sm text-gray-700 font-medium dark:text-gray-300">
                    自动流程
                  </div>
                  <p class="mb-3 text-xs text-gray-500 leading-5 dark:text-gray-400">
                    到点后会先购买当前货架的可用稀有种子，再看广告刷新，并购买新货架；每个货架轮次只刷新一次，广告次数用完、暂不可用或无法完成广告观看后本轮次不再重试。
                  </p>
                  <BaseSwitch v-model="automation.automation.rare_shop_auto_refresh" label="自动刷新稀有商店并购买" />
                </div>
              </section>

              <section class="border border-gray-100 rounded-lg p-4 space-y-3 dark:border-gray-700">
                <BaseSwitch
                  v-model="automation.automation.rare_shop_only_locked_mutant_illustrated"
                  label="只购买未解锁超变图鉴的作物"
                />
                <p class="text-xs text-gray-500 leading-5 dark:text-gray-400">
                  开启后只购买至少还有一项超变图鉴未解锁的作物；全部解锁或无法确认时不买。读取图鉴状态失败时本轮跳过，不购买也不刷新。
                </p>
              </section>

              <section class="border border-gray-100 rounded-lg p-4 space-y-3 dark:border-gray-700">
                <div>
                  <div class="mb-2 text-sm text-gray-700 font-medium dark:text-gray-300">
                    允许使用的货币
                  </div>
                  <div class="grid gap-3 sm:grid-cols-2">
                    <BaseSwitch v-model="automation.automation.rare_shop_allow_gold" label="金币" />
                  </div>
                  <p class="mt-3 text-xs text-gray-500 leading-5 dark:text-gray-400">
                    自动购买只使用金币，且只买余额足够的货架；关闭总开关后不会自动购买或刷新。
                  </p>
                </div>
              </section>

              <section class="border border-gray-100 rounded-lg p-4 dark:border-gray-700">
                <BaseSwitch v-model="automation.automation.rare_shop_purchase_notify" label="消息推送" />
                <p class="mt-2 text-xs text-gray-500 leading-5 dark:text-gray-400">
                  购买完成后是否推送通知。
                </p>
              </section>
            </div>

            <div v-else class="space-y-4">
              <section class="border border-gray-100 rounded-lg bg-gray-50/70 p-4 space-y-3 dark:border-gray-700 dark:bg-gray-900/25">
                <div class="text-sm text-gray-700 font-medium dark:text-gray-300">
                  日常任务
                </div>
                <div class="grid gap-3 sm:grid-cols-2">
                  <BaseSwitch v-model="automation.automation.task" label="自动完成日常任务" />
                </div>
              </section>

              <section class="border border-gray-100 rounded-lg p-4 space-y-3 dark:border-gray-700">
                <div>
                  <h3 class="text-sm font-medium">
                    宠物看护
                  </h3>
                  <div class="mt-1 text-xs text-gray-500 dark:text-gray-400">
                    看护剩余时长不足目标天数时自动补狗粮：背包优先，不足时按允许的币种买 1 份；点券开关打开时组合包会一次全喂完
                  </div>
                </div>
                <div class="grid gap-3 sm:grid-cols-2">
                  <BaseSwitch v-model="automation.automation.pet_auto_feed" label="看护不足时自动买狗粮并喂食" />
                  <BaseSwitch v-model="automation.automation.pet_auto_feed_use_coupon" label="允许用点券购买狗粮" />
                </div>
                <div v-if="automation.automation.pet_auto_feed" class="border border-gray-100 rounded-lg bg-gray-50/70 p-3 space-y-2 dark:border-gray-700 dark:bg-gray-900/25">
                  <div class="grid gap-3 sm:grid-cols-2">
                    <BaseInput
                      v-model.number="automation.automation.pet_auto_feed_target_days"
                      label="目标看护时长（天）"
                      type="number"
                      min="1"
                      max="30"
                      step="1"
                    />
                  </div>
                  <p class="text-xs text-gray-500 dark:text-gray-400">
                    默认只使用金币购买狗粮。打开「允许用点券购买狗粮」后才会花点券（1002），同档次优先点券；点券买的是 1/3/5 天组合包（共 9 天），触发时会把背包里可用狗粮一次全部喂完（不按缺口截断，仍受 30 天上限约束）。钻石与币种未确认的商品一律不买，余额不足直接跳过。没有上场犬只时不喂食。
                  </p>
                </div>
              </section>

              <section class="border border-gray-100 rounded-lg p-4 space-y-3 dark:border-gray-700">
                <h3 class="text-sm font-medium">
                  节令小札
                </h3>
                <BaseSwitch v-model="automation.automation.star_solar_claim" label="自动领取节令奖励" />
              </section>

              <section v-if="showQingMeiActivity" class="border border-gray-100 rounded-lg p-4 space-y-3 dark:border-gray-700">
                <div>
                  <div class="text-sm text-gray-700 font-medium dark:text-gray-300">
                    琼酿换万金
                  </div>
                  <div class="mt-1 text-xs text-gray-500 dark:text-gray-400">
                    每日领取黑布林种子，自动投入全部黑布林酿制紫琼酿并分享出售；仅在活动有效期内显示，活动结束后不再排程
                  </div>
                </div>
                <div class="grid gap-3 sm:grid-cols-2">
                  <BaseSwitch v-model="automation.automation.qingmei_auto_claim_seed" label="自动领取每日黑布林种子" />
                  <BaseSwitch v-model="automation.automation.qingmei_auto_brew_sell" label="自动酿造并分享出售" />
                  <BaseSwitch v-model="automation.automation.qingmei_auto_buy_coupon" label="自动用点券购买每日限购黑布林礼包" />
                  <BaseSwitch v-model="automation.automation.qingmei_auto_buy_diamond" label="自动用钻石购买永久限购黑布林礼包" />
                </div>
                <p class="text-xs text-gray-500 leading-5 dark:text-gray-400">
                  特惠商城活动礼包：点券礼包每份 60 点券（每日限购 1 次）、钻石礼包每份 60 钻石（永久限购 6 次），每份含黑布林种子 ×12。两项都会消耗付费货币，默认关闭；只购买实时目录显示可购且限购未满的礼包，价格、余额与限购以后端实时校验为准，失败当天不再重试，活动结束后自动关闭。
                </p>
              </section>

              <section v-if="showChuanshuActivity" class="border border-gray-100 rounded-lg p-4 space-y-3 dark:border-gray-700">
                <div>
                  <div class="text-sm text-gray-700 font-medium dark:text-gray-300">
                    川蜀纪行 · 宠物旅行
                  </div>
                  <div class="mt-1 text-xs text-gray-500 dark:text-gray-400">
                    领奖、出游与看护换岗；仅在活动有效期内显示，活动结束后不再排程
                  </div>
                </div>
                <BaseSwitch v-model="automation.automation.travel_auto_enabled" label="开启宠物旅行自动化" />
                <div v-if="automation.automation.travel_auto_enabled" class="grid gap-3 sm:grid-cols-2">
                  <BaseSwitch v-model="automation.automation.travel_auto_claim_letter" label="自动领取信件奖励" />
                  <BaseSwitch v-model="automation.automation.travel_auto_claim_settle" label="自动领取游历结算" />
                  <BaseSwitch v-model="automation.automation.travel_auto_claim_pass" label="自动领取川蜀战令" />
                  <BaseSwitch v-model="automation.automation.travel_auto_claim_initial" label="自动领取初始道具（见面礼）" />
                  <BaseSwitch v-model="automation.automation.travel_auto_claim_card" label="自动收取好友赠送的明信片" />
                  <BaseSwitch v-model="automation.automation.travel_auto_claim_book_progress" label="自动领取图鉴进度奖励" />
                  <BaseSwitch v-model="automation.automation.travel_auto_activate_collection" label="自动激活收集到的文创藏品" />
                  <BaseSwitch v-model="automation.automation.travel_auto_claim_collection_score" label="自动领取藏品评分奖励" />
                </div>
                <div v-if="automation.automation.travel_auto_enabled" class="text-xs text-gray-500 dark:text-gray-400">
                  图鉴进度与藏品评分奖励每 30 分钟检查一次，达标就领、已领档位不重复领；文创藏品只点亮到 1 星，后续升星仍需在「个人 → 宠物 → 旅行 → 旅行纪念」手动确认材料。
                </div>
                <div v-if="automation.automation.travel_auto_enabled" class="border border-gray-100 rounded-lg bg-gray-50/70 p-3 space-y-3 dark:border-gray-700 dark:bg-gray-900/25">
                  <div>
                    <BaseSwitch v-model="automation.automation.travel_auto_start_trip" label="自动出发（自己带行囊出游）" />
                    <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">
                      关闭后不主动自己出游，只接受下面白名单里好友的同游邀请；需同时开启「自动接受指定好友的同游邀请」并勾选好友。关闭期间不会自动买食物，领取类动作照常执行。
                    </p>
                  </div>
                  <div class="grid gap-3 sm:grid-cols-2">
                    <BaseSwitch v-model="automation.automation.travel_auto_guard_swap" label="看护换岗" />
                    <BaseSwitch v-model="automation.automation.travel_auto_buy_food" label="缺货时自动买食物" />
                  </div>
                  <div v-if="automation.automation.travel_auto_buy_food" class="grid gap-3 sm:grid-cols-3">
                    <BaseSwitch v-model="automation.automation.travel_auto_buy_allow_gold" label="允许金币" />
                    <BaseSwitch v-model="automation.automation.travel_auto_buy_allow_coupon" label="允许点券" />
                    <BaseSwitch v-model="automation.automation.travel_auto_buy_allow_diamond" label="允许钻石" />
                  </div>
                  <div class="grid gap-3 sm:grid-cols-2">
                    <BaseInput
                      v-model.number="automation.automation.travel_auto_food_count"
                      label="每次携带食物份数（1~9）"
                      type="number"
                      min="1"
                      max="9"
                      hint="默认 1 份；实际不超过所选食物的可携带上限，库存不足且允许自动购买时按差额补买。"
                    />
                    <BaseInput
                      v-model.number="automation.automation.travel_auto_toy_count"
                      label="每次携带玩具份数（0~9）"
                      type="number"
                      min="0"
                      max="9"
                      hint="默认 1 份；0 表示不带玩具，实际不超过食物份数与玩具库存。"
                    />
                  </div>
                </div>

                <div v-if="automation.automation.travel_auto_enabled" class="border border-gray-100 rounded-lg bg-gray-50/70 p-3 dark:border-gray-700 dark:bg-gray-900/25">
                  <TravelDogPriority v-model="automation.automation" />
                </div>

                <!-- 同游邀请：默认关，必须先勾好友，空列表谁都不处理 -->
                <div v-if="automation.automation.travel_auto_enabled" class="travel-whitelist">
                  <div class="grid gap-3 sm:grid-cols-2">
                    <BaseSwitch v-model="automation.automation.travel_auto_invite" label="自动邀请指定好友同游" />
                    <BaseSwitch v-model="automation.automation.travel_auto_accept_invite" label="自动接受指定好友的同游邀请" />
                  </div>
                  <div class="travel-whitelist__head">
                    <div class="travel-whitelist__title">
                      <span class="travel-whitelist__name">同游白名单</span>
                      <span class="travel-whitelist__hint">不勾 = 谁都不邀请 / 不接受</span>
                    </div>
                    <input v-model="travelFriendFilter" class="travel-whitelist__search" placeholder="搜昵称或 ID" type="search" aria-label="搜昵称或 ID">
                    <div class="travel-whitelist__tools">
                      <span class="travel-whitelist__count" title="只统计当前好友列表里、且不是自己的条目；失效条目不计入">邀请 {{ travelInviteAudit.valid.length }} · 接受 {{ travelAcceptAudit.valid.length }}</span>
                      <button type="button" class="travel-whitelist__link" :disabled="travelFriendLoading" @click="reloadTravelFriends(true)">
                        {{ travelFriendLoading ? '刷新中…' : '刷新好友' }}
                      </button>
                    </div>
                  </div>
                  <div v-if="travelInvalidCount > 0" class="travel-whitelist__stale">
                    <span class="travel-whitelist__stale-text">
                      白名单里另有 {{ travelInvalidCount }} 条不会生效：{{ travelStaleHint }}
                    </span>
                    <button type="button" class="travel-whitelist__link" @click="cleanInvalidWhitelist">
                      清理无效条目
                    </button>
                  </div>
                  <p v-if="travelFriendError" class="mt-2 text-xs text-rose-500 dark:text-rose-400">{{ travelFriendError }}</p>
                  <p v-else-if="!travelFriendChoices.length" class="mt-2 text-xs text-gray-500 dark:text-gray-400">
                    没有读到好友列表。确认该账号已连接后点「刷新好友」。
                  </p>
                  <div v-else class="travel-whitelist__table">
                    <div class="travel-whitelist__row travel-whitelist__row--head">
                      <span class="travel-whitelist__col-who">
                        <span>好友</span>
                        <em v-if="filteredTravelFriends.length !== travelFriendChoices.length">{{ filteredTravelFriends.length }} / {{ travelFriendChoices.length }}</em>
                      </span>
                      <span class="travel-whitelist__col-act" :class="{ 'is-on': automation.automation.travel_auto_invite }">邀请</span>
                      <span class="travel-whitelist__col-act" :class="{ 'is-on': automation.automation.travel_auto_accept_invite }">接受</span>
                    </div>
                    <div class="travel-whitelist__body">
                      <div
                        v-for="option in filteredTravelFriends"
                        :key="option.uid"
                        class="travel-whitelist__row"
                        :class="{ 'is-picked': isWhitelisted('invite', option.uid) || isWhitelisted('accept', option.uid) }"
                      >
                        <div class="travel-whitelist__who" :title="`${option.name}（${option.uid}）`">
                          <img
                            v-if="option.avatarUrl && !travelAvatarErrors.has(option.uid)"
                            class="travel-whitelist__avatar"
                            :src="option.avatarUrl"
                            alt=""
                            loading="lazy"
                            @error="markTravelAvatarError(option.uid)"
                          >
                          <span v-else class="travel-whitelist__avatar is-empty">{{ option.name.slice(0, 1) }}</span>
                          <span class="travel-whitelist__nick">{{ option.name }}</span>
                          <span class="travel-whitelist__uid">{{ option.uid }}</span>
                        </div>
                        <span class="travel-whitelist__col-act">
                          <input
                            type="checkbox"
                            :checked="isWhitelisted('invite', option.uid)"
                            :aria-label="`邀请 ${option.name} 同游`"
                            @change="toggleWhitelist('invite', option.uid, ($event.target as HTMLInputElement).checked)"
                          >
                        </span>
                        <span class="travel-whitelist__col-act">
                          <input
                            type="checkbox"
                            :checked="isWhitelisted('accept', option.uid)"
                            :aria-label="`接受 ${option.name} 的同游邀请`"
                            @change="toggleWhitelist('accept', option.uid, ($event.target as HTMLInputElement).checked)"
                          >
                        </span>
                      </div>
                      <p v-if="!filteredTravelFriends.length" class="travel-whitelist__empty">没有匹配「{{ travelFriendFilter }}」的好友</p>
                    </div>
                  </div>
                  <div v-if="travelFriendChoices.length" class="travel-whitelist__bulk">
                    <span class="travel-whitelist__bulk-label">邀请</span>
                    <button type="button" class="travel-whitelist__link" @click="selectWhitelist('invite', true)">全选</button>
                    <button type="button" class="travel-whitelist__link" @click="selectWhitelist('invite', false)">清空</button>
                    <span class="travel-whitelist__bulk-label">接受</span>
                    <button type="button" class="travel-whitelist__link" @click="selectWhitelist('accept', true)">全选</button>
                    <button type="button" class="travel-whitelist__link" @click="selectWhitelist('accept', false)">清空</button>
                    <span class="travel-whitelist__hint">批量只作用于当前筛选结果</span>
                  </div>
                  <p class="travel-whitelist__note">
                    只有当前好友列表里、且不是自己的白名单条目会生效；邀请只在出发后 60 分钟内发出，且只发给「当前可邀请」的好友；已经发过、正在等对方响应的人不会重复邀请。接受邀请 = 带着邀请人的邀请码出发与好友结伴（游戏没有单独的「接受」接口），所以自己已经有宠物在旅行时不会接受。
                  </p>
                </div>
              </section>

              <section v-if="SHOW_STAR_ACTIVITY" class="border border-gray-100 rounded-lg p-4 space-y-3 dark:border-gray-700">
                <div>
                  <div class="text-sm text-gray-700 font-medium dark:text-gray-300">
                    心许千灯星垂野
                  </div>
                  <div class="mt-1 text-xs text-gray-500 dark:text-gray-400">
                    千星游记与观星礼录领取
                  </div>
                </div>
                <div class="grid gap-3 sm:grid-cols-2">
                  <BaseSwitch v-model="automation.automation.star_passport_claim" label="领取千星游记" />
                  <BaseSwitch v-model="automation.automation.star_record_claim" label="领取观星礼录" />
                </div>
              </section>

              <section v-if="SHOW_QIXI_ACTIVITY" class="border border-gray-100 rounded-lg p-4 space-y-3 dark:border-gray-700">
                <div>
                  <div class="text-sm text-gray-700 font-medium dark:text-gray-300">
                    鹊桥寄情
                  </div>
                  <div class="mt-1 text-xs text-gray-500 dark:text-gray-400">
                    灵露、鹊桥与香囊赠送
                  </div>
                </div>
                <div class="grid gap-3 sm:grid-cols-2">
                  <BaseSwitch v-model="automation.automation.qixi_dew_use" label="使用鹊羽灵露" />
                  <BaseSwitch v-model="automation.automation.qixi_bridge_build" label="驻建鹊桥" />
                  <BaseSwitch v-model="automation.automation.qixi_sachet_gift" label="赠送鹊羽香囊" />
                </div>

                <div v-if="automation.automation.qixi_sachet_gift" class="border-t border-gray-100 pt-3 space-y-3 dark:border-gray-700">
                  <div class="text-sm font-medium">
                    香囊好友优先级
                  </div>
                  <div v-for="(gid, index) in qixiPriority()" :key="gid" class="flex items-center gap-2 rounded-lg bg-gray-50 px-3 py-2 text-sm dark:bg-gray-900/40">
                    <span class="w-6 text-gray-400">{{ Number(index) + 1 }}</span>
                    <span class="flex-1">{{ friendName(Number(gid)) }}</span>
                    <button :disabled="Number(index) === 0" @click="moveQixiFriend(Number(index), -1)">
                      ↑
                    </button>
                    <button :disabled="Number(index) === qixiPriority().length - 1" @click="moveQixiFriend(Number(index), 1)">
                      ↓
                    </button>
                    <button class="text-red-500" @click="toggleQixiFriend(Number(gid))">
                      ×
                    </button>
                  </div>
                  <div class="flex flex-wrap gap-2">
                    <button v-for="friend in qixiFriends.filter(item => !qixiPriority().includes(item.gid))" :key="friend.gid" class="border rounded-full px-3 py-1.5 text-xs" @click="toggleQixiFriend(friend.gid)">
                      + {{ friend.name }}
                    </button>
                  </div>
                </div>
              </section>

              <section v-if="showRainPoemActivity" class="border border-gray-100 rounded-lg p-4 space-y-3 dark:border-gray-700">
                <div>
                  <div class="text-sm text-gray-700 font-medium dark:text-gray-300">
                    雨落成诗
                  </div>
                  <div class="mt-1 text-xs text-gray-500 dark:text-gray-400">
                    天气采集、雷雨召唤与气象研究
                  </div>
                </div>
                <div class="grid gap-3 sm:grid-cols-2">
                  <BaseSwitch v-model="automation.automation.rain_poem_bottle_buy" label="购买天气采集瓶" />
                  <BaseSwitch v-model="automation.automation.rain_poem_weather_collect" label="采集好友雷雨" />
                  <BaseSwitch v-model="automation.automation.rain_poem_summon_use" label="使用雷雨召唤瓶" />
                  <BaseSwitch v-model="automation.automation.rain_poem_prank_use" label="使用青蛙与乌云使坏瓶" />
                  <BaseSwitch v-model="automation.automation.rain_poem_research_unlock" label="解锁气象研究" />
                </div>
              </section>

              <section v-if="showCharityFlowerActivity" class="border border-rose-100 rounded-lg p-4 space-y-3 dark:border-rose-900/40">
                <div>
                  <div class="text-sm text-gray-700 font-medium dark:text-gray-300">
                    公益小红花
                  </div>
                  <div class="mt-1 text-xs text-gray-500 dark:text-gray-400">
                    分享奖励、爱心捐赠、档位奖励与公益金
                  </div>
                </div>
                <div class="grid gap-3 sm:grid-cols-2">
                  <BaseSwitch v-model="automation.automation.charity_flower_share_claim" label="领取每日分享奖励" />
                  <BaseSwitch v-model="automation.automation.charity_flower_donate" label="送出全部爱心" />
                  <BaseSwitch v-model="automation.automation.charity_flower_reward_claim" label="领取爱心档位奖励" />
                  <BaseSwitch v-model="automation.automation.charity_flower_public_fund_claim" label="领取并送出 1 元公益金" />
                </div>
                <p class="text-xs text-amber-600 dark:text-amber-400">
                  该开关会执行真实的 1 元公益助力，每个角色活动期仅一次；仅在官方状态可领取且账号已同意腾讯公益平台协议时执行。
                </p>
              </section>

              <section v-if="showWishSignActivity" class="border border-amber-100 rounded-lg p-4 space-y-3 dark:border-amber-900/40">
                <div class="flex items-start justify-between gap-3">
                  <div>
                    <div class="text-sm text-gray-700 font-medium dark:text-gray-300">
                      秋祈良愿
                    </div>
                    <div class="mt-1 text-xs text-gray-500 dark:text-gray-400">
                      每日祈愿和领取好运奖励。烟花可在个人背包使用。
                    </div>
                  </div>
                  <span class="rounded-full bg-amber-100 px-2 py-1 text-xs text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">2026-09-24 00:00 — 2026-10-07 23:59</span>
                </div>
                <div class="grid gap-3 sm:grid-cols-2">
                  <BaseSwitch v-model="automation.automation.wish_sign_draw" label="自动祈愿" />
                  <BaseSwitch v-model="automation.automation.wish_sign_claim" label="自动领取祈愿奖励" />
                </div>
                <BaseSelect
                  v-model="automation.automation.wish_sign_choice" label="自动祈愿方向" :options="[
                    { label: '财运', value: 1 }, { label: '感情', value: 2 }, { label: '前程', value: 3 },
                    { label: '生活', value: 4 }, { label: '农耕', value: 5 }, { label: '人际', value: 6 },
                  ]"
                />
              </section>

              <section v-if="showShareRewardActivity" class="border border-orange-100 rounded-lg p-4 space-y-3 dark:border-orange-900/40">
                <div class="flex items-start justify-between gap-3">
                  <div>
                    <div class="text-sm text-gray-700 font-medium dark:text-gray-300">
                      快乐不独享
                    </div>
                    <div class="mt-1 text-xs text-gray-500 dark:text-gray-400">
                      自动分享领取首次分享快乐值，无需好友点击；自动领取每日快乐值和已达成的档位奖励。
                    </div>
                  </div>
                  <span class="rounded-full bg-orange-100 px-2 py-1 text-xs text-orange-700 dark:bg-orange-900/40 dark:text-orange-300">2026-09-24 00:00 — 2026-10-12 23:59</span>
                </div>
                <div class="grid gap-3 sm:grid-cols-2">
                  <BaseSwitch v-model="automation.automation.share_reward_share" label="自动分享" />
                  <BaseSwitch v-model="automation.automation.share_reward_daily" label="自动领取每日快乐值" />
                  <BaseSwitch v-model="automation.automation.share_reward_milestones" label="自动领取档位奖励" />
                </div>
              </section>


              <section v-if="showMilkTeaActivity" class="border border-amber-200 rounded-xl bg-amber-50/40 p-4 dark:border-amber-900/40 dark:bg-amber-950/10">
                <h3 class="mb-4 text-sm text-gray-900 font-semibold dark:text-gray-100">
                  奶茶热销中
                </h3>
                <div class="grid grid-cols-1 gap-3 lg:grid-cols-2">
                  <div v-for="setting in milkTeaSettings" :key="setting.key" class="min-w-0 flex items-center justify-between gap-4 border border-amber-100 rounded-lg bg-white/80 px-3 py-2.5 dark:border-gray-700 dark:bg-gray-900/40">
                    <div class="min-w-0">
                      <div :id="`milk-tea-setting-${setting.key}`" class="text-sm text-gray-800 font-medium leading-5 dark:text-gray-200">
                        {{ setting.label }}
                      </div>
                      <p class="mt-1 text-xs text-gray-500 leading-5 dark:text-gray-400">
                        {{ setting.detail }}
                      </p>
                    </div>
                    <BaseSwitch v-model="automation.automation[setting.key]" class="shrink-0" :aria-labelledby="`milk-tea-setting-${setting.key}`" />
                  </div>
                </div>
                <div v-if="showMilkTeaBusiness" class="grid mt-3 gap-3 sm:grid-cols-2">
                  <label class="text-sm">雇佣时长
                    <select v-model.number="automation.automation.milk_tea_hire_duration" class="mt-1 w-full border rounded p-2 dark:bg-gray-900">
                      <option :value="1">4 小时</option><option :value="2">12 小时</option><option :value="3">24 小时</option>
                    </select>
                  </label>
                  <label class="text-sm">雇佣类型
                    <select v-model.number="automation.automation.milk_tea_hire_talent" class="mt-1 w-full border rounded p-2 dark:bg-gray-900">
                      <option :value="0">任意好友</option><option :value="9001">金牌销售</option><option :value="9002">金牌宣传</option><option :value="9003">金牌服务</option><option :value="9004">实习员工（默默搬砖）</option>
                    </select>
                  </label>
                </div>
                <p v-if="showMilkTeaBusiness" class="mt-2 text-xs text-gray-500">
                  指定类型无空闲好友时，依次选择其他空闲好友、实习员工；均不可用则等待下次检查。时长或奶茶券不足时跳过。
                </p>
              </section>
              <section v-if="showPetDiaryActivity" class="border border-violet-100 rounded-lg p-4 space-y-3 dark:border-violet-900/40">
                <div>
                  <div class="text-sm text-gray-700 font-medium dark:text-gray-300">
                    萌宠成长日记
                  </div>
                  <div class="mt-1 text-xs text-gray-500 dark:text-gray-400">
                    比熊养成、爪印手记、宝藏护送与节令赠礼
                  </div>
                </div>
                <div class="grid gap-3 sm:grid-cols-2">
                  <BaseSwitch v-model="automation.automation.pet_diary_adopt" label="领养并领取比熊" />
                  <BaseSwitch v-model="automation.automation.pet_diary_feed" label="自动投喂（每日 16 次）" />
                  <BaseSwitch v-model="automation.automation.pet_diary_draw" label="自动寻宝（每日 10 次）" />
                  <BaseSwitch v-model="automation.automation.pet_diary_story_claim" label="领取爪印手记奖励" />
                  <BaseSwitch v-model="automation.automation.pet_diary_seed_claim" label="领取活动种子礼包" />
                  <BaseSwitch v-model="automation.automation.pet_diary_solar_claim" label="领取节令赠礼" />
                  <BaseSwitch v-model="automation.automation.pet_diary_treasure_open" label="护送完成后开启宝藏" />
                  <BaseSwitch v-model="automation.automation.pet_diary_compensation_claim" label="领取夺宝补偿" />
                  <BaseSwitch v-model="automation.automation.pet_diary_battle" label="自动好友夺宝" />
                  <BaseSwitch v-model="automation.automation.pet_diary_charm_equip" label="自动选择锦囊（含免费刷新）" />
                </div>
                <p class="text-xs text-gray-500 dark:text-gray-400">
                  投喂与寻宝消耗萌宠元气糕，元气糕来自收获活动作物，元气糕不足时自动跳过。锦囊只使用每日免费刷新额度，不消耗点券或钻石。
                </p>
                <p class="text-xs text-amber-600 dark:text-amber-400">
                  自动夺宝轮转检查好友并跳过好友黑名单，按初级、中级、高级顺序使用宝藏允许的已有挑战书，不自动购买。拾物小铺兑换仍需手动选择商品。
                </p>
              </section>
            </div>
          </div>
          <footer class="flex justify-end gap-2 border-t bg-gray-50/70 px-5 py-4 dark:border-gray-700 dark:bg-gray-900/20 sm:px-6">
            <BaseButton variant="secondary" size="sm" @click="cancel">
              取消
            </BaseButton>
            <BaseButton size="sm" :loading="saving" @click="finish">
              保存并关闭
            </BaseButton>
          </footer>
        </section>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
/* 同游白名单：一个好友一行、邀请 / 接受两列并排勾选。
   昵称长短不一时只截断昵称，右侧 uid 与勾选框位置固定，行高不随名字变化。 */
.travel-whitelist {
  display: flex;
  margin-top: 16px;
  flex-direction: column;
  padding: 12px;
  border: 1px solid var(--ui-border);
  border-radius: 10px;
  background: color-mix(in srgb, var(--ui-surface-soft) 78%, transparent);
}

.travel-whitelist__head {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 8px 10px;
  margin-top: 12px;
}

.travel-whitelist__title {
  display: flex;
  min-width: 0;
  align-items: baseline;
  gap: 8px;
  margin-right: auto;
}

.travel-whitelist__name {
  color: var(--ui-ink);
  font-size: 13px;
  font-weight: 600;
}

.travel-whitelist__hint {
  color: var(--ui-subtle);
  font-size: 11px;
  line-height: 16px;
}

.travel-whitelist__search {
  flex: 0 0 auto;
  width: 168px;
  padding: 5px 9px;
  border: 1px solid var(--ui-border);
  border-radius: 8px;
  background: var(--ui-surface-strong);
  color: var(--ui-ink);
  font-size: 12px;
}
.travel-whitelist__search:focus-visible {
  outline: 2px solid var(--ui-primary);
  outline-offset: 1px;
}

.travel-whitelist__tools {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 8px;
}

.travel-whitelist__count {
  color: var(--ui-muted);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

.travel-whitelist__table {
  margin-top: 10px;
  overflow: hidden;
  border: 1px solid var(--ui-border);
  border-radius: 8px;
  /* 用比卡片高一级的表面色：深色主题下才和卡片分得开。 */
  background: var(--ui-surface-strong);
}

.travel-whitelist__body {
  max-height: 220px;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.travel-whitelist__row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 72px 72px;
  align-items: center;
  gap: 6px;
  min-height: 34px;
  padding: 0 10px;
}

.travel-whitelist__row--head {
  min-height: 30px;
  border-bottom: 1px solid var(--ui-border);
  background: color-mix(in srgb, var(--ui-surface-soft) 70%, transparent);
  color: var(--ui-muted);
  font-size: 11px;
  font-weight: 600;
}

.travel-whitelist__col-who {
  display: flex;
  align-items: baseline;
  gap: 6px;
}

.travel-whitelist__col-who em {
  color: var(--ui-subtle);
  font-size: 11px;
  font-style: normal;
  font-variant-numeric: tabular-nums;
  font-weight: 400;
}

.travel-whitelist__col-act {
  display: flex;
  align-items: center;
  justify-content: center;
}

/* 列头跟着开关状态变色，省掉「生效中 / 未开启」这类占字的说明。 */
.travel-whitelist__row--head .travel-whitelist__col-act.is-on {
  color: var(--ui-primary);
}

.travel-whitelist__row:not(.travel-whitelist__row--head):hover {
  background: color-mix(in srgb, var(--ui-primary-soft) 45%, transparent);
}

.travel-whitelist__row.is-picked {
  background: color-mix(in srgb, var(--ui-primary-soft) 28%, transparent);
}

.travel-whitelist__who {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 8px;
}

.travel-whitelist__avatar {
  flex: 0 0 auto;
  width: 22px;
  height: 22px;
  border-radius: 7px;
  background: var(--ui-surface-soft);
  object-fit: cover;
}

.travel-whitelist__avatar.is-empty {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--ui-muted);
  font-size: 11px;
  font-weight: 600;
}

.travel-whitelist__nick {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  color: var(--ui-ink);
  font-size: 13px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.travel-whitelist__uid {
  flex: 0 0 auto;
  color: var(--ui-subtle);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

.travel-whitelist__empty {
  padding: 12px 10px;
  color: var(--ui-subtle);
  font-size: 12px;
}

.travel-whitelist__bulk {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 8px;
}

.travel-whitelist__bulk-label {
  color: var(--ui-muted);
  font-size: 11px;
}

.travel-whitelist__link {
  padding: 0;
  font-size: 11px;
  border: none;
  background: none;
  color: var(--ui-primary);
  cursor: pointer;
  font-size: 11px;
}

.travel-whitelist__link:hover {
  text-decoration: underline;
}

.travel-whitelist__link:focus-visible {
  outline: 2px solid var(--ui-primary);
  outline-offset: 2px;
}

.travel-whitelist__bulk .travel-whitelist__hint {
  margin-left: 4px;
}

.travel-whitelist__note {
  margin-top: 8px;
  color: var(--ui-muted);
  font-size: 11px;
  line-height: 18px;
}

.travel-whitelist__stale {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  margin-top: 8px;
  padding: 7px 10px;
  border: 1px solid color-mix(in srgb, #b4762b 40%, var(--ui-border));
  border-radius: 8px;
  background: color-mix(in srgb, #b4762b 8%, transparent);
  color: var(--ui-muted);
  font-size: 11px;
  line-height: 17px;
}

.travel-whitelist__stale-text {
  flex: 1 1 220px;
  min-width: 0;
}

@media (max-width: 720px) {
  .travel-whitelist__head {
    flex-wrap: wrap;
  }

  .travel-whitelist__title {
    flex: 1 1 100%;
    margin-right: 0;
  }

  .travel-whitelist__search {
    flex: 1 1 auto;
    width: auto;
  }

  .travel-whitelist__row {
    grid-template-columns: minmax(0, 1fr) 56px 56px;
  }
}
</style>
