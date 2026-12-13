<script setup lang="ts">
import { X, BookOpen, Play } from 'lucide-vue-next'

defineProps<{
  open: boolean
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'run', command: string): void
}>()

const SECTIONS = [
  {
    title: 'Getting Started',
    items: [
      { cmd: 'git init', desc: 'Initialize a new empty Git repository' },
      { cmd: 'touch app.ts', desc: 'Create a new file in Working Directory' },
      { cmd: 'git mv app.ts main.ts', desc: 'Rename a file and stage the rename' },
      { cmd: 'ignore *.log', desc: 'Ignore matching untracked files in .gitignore' },
      { cmd: 'git add .', desc: 'Stage all modified/untracked files' },
      { cmd: 'git diff --staged', desc: 'Inspect staged line-by-line changes against HEAD' },
      { cmd: 'git blame app.ts', desc: 'See which commit introduced or changed each line' },
      { cmd: 'git commit -m "msg"', desc: 'Save staged snapshot as a new commit' },
      { cmd: 'git status', desc: 'Check Working Directory & Staging Area' },
    ],
  },
  {
    title: 'Branching, Tags & Switching',
    items: [
      { cmd: 'git branch feat', desc: 'Create a new branch at current HEAD' },
      { cmd: 'git branch -m new-name', desc: 'Rename the current branch' },
      { cmd: 'git tag v1.0', desc: 'Tag the current commit with a release label' },
      { cmd: 'git switch -c feat', desc: 'Create branch and switch to it immediately' },
      { cmd: 'git switch main', desc: 'Switch HEAD back to main' },
      { cmd: 'git checkout c1', desc: 'Inspect an older commit (Detached HEAD)' },
    ],
  },
  {
    title: 'Combining History',
    items: [
      { cmd: 'git merge feat', desc: 'Combine feat into current branch (fast-forward or 3-way)' },
      { cmd: 'git rebase main', desc: 'Replay current branch commits on top of main' },
      { cmd: 'git rebase -i main', desc: 'Interactive rebase (pick, reword, squash, drop commits)' },
      { cmd: 'git cherry-pick c2', desc: 'Copy a specific commit onto current HEAD' },
    ],
  },
  {
    title: 'Collaboration & Remote',
    items: [
      { cmd: 'git clone https://github.com/alice/playground.git', desc: 'Clone an existing teammate repository' },
      { cmd: 'git push', desc: 'Upload local commits to origin' },
      { cmd: 'git fetch', desc: 'Download remote updates without merging' },
      { cmd: 'git pull', desc: 'Fetch and merge remote updates into current branch' },
    ],
  },
  {
    title: 'Stashing, Undoing & Debugging',
    items: [
      { cmd: 'git stash', desc: 'Temporarily save dirty changes and clean Working Directory' },
      { cmd: 'git stash apply', desc: 'Restore stashed changes while keeping the stash entry' },
      { cmd: 'git stash pop', desc: 'Restore most recent stashed changes and drop it' },
      { cmd: 'git reset --soft HEAD~1', desc: 'Move branch back 1 commit, keep staged changes' },
      { cmd: 'git reset --hard HEAD~1', desc: 'Move branch back 1 commit, discard changes' },
      { cmd: 'git revert c2', desc: 'Create a new commit that undoes c2 safely' },
      { cmd: 'git bisect start', desc: 'Binary-search commit history to find a bug' },
      { cmd: 'git reflog', desc: 'View history of HEAD movements to rescue lost commits' },
    ],
  },
]

function runAndClose(cmd: string) {
  emit('run', cmd)
  emit('close')
}
</script>

<template>
  <div
    v-if="open"
    class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
    @click.self="emit('close')"
  >
    <div class="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1223] shadow-2xl overflow-hidden">
      <div class="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
        <div class="flex items-center gap-2 font-semibold text-sm text-slate-900 dark:text-slate-100">
          <BookOpen class="w-4 h-4 text-emerald-500" />
          <span>Git Cheatsheet</span>
        </div>
        <button
          type="button"
          aria-label="Close cheatsheet"
          class="p-1 rounded cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400"
          @click="emit('close')"
        >
          <X class="w-4 h-4" />
        </button>
      </div>

      <div class="flex-1 overflow-y-auto p-5 space-y-5">
        <div class="p-3.5 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/25 text-xs space-y-1">
          <div class="font-semibold text-emerald-800 dark:text-emerald-300">Git in 30 Seconds</div>
          <p class="text-slate-700 dark:text-slate-300 leading-relaxed">
            <strong>Working Directory</strong> = Your desk (files you edit) ·
            <strong>Staging Area</strong> = The box you pack before saving ·
            <strong>Commit</strong> = A saved checkpoint you can always return to ·
            <strong>Branch</strong> = A safe parallel timeline to experiment on.
          </p>
        </div>

        <div v-for="section in SECTIONS" :key="section.title" class="space-y-2">
          <h3 class="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {{ section.title }}
          </h3>
          <div class="divide-y divide-slate-100 dark:divide-slate-800/80 rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div
              v-for="item in section.items"
              :key="item.cmd"
              class="flex items-center justify-between gap-3 px-3 py-2 bg-slate-50/50 dark:bg-[#020617]/40 hover:bg-slate-100/70 dark:hover:bg-slate-800/40 transition-colors"
            >
              <div class="min-w-0">
                <code class="text-xs font-mono font-semibold text-emerald-700 dark:text-emerald-400">{{ item.cmd }}</code>
                <p class="text-xs text-slate-600 dark:text-slate-400 mt-0.5">{{ item.desc }}</p>
              </div>
              <button
                type="button"
                class="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded cursor-pointer bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:border-emerald-500 text-slate-700 dark:text-slate-200 transition-colors"
                @click="runAndClose(item.cmd)"
              >
                <Play class="w-3 h-3 text-emerald-500" />
                Run
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
