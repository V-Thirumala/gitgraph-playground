import { cloneState, getHeadCommitId } from '../store'
import type { CommandResult, ParsedCommand, RepoState } from '../types'

function isTracked(state: RepoState, filename: string): boolean {
  const headId = getHeadCommitId(state)
  const headTree = headId ? (state.commits[headId]?.tree ?? {}) : {}
  const status = state.workingTree[filename]
  return (
    filename in headTree ||
    filename in state.stagingArea ||
    status === 'clean' ||
    status === 'modified'
  )
}

export function handleTouch(state: RepoState, parsed: ParsedCommand): CommandResult {
  const filename = parsed.args[0]
  if (!filename) {
    return { ok: false, state, explanation: 'Missing filename.', error: 'usage: touch <filename>' }
  }
  const next = cloneState(state)
  next.workingTree[filename] = isTracked(next, filename) ? 'modified' : 'untracked'
  return {
    ok: true,
    state: next,
    explanation: `Created/updated "${filename}" in the Working Directory.`,
  }
}

export function handleEdit(state: RepoState, parsed: ParsedCommand): CommandResult {
  const filename = parsed.args[0]
  if (!filename) {
    return { ok: false, state, explanation: 'Missing filename.', error: 'usage: edit <filename>' }
  }
  const next = cloneState(state)
  next.workingTree[filename] = isTracked(next, filename) ? 'modified' : 'untracked'
  return {
    ok: true,
    state: next,
    explanation: `Modified "${filename}" in the Working Directory.`,
  }
}

export function handleAdd(state: RepoState, parsed: ParsedCommand): CommandResult {
  const target = parsed.args[0]
  if (!target) {
    return { ok: false, state, explanation: 'Specify a file or "." to stage.', error: 'usage: git add <file|.>' }
  }
  const next = cloneState(state)
  if (target === '.' || target === '-A') {
    let count = 0
    for (const [file, status] of Object.entries(next.workingTree)) {
      if (status !== 'clean') {
        next.stagingArea[file] = status === 'untracked' ? 'added' : 'modified'
        next.workingTree[file] = 'clean'
        count++
      }
    }
    return {
      ok: true,
      state: next,
      explanation: count > 0
        ? `Staged ${count} file(s) into the Staging Area.`
        : 'Working directory is already clean; nothing to stage.',
    }
  }

  if (!next.workingTree[target]) {
    return { ok: false, state, explanation: `File "${target}" not found.`, error: `pathspec '${target}' did not match any files` }
  }
  if (next.workingTree[target] === 'clean') {
    return {
      ok: true,
      state,
      explanation: `"${target}" has no changes to stage.`,
    }
  }
  next.stagingArea[target] = next.workingTree[target] === 'untracked' ? 'added' : 'modified'
  next.workingTree[target] = 'clean'
  return {
    ok: true,
    state: next,
    explanation: `Staged "${target}" into the Staging Area.`,
  }
}

export function handleStatus(state: RepoState): CommandResult {
  const staged = Object.keys(state.stagingArea)
  const unstaged = Object.entries(state.workingTree)
    .filter(([, s]) => s !== 'clean')
    .map(([f, s]) => `${f} (${s})`)

  const headDesc = state.head.type === 'branch'
    ? `On branch ${state.head.ref}`
    : `HEAD detached at ${state.head.commitId}`

  const lines = [
    headDesc,
    staged.length ? `Changes to be committed: ${staged.join(', ')}` : 'No changes staged for commit.',
    unstaged.length ? `Changes not staged / untracked: ${unstaged.join(', ')}` : 'Working tree clean.',
  ]

  return {
    ok: true,
    state,
    explanation: `${headDesc}. ${staged.length} staged, ${unstaged.length} unstaged.`,
    output: lines.join('\n'),
  }
}
