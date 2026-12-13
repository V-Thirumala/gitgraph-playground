import { isFileIgnored } from '../ignore'
import { cloneState, getHeadCommitId } from '../store'
import type { CommandResult, ParsedCommand, RepoState } from '../types'

export function handleStash(state: RepoState, parsed: ParsedCommand): CommandResult {
  const sub = parsed.args[0]

  if (sub === 'list') {
    if (state.stash.length === 0) {
      return { ok: true, state, explanation: 'Stash is empty.', output: '(no stashed changes)' }
    }
    const lines = state.stash.map((s, idx) => `stash@{${idx}}: ${s.message}`)
    return {
      ok: true,
      state,
      explanation: `Showing ${state.stash.length} stashed change(s).`,
      output: lines.join('\n'),
    }
  }

  if (sub === 'pop') {
    if (state.stash.length === 0) {
      return { ok: false, state, explanation: 'No stash entries found.', error: 'error: No stash entries found.' }
    }
    const next = cloneState(state)
    const entry = next.stash.shift()!
    next.workingTree = { ...next.workingTree, ...entry.workingTree }
    next.stagingArea = { ...next.stagingArea, ...entry.stagingArea }
    return {
      ok: true,
      state: next,
      explanation: `Popped "${entry.message}" from stash back into your Working Directory.`,
      output: `Dropped stash@{0} (${entry.id})`,
    }
  }

  const dirtyEntries = Object.entries(state.workingTree).filter(
    ([file, s]) => s !== 'clean' && !isFileIgnored(file, state.ignorePatterns, s),
  )
  const stagedEntries = Object.entries(state.stagingArea)
  if (dirtyEntries.length === 0 && stagedEntries.length === 0) {
    return {
      ok: false,
      state,
      explanation: 'No local changes to save.',
      error: 'No local changes to save',
    }
  }

  const next = cloneState(state)
  const headId = getHeadCommitId(next)
  const branchName = next.head.type === 'branch' ? next.head.ref : 'detached'
  const stashedWorking: Record<string, 'untracked' | 'modified' | 'deleted'> = {}
  for (const [file, status] of dirtyEntries) {
    if (status !== 'clean') {
      stashedWorking[file] = status
      if (status === 'modified' || status === 'deleted') {
        next.workingTree[file] = 'clean'
      } else {
        delete next.workingTree[file]
      }
    }
  }

  const stashedStaging = { ...next.stagingArea }
  next.stagingArea = {}

  const id = `s${Date.now()}`
  const message = `WIP on ${branchName} (${headId})`
  next.stash.unshift({
    id,
    message,
    workingTree: stashedWorking,
    stagingArea: stashedStaging,
  })

  return {
    ok: true,
    state: next,
    explanation: `Saved ${dirtyEntries.length + stagedEntries.length} change(s) to stash. Working directory is now clean!`,
    output: `Saved working directory and index state ${message}`,
  }
}
