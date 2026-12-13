<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { GitBranch, Undo2, Redo2, RotateCcw, Sun, Moon, BookOpen, UserPlus, HelpCircle, Lightbulb, ArrowRight } from 'lucide-vue-next'
import CheatsheetModal from './components/CheatsheetModal.vue'
import ConflictModal from './components/ConflictModal.vue'
import ExplanationBar from './components/ExplanationBar.vue'
import GraphCanvas from './components/GraphCanvas.vue'
import InteractiveRebaseModal from './components/InteractiveRebaseModal.vue'
import LevelSelector from './components/LevelSelector.vue'
import SpotlightTour, { type TourStep } from './components/SpotlightTour.vue'
import TerminalPanel from './components/TerminalPanel.vue'
import VisualLearnerBar from './components/VisualLearnerBar.vue'
import WorkingTreePanel from './components/WorkingTreePanel.vue'
import { useGitPlayground } from './composables/useGitPlayground'
import { useGraphLayout } from './composables/useGraphLayout'
import { useTheme } from './composables/useTheme'
import { LEVELS } from './data/levels'
import { parseCommand } from './engine/parser'

const { theme, toggleTheme } = useTheme()
const {
  users,
  activeUserId,
  activeUser,
  availableRepos,
  state,
  canUndo,
  canRedo,
  lastExplanation,
  lastCommandOk,
  terminalLog,
  pendingRebase,
  currentLevelId,
  currentLevel,
  levelGoalReached,
  addUser,
  switchUser,
  run,
  undo,
  redo,
  resetPlayground,
  selectLevel,
  resolveConflict,
  applyRebase,
  cancelRebase,
} = useGitPlayground()

const layout = useGraphLayout(state)
const cheatsheetOpen = ref(false)
const tourOpen = ref(false)
const showHints = ref(false)

watch(currentLevelId, () => {
  showHints.value = false
})

const nextLevel = computed(() => {
  const idx = LEVELS.findIndex((l) => l.id === currentLevelId.value)
  return idx >= 0 && idx + 1 < LEVELS.length ? LEVELS[idx + 1]! : null
})

const TOUR_STEPS: TourStep[] = [
  {
    targetId: 'graph',
    title: 'Live Commit Graph',
    description: 'Watch commits, branches, and HEAD appear and move in real time as you run Git commands.',
  },
  {
    targetId: 'working-tree',
    title: 'Working Tree & Staging',
    description: 'Create files and stage them before committing—just like a real local repository.',
  },
  {
    targetId: 'terminal',
    title: 'Terminal & Quick Chips',
    description: 'Type any git command (with ↑/↓ history) or click a quick-action chip to run it.',
  },
  {
    targetId: 'explanation',
    title: 'Plain-English Explanations',
    description: 'Every command shows a 1-sentence summary of what just happened under the hood.',
  },
  {
    targetId: 'users',
    title: 'Multi-User Collaboration',
    description: 'Add a teammate (Bob) and use git clone, push, fetch, and pull on a shared origin.',
  },
  {
    targetId: 'cheatsheet',
    title: 'Git Cheatsheet',
    description: 'Need a reminder? Open the Cheatsheet anytime for categorized commands you can run in 1 click.',
  },
]

onMounted(() => {
  try {
    if (!localStorage.getItem('gitgraph-tour-seen')) {
      tourOpen.value = true
    }
  } catch {
    // ignore
  }
})

function closeTour() {
  tourOpen.value = false
  try {
    localStorage.setItem('gitgraph-tour-seen', '1')
  } catch {
    // ignore
  }
}

function dismissError() {
  activeUser.value.lastCommandOk = true
  activeUser.value.lastExplanation = 'Ready.'
}
</script>

<template>
  <div class="flex flex-col h-screen w-screen overflow-hidden bg-slate-50 dark:bg-[#020617] text-slate-900 dark:text-slate-50">
    <!-- Top Bar -->
    <header class="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1223]">
      <div class="flex flex-wrap items-center gap-3">
        <div class="flex items-center gap-2 font-semibold text-sm tracking-tight">
          <GitBranch class="w-4 h-4 text-emerald-500" />
          <span>GitGraph Playground</span>
        </div>

        <!-- User Tabs -->
        <div class="w-px h-4 bg-slate-200 dark:bg-slate-700" />
        <div data-tour="users" class="flex items-center gap-1">
          <button
            v-for="u in users"
            :key="u.id"
            type="button"
            class="px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer transition-colors"
            :class="
              u.id === activeUserId
                ? 'bg-emerald-600 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            "
            @click="switchUser(u.id)"
          >
            {{ u.name }}
          </button>
          <button
            type="button"
            class="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md cursor-pointer bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-colors"
            @click="addUser"
          >
            <UserPlus class="w-3.5 h-3.5" />
            <span class="hidden sm:inline">Add User</span>
          </button>
        </div>

        <!-- Challenge Selector -->
        <div class="w-px h-4 bg-slate-200 dark:bg-slate-700 hidden md:block" />
        <LevelSelector
          :levels="LEVELS"
          :current-level-id="currentLevelId"
          :goal-reached="levelGoalReached"
          @select="selectLevel"
        />
      </div>

      <div class="flex items-center gap-1.5">
        <button
          type="button"
          class="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium rounded-md cursor-pointer bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors"
          @click="tourOpen = true"
        >
          <HelpCircle class="w-3.5 h-3.5 text-emerald-500" />
          <span class="hidden sm:inline">Tour</span>
        </button>
        <button
          data-tour="cheatsheet"
          type="button"
          class="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md cursor-pointer bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors mr-1"
          @click="cheatsheetOpen = true"
        >
          <BookOpen class="w-3.5 h-3.5 text-emerald-500" />
          <span class="hidden sm:inline">Cheatsheet</span>
        </button>
        <button
          type="button"
          :disabled="!canUndo"
          aria-label="Undo"
          class="p-1.5 rounded cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors"
          @click="undo"
        >
          <Undo2 class="w-4 h-4" />
        </button>
        <button
          type="button"
          :disabled="!canRedo"
          aria-label="Redo"
          class="p-1.5 rounded cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors"
          @click="redo"
        >
          <Redo2 class="w-4 h-4" />
        </button>
        <button
          type="button"
          aria-label="Reset playground"
          class="p-1.5 rounded cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors"
          @click="resetPlayground()"
        >
          <RotateCcw class="w-4 h-4" />
        </button>
        <div class="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-1" />
        <button
          type="button"
          :aria-label="theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'"
          class="p-1.5 rounded cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors"
          @click="toggleTheme"
        >
          <Sun v-if="theme === 'dark'" class="w-4 h-4 text-amber-400" />
          <Moon v-else class="w-4 h-4 text-slate-700" />
        </button>
      </div>
    </header>

    <!-- Main 3-Zone Workspace -->
    <main class="flex flex-1 min-h-0 flex-col lg:flex-row">
      <!-- Left: Graph + Explanation -->
      <section class="flex flex-col flex-1 min-w-0 min-h-0 lg:w-[65%] border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800">
        <div data-tour="explanation">
          <ExplanationBar
            :explanation="lastExplanation"
            :ok="lastCommandOk"
            :is-detached="state.head.type === 'detached'"
            @dismiss="dismissError"
          />
        </div>
        <div
          v-if="currentLevelId !== 'free-play'"
          class="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b border-slate-200 dark:border-slate-800 bg-emerald-50/70 dark:bg-emerald-950/20 text-xs"
        >
          <div class="flex items-center gap-2 min-w-0">
            <span class="font-semibold text-emerald-700 dark:text-emerald-300 shrink-0">Goal:</span>
            <span class="text-slate-700 dark:text-slate-200">{{ currentLevel.goalDescription }}</span>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <button
              type="button"
              class="inline-flex items-center gap-1 px-2 py-1 rounded cursor-pointer bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-amber-400 transition-colors"
              @click="showHints = !showHints"
            >
              <Lightbulb class="w-3 h-3 text-amber-500" />
              {{ showHints ? 'Hide Hints' : 'Hints' }}
            </button>
            <button
              v-if="levelGoalReached && nextLevel"
              type="button"
              class="inline-flex items-center gap-1 px-2.5 py-1 rounded font-semibold cursor-pointer bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
              @click="selectLevel(nextLevel.id)"
            >
              Next Challenge
              <ArrowRight class="w-3 h-3" />
            </button>
          </div>
          <div v-if="showHints" class="w-full flex flex-wrap gap-1.5 pt-1">
            <template v-for="(hint, idx) in currentLevel.hints" :key="idx">
              <button
                v-if="parseCommand(hint)"
                type="button"
                title="Click to run this step"
                class="px-2 py-0.5 rounded font-mono text-[11px] cursor-pointer bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 transition-colors"
                @click="run(hint)"
              >
                {{ hint }}
              </button>
              <code
                v-else
                class="px-2 py-0.5 rounded font-mono text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
              >
                {{ hint }}
              </code>
            </template>
          </div>
        </div>
        <VisualLearnerBar
          v-if="currentLevelId !== 'free-play'"
          :level-id="currentLevelId"
          :steps="currentLevel.steps"
          :initialized="state.initialized"
          :has-dirty-files="Object.values(state.workingTree).some((s) => s !== 'clean')"
          :has-staged-files="Object.keys(state.stagingArea).length > 0"
          :has-commits="state.commitOrder.length > 0"
          :goal-reached="levelGoalReached"
          @run="run"
        />
        <div data-tour="graph" class="flex flex-1 min-h-0">
          <GraphCanvas
            :layout="layout"
            :initialized="state.initialized"
            :commits="state.commits"
            :repo-url="activeUser.repoUrl"
            :clone-targets="availableRepos"
            :has-working-files="Object.keys(state.workingTree).length > 0"
            :has-staged-files="Object.keys(state.stagingArea).length > 0"
            @run="run"
            @start-basics="selectLevel('init-first-commit')"
          />
        </div>
      </section>

      <!-- Right: Working Tree + Terminal -->
      <aside class="flex flex-col w-full lg:w-[35%] h-80 lg:h-auto min-h-0">
        <div data-tour="working-tree">
          <WorkingTreePanel
            :working-tree="state.workingTree"
            :working-contents="state.workingContents"
            :staging-area="state.stagingArea"
            :stash="state.stash"
            :ignore-patterns="state.ignorePatterns"
            @run="run"
          />
        </div>
        <div data-tour="terminal" class="flex flex-col flex-1 min-h-0">
          <TerminalPanel :entries="terminalLog" :branches="Object.keys(state.branches)" @run="run" />
        </div>
      </aside>
    </main>

    <CheatsheetModal
      :open="cheatsheetOpen"
      @close="cheatsheetOpen = false"
      @run="run"
    />
    <SpotlightTour
      :open="tourOpen"
      :steps="TOUR_STEPS"
      @close="closeTour"
    />
    <ConflictModal
      :open="Boolean(state.pendingConflict || state.pendingRebaseConflict)"
      :mode="state.pendingRebaseConflict ? 'rebase' : 'merge'"
      :files="state.pendingRebaseConflict?.conflictFiles ?? state.pendingConflict?.files ?? []"
      :target-ref="state.pendingRebaseConflict?.targetRef ?? state.pendingConflict?.targetRef ?? ''"
      :previews="state.pendingRebaseConflict?.previews ?? state.pendingConflict?.previews"
      @resolve="resolveConflict"
      @abort="run('git rebase --abort')"
    />
    <InteractiveRebaseModal
      :open="Boolean(pendingRebase)"
      :target-ref="pendingRebase?.targetRef ?? ''"
      :items="pendingRebase?.items ?? []"
      @close="cancelRebase"
      @apply="applyRebase"
    />
  </div>
</template>
