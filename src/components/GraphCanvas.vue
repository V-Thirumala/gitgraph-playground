<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ZoomIn, ZoomOut, Maximize2, GitBranch, GitCommit, X } from 'lucide-vue-next'
import type { GraphLayout } from '../composables/useGraphLayout'
import { diffTrees } from '../engine/commands/inspect'
import type { CommitNode } from '../engine/types'

const props = defineProps<{
  layout: GraphLayout
  initialized: boolean
  commits?: Record<string, CommitNode>
  repoUrl?: string
  cloneTargets?: { ownerName: string; url: string }[]
  hasWorkingFiles?: boolean
  hasStagedFiles?: boolean
}>()

const emit = defineEmits<{
  (e: 'run', command: string): void
  (e: 'start-basics'): void
}>()

const selectedCommitId = ref<string | null>(null)
const selectedCommit = computed(() =>
  selectedCommitId.value && props.commits ? props.commits[selectedCommitId.value] ?? null : null,
)
const selectedCommitDiff = computed(() => {
  if (!selectedCommit.value || !props.commits) return []
  const parentId = selectedCommit.value.parentIds[0]
  const parentTree = parentId ? (props.commits[parentId]?.tree ?? {}) : {}
  return diffTrees(parentTree, selectedCommit.value.tree)
})

watch(
  () => props.repoUrl,
  () => {
    selectedCommitId.value = null
  },
)

watch(
  () => props.commits,
  (newCommits) => {
    if (selectedCommitId.value && (!newCommits || !newCommits[selectedCommitId.value])) {
      selectedCommitId.value = null
    }
  },
)

function pillWidth(label: string): number {
  return Math.max(64, label.length * 7.5 + 16)
}

const zoom = ref(1)
const LANE_COLORS = ['#6366F1', '#14B8A6', '#8B5CF6', '#EC4899', '#0EA5E9']

function laneColor(lane: number): string {
  return LANE_COLORS[lane % LANE_COLORS.length]!
}

const viewBox = computed(() => `0 0 ${props.layout.width} ${props.layout.height}`)
</script>

<template>
  <div class="relative flex-1 overflow-auto bg-slate-100 dark:bg-[#020617] bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] dark:bg-[radial-gradient(#1e293b_1px,transparent_1px)] [background-size:20px_20px]">
    <!-- Zoom Controls -->
    <div class="absolute top-3 right-3 z-10 flex items-center gap-1 p-1 rounded-lg bg-white/90 dark:bg-[#0E1223]/90 border border-slate-200 dark:border-slate-800 shadow-sm">
      <button
        type="button"
        aria-label="Zoom out"
        class="p-1.5 rounded cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
        @click="zoom = Math.max(0.6, +(zoom - 0.1).toFixed(1))"
      >
        <ZoomOut class="w-4 h-4" />
      </button>
      <span class="px-1.5 text-xs font-mono text-slate-500 dark:text-slate-400">{{ Math.round(zoom * 100) }}%</span>
      <button
        type="button"
        aria-label="Zoom in"
        class="p-1.5 rounded cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
        @click="zoom = Math.min(1.6, +(zoom + 0.1).toFixed(1))"
      >
        <ZoomIn class="w-4 h-4" />
      </button>
      <button
        type="button"
        aria-label="Reset zoom"
        class="p-1.5 rounded cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
        @click="zoom = 1"
      >
        <Maximize2 class="w-4 h-4" />
      </button>
    </div>

    <!-- Empty State Overlay -->
    <div
      v-if="layout.nodes.length === 0"
      class="absolute inset-0 z-10 flex items-center justify-center p-6 pointer-events-none"
    >
      <div class="pointer-events-auto max-w-sm w-full p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0E1223]/95 shadow-lg text-center space-y-3">
        <div class="mx-auto w-10 h-10 rounded-full bg-emerald-100 dark:bg-emerald-500/20 flex items-center justify-center">
          <GitBranch v-if="!initialized" class="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
          <GitCommit v-else class="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
        </div>
        <h2 class="text-base font-semibold text-slate-900 dark:text-slate-100">
          {{ initialized ? 'Repository Initialized (main)' : 'Start From Scratch' }}
        </h2>
        <p class="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          {{
            !initialized
              ? 'No Git repository exists yet. Initialize one to create HEAD and the main branch.'
              : hasStagedFiles
                ? 'Your changes are staged and ready! Make your first commit to see c1 appear on the graph.'
                : hasWorkingFiles
                  ? 'You have an untracked file in the working tree. Stage it with git add before making your first commit.'
                  : 'Your empty repo is ready on branch main. Create a file in the working tree first, then stage and commit it.'
          }}
        </p>
        <div v-if="!initialized" class="flex flex-col items-center gap-2">
          <button
            type="button"
            class="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
            @click="emit('run', 'git init')"
          >
            Initialize Repository (git init)
          </button>
          <button
            type="button"
            class="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
            @click="emit('start-basics')"
          >
            Never used Git? Start Guided Basics
          </button>
        </div>
        <div v-if="!initialized && cloneTargets && cloneTargets.length > 0" class="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <p class="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Or collaborate on an existing project:
          </p>
          <div v-for="target in cloneTargets" :key="target.url" class="space-y-1">
            <code class="block text-[10px] font-mono text-purple-700 dark:text-purple-300 bg-purple-50 dark:bg-purple-950/40 px-2 py-1 rounded break-all">
              git clone {{ target.url }}
            </code>
            <button
              type="button"
              class="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer bg-purple-600 hover:bg-purple-500 text-white transition-colors"
              @click="emit('run', `git clone ${target.url}`)"
            >
              Clone {{ target.ownerName }}'s Repo
            </button>
          </div>
        </div>
        <button
          v-else-if="initialized && !hasWorkingFiles && !hasStagedFiles"
          type="button"
          class="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
          @click="emit('run', 'touch README.md')"
        >
          Create File (touch README.md)
        </button>
        <button
          v-else-if="initialized && hasWorkingFiles && !hasStagedFiles"
          type="button"
          class="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
          @click="emit('run', 'git add .')"
        >
          Stage Files (git add .)
        </button>
        <button
          v-else-if="initialized && hasStagedFiles"
          type="button"
          class="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
          @click="emit('run', 'git commit -m &quot;Initial commit&quot;')"
        >
          Make First Commit (git commit)
        </button>
      </div>
    </div>

    <!-- Commit Inspector Popover -->
    <div
      v-if="selectedCommit"
      class="absolute bottom-14 right-3 z-20 w-72 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-[#0E1223]/95 shadow-xl p-3.5 space-y-2.5 text-xs"
    >
      <div class="flex items-center justify-between">
        <div class="flex items-center gap-1.5 font-mono font-bold text-emerald-600 dark:text-emerald-400">
          <GitCommit class="w-3.5 h-3.5" />
          <span>{{ selectedCommit.id }}</span>
        </div>
        <button
          type="button"
          aria-label="Close commit inspector"
          class="p-0.5 rounded cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400"
          @click="selectedCommitId = null"
        >
          <X class="w-3.5 h-3.5" />
        </button>
      </div>
      <p class="font-medium text-slate-800 dark:text-slate-100">{{ selectedCommit.message }}</p>
      <div class="text-[11px] text-slate-500 dark:text-slate-400 space-y-0.5">
        <div>
          <span class="font-semibold">Parents:</span>
          <span class="font-mono ml-1">{{ selectedCommit.parentIds.length ? selectedCommit.parentIds.join(', ') : 'none (root)' }}</span>
        </div>
        <div>
          <span class="font-semibold">Files:</span>
          <span class="font-mono ml-1">{{ Object.keys(selectedCommit.tree).length ? Object.keys(selectedCommit.tree).join(', ') : 'none' }}</span>
        </div>
        <div v-if="selectedCommitDiff.length">
          <span class="font-semibold">Changes:</span>
          <span class="font-mono ml-1 space-x-1.5">
            <span
              v-for="entry in selectedCommitDiff"
              :key="entry.file"
              :class="entry.status === 'added' ? 'text-emerald-600 dark:text-emerald-400' : entry.status === 'deleted' ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-400'"
            >
              {{ entry.status === 'added' ? '+' : entry.status === 'deleted' ? '-' : '~' }}{{ entry.file }}
            </span>
          </span>
        </div>
      </div>
      <div class="flex items-center gap-1.5 pt-1">
        <button
          type="button"
          class="flex-1 px-2 py-1 text-[11px] font-semibold rounded cursor-pointer bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors"
          @click="emit('run', `git checkout ${selectedCommit.id}`); selectedCommitId = null"
        >
          Checkout
        </button>
        <button
          type="button"
          class="flex-1 px-2 py-1 text-[11px] font-semibold rounded cursor-pointer bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
          @click="emit('run', `git cherry-pick ${selectedCommit.id}`); selectedCommitId = null"
        >
          Cherry-Pick
        </button>
      </div>
    </div>

    <!-- Graph Legend -->
    <div class="absolute bottom-3 left-3 z-10 flex flex-wrap items-center gap-3 px-3 py-1.5 rounded-lg bg-white/90 dark:bg-[#0E1223]/90 border border-slate-200 dark:border-slate-800 shadow-sm text-[11px] text-slate-600 dark:text-slate-300">
      <div
        data-legend="head"
        title="HEAD = where you are currently standing in the commit history."
        class="flex items-center gap-1.5 cursor-help"
      >
        <span class="w-3 h-3 rounded-full border-2 border-dashed border-amber-500 inline-block" />
        <span>HEAD (You are here)</span>
      </div>
      <div
        data-legend="main"
        title="main = your primary project timeline."
        class="flex items-center gap-1.5 cursor-help"
      >
        <span class="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" />
        <span>main</span>
      </div>
      <div
        data-legend="branch"
        title="Branch = a safe parallel timeline to experiment without breaking main."
        class="flex items-center gap-1.5 cursor-help"
      >
        <span class="w-2.5 h-2.5 rounded-sm bg-sky-400 inline-block" />
        <span>Branch</span>
      </div>
      <div
        data-legend="orphaned"
        title="Orphaned = unreachable commit you can still rescue with git reflog."
        class="flex items-center gap-1.5 cursor-help"
      >
        <span class="w-2.5 h-2.5 rounded-full bg-slate-400 opacity-35 inline-block" />
        <span>Orphaned (in reflog)</span>
      </div>
      <div
        data-legend="copied"
        title="Copied = duplicated commit created by rebase or cherry-pick."
        class="flex items-center gap-1.5 cursor-help"
      >
        <span class="w-4 border-t-2 border-dashed border-amber-500 inline-block" />
        <span>Copied (rebase/cherry-pick)</span>
      </div>
    </div>

    <svg
      :viewBox="viewBox"
      :style="{ transform: `scale(${zoom})`, transformOrigin: 'top left' }"
      class="w-full h-full transition-transform duration-150"
    >
      <!-- Edges -->
      <g>
        <path
          v-for="edge in layout.edges"
          :key="edge.id"
          :d="edge.d"
          fill="none"
          :stroke="edge.isCopyLink ? '#F59E0B' : edge.isReachable ? '#64748B' : '#475569'"
          :stroke-width="edge.isCopyLink ? 1.75 : 2.5"
          :stroke-dasharray="edge.isCopyLink || !edge.isReachable ? '5 4' : undefined"
          :opacity="edge.isReachable ? 0.9 : 0.3"
          class="transition-all duration-300"
        />
      </g>

      <!-- Commit Nodes -->
      <g
        v-for="node in layout.nodes"
        :key="node.id"
        :transform="`translate(${node.x}, ${node.y})`"
        :opacity="node.isReachable ? 1 : 0.35"
        class="cursor-pointer transition-all duration-300"
        @click="selectedCommitId = node.id"
      >
        <circle
          v-if="node.isHead"
          r="28"
          fill="none"
          stroke="#F59E0B"
          stroke-width="2.5"
          stroke-dasharray="5 3"
        />
        <circle
          r="21"
          :fill="laneColor(node.lane)"
          class="stroke-white dark:stroke-[#020617]"
          stroke-width="3"
        />
        <text
          text-anchor="middle"
          dy="0.35em"
          class="font-mono text-xs font-bold fill-white select-none"
        >
          {{ node.id }}
        </text>

        <!-- Commit message -->
        <text
          x="38"
          dy="0.35em"
          class="text-sm font-medium fill-slate-700 dark:fill-slate-200 select-none"
        >
          {{ node.message.length > 18 ? node.message.slice(0, 18) + '…' : node.message }}
        </text>

        <!-- Branch Pills & HEAD -->
        <g v-for="(branch, idx) in node.branches" :key="branch" :transform="`translate(0, ${42 + idx * 24})`">
          <rect
            :x="-pillWidth(branch) / 2"
            y="-10"
            :width="pillWidth(branch)"
            height="20"
            rx="6"
            :fill="branch.startsWith('origin/') ? '#A855F7' : branch === 'main' ? '#22C55E' : '#38BDF8'"
          />
          <text
            text-anchor="middle"
            dy="0.32em"
            class="font-mono text-[11px] font-bold fill-slate-950 select-none"
          >
            {{ branch }}
          </text>
        </g>

        <g v-if="node.isHead" :transform="`translate(0, ${42 + node.branches.length * 24})`">
          <rect x="-28" y="-10" width="56" height="20" rx="6" fill="#F59E0B" />
          <text text-anchor="middle" dy="0.32em" class="font-mono text-[11px] font-bold fill-slate-950 select-none">
            HEAD
          </text>
        </g>

        <!-- Tag Pills -->
        <g
          v-for="(tag, tIdx) in node.tags ?? []"
          :key="`tag-${tag}`"
          :transform="`translate(0, ${42 + (node.branches.length + (node.isHead ? 1 : 0) + tIdx) * 24})`"
        >
          <rect
            :x="-pillWidth(tag) / 2"
            y="-10"
            :width="pillWidth(tag)"
            height="20"
            rx="6"
            fill="#F43F5E"
          />
          <text
            text-anchor="middle"
            dy="0.32em"
            class="font-mono text-[11px] font-bold fill-white select-none"
          >
            {{ tag }}
          </text>
        </g>
      </g>
    </svg>
  </div>
</template>
