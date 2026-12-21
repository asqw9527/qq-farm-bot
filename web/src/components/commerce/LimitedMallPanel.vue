<script setup lang="ts">
import type { MallCatalogDto, MallGoodsDto } from '@/stores/commerce'
import { storeToRefs } from 'pinia'
import { computed, onUnmounted, ref, watch } from 'vue'
import BaseButton from '@/components/ui/BaseButton.vue'
import { useAccountStore } from '@/stores/account'
import { useCommerceStore } from '@/stores/commerce'
import { useToastStore } from '@/stores/toast'

type FilterKey = 'all' | 'free' | 'discount'

const { currentAccountId } = storeToRefs(useAccountStore())
const commerce = useCommerceStore()
const { mall, mallLoading, purchasingGoodsId, error } = storeToRefs(commerce)
const toast = useToastStore()

const filter = ref<FilterKey>('all')
const query = ref('')
const clock = ref(Date.now())
let timer: number | undefined

const catalog = computed<MallCatalogDto | null>(() => mall.value?.slotType === 5 ? mall.value : null)
const filters: Array<{ key: FilterKey, label: string }> = [
  { key: 'all', label: '全部' },
  { key: 'free', label: '免费' },
  { key: 'discount', label: '折扣' },
]
const LIMIT_LABELS: Record<number, string> = { 1: '每日限购', 2: '每周限购', 3: '每月限购', 4: '永久限购' }

function formatDuration(seconds: number) {
  const safe = Math.max(0, Math.floor(seconds))
  const days = Math.floor(safe / 86400)
  const hours = Math.floor((safe % 86400) / 3600)
  const minutes = Math.floor((safe % 3600) / 60)
  if (days > 0)
    return `${days}天${hours}小时`
  if (hours > 0)
    return `${hours}小时${minutes}分`
  return `${Math.max(1, minutes)}分钟`
}

const refreshText = computed(() => {
  if (!catalog.value)
    return ''
  const refreshAt = catalog.value.serverTime + catalog.value.refreshCountdown * 1000
  return `${formatDuration((refreshAt - clock.value) / 1000)}后刷新`
})

function discountRemaining(item: MallGoodsDto) {
  if (!item.discountEndTime)
    return ''
  const end = item.discountEndTime > 1e12 ? item.discountEndTime : item.discountEndTime * 1000
  const seconds = Math.floor((end - clock.value) / 1000)
  return seconds > 0 ? `折扣剩 ${formatDuration(seconds)}` : ''
}

function limitLabel(item: MallGoodsDto) {
  return item.limit ? (LIMIT_LABELS[Number(item.limit.type)] || '限购') : '限购'
}

function actionFor(item: MallGoodsDto) {
  const blocked = (label: string, reason = item.unavailableReason || label) => ({ enabled: false, label, reason })
  if (item.purchaseStatus === 'owned')
    return blocked('已拥有')
  if (item.purchaseStatus === 'sold_out' || item.limit?.remaining === 0)
    return blocked(item.isFree ? '已领取' : '售罄')
  if (item.purchaseStatus === 'ad_required')
    return blocked('广告领取')
  if (item.purchaseStatus === 'share_required')
    return blocked('需先分享')
  if (item.purchaseStatus === 'svip_required')
    return blocked('SVIP 限定', '需要 SVIP 会员身份')
  if (item.purchaseStatus === 'unavailable' || !item.purchasable || !item.available)
    return blocked('暂不可购买')
  if (!item.isFree) {
    if (item.price.id <= 0 || item.price.count <= 0)
      return blocked('价格未确认', '商品价格未确认，请刷新商城')
    if (item.price.balance === null)
      return blocked('余额未确认', '余额暂不可用，请刷新商城')
    if (item.price.balance < item.price.count)
      return blocked('余额不足', `${item.price.name || '货币'}余额不足`)
  }
  return { enabled: true, label: item.isFree ? '领取' : '购买', reason: '' }
}

const goods = computed(() => {
  const keyword = query.value.trim().toLowerCase()
  return (catalog.value?.goods || []).filter((item) => {
    const names = [item.name, ...item.rewards.map(reward => reward.name)].join(' ').toLowerCase()
    if (keyword && !names.includes(keyword) && !String(item.id).includes(keyword))
      return false
    if (filter.value === 'free')
      return item.isFree
    if (filter.value === 'discount')
      return item.isDiscounted || !!item.discountText
    return true
  })
})

function refresh() {
  const id = String(currentAccountId.value || '')
  if (id)
    void commerce.fetchMall(id, 5, false)
}

async function purchase(item: MallGoodsDto) {
  const id = String(currentAccountId.value || '')
  if (!id || purchasingGoodsId.value !== null || !actionFor(item).enabled)
    return
  const ok = await commerce.purchaseMall(id, item, 1)
  if (ok && !commerce.error) {
    const rewards = (item.rewards || []).map(reward => `${reward.name} x${reward.count}`).join('、')
    toast.success(`${item.isFree ? '领取成功' : '购买成功'}${rewards ? `：${rewards}` : ''}`)
  }
}

watch(currentAccountId, (id) => {
  if (id)
    void commerce.fetchMall(String(id), 5, false)
}, { immediate: true })

if (typeof window !== 'undefined') {
  timer = window.setInterval(() => { clock.value = Date.now() }, 1000)
}
onUnmounted(() => {
  if (timer !== undefined)
    window.clearInterval(timer)
})
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 class="text-base text-gray-900 font-semibold dark:text-gray-100">限时商城</h3>
        <p class="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
          限时商品按服务端限购与到期时间出售，购买前会重新核对价格与内容<span v-if="refreshText"> · {{ refreshText }}</span>
        </p>
      </div>
      <BaseButton variant="secondary" size="sm" @click="refresh">刷新</BaseButton>
    </div>

    <div class="flex flex-wrap items-center gap-2">
      <div class="flex flex-1 flex-wrap gap-1.5" role="group" aria-label="限时商品筛选">
        <button
          v-for="entry in filters"
          :key="entry.key"
          type="button"
          class="rounded-md border px-2.5 py-1 text-xs font-medium transition"
          :class="filter === entry.key
            ? 'border-[var(--ui-primary)] bg-[var(--ui-primary-soft)] text-[var(--ui-primary)]'
            : 'border-[var(--ui-border)] bg-[var(--ui-surface)] text-[var(--ui-muted)]'"
          :aria-pressed="filter === entry.key"
          @click="filter = entry.key"
        >
          {{ entry.label }}
        </button>
      </div>
      <label class="flex h-8 w-full items-center gap-1.5 rounded-md border border-[var(--ui-border)] bg-[var(--ui-surface)] px-2.5 text-[var(--ui-muted)] sm:w-56">
        <span class="i-carbon-search shrink-0" aria-hidden="true" />
        <input v-model="query" type="search" placeholder="搜索商品或内容" aria-label="搜索限时商品" class="min-w-0 flex-1 border-0 bg-transparent text-xs text-[var(--ui-ink)] outline-none">
      </label>
    </div>

    <div v-if="!currentAccountId" class="rounded-lg bg-[var(--ui-surface-soft)] p-8 text-center text-sm text-[var(--ui-muted)]">
      请先选择账号，再查看限时商店。
    </div>
    <div v-else-if="mallLoading && !catalog" class="rounded-lg bg-[var(--ui-surface-soft)] p-8 text-center text-sm text-[var(--ui-muted)]">
      正在读取限时商店...
    </div>
    <div v-else-if="error && !catalog" class="rounded-lg px-4 py-3 text-sm text-[var(--ui-danger)]">
      {{ error }}
    </div>
    <template v-else>
      <div v-if="error" class="rounded-lg px-4 py-3 text-sm text-[var(--ui-danger)]">{{ error }}</div>
      <div v-if="!goods.length" class="rounded-lg bg-[var(--ui-surface-soft)] p-8 text-center text-sm text-[var(--ui-muted)]">
        {{ catalog ? '没有匹配的限时商品，换个筛选或关键词试试。' : '暂无上架的限时商品，请稍后刷新看看。' }}
      </div>
      <div v-else class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <article
          v-for="item in goods"
          :key="item.id"
          class="flex min-h-[240px] flex-col overflow-hidden rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] shadow-sm"
          :class="actionFor(item).enabled ? '' : 'opacity-70'"
        >
          <div class="relative grid h-24 shrink-0 place-items-center bg-[var(--ui-surface-soft)]">
            <span class="absolute left-0 top-0 rounded-br-lg bg-[var(--ui-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ui-muted)]">#{{ item.id }}</span>
            <span v-if="item.isFree || item.discountText" class="absolute right-0 top-0 rounded-bl-lg bg-[var(--ui-danger-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ui-danger)]">
              {{ item.isFree ? '免费' : item.discountText }}
            </span>
            <img v-if="item.rewards[0]?.image" :src="item.rewards[0].image" :alt="item.rewards[0].name || item.name" class="max-h-16 max-w-16 object-contain">
            <div v-else class="grid h-16 w-16 place-items-center rounded-xl text-lg font-bold text-[var(--ui-primary)]">
              {{ String(item.rewards[0]?.name || item.name || '?').slice(0, 1) }}
            </div>
          </div>

          <div class="flex flex-1 flex-col p-3">
            <div class="flex items-start justify-between gap-2">
              <h4 class="line-clamp-2 text-sm font-semibold text-[var(--ui-ink)]" :title="`${item.name} #${item.id}`">{{ item.name }}</h4>
              <span v-if="item.limit" class="shrink-0 rounded bg-[var(--ui-surface-soft)] px-1.5 py-0.5 text-[11px] text-[var(--ui-muted)]">限购</span>
            </div>
            <ul class="mt-1.5 max-h-20 space-y-0.5 overflow-y-auto text-xs text-[var(--ui-muted)]">
              <li v-for="reward in item.rewards" :key="`${reward.id}:${reward.count}`" class="flex items-center gap-1.5">
                <img v-if="reward.image" :src="reward.image" :alt="reward.name" class="h-4 w-4 shrink-0 object-contain">
                <span class="min-w-0 flex-1 truncate">{{ reward.name }}</span>
                <span class="shrink-0 tabular-nums">×{{ reward.count }}</span>
              </li>
            </ul>
            <div class="mt-1.5 flex flex-wrap gap-x-2 text-[11px] text-[var(--ui-muted)]">
              <span v-if="item.limit">{{ limitLabel(item) }} {{ item.limit.bought }}/{{ item.limit.max }}</span>
              <span v-if="discountRemaining(item)">{{ discountRemaining(item) }}</span>
            </div>

            <div class="mt-auto pt-2">
              <div class="flex items-center justify-between gap-2">
                <div class="min-w-0">
                  <div v-if="item.isFree" class="text-sm font-bold text-[var(--ui-teal)]">免费</div>
                  <div v-else class="flex flex-wrap items-center gap-1 text-sm font-bold text-[var(--ui-warning)]">
                    <img v-if="item.price.image" :src="item.price.image" :alt="item.price.name" class="h-4 w-4 shrink-0 object-contain">
                    <span>{{ item.price.count }}</span>
                    <span class="text-[11px] font-normal text-[var(--ui-muted)]">{{ item.price.name }}</span>
                    <del v-if="item.originalPrice" class="text-[11px] font-normal text-[var(--ui-muted)]">{{ item.originalPrice }}</del>
                  </div>
                  <div v-if="item.price.balance !== null && !item.isFree" class="mt-0.5 truncate text-[11px] text-[var(--ui-muted)]">
                    余额 {{ item.price.balance }}
                  </div>
                </div>
                <BaseButton
                  variant="primary"
                  size="sm"
                  class="shrink-0"
                  :loading="purchasingGoodsId === item.id"
                  :disabled="!actionFor(item).enabled || purchasingGoodsId !== null"
                  :title="actionFor(item).reason"
                  @click="purchase(item)"
                >
                  {{ actionFor(item).label }}
                </BaseButton>
              </div>
              <p class="mt-1 h-4 truncate text-[11px] leading-4" :class="!actionFor(item).enabled && actionFor(item).reason ? 'text-[var(--ui-warning)]' : 'text-transparent'">
                {{ !actionFor(item).enabled && actionFor(item).reason ? actionFor(item).reason : '\u00A0' }}
              </p>
            </div>
          </div>
        </article>
      </div>
    </template>
  </div>
</template>
