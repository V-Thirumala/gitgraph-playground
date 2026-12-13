<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { Terminal, CornerDownLeft } from 'lucide-vue-next'
import type { TerminalEntry } from '../composables/useGitPlayground'

const props = defineProps<{
  entries: TerminalEntry[]
  branches?: string[]
}>()

const emit = defineEmits<{
  (e: 'run', command: string): void
}>()

const input = ref('')
const cmdHistory = ref<string[]>([])
const historyPos = ref(-1)
const logContainer = ref<HTMLElement | null>(null)

const QUICK_COMMANDS = [
  'touch app.ts',
  'git add .',
  'git commit -m "work"',
  'git switch -c feat',
  'git switch main',
  'git merge feat',
  'git rebase main',
  'git reset --hard HEAD~1',
  'git reflog',
]

function submit() {
  const cmd = input.value.trim()
  if (!cmd) return
  if (cmdHistory.value[0] !== cmd) {
    cmdHistory.value.unshift(cmd)
  }
  historyPos.value = -1
  emit('run', cmd)
  input.value = ''
}

const GIT_SUBCOMMANDS = [
  'init', 'add', 'rm', 'mv', 'status', 'commit', 'branch', 'tag', 'switch', 'checkout',
  'merge', 'rebase', 'cherry-pick', 'revert', 'reset', 'reflog', 'bisect',
  'push', 'fetch', 'pull', 'clone', 'stash', 'log', 'show', 'diff', 'blame',
]

function handleKeydown(e: KeyboardEvent) {
  if (e.key === 'Tab') {
    e.preventDefault()
    const val = input.value.trimStart()
    const parts = val.split(/\s+/)
    if (parts[0] === 'git' && parts.length === 2) {
      const match = GIT_SUBCOMMANDS.find((c) => c.startsWith(parts[1] ?? ''))
      if (match) input.value = `git ${match} `
    } else if (parts[0] === 'git' && parts.length >= 3) {
      const partial = parts[parts.length - 1] ?? ''
      const candidates = [...(props.branches ?? []), 'HEAD~1', 'origin/main']
      const match = candidates.find((b) => b.startsWith(partial))
      if (match) {
        parts[parts.length - 1] = match
        input.value = parts.join(' ')
      }
    }
    return
  }
  if (e.key === 'ArrowUp') {
    e.preventDefault()
    if (historyPos.value < cmdHistory.value.length - 1) {
      historyPos.value += 1
      input.value = cmdHistory.value[historyPos.value] ?? ''
    }
  } else if (e.key === 'ArrowDown') {
    e.preventDefault()
    if (historyPos.value > 0) {
      historyPos.value -= 1
      input.value = cmdHistory.value[historyPos.value] ?? ''
    } else {
      historyPos.value = -1
      input.value = ''
    }
  }
}

watch(
  () => props.entries.length,
  async () => {
    await nextTick()
    if (logContainer.value) {
      logContainer.value.scrollTop = logContainer.value.scrollHeight
    }
  },
)
</script>

<template>
  <div class="flex flex-col flex-1 min-h-0 bg-white dark:bg-[#0E1223]">
    <div class="flex items-center gap-2 px-3 py-2 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
      <Terminal class="w-3.5 h-3.5" />
      <span>Terminal</span>
    </div>

    <!-- Quick Action Chips -->
    <div class="flex flex-wrap gap-1.5 px-3 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#020617]/40">
      <button
        v-for="cmd in QUICK_COMMANDS"
        :key="cmd"
        type="button"
        class="px-2 py-0.5 text-[11px] font-mono rounded cursor-pointer bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:border-emerald-500 dark:hover:border-emerald-500 text-slate-700 dark:text-slate-200 transition-colors"
        @click="emit('run', cmd)"
      >
        {{ cmd }}
      </button>
    </div>

    <!-- Output Log -->
    <div ref="logContainer" class="flex-1 overflow-y-auto p-3 space-y-2 font-mono text-xs">
      <div v-if="entries.length === 0" class="text-slate-400 dark:text-slate-500">
        Type a git command below or click a quick-action chip above.
      </div>
      <div v-for="entry in entries" :key="entry.id" class="space-y-0.5">
        <div class="flex items-center gap-1.5 text-slate-800 dark:text-slate-100">
          <span class="text-emerald-600 dark:text-emerald-400 font-bold">$</span>
          <span>{{ entry.command }}</span>
        </div>
        <pre v-if="entry.output" class="pl-4 whitespace-pre-wrap text-slate-600 dark:text-slate-300">{{ entry.output }}</pre>
        <div v-if="entry.error" class="pl-4 text-red-600 dark:text-red-400">{{ entry.error }}</div>
      </div>
    </div>

    <!-- Input -->
    <form
      class="flex items-center gap-2 px-3 py-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#020617]"
      @submit.prevent="submit"
    >
      <span class="font-mono text-sm font-bold text-emerald-600 dark:text-emerald-400">$</span>
      <input
        v-model="input"
        type="text"
        placeholder="git commit -m &quot;feat&quot;"
        aria-label="Git command input"
        class="flex-1 bg-transparent font-mono text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none"
        @keydown="handleKeydown"
      />
      <button
        type="submit"
        aria-label="Run command"
        class="p-1.5 rounded cursor-pointer bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
      >
        <CornerDownLeft class="w-3.5 h-3.5" />
      </button>
    </form>
  </div>
</template>
