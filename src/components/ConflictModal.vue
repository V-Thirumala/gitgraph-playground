<script setup lang="ts">
import { AlertTriangle } from 'lucide-vue-next'

defineProps<{
  open: boolean
  mode?: 'merge' | 'rebase'
  files: string[]
  targetRef: string
  previews?: Record<string, string>
}>()

const emit = defineEmits<{
  (e: 'resolve', strategy: 'ours' | 'theirs' | 'both'): void
  (e: 'abort'): void
}>()
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs">
      <div class="w-full max-w-md rounded-xl border border-amber-300 dark:border-amber-500/40 bg-white dark:bg-[#0E1223] shadow-2xl p-5 space-y-4">
        <div class="flex items-center gap-2.5 text-amber-600 dark:text-amber-400">
          <AlertTriangle class="w-5 h-5 shrink-0" />
          <h3 class="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {{ mode === 'rebase' ? 'Rebase Conflict Detected' : 'Merge Conflict Detected' }}
          </h3>
        </div>

        <p class="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          <template v-if="mode === 'rebase'">
            Conflict while replaying commits onto <code class="font-mono font-semibold text-sky-600 dark:text-sky-400">{{ targetRef }}</code>:
          </template>
          <template v-else>
            Both your current branch and <code class="font-mono font-semibold text-sky-600 dark:text-sky-400">{{ targetRef }}</code> modified:
          </template>
        </p>

        <div class="flex flex-wrap gap-1.5">
          <span
            v-for="file in files"
            :key="file"
            class="px-2 py-0.5 text-xs font-mono rounded bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300"
          >
            {{ file }}
          </span>
        </div>

        <div v-if="previews && Object.keys(previews).length > 0" class="space-y-2 max-h-40 overflow-y-auto">
          <pre
            v-for="file in files"
            :key="`preview-${file}`"
            class="p-2 rounded-lg text-[11px] font-mono bg-slate-900 text-slate-100 border border-slate-700 overflow-x-auto whitespace-pre-wrap"
          >{{ previews[file] }}</pre>
        </div>

        <div class="grid grid-cols-3 gap-2 pt-2">
          <button
            type="button"
            class="px-3 py-2 text-xs font-semibold rounded-lg cursor-pointer bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
            @click="emit('resolve', 'ours')"
          >
            Accept Current
          </button>
          <button
            type="button"
            class="px-3 py-2 text-xs font-semibold rounded-lg cursor-pointer bg-sky-600 hover:bg-sky-500 text-white transition-colors"
            @click="emit('resolve', 'theirs')"
          >
            Accept Incoming
          </button>
          <button
            type="button"
            class="px-3 py-2 text-xs font-semibold rounded-lg cursor-pointer bg-purple-600 hover:bg-purple-500 text-white transition-colors"
            @click="emit('resolve', 'both')"
          >
            Accept Both
          </button>
        </div>

        <button
          v-if="mode === 'rebase'"
          type="button"
          class="w-full px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer border border-rose-300 dark:border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
          @click="emit('abort')"
        >
          Abort Rebase
        </button>
      </div>
    </div>
  </Teleport>
</template>
