<script setup lang="ts">
import { computed } from 'vue'
import { FilePlus, FolderGit2, CheckCircle2, Archive, X } from 'lucide-vue-next'
import type { FileStatus, StashEntry } from '../engine/types'

const props = defineProps<{
  workingTree: Record<string, FileStatus>
  stagingArea: Record<string, string>
  stash?: StashEntry[]
}>()

const emit = defineEmits<{
  (e: 'run', command: string): void
}>()

const dirtyFiles = computed(() =>
  Object.entries(props.workingTree).filter(([, status]) => status !== 'clean'),
)
const trackedFiles = computed(() =>
  Object.entries(props.workingTree).filter(([, status]) => status === 'clean'),
)
const stagedFiles = computed(() => Object.entries(props.stagingArea))

function createSampleFile() {
  let idx = 1
  while (`file${idx}.ts` in props.workingTree || `file${idx}.ts` in props.stagingArea) {
    idx += 1
  }
  emit('run', `touch file${idx}.ts`)
}
</script>

<template>
  <div class="p-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0E1223]">
    <div class="flex items-center justify-between mb-2">
      <div class="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
        <FolderGit2 class="w-3.5 h-3.5" />
        <span>Working Tree & Staging</span>
      </div>
      <div class="flex items-center gap-1.5">
        <button
          type="button"
          class="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded cursor-pointer bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors"
          @click="createSampleFile"
        >
          <FilePlus class="w-3 h-3" />
          + File
        </button>
        <button
          v-if="dirtyFiles.length > 0"
          type="button"
          class="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded cursor-pointer bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
          @click="emit('run', 'git add .')"
        >
          <CheckCircle2 class="w-3 h-3" />
          Stage All
        </button>
        <button
          v-if="stash && stash.length > 0"
          type="button"
          class="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded cursor-pointer bg-purple-600 hover:bg-purple-500 text-white transition-colors"
          @click="emit('run', 'git stash pop')"
        >
          <Archive class="w-3 h-3" />
          Pop Stash ({{ stash.length }})
        </button>
      </div>
    </div>

    <div class="grid grid-cols-2 gap-2 text-xs">
      <div class="p-2 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#020617]/60">
        <div class="flex items-center justify-between mb-1">
          <span class="font-medium text-slate-500 dark:text-slate-400">Working Directory</span>
          <span v-if="dirtyFiles.length === 0" class="text-[10px] text-slate-400 dark:text-slate-500 italic">Clean</span>
        </div>
        <div v-if="dirtyFiles.length === 0 && trackedFiles.length === 0" class="text-slate-400 dark:text-slate-600 italic">
          Empty
        </div>
        <div v-else class="flex flex-wrap gap-1">
          <span
            v-for="[file, status] in dirtyFiles"
            :key="file"
            :class="[
              'inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-mono text-[11px] border',
              status === 'deleted'
                ? 'bg-rose-100 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300 border-rose-300/60 dark:border-rose-500/30'
                : 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300 border-amber-300/60 dark:border-amber-500/30',
            ]"
          >
            <span>{{ file }} ({{ status }})</span>
            <button
              v-if="status !== 'deleted'"
              type="button"
              :aria-label="`Remove ${file}`"
              :title="`Delete ${file}`"
              class="p-0.5 rounded cursor-pointer hover:bg-black/10 dark:hover:bg-white/10"
              @click="emit('run', `rm ${file}`)"
            >
              <X class="w-2.5 h-2.5" />
            </button>
          </span>
          <span
            v-for="[file] in trackedFiles"
            :key="file"
            class="inline-flex items-center gap-0.5 rounded font-mono text-[11px] bg-slate-100 text-slate-600 dark:bg-slate-800/80 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
          >
            <button
              type="button"
              :title="`Click to edit ${file}`"
              class="px-1.5 py-0.5 cursor-pointer hover:bg-slate-200 dark:hover:bg-slate-700 rounded-l transition-colors"
              @click="emit('run', `edit ${file}`)"
            >
              {{ file }} (tracked)
            </button>
            <button
              type="button"
              :aria-label="`Remove ${file}`"
              :title="`Delete ${file}`"
              class="pr-1 py-0.5 cursor-pointer hover:text-rose-600 dark:hover:text-rose-400"
              @click="emit('run', `rm ${file}`)"
            >
              <X class="w-2.5 h-2.5" />
            </button>
          </span>
        </div>
      </div>

      <div class="p-2 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#020617]/60">
        <div class="font-medium text-slate-500 dark:text-slate-400 mb-1">Staging Area</div>
        <div v-if="stagedFiles.length === 0" class="text-slate-400 dark:text-slate-600 italic">Empty</div>
        <div v-else class="flex flex-wrap gap-1">
          <span
            v-for="[file, status] in stagedFiles"
            :key="file"
            class="px-1.5 py-0.5 rounded font-mono text-[11px] bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300 border border-emerald-300/60 dark:border-emerald-500/30"
          >
            {{ file }} ({{ status }})
          </span>
        </div>
      </div>
    </div>
  </div>
</template>
