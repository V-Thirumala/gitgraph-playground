<script setup lang="ts">
import { CheckCircle2, Trophy } from 'lucide-vue-next'
import type { LevelDefinition } from '../engine/levels'

defineProps<{
  levels: LevelDefinition[]
  currentLevelId: string
  goalReached: boolean
}>()

const emit = defineEmits<{
  (e: 'select', levelId: string): void
}>()
</script>

<template>
  <div class="flex items-center gap-2">
    <label for="level-select" class="sr-only">Select Level</label>
    <select
      id="level-select"
      :value="currentLevelId"
      class="px-2.5 py-1.5 text-xs font-medium rounded-md cursor-pointer bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
      @change="emit('select', ($event.target as HTMLSelectElement).value)"
    >
      <option v-for="lvl in levels" :key="lvl.id" :value="lvl.id">
        [{{ lvl.difficulty }}] {{ lvl.title }}
      </option>
    </select>

    <span
      v-if="goalReached"
      class="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-500/40"
    >
      <Trophy class="w-3.5 h-3.5" />
      Level Complete!
    </span>
    <span
      v-else-if="currentLevelId !== 'free-play'"
      class="hidden sm:inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400"
    >
      <CheckCircle2 class="w-3.5 h-3.5" />
      In Progress
    </span>
  </div>
</template>
