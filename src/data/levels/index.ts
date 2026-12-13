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
    hints: ['git init', 'touch README.md', 'git add .', 'git commit -m "first"'],
    initialState: () => createEmptyState(),
    checkGoal: () => false,
  },
  {
    id: 'init-first-commit',
    title: '0. Initialize & First Commit',
    difficulty: 'Beginner',
    description: 'Every Git project starts with git init and your first commit.',
    goalDescription: 'Initialize the repository with "git init" and create your first commit (c1).',
    hints: ['git init', 'touch README.md', 'git add .', 'git commit -m "initial commit"'],
    steps: [
      {
        label: '1. Start tracking this folder',
        why: 'Turns an ordinary folder into a Git-tracked project.',
        command: 'git init',
      },
      {
        label: '2. Create your first file',
        why: 'Adds README.md onto your desk so there is something to save.',
        command: 'touch README.md',
      },
      {
        label: '3. Pack file into the save box',
        why: 'Marks README.md as ready for your next checkpoint.',
        command: 'git add .',
      },
      {
        label: '4. Save your first checkpoint',
        why: 'Records snapshot c1 in history so you can always return to it.',
        command: 'git commit -m "initial commit"',
      },
    ],
    initialState: () => createEmptyState(),
    checkGoal: (state) => state.initialized && Boolean(state.commits['c1']),
  },
  {
    id: 'first-branch',
    title: '1. Create & Commit on a Branch',
    difficulty: 'Beginner',
    description: 'Branches let you work on features without touching main.',
    goalDescription: 'Create a branch named "feat", switch to it, and make 1 new commit.',
    hints: ['git switch -c feat', 'touch feat.ts', 'git add .', 'git commit -m "add feature"'],
    steps: [
      {
        label: '1. Create a safe experiment timeline',
        why: 'Branches let you try new ideas without touching your working main app.',
        command: 'git switch -c feat',
      },
      {
        label: '2. Add a new feature file',
        why: 'Creates feat.ts on your desk inside the experiment.',
        command: 'touch feat.ts',
      },
      {
        label: '3. Pack your changes',
        why: 'Places feat.ts into the save box.',
        command: 'git add .',
      },
      {
        label: '4. Save experiment checkpoint',
        why: 'Commits your feature work on the feat timeline.',
        command: 'git commit -m "add feature"',
      },
    ],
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
    steps: [
      {
        label: '1. Switch back to the main timeline',
        why: 'Merging pulls changes into whichever timeline you are standing on.',
        command: 'git switch main',
      },
      {
        label: '2. Combine the experiment into main',
        why: 'Creates a single checkpoint tying both timelines together.',
        command: 'git merge feat',
      },
    ],
    initialState: () => {
      let s = createInitialState()
      s = executeCommand(s, 'git switch -c feat').state
      s = executeCommand(s, 'touch feat.ts').state
      s = executeCommand(s, 'git add .').state
      s = executeCommand(s, 'git commit -m "feat work"').state
      s = executeCommand(s, 'git switch main').state
      s = executeCommand(s, 'touch main.ts').state
      s = executeCommand(s, 'git add .').state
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
      s = executeCommand(s, 'touch feat.ts').state
      s = executeCommand(s, 'git add .').state
      s = executeCommand(s, 'git commit -m "feat 1"').state
      s = executeCommand(s, 'git switch main').state
      s = executeCommand(s, 'touch main.ts').state
      s = executeCommand(s, 'git add .').state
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
      s = executeCommand(s, 'touch important.ts').state
      s = executeCommand(s, 'git add .').state
      s = executeCommand(s, 'git commit -m "important work"').state
      s = executeCommand(s, 'git reset --hard HEAD~1').state
      return s
    },
    checkGoal: (state) => state.branches['main'] === 'c2',
  },
  {
    id: 'cherry-pick-fix',
    title: '5. Cherry-Pick a Bugfix',
    difficulty: 'Intermediate',
    description: 'Copy a single commit from another branch without merging the whole branch.',
    goalDescription: 'Copy commit c3 from "hotfix" onto "main" using git cherry-pick.',
    hints: ['Make sure you are on main', 'git cherry-pick c3'],
    initialState: () => {
      let s = createInitialState()
      s = executeCommand(s, 'git switch -c hotfix').state
      s = executeCommand(s, 'touch exp.ts').state
      s = executeCommand(s, 'git add .').state
      s = executeCommand(s, 'git commit -m "wip experiment"').state
      s = executeCommand(s, 'touch fix.ts').state
      s = executeCommand(s, 'git add .').state
      s = executeCommand(s, 'git commit -m "critical bugfix"').state
      s = executeCommand(s, 'git switch main').state
      return s
    },
    checkGoal: (state) => {
      const mainTip = state.branches['main']
      if (!mainTip || mainTip === 'c1') return false
      return state.commits[mainTip]?.copiedFromId === 'c3'
    },
  },
  {
    id: 'revert-commit',
    title: '6. Safely Revert a Commit',
    difficulty: 'Intermediate',
    description: 'Undo a bad commit on a shared branch by creating a new inverse commit.',
    goalDescription: 'Revert commit c2 on "main" without rewriting history.',
    hints: ['git revert c2'],
    initialState: () => {
      let s = createInitialState()
      s = executeCommand(s, 'touch buggy.ts').state
      s = executeCommand(s, 'git add .').state
      s = executeCommand(s, 'git commit -m "buggy change"').state
      return s
    },
    checkGoal: (state) => {
      const mainTip = state.branches['main']
      if (!mainTip || mainTip === 'c2') return false
      const tip = state.commits[mainTip]
      return Boolean(tip && tip.parentIds[0] === 'c2' && tip.message.toLowerCase().includes('revert'))
    },
  },
  {
    id: 'stash-and-pop',
    title: '7. Stash & Pop Work-in-Progress',
    difficulty: 'Intermediate',
    description: 'Temporarily shelve uncommitted changes, make an urgent commit, then restore your work.',
    goalDescription: 'Stash wip.ts, commit an urgent fix on "main", then pop your stash back.',
    hints: ['git stash', 'touch hotfix.ts', 'git add .', 'git commit -m "urgent fix"', 'git stash pop'],
    initialState: () => {
      let s = createInitialState()
      s = executeCommand(s, 'touch wip.ts').state
      return s
    },
    checkGoal: (state) => {
      const mainTip = state.branches['main']
      return Boolean(
        mainTip &&
          mainTip !== 'c1' &&
          state.stash.length === 0 &&
          'wip.ts' in state.workingTree,
      )
    },
  },
  {
    id: 'merge-conflict',
    title: '8. Resolve a Merge Conflict',
    difficulty: 'Intermediate',
    description: 'When two branches edit the same file, Git pauses so you can choose which changes to keep.',
    goalDescription: 'Merge "feat" into "main" and resolve the conflict on app.ts.',
    hints: ['git merge feat', 'Choose a resolution in the conflict modal'],
    initialState: () => {
      let s = createInitialState()
      s = executeCommand(s, 'git switch -c feat').state
      s = executeCommand(s, 'edit app.ts "feat-version"').state
      s = executeCommand(s, 'git add .').state
      s = executeCommand(s, 'git commit -m "feat: update app.ts"').state
      s = executeCommand(s, 'git switch main').state
      s = executeCommand(s, 'edit app.ts "main-version"').state
      s = executeCommand(s, 'git add .').state
      s = executeCommand(s, 'git commit -m "main: update app.ts"').state
      return s
    },
    checkGoal: (state) => {
      const mainTip = state.branches['main']
      if (!mainTip) return false
      return (state.commits[mainTip]?.parentIds.length ?? 0) === 2
    },
  },
  {
    id: 'interactive-rebase',
    title: '9. Squash Commits (Interactive Rebase)',
    difficulty: 'Advanced',
    description: 'Clean up messy work-in-progress commits by squashing them into one commit on top of main.',
    goalDescription: 'Run "git rebase -i main" and squash the two feat commits into 1 commit on top of main.',
    hints: ['git rebase -i main', 'Set the second commit to squash'],
    initialState: () => {
      let s = createInitialState()
      s = executeCommand(s, 'git switch -c feat').state
      s = executeCommand(s, 'touch wip1.ts').state
      s = executeCommand(s, 'git add .').state
      s = executeCommand(s, 'git commit -m "wip 1"').state
      s = executeCommand(s, 'touch wip2.ts').state
      s = executeCommand(s, 'git add .').state
      s = executeCommand(s, 'git commit -m "wip 2"').state
      s = executeCommand(s, 'git switch main').state
      s = executeCommand(s, 'touch main.ts').state
      s = executeCommand(s, 'git add .').state
      s = executeCommand(s, 'git commit -m "main update"').state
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
    id: 'remote-sync',
    title: '10. Sync Diverged Remote (Pull --Rebase)',
    difficulty: 'Advanced',
    description: 'Your local main and origin/main have diverged. Replay your local commit on top of origin/main.',
    goalDescription: 'Run "git pull --rebase" so your local commit sits cleanly on top of origin/main (c2).',
    hints: ['git pull --rebase'],
    initialState: () => {
      let s = createInitialState()
      // Simulate origin/main advancing to c2
      s = executeCommand(s, 'touch remote.ts').state
      s = executeCommand(s, 'git add .').state
      s = executeCommand(s, 'git commit -m "remote teammate commit"').state
      const remoteTip = s.branches['main']!
      // Reset local main back to c1 and make a local commit c3
      s = executeCommand(s, 'git reset --hard c1').state
      s = executeCommand(s, 'touch local.ts').state
      s = executeCommand(s, 'git add .').state
      s = executeCommand(s, 'git commit -m "local commit"').state
      return {
        ...s,
        remoteBranches: { ...s.remoteBranches, main: remoteTip },
        trackingBranches: { ...s.trackingBranches, 'origin/main': remoteTip },
      }
    },
    checkGoal: (state) => {
      const mainTip = state.branches['main']
      const remoteTip = state.trackingBranches['origin/main']
      if (!mainTip || !remoteTip) return false
      return state.commits[mainTip]?.parentIds[0] === remoteTip
    },
  },
]
