export type FileStatus = 'untracked' | 'modified' | 'clean' | 'deleted'

export interface CommitNode {
  id: string
  message: string
  parentIds: string[]
  timestamp: number
  tree: Record<string, string>
  contents?: Record<string, string>
  copiedFromId?: string
}

export type HeadState =
  | { type: 'branch'; ref: string }
  | { type: 'detached'; commitId: string }

export interface ReflogEntry {
  id: string
  headBefore: string
  headAfter: string
  command: string
  description: string
}

export interface StashEntry {
  id: string
  message: string
  workingTree: Record<string, FileStatus>
  workingContents?: Record<string, string>
  stagingArea: Record<string, string>
  stagedContents?: Record<string, string>
}

export interface RepoState {
  initialized: boolean
  commits: Record<string, CommitNode>
  commitOrder: string[]
  branches: Record<string, string>
  tags?: Record<string, string>
  remoteBranches: Record<string, string>
  trackingBranches: Record<string, string>
  head: HeadState
  workingTree: Record<string, FileStatus>
  workingContents?: Record<string, string>
  stagingArea: Record<string, string>
  stagedContents?: Record<string, string>
  ignorePatterns?: string[]
  stash: StashEntry[]
  reflog: ReflogEntry[]
  nextCommitNum: number
  pendingConflict?: {
    targetRef: string
    targetId: string
    files: string[]
    previews?: Record<string, string>
    kind?: 'merge' | 'cherry-pick' | 'revert' | 'squash'
    theirsTree?: Record<string, string>
    theirsContents?: Record<string, string>
  }
  pendingRebaseConflict?: {
    targetRef: string
    currentTip: string
    pausedCommitId: string
    remainingIds: string[]
    conflictFiles: string[]
    previews?: Record<string, string>
    originalHead: string
  }
  bisect?: {
    originalHead: HeadState
    badId?: string
    goodId?: string
    goodIds?: string[]
    candidates: string[]
    currentId?: string
  }
}

export interface CommandResult {
  ok: boolean
  state: RepoState
  explanation: string
  output?: string
  error?: string
}

export interface ParsedCommand {
  program: 'git' | 'touch' | 'edit' | 'rm' | 'mv' | 'ignore' | 'unignore' | 'playground'
  command: string
  args: string[]
  flags: Record<string, string | boolean>
}
