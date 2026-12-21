<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { computed } from 'vue'
import BaseButton from '@/components/ui/BaseButton.vue'
import { useRanchActions, useRanchLoader } from '@/components/ranch/ranch-shared'
import { useRanchStore } from '@/stores/ranch'

const { state } = storeToRefs(useRanchStore())
const { request } = useRanchActions()
const { refresh } = useRanchLoader('decor')

const decor = computed(() => state.value?.decor || null)
const placed = computed(() => decor.value?.placed || [])
const available = computed(() => decor.value?.available || [])
const buffs = computed(() => decor.value?.buffs || [])
const nextDrop = computed(() => {
  const time = Number(decor.value?.nextDropAtMs) || 0
  return time ? new Date(time).toLocaleString('zh-CN', { hour12: false }) : '—'
})

function place(entry: any) {
  void request('placeDecor', { uid: entry.uid })
}

function claim(entry: any) {
  void request('claimDecorReward', { slot: entry.slot })
}

function recall(entry: any) {
  void request('recallDecor', { slot: entry.slot })
}
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 class="text-base text-gray-900 font-semibold dark:text-gray-100">闪耀动物装扮</h3>
        <p class="mt-0.5 text-xs text-gray-500 dark:text-gray-400">放置闪耀成体获得色系光环加成，已掉落礼包可在此领取</p>
      </div>
      <BaseButton variant="secondary" size="sm" @click="refresh">刷新</BaseButton>
    </div>

    <div v-if="!decor" class="rounded-lg border border-dashed border-gray-200 px-6 py-10 text-center text-sm text-gray-500 dark:border-gray-700">
      装扮面板暂不可用，请刷新或确认牧场已解锁。
    </div>

    <template v-else>
      <div class="grid gap-3 sm:grid-cols-3">
        <div class="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
          <div class="text-xs text-gray-500 dark:text-gray-400">已放置 / 上限</div>
          <div class="mt-1 text-2xl font-bold text-gray-900 dark:text-gray-100">{{ decor.placedCount ?? 0 }} / {{ decor.limit ?? 3 }}</div>
        </div>
        <div class="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
          <div class="text-xs text-gray-500 dark:text-gray-400">待领取礼包</div>
          <div class="mt-1 text-2xl font-bold text-gray-900 dark:text-gray-100">{{ decor.pendingGifts ?? 0 }}</div>
        </div>
        <div class="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
          <div class="text-xs text-gray-500 dark:text-gray-400">下次掉落</div>
          <div class="mt-1 text-sm font-semibold text-gray-900 dark:text-gray-100">{{ nextDrop }}</div>
        </div>
      </div>

      <section v-if="buffs.length" class="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
        <div class="text-sm font-semibold text-gray-900 dark:text-gray-100">色系光环</div>
        <div class="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
          <div v-for="buff in buffs" :key="buff.colorId" class="rounded bg-gray-50 p-2 text-xs dark:bg-gray-900/40">
            <div class="font-medium text-gray-800 dark:text-gray-200">{{ buff.colorName }} · {{ buff.buffName }}</div>
            <div class="mt-1 text-gray-500 dark:text-gray-400">{{ buff.count }} 只 · +{{ buff.percent }}%（基础 {{ buff.basePercent }}%）</div>
          </div>
        </div>
      </section>

      <section class="space-y-2">
        <div class="text-sm font-semibold text-gray-900 dark:text-gray-100">已放置（{{ placed.length }}）</div>
        <div v-if="!placed.length" class="rounded-lg border border-dashed border-gray-200 px-4 py-6 text-center text-sm text-gray-500 dark:border-gray-700">尚无放置中的闪耀动物。</div>
        <div v-else class="grid gap-2 sm:grid-cols-2">
          <article v-for="entry in placed" :key="entry.slot" class="flex items-center gap-3 rounded-lg border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-800">
            <img v-if="entry.image" :src="entry.image" :alt="entry.name" class="h-12 w-12 shrink-0 object-contain">
            <div class="min-w-0 flex-1">
              <div class="truncate text-sm font-semibold text-gray-900 dark:text-gray-100">{{ entry.name }}</div>
              <div class="text-xs text-gray-500 dark:text-gray-400">{{ entry.colorName }}·{{ entry.tierName }} · 成色 {{ entry.score }} · 礼包 {{ entry.pendingGifts }}</div>
            </div>
            <div class="flex flex-col gap-1">
              <BaseButton variant="primary" size="sm" :disabled="entry.pendingGifts <= 0" @click="claim(entry)">领礼包</BaseButton>
              <BaseButton variant="secondary" size="sm" @click="recall(entry)">收回</BaseButton>
            </div>
          </article>
        </div>
      </section>

      <section class="space-y-2">
        <div class="text-sm font-semibold text-gray-900 dark:text-gray-100">装扮仓库（{{ available.length }}）</div>
        <div v-if="!available.length" class="rounded-lg border border-dashed border-gray-200 px-4 py-6 text-center text-sm text-gray-500 dark:border-gray-700">仓库里没有可放置的闪耀成体。</div>
        <div v-else class="grid gap-2 sm:grid-cols-2">
          <article v-for="entry in available" :key="entry.uid" class="flex items-center gap-3 rounded-lg border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-800">
            <img v-if="entry.image" :src="entry.image" :alt="entry.name" class="h-12 w-12 shrink-0 object-contain">
            <div class="min-w-0 flex-1">
              <div class="truncate text-sm font-semibold text-gray-900 dark:text-gray-100">{{ entry.name }}</div>
              <div class="text-xs text-gray-500 dark:text-gray-400">{{ entry.colorName }}·{{ entry.tierName }} · 成色 {{ entry.score }}</div>
            </div>
            <BaseButton variant="primary" size="sm" :disabled="(decor.placedCount ?? 0) >= (decor.limit ?? 3)" @click="place(entry)">放置</BaseButton>
          </article>
        </div>
      </section>
    </template>
  </div>
</template>
