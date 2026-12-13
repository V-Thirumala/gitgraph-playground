<script setup lang="ts">
import { Info, AlertTriangle } from 'lucide-vue-next'

defineProps<{
  explanation: string
  ok: boolean
  isDetached: boolean
}>()
</script>

<template>
  <div
    class="flex items-center gap-3 px-4 py-2.5 text-sm border-b transition-colors duration-200"
    :class="
      ok
        ? 'bg-white/80 dark:bg-[#0E1223]/90 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200'
        : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300'
    "
  >
    <AlertTriangle v-if="!ok || isDetached" class="w-4 h-4 shrink-0 text-amber-500" />
    <Info v-else class="w-4 h-4 shrink-0 text-emerald-500" />
    <p class="flex-1 leading-snug">{{ explanation }}</p>
    <span
      v-if="isDetached"
      class="px-2 py-0.5 text-xs font-mono font-medium rounded bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300 border border-amber-300 dark:border-amber-500/40"
    >
      DETACHED HEAD
    </span>
  </div>
</template>
