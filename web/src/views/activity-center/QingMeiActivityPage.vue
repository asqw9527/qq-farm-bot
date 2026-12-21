<script setup lang="ts">
import QingmeiActivityPanel from '@/components/activity/QingmeiActivityPanel.vue'

const emit = defineEmits<{ back: [] }>()
</script>

<template>
  <QingmeiActivityPanel @back="emit('back')" />
</template>
