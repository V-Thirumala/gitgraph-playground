import { cloneState, getHeadCommitId, resolveRef, syncWorkingTreeToCommit } from '../store'
import type { CommandResult, ParsedCommand, RepoState } from '../types'

export function handleBranch(state: RepoState, parsed: ParsedCommand): CommandResult {
  if (parsed.flags.m) {
    const renameArgs = typeof parsed.flags.m === 'string' ? [parsed.flags.m, ...parsed.args] : parsed.args
    const oldName = renameArgs.length >= 2 ? renameArgs[0]! : (state.head.type === 'branch' ? state.head.ref : '')
    const newName = renameArgs.length >= 2 ? renameArgs[1]! : renameArgs[0]
    if (!oldName || !newName) {
      return { ok: false, state, explanation: 'Specify a new branch name.', error: 'usage: git branch -m [<old>] <new>' }
    }
    if (!state.branches[oldName]) {
      return { ok: false, state, explanation: `Branch "${oldName}" not found.`, error: `error: refname refs/heads/${oldName} not found` }
    }
    if (state.branches[newName]) {
      return { ok: false, state, explanation: `Branch "${newName}" already exists.`, error: `fatal: a branch named '${newName}' already exists` }
    }
    const next = cloneState(state)
    next.branches[newName] = next.branches[oldName]!
    delete next.branches[oldName]
    if (next.head.type === 'branch' && next.head.ref === oldName) {
      next.head = { type: 'branch', ref: newName }
    }
    return { ok: true, state: next, explanation: `Renamed branch "${oldName}" to "${newName}".` }
  }

  const name = parsed.args[0]
  if (parsed.flags.d || parsed.flags.D) {
    if (!name) {
      return { ok: false, state, explanation: 'Specify a branch name to delete.', error: 'fatal: branch name required' }
    }
    if (!state.branches[name]) {
      return { ok: false, state, explanation: `Branch "${name}" not found.`, error: `branch '${name}' not found.` }
    }
    if (state.head.type === 'branch' && state.head.ref === name) {
      return { ok: false, state, explanation: `Cannot delete checked-out branch "${name}".`, error: `Cannot delete branch '${name}' checked out.` }
    }
    const next = cloneState(state)
    delete next.branches[name]
    return { ok: true, state: next, explanation: `Deleted branch "${name}".` }
  }

  if (!name) {
    const list = Object.keys(state.branches)
      .map((b) => (state.head.type === 'branch' && state.head.ref === b ? `* ${b}` : `  ${b}`))
      .join('\n')
    return {
      ok: true,
      state,
      explanation: `Listed ${Object.keys(state.branches).length} branch(es).`,
      output: list,
    }
  }

  if (state.branches[name]) {
    return { ok: false, state, explanation: `Branch "${name}" already exists.`, error: `A branch named '${name}' already exists.` }
  }

  const headId = getHeadCommitId(state)
  if (!headId) {
    return {
      ok: false,
      state,
      explanation: 'Cannot create a branch before the first commit.',
      error: `fatal: not a valid object name: '${state.head.type === 'branch' ? state.head.ref : 'HEAD'}'`,
    }
  }

  const next = cloneState(state)
  next.branches[name] = headId
  return {
    ok: true,
    state: next,
    explanation: `Created branch "${name}" pointing at ${next.branches[name]}.`,
  }
}

export function handleSwitch(state: RepoState, parsed: ParsedCommand): CommandResult {
  const target = parsed.args[0]
  if (!target) {
    return { ok: false, state, explanation: 'Specify a branch or commit.', error: 'missing branch or commit argument' }
  }

  const next = cloneState(state)
  const headBefore = getHeadCommitId(next)

  if (parsed.flags.c || parsed.flags.b) {
    if (next.branches[target] || (next.head.type === 'branch' && next.head.ref === target)) {
      return { ok: false, state, explanation: `Branch "${target}" already exists.`, error: `branch '${target}' already exists` }
    }
    const startRef = parsed.args[1]
    const baseId = startRef ? resolveRef(next, startRef) : headBefore
    if (startRef && !baseId) {
      return { ok: false, state, explanation: `Could not find "${startRef}".`, error: `fatal: '${startRef}' is not a commit` }
    }
    if (baseId) {
      next.branches[target] = baseId
      syncWorkingTreeToCommit(next, baseId)
    }
    next.head = { type: 'branch', ref: target }
    next.reflog.push({
      id: `r${next.reflog.length + 1}`,
      headBefore,
      headAfter: baseId ?? '',
      command: startRef ? `git switch -c ${target} ${startRef}` : `git switch -c ${target}`,
      description: `Created and switched to branch ${target}`,
    })
    return {
      ok: true,
      state: next,
      explanation: `Created branch "${target}"${baseId ? ` at ${baseId}` : ''} and switched HEAD to it.`,
    }
  }

  if (next.branches[target]) {
    next.head = { type: 'branch', ref: target }
    const headAfter = next.branches[target]!
    syncWorkingTreeToCommit(next, headAfter)
    next.reflog.push({
      id: `r${next.reflog.length + 1}`,
      headBefore,
      headAfter,
      command: `git ${parsed.command} ${target}`,
      description: `Switched to branch ${target}`,
    })
    return {
      ok: true,
      state: next,
      explanation: `Switched HEAD to branch "${target}" (${headAfter}).`,
    }
  }

  const resolved = resolveRef(next, target)
  if (resolved) {
    next.head = { type: 'detached', commitId: resolved }
    syncWorkingTreeToCommit(next, resolved)
    next.reflog.push({
      id: `r${next.reflog.length + 1}`,
      headBefore,
      headAfter: resolved,
      command: `git ${parsed.command} ${target}`,
      description: `Detached HEAD at ${resolved}`,
    })
    return {
      ok: true,
      state: next,
      explanation: `HEAD is now detached at ${resolved}. Commits here won't belong to any branch until you create one.`,
    }
  }

  return { ok: false, state, explanation: `Could not find "${target}".`, error: `pathspec '${target}' did not match any branch or commit` }
}
