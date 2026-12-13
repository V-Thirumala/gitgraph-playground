<script setup lang="ts">
import { onUnmounted, watch } from 'vue'
import { Info, AlertTriangle, X } from 'lucide-vue-next'

const props = defineProps<{
  explanation: string
  ok: boolean
  isDetached: boolean
}>()

const emit = defineEmits<{
  (e: 'dismiss'): void
}>()

let timer: ReturnType<typeof setTimeout> | null = null

watch(
  () => [props.ok, props.explanation],
  () => {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
    if (!props.ok) {
      timer = setTimeout(() => {
        emit('dismiss')
      }, 5000)
    }
  },
  { immediate: true },
)

onUnmounted(() => {
  if (timer) clearTimeout(timer)
})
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
    <button
      v-if="!ok"
      type="button"
      aria-label="Dismiss error"
      class="p-1 rounded cursor-pointer hover:bg-red-200/60 dark:hover:bg-red-900/50 text-red-600 dark:text-red-300 transition-colors"
      @click="emit('dismiss')"
    >
      <X class="w-3.5 h-3.5" />
    </button>
  </div>
</template>
