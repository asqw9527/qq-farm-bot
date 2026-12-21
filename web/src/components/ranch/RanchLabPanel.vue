<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { computed } from 'vue'
import BaseButton from '@/components/ui/BaseButton.vue'
import { useRanchActions, useRanchLoader } from '@/components/ranch/ranch-shared'
import { useRanchStore } from '@/stores/ranch'

const { state } = storeToRefs(useRanchStore())
const { request } = useRanchActions()
const { refresh } = useRanchLoader('lab')

const labFacility = computed(() => (state.value?.facilities || []).find((f: any) => Number(f.moduleType) === 10) || null)
const lab = computed(() => state.value?.lab || null)
const animals = computed(() => lab.value?.animals || [])
const resetText = computed(() => {
  const time = Number(lab.value?.resetTimeMs) || 0
  return time ? new Date(time).toLocaleString('zh-CN', { hour12: false }) : '—'
})

function unlock() {
  if (labFacility.value)
    void request('activateFacility', { facilityId: labFacility.value.id })
}

function research(animal: any) {
  void request('research', { animalId: animal.id })
}
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 class="text-base text-gray-900 font-semibold dark:text-gray-100">动物培育所</h3>
        <p class="mt-0.5 text-xs text-gray-500 dark:text-gray-400">消耗松果或点券研究闪耀幼崽，收获时必定触发闪耀变异</p>
      </div>
      <BaseButton variant="secondary" size="sm" @click="refresh">刷新</BaseButton>
    </div>

    <div v-if="!labFacility && !lab" class="rounded-lg border border-dashed border-gray-200 px-6 py-10 text-center text-sm text-gray-500 dark:border-gray-700">
      尚未找到动物培育所，请在牧场中解锁后再查看。
    </div>

    <section v-else-if="labFacility && !labFacility.active" class="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
      <div>
        <div class="text-base text-gray-900 font-semibold dark:text-gray-100">{{ labFacility.name }}</div>
        <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">{{ labFacility.description || '解锁后可查看本周培育次数与可培育动物' }}</p>
        <p v-if="!labFacility.canActivate" class="mt-2 text-xs text-amber-600 dark:text-amber-400">当前状态暂不可解锁，请先在游戏内确认。</p>
      </div>
      <BaseButton variant="primary" :disabled="!labFacility.canActivate" @click="unlock">解锁{{ labFacility.name }}</BaseButton>
    </section>

    <template v-else>
      <div class="grid gap-3 sm:grid-cols-3">
        <div class="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
          <div class="text-xs text-gray-500 dark:text-gray-400">剩余培育次数</div>
          <div class="mt-1 text-2xl font-bold text-gray-900 dark:text-gray-100">{{ lab?.remaining ?? 0 }}</div>
        </div>
        <div class="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
          <div class="text-xs text-gray-500 dark:text-gray-400">松果 / 点券次数</div>
          <div class="mt-1 text-lg font-semibold text-gray-900 dark:text-gray-100">{{ lab?.freeRemaining ?? 0 }}/{{ lab?.freeTotal ?? 0 }} · {{ lab?.paidRemaining ?? 0 }}/{{ lab?.paidTotal ?? 0 }}</div>
          <div v-if="(lab?.paidRemaining ?? 0) > 0" class="mt-1 text-xs text-gray-500 dark:text-gray-400">点券单价 {{ lab?.paidPrice ?? 30 }}</div>
        </div>
        <div class="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
          <div class="text-xs text-gray-500 dark:text-gray-400">次数重置时间</div>
          <div class="mt-1 text-lg font-semibold text-gray-900 dark:text-gray-100">{{ resetText }}</div>
        </div>
      </div>

      <div class="text-xs text-gray-500 dark:text-gray-400">{{ animals.length }} 种可培育闪耀幼崽</div>
      <div v-if="!animals.length" class="rounded-lg border border-dashed border-gray-200 px-6 py-8 text-center text-sm text-gray-500 dark:border-gray-700">暂无可培育动物信息。</div>
      <div v-else class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <article v-for="animal in animals" :key="animal.id" class="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
          <div class="flex items-center gap-3">
            <img v-if="animal.image" :src="animal.image" :alt="animal.shineName" class="h-14 w-14 shrink-0 object-contain">
            <div class="min-w-0">
              <h4 class="truncate text-base font-semibold text-gray-900 dark:text-gray-100">{{ animal.name }}</h4>
              <div class="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{{ animal.shineName }}</div>
            </div>
          </div>
          <p class="mt-3 text-xs leading-5 text-gray-500 dark:text-gray-400">{{ animal.description }}</p>
          <div class="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-3 dark:border-gray-700">
            <div class="flex flex-wrap gap-2 text-xs text-gray-500 dark:text-gray-400">
              <span v-for="cost in animal.costItems || []" :key="cost.id">{{ cost.name }} ×{{ cost.count }}</span>
            </div>
            <BaseButton variant="primary" size="sm" :disabled="(lab?.remaining ?? 0) <= 0 || !(animal.costItems || []).length" @click="research(animal)">培育</BaseButton>
          </div>
        </article>
      </div>
    </template>
  </div>
</template>
