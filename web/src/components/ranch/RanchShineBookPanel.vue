<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { computed } from 'vue'
import BaseButton from '@/components/ui/BaseButton.vue'
import { useRanchActions, useRanchLoader } from '@/components/ranch/ranch-shared'
import { useRanchStore } from '@/stores/ranch'

const { state } = storeToRefs(useRanchStore())
const { disabled, request } = useRanchActions()
const { refresh } = useRanchLoader('illustrated')

const shine = computed(() => state.value?.book?.shiny || null)
const animals = computed(() => shine.value?.animals || [])
const buffs = computed(() => shine.value?.buffs || [])

function claim() {
  void request('claimIllustrated', { kind: 'shiny' })
}
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 class="text-base text-gray-900 font-semibold dark:text-gray-100">闪耀图鉴</h3>
        <p class="mt-0.5 text-xs text-gray-500 dark:text-gray-400">收集五色系闪耀成色，提升图鉴等级与牧场光环加成</p>
      </div>
      <div class="flex gap-2">
        <BaseButton variant="secondary" size="sm" @click="refresh">刷新</BaseButton>
        <BaseButton v-if="shine?.canClaim" variant="primary" size="sm" :disabled="disabled" @click="claim">领取图鉴等级奖励</BaseButton>
      </div>
    </div>

    <div v-if="!shine" class="rounded-lg border border-dashed border-gray-200 px-6 py-10 text-center text-sm text-gray-500 dark:border-gray-700">
      闪耀图鉴数据暂不可用，请刷新后重试。
    </div>

    <template v-else>
      <div class="grid gap-3 sm:grid-cols-3">
        <div class="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
          <div class="text-xs text-gray-500 dark:text-gray-400">图鉴等级</div>
          <div class="mt-1 text-2xl font-bold text-gray-900 dark:text-gray-100">{{ shine.currentLevel ?? 0 }}</div>
        </div>
        <div class="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
          <div class="text-xs text-gray-500 dark:text-gray-400">进度</div>
          <div class="mt-1 text-2xl font-bold text-gray-900 dark:text-gray-100">{{ shine.totalProgress ?? 0 }} / {{ shine.nextProgress ?? 0 }}</div>
        </div>
        <div class="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
          <div class="text-xs text-gray-500 dark:text-gray-400">已记录动物</div>
          <div class="mt-1 text-2xl font-bold text-gray-900 dark:text-gray-100">{{ animals.length }}</div>
        </div>
      </div>

      <section v-if="buffs.length" class="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
        <div class="text-sm font-semibold text-gray-900 dark:text-gray-100">图鉴加成</div>
        <div class="mt-2 flex flex-wrap gap-2 text-xs text-gray-600 dark:text-gray-300">
          <span v-for="buff in buffs" :key="buff.attrId" class="rounded bg-gray-50 px-2 py-1 dark:bg-gray-900/40">{{ buff.name }} +{{ buff.percent }}%</span>
        </div>
      </section>

      <div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <article v-for="animal in animals" :key="animal.id" class="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
          <div class="flex items-center gap-3">
            <img v-if="animal.image" :src="animal.image" :alt="animal.name" class="h-12 w-12 shrink-0 object-contain">
            <div class="min-w-0">
              <h4 class="truncate text-sm font-semibold text-gray-900 dark:text-gray-100">{{ animal.name }}</h4>
              <div class="text-xs text-gray-500 dark:text-gray-400">{{ animal.layer }}品 · 已收集 {{ animal.collectedColors }}/5 色系</div>
            </div>
          </div>
          <div class="mt-3 grid grid-cols-5 gap-1 text-center">
            <div v-for="color in animal.colors" :key="color.colorId" class="rounded px-1 py-1 text-[11px]" :class="color.collected ? 'bg-purple-50 text-purple-700 dark:bg-purple-900/30 dark:text-purple-200' : 'bg-gray-50 text-gray-400 dark:bg-gray-900/40'">
              <div>{{ color.colorName }}</div>
              <div>{{ color.tierName || '—' }}</div>
            </div>
          </div>
        </article>
      </div>
    </template>
  </div>
</template>
