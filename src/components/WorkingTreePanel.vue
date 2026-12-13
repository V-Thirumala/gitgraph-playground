<script setup lang="ts">
import { computed, ref } from 'vue'
import { FilePlus, FolderGit2, CheckCircle2, Archive, X, EyeOff, Pencil } from 'lucide-vue-next'
import { isFileIgnored } from '../engine/ignore'
import type { FileStatus, StashEntry } from '../engine/types'

const props = defineProps<{
  workingTree: Record<string, FileStatus>
  workingContents?: Record<string, string>
  stagingArea: Record<string, string>
  stash?: StashEntry[]
  ignorePatterns?: string[]
}>()

const emit = defineEmits<{
  (e: 'run', command: string): void
}>()

const showIgnoreBar = ref(false)
const newPattern = ref('')
const editingFile = ref<string | null>(null)
const draftContent = ref('')

function openEditor(file: string) {
  editingFile.value = file
  draftContent.value = props.workingContents?.[file] ?? `// ${file}`
}

function saveEditor() {
  if (!editingFile.value) return
  const escaped = draftContent.value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r?\n/g, '\\n')
  emit('run', `edit ${editingFile.value} "${escaped}"`)
  editingFile.value = null
}

function cancelEditor() {
  editingFile.value = null
}

function addIgnorePattern() {
  const pattern = newPattern.value.trim()
  if (!pattern) return
  emit('run', `ignore ${pattern}`)
  newPattern.value = ''
}

const dirtyFiles = computed(() =>
  Object.entries(props.workingTree).filter(
    ([file, status]) => status !== 'clean' && !isFileIgnored(file, props.ignorePatterns, status),
  ),
)
const ignoredFiles = computed(() =>
  Object.entries(props.workingTree).filter(
    ([file, status]) => isFileIgnored(file, props.ignorePatterns, status),
  ),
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
          type="button"
          class="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded cursor-pointer border transition-colors"
          :class="showIgnoreBar
            ? 'bg-slate-200 dark:bg-slate-700 border-slate-400 dark:border-slate-500 text-slate-800 dark:text-slate-100'
            : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200'"
          @click="showIgnoreBar = !showIgnoreBar"
        >
          <EyeOff class="w-3 h-3" />
          .gitignore
          <span
            v-if="ignorePatterns && ignorePatterns.length > 0"
            class="px-1 rounded-full text-[10px] bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200"
          >
            {{ ignorePatterns.length }}
          </span>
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

    <div
      v-if="showIgnoreBar"
      class="mb-2 p-2 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#020617]/70 space-y-1.5 text-xs"
    >
      <div class="flex items-center justify-between gap-2">
        <span class="font-medium text-slate-500 dark:text-slate-400">.gitignore rules</span>
        <div class="flex items-center gap-1">
          <button
            v-for="preset in ['*.log', '.env', 'dist/']"
            :key="preset"
            type="button"
            class="px-1.5 py-0.5 text-[10px] font-mono rounded cursor-pointer bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
            @click="emit('run', `ignore ${preset}`)"
          >
            + {{ preset }}
          </button>
        </div>
      </div>
      <div v-if="ignorePatterns && ignorePatterns.length > 0" class="flex flex-wrap gap-1">
        <span
          v-for="pattern in ignorePatterns"
          :key="pattern"
          class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-mono text-[11px] bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
        >
          <span>{{ pattern }}</span>
          <button
            type="button"
            :aria-label="`Unignore ${pattern}`"
            class="p-0.5 rounded cursor-pointer hover:text-rose-600 dark:hover:text-rose-400"
            @click="emit('run', `unignore ${pattern}`)"
          >
            <X class="w-2.5 h-2.5" />
          </button>
        </span>
      </div>
      <form aria-label="Add ignore pattern" class="flex items-center gap-1.5" @submit.prevent="addIgnorePattern">
        <input
          v-model="newPattern"
          type="text"
          aria-label="Ignore pattern"
          placeholder="e.g. *.log or .env"
          class="flex-1 px-2 py-1 text-[11px] font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
        />
        <button
          type="submit"
          class="px-2 py-1 text-[11px] font-medium rounded cursor-pointer bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
        >
          Ignore
        </button>
      </form>
    </div>

    <form
      v-if="editingFile"
      aria-label="Inline file editor"
      class="mb-2 p-2 rounded border border-emerald-300 dark:border-emerald-700/60 bg-white dark:bg-[#020617]/80 space-y-1.5 text-xs"
      @submit.prevent="saveEditor"
    >
      <div class="flex items-center justify-between gap-2">
        <span class="font-mono font-semibold text-emerald-700 dark:text-emerald-400">Editing {{ editingFile }}</span>
        <div class="flex items-center gap-1.5">
          <button
            type="button"
            class="px-2 py-0.5 text-[11px] rounded cursor-pointer text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            @click="cancelEditor"
          >
            Cancel
          </button>
          <button
            type="submit"
            class="px-2 py-0.5 text-[11px] font-medium rounded cursor-pointer bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
          >
            Save
          </button>
        </div>
      </div>
      <textarea
        v-model="draftContent"
        aria-label="File content editor"
        rows="3"
        class="w-full px-2 py-1 text-[11px] font-mono rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
      />
    </form>

    <div class="grid grid-cols-2 gap-2 text-xs">
      <div class="p-2 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#020617]/60">
        <div class="flex items-center justify-between mb-1">
          <span
            data-glossary="working-dir"
            title="Your desk: files you are currently creating, editing, or deleting."
            class="font-medium text-slate-500 dark:text-slate-400 cursor-help"
          >Working Directory</span>
          <span v-if="dirtyFiles.length === 0" class="text-[10px] text-slate-400 dark:text-slate-500 italic">Clean</span>
        </div>
        <div v-if="dirtyFiles.length === 0 && trackedFiles.length === 0 && ignoredFiles.length === 0" class="text-slate-400 dark:text-slate-600 italic">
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
              :aria-label="`Edit ${file} content`"
              :title="`Edit ${file} content`"
              class="p-0.5 rounded cursor-pointer hover:bg-black/10 dark:hover:bg-white/10"
              @click="openEditor(file)"
            >
              <Pencil class="w-2.5 h-2.5" />
            </button>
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
              :aria-label="`Edit ${file} content`"
              :title="`Edit ${file} content`"
              class="px-0.5 py-0.5 cursor-pointer hover:text-emerald-600 dark:hover:text-emerald-400"
              @click="openEditor(file)"
            >
              <Pencil class="w-2.5 h-2.5" />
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
          <span
            v-for="[file] in ignoredFiles"
            :key="file"
            class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-mono text-[11px] bg-slate-50 text-slate-400 dark:bg-slate-900/70 dark:text-slate-500 border border-dashed border-slate-300 dark:border-slate-700"
          >
            <span>{{ file }} (ignored)</span>
            <button
              type="button"
              :aria-label="`Remove ${file}`"
              :title="`Delete ${file}`"
              class="p-0.5 rounded cursor-pointer hover:text-rose-500"
              @click="emit('run', `rm ${file}`)"
            >
              <X class="w-2.5 h-2.5" />
            </button>
          </span>
        </div>
      </div>

      <div class="p-2 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#020617]/60">
        <div
          data-glossary="staging-area"
          title="The box you pack: changes marked with git add to include in your next commit."
          class="font-medium text-slate-500 dark:text-slate-400 mb-1 cursor-help"
        >Staging Area</div>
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
