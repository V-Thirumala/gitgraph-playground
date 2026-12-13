<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { FolderOpen, Package, CheckCircle2, Play, FilePlus, GitBranch, GitMerge } from 'lucide-vue-next'
import type { LevelStep } from '../engine/levels'

const props = defineProps<{
  steps?: LevelStep[]
  levelId?: string
  initialized: boolean
  hasDirtyFiles: boolean
  hasStagedFiles: boolean
  hasCommits: boolean
  goalReached: boolean
}>()

const emit = defineEmits<{
  (e: 'run', command: string): void
}>()

const stepIndex = ref(0)

watch(
  () => [props.levelId, props.steps?.length],
  () => {
    stepIndex.value = 0
  },
)

const currentStep = computed(() => {
  if (!props.steps || props.steps.length === 0) return null
  return props.steps[Math.min(stepIndex.value, props.steps.length - 1)] ?? null
})

function runNextStep() {
  if (!currentStep.value) return
  const cmd = currentStep.value.command
  if (props.steps && stepIndex.value < props.steps.length - 1) {
    stepIndex.value += 1
  }
  emit('run', cmd)
}
</script>

<template>
  <div class="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-[#0B1020] space-y-2 text-xs">
    <!-- 3-Zone Visual Pipeline -->
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex items-center gap-1.5 text-[11px] font-medium">
        <span
          class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border transition-colors"
          :class="
            hasDirtyFiles
              ? 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/40'
              : 'bg-white text-slate-500 border-slate-200 dark:bg-slate-900 dark:text-slate-400 dark:border-slate-700'
          "
        >
          <FolderOpen class="w-3 h-3" />
          Your Desk (Files)
        </span>
        <span class="text-slate-400">→</span>
        <span
          class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border transition-colors"
          :class="
            hasStagedFiles
              ? 'bg-sky-100 text-sky-800 border-sky-300 dark:bg-sky-500/20 dark:text-sky-300 dark:border-sky-500/40'
              : 'bg-white text-slate-500 border-slate-200 dark:bg-slate-900 dark:text-slate-400 dark:border-slate-700'
          "
        >
          <Package class="w-3 h-3" />
          Save Box (Staged)
        </span>
        <span class="text-slate-400">→</span>
        <span
          class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border transition-colors"
          :class="
            hasCommits
              ? 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/40'
              : 'bg-white text-slate-500 border-slate-200 dark:bg-slate-900 dark:text-slate-400 dark:border-slate-700'
          "
        >
          <CheckCircle2 class="w-3 h-3" />
          Saved Checkpoints
        </span>
      </div>

      <!-- Plain-English Visual Quick Actions -->
      <div class="flex flex-wrap items-center gap-1">
        <button
          type="button"
          class="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] rounded cursor-pointer bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 text-slate-700 dark:text-slate-200"
          @click="emit('run', 'touch note.md')"
        >
          <FilePlus class="w-3 h-3 text-amber-500" />
          New File
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] rounded cursor-pointer bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 text-slate-700 dark:text-slate-200"
          @click="emit('run', 'git add .')"
        >
          <Package class="w-3 h-3 text-sky-500" />
          Pack Changes
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] rounded cursor-pointer bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 text-slate-700 dark:text-slate-200"
          @click="emit('run', 'git commit -m &quot;checkpoint&quot;')"
        >
          <CheckCircle2 class="w-3 h-3 text-emerald-500" />
          Save Checkpoint
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] rounded cursor-pointer bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 text-slate-700 dark:text-slate-200"
          @click="emit('run', 'git switch -c feat')"
        >
          <GitBranch class="w-3 h-3 text-indigo-500" />
          New Experiment
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] rounded cursor-pointer bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 text-slate-700 dark:text-slate-200"
          @click="emit('run', 'git merge feat')"
        >
          <GitMerge class="w-3 h-3 text-purple-500" />
          Combine Back
        </button>
      </div>
    </div>

    <!-- Action-First Step Card -->
    <div
      v-if="currentStep && !goalReached"
      class="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-white dark:bg-[#0E1223]"
    >
      <div class="min-w-0 space-y-0.5">
        <div class="font-semibold text-slate-900 dark:text-slate-100">{{ currentStep.label }}</div>
        <p class="text-[11px] text-slate-600 dark:text-slate-400">{{ currentStep.why }}</p>
        <div class="text-[10px] font-mono text-slate-400 dark:text-slate-500">Runs: {{ currentStep.command }}</div>
      </div>
      <button
        type="button"
        data-visual-action="next-step"
        class="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
        @click="runNextStep"
      >
        <Play class="w-3.5 h-3.5" />
        Do This Step
      </button>
    </div>
  </div>
</template>
