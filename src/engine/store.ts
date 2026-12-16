import type { CommitNode, RepoState } from './types'

export function createEmptyState(): RepoState {
  return {
    initialized: false,
    commits: {},
    commitOrder: [],
    branches: {},
    remoteBranches: {},
    trackingBranches: {},
    head: { type: 'branch', ref: 'main' },
    workingTree: {},
    stagingArea: {},
    stash: [],
    reflog: [],
    nextCommitNum: 1,
  }
}

export function createInitialState(): RepoState {
  return {
    initialized: true,
    commits: {
      c1: {
        id: 'c1',
        message: 'Initial commit',
        parentIds: [],
        timestamp: 1,
        tree: { 'README.md': 'clean' },
      },
    },
    commitOrder: ['c1'],
    branches: {
      main: 'c1',
    },
    remoteBranches: {
      main: 'c1',
    },
    trackingBranches: {
      'origin/main': 'c1',
    },
    head: { type: 'branch', ref: 'main' },
    workingTree: { 'README.md': 'clean' },
    stagingArea: {},
    stash: [],
    reflog: [
      {
        id: 'r1',
        headBefore: 'none',
        headAfter: 'c1',
        command: 'git init',
        description: 'Initialized repository with commit c1 on main',
      },
    ],
    nextCommitNum: 2,
  }
}

export function cloneState(state: RepoState): RepoState {
  return JSON.parse(JSON.stringify(state)) as RepoState
}

export function getHeadCommitId(state: RepoState): string {
  if (state.head.type === 'detached') {
    return state.head.commitId
  }
  return state.branches[state.head.ref] ?? ''
}

export function syncWorkingTreeToCommit(next: RepoState, commitId: string): void {
  const targetCommit = commitId ? next.commits[commitId] : undefined
  const targetTree = targetCommit?.tree ?? {}
  const targetContents = targetCommit?.contents ?? {}
  for (const [file, status] of Object.entries(next.workingTree)) {
    if (status === 'clean' && !(file in targetTree)) {
      delete next.workingTree[file]
      delete next.workingContents?.[file]
    }
  }
  for (const file of Object.keys(targetTree)) {
    if (!next.workingTree[file]) {
      next.workingTree[file] = 'clean'
    }
    if (next.workingTree[file] === 'clean') {
      if (file in targetContents) {
        next.workingContents = next.workingContents ?? {}
        next.workingContents[file] = targetContents[file]!
      } else {
        delete next.workingContents?.[file]
      }
    }
  }
}

export function resolveRef(state: RepoState, ref: string): string | null {
  if (!ref) return null

  let base = ref
  let stepsBack = 0

  const tildeMatch = ref.match(/^(.+?)~(\d+)$/)
  if (tildeMatch) {
    base = tildeMatch[1] ?? ''
    stepsBack = Number.parseInt(tildeMatch[2] ?? '0', 10)
  } else if (ref.endsWith('^')) {
    let cur = ref
    while (cur.endsWith('^')) {
      stepsBack += 1
      cur = cur.slice(0, -1)
    }
    base = cur
  }

  let commitId: string | null = null
  const reflogMatch = base.match(/^HEAD@\{(\d+)\}$/)
  if (reflogMatch) {
    const idx = Number.parseInt(reflogMatch[1]!, 10)
    const entry = state.reflog[state.reflog.length - 1 - idx]
    if (entry?.headAfter && state.commits[entry.headAfter]) {
      commitId = entry.headAfter
    }
  } else if (base === 'HEAD') {
    commitId = getHeadCommitId(state)
  } else if (state.branches[base]) {
    commitId = state.branches[base]
  } else if (state.trackingBranches[base]) {
    commitId = state.trackingBranches[base]
  } else if (state.tags?.[base]) {
    commitId = state.tags[base]!
  } else if (state.commits[base]) {
    commitId = base
  }

  if (!commitId) return null

  for (let i = 0; i < stepsBack; i++) {
    const commit: CommitNode | undefined = state.commits[commitId]
    if (!commit || commit.parentIds.length === 0) return null
    commitId = commit.parentIds[0] ?? null
    if (!commitId) return null
  }

  return commitId
}

export function getReachableCommitIds(state: RepoState): Set<string> {
  const reachable = new Set<string>()
  const queue: string[] = [
    ...Object.values(state.branches),
    ...Object.values(state.tags ?? {}),
    ...Object.values(state.trackingBranches),
    ...Object.values(state.remoteBranches),
    getHeadCommitId(state),
  ].filter(Boolean)

  while (queue.length > 0) {
    const id = queue.shift()!
    if (reachable.has(id)) continue
    const commit = state.commits[id]
    if (!commit) continue
    reachable.add(id)
    for (const parentId of commit.parentIds) {
      if (!reachable.has(parentId)) {
        queue.push(parentId)
      }
    }
  }

  return reachable
}
