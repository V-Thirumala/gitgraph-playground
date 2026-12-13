import { cloneState, getHeadCommitId, resolveRef, syncWorkingTreeToCommit } from '../store'
import type { CommandResult, ParsedCommand, RepoState } from '../types'

export function handleBranch(state: RepoState, parsed: ParsedCommand): CommandResult {
  const name = parsed.args[0]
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

  if (parsed.flags.d || parsed.flags.D) {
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
    if (headBefore) {
      next.branches[target] = headBefore
    }
    next.head = { type: 'branch', ref: target }
    next.reflog.push({
      id: `r${next.reflog.length + 1}`,
      headBefore,
      headAfter: headBefore,
      command: `git switch -c ${target}`,
      description: `Created and switched to branch ${target}`,
    })
    return {
      ok: true,
      state: next,
      explanation: `Created branch "${target}" at ${headBefore} and switched HEAD to it.`,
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
