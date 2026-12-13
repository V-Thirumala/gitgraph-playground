import { executeCommand } from '../../engine/commands'
import type { LevelDefinition } from '../../engine/levels'
import { createEmptyState, createInitialState } from '../../engine/store'

export const LEVELS: LevelDefinition[] = [
  {
    id: 'free-play',
    title: 'Sandbox (Free Play)',
    difficulty: 'Beginner',
    description: 'Start from a blank canvas and experiment freely with any Git command.',
    goalDescription: 'No fixed goal — run git init, create files, commit, branch, merge, or rebase.',
    hints: ['git init', 'git commit -m "first"'],
    initialState: () => createEmptyState(),
    checkGoal: () => false,
  },
  {
    id: 'init-first-commit',
    title: '0. Initialize & First Commit',
    difficulty: 'Beginner',
    description: 'Every Git project starts with git init and your first commit.',
    goalDescription: 'Initialize the repository with "git init" and create your first commit (c1).',
    hints: ['git init', 'git commit -m "initial commit"'],
    initialState: () => createEmptyState(),
    checkGoal: (state) => state.initialized && Boolean(state.commits['c1']),
  },
  {
    id: 'first-branch',
    title: '1. Create & Commit on a Branch',
    difficulty: 'Beginner',
    description: 'Branches let you work on features without touching main.',
    goalDescription: 'Create a branch named "feat", switch to it, and make 1 new commit.',
    hints: ['git switch -c feat', 'git commit -m "add feature"'],
    initialState: () => createInitialState(),
    checkGoal: (state) => {
      const featTip = state.branches['feat']
      const mainTip = state.branches['main']
      return Boolean(featTip && mainTip && featTip !== mainTip)
    },
  },
  {
    id: 'three-way-merge',
    title: '2. 3-Way Merge',
    difficulty: 'Beginner',
    description: 'Combine diverged branches with a merge commit.',
    goalDescription: 'Merge "feat" into "main" so main has a merge commit with 2 parents.',
    hints: ['git switch main', 'git merge feat'],
    initialState: () => {
      let s = createInitialState()
      s = executeCommand(s, 'git switch -c feat').state
      s = executeCommand(s, 'git commit -m "feat work"').state
      s = executeCommand(s, 'git switch main').state
      s = executeCommand(s, 'git commit -m "main work"').state
      return s
    },
    checkGoal: (state) => {
      const mainTip = state.branches['main']
      if (!mainTip) return false
      return (state.commits[mainTip]?.parentIds.length ?? 0) === 2
    },
  },
  {
    id: 'rebase-linear',
    title: '3. Rebase onto Main',
    difficulty: 'Intermediate',
    description: 'Replay your feature commits on top of main for a clean linear history.',
    goalDescription: 'Rebase "feat" onto "main".',
    hints: ['Make sure you are on feat', 'git rebase main'],
    initialState: () => {
      let s = createInitialState()
      s = executeCommand(s, 'git switch -c feat').state
      s = executeCommand(s, 'git commit -m "feat 1"').state
      s = executeCommand(s, 'git switch main').state
      s = executeCommand(s, 'git commit -m "main 2"').state
      s = executeCommand(s, 'git switch feat').state
      return s
    },
    checkGoal: (state) => {
      const featTip = state.branches['feat']
      const mainTip = state.branches['main']
      if (!featTip || !mainTip) return false
      return state.commits[featTip]?.parentIds[0] === mainTip
    },
  },
  {
    id: 'rescue-reflog',
    title: '4. Rescue Lost Commit (Reflog)',
    difficulty: 'Advanced',
    description: 'Recover a commit after an accidental git reset --hard.',
    goalDescription: 'Restore "main" back to commit c2.',
    hints: ['git reflog', 'git reset --hard c2'],
    initialState: () => {
      let s = createInitialState()
      s = executeCommand(s, 'git commit -m "important work"').state
      s = executeCommand(s, 'git reset --hard HEAD~1').state
      return s
    },
    checkGoal: (state) => state.branches['main'] === 'c2',
  },
]
