import { isFileIgnored } from '../ignore'
import { cloneState, getHeadCommitId } from '../store'
import type { CommandResult, ParsedCommand, RepoState, StashEntry } from '../types'

function restoreStashEntry(next: RepoState, entry: StashEntry) {
  next.workingTree = { ...next.workingTree, ...entry.workingTree }
  next.stagingArea = { ...next.stagingArea, ...entry.stagingArea }
  if (entry.workingContents) {
    next.workingContents = { ...(next.workingContents ?? {}), ...entry.workingContents }
  }
  if (entry.stagedContents) {
    next.stagedContents = { ...(next.stagedContents ?? {}), ...entry.stagedContents }
  }
  for (const [file, status] of Object.entries(entry.workingTree)) {
    if (status === 'deleted') {
      delete next.workingContents?.[file]
    }
  }
  for (const [file, stagedStatus] of Object.entries(entry.stagingArea)) {
    if (stagedStatus === 'deleted') {
      if (!(file in entry.workingTree)) {
        delete next.workingTree[file]
        delete next.workingContents?.[file]
      }
    } else if (!(file in entry.workingTree)) {
      next.workingTree[file] = 'clean'
      if (entry.stagedContents?.[file] !== undefined) {
        next.workingContents = next.workingContents ?? {}
        next.workingContents[file] = entry.stagedContents[file]!
      }
    }
  }
}

function parseStashIndex(arg: string | undefined, stashLength: number): number | null {
  if (!arg) return 0
  const match = arg.match(/^(?:stash@\{)?(\d+)\}?$/)
  if (!match) return null
  const idx = Number.parseInt(match[1]!, 10)
  return idx >= 0 && idx < stashLength ? idx : null
}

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

  if (sub === 'pop' || sub === 'apply') {
    if (state.stash.length === 0) {
      return { ok: false, state, explanation: 'No stash entries found.', error: 'error: No stash entries found.' }
    }
    const idx = parseStashIndex(parsed.args[1], state.stash.length)
    if (idx === null) {
      return { ok: false, state, explanation: `Invalid stash reference "${parsed.args[1]}".`, error: `error: ${parsed.args[1]} is not a valid reference` }
    }
    const next = cloneState(state)
    const entry = sub === 'pop' ? next.stash.splice(idx, 1)[0]! : next.stash[idx]!
    restoreStashEntry(next, entry)
    return {
      ok: true,
      state: next,
      explanation:
        sub === 'pop'
          ? `Popped "${entry.message}" from stash back into your Working Directory.`
          : `Applied "${entry.message}" from stash while keeping it in the stash list.`,
      output:
        sub === 'pop'
          ? `Dropped stash@{${idx}} (${entry.id})`
          : `Applied stash@{${idx}} (${entry.id})`,
    }
  }

  if (sub === 'drop') {
    if (state.stash.length === 0) {
      return { ok: false, state, explanation: 'No stash entries found.', error: 'error: No stash entries found.' }
    }
    const idx = parseStashIndex(parsed.args[1], state.stash.length)
    if (idx === null) {
      return { ok: false, state, explanation: `Invalid stash reference "${parsed.args[1]}".`, error: `error: ${parsed.args[1]} is not a valid reference` }
    }
    const next = cloneState(state)
    const entry = next.stash.splice(idx, 1)[0]!
    return {
      ok: true,
      state: next,
      explanation: `Dropped stash@{${idx}} ("${entry.message}").`,
      output: `Dropped stash@{${idx}} (${entry.id})`,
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
  const stashedWorkingContents: Record<string, string> = {}
  const headTree = headId ? (next.commits[headId]?.tree ?? {}) : {}
  const headContents = headId ? (next.commits[headId]?.contents ?? {}) : {}
  for (const [file, status] of dirtyEntries) {
    if (status !== 'clean') {
      stashedWorking[file] = status
      if (next.workingContents?.[file] !== undefined) {
        stashedWorkingContents[file] = next.workingContents[file]!
      }
      if (status === 'modified' || status === 'deleted') {
        next.workingTree[file] = 'clean'
        if (file in headContents) {
          next.workingContents = next.workingContents ?? {}
          next.workingContents[file] = headContents[file]!
        } else {
          delete next.workingContents?.[file]
        }
      } else {
        delete next.workingTree[file]
        delete next.workingContents?.[file]
      }
    }
  }

  const stashedStaging = { ...next.stagingArea }
  const stashedStagedContents = { ...(next.stagedContents ?? {}) }
  for (const file of Object.keys(stashedStaging)) {
    if (file in headTree) {
      next.workingTree[file] = 'clean'
      if (file in headContents) {
        next.workingContents = next.workingContents ?? {}
        next.workingContents[file] = headContents[file]!
      } else {
        delete next.workingContents?.[file]
      }
    } else {
      delete next.workingTree[file]
      delete next.workingContents?.[file]
    }
  }
  next.stagingArea = {}
  next.stagedContents = {}

  const id = `s${Date.now()}`
  const message = `WIP on ${branchName} (${headId})`
  next.stash.unshift({
    id,
    message,
    workingTree: stashedWorking,
    ...(Object.keys(stashedWorkingContents).length > 0 ? { workingContents: stashedWorkingContents } : {}),
    stagingArea: stashedStaging,
    ...(Object.keys(stashedStagedContents).length > 0 ? { stagedContents: stashedStagedContents } : {}),
  })

  return {
    ok: true,
    state: next,
    explanation: `Saved ${dirtyEntries.length + stagedEntries.length} change(s) to stash. Working directory is now clean!`,
    output: `Saved working directory and index state ${message}`,
  }
}
