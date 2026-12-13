import { cloneState, getHeadCommitId, resolveRef, syncWorkingTreeToCommit } from '../store'
import type { CommandResult, ParsedCommand, RepoState } from '../types'

function collectRange(state: RepoState, goodId: string, badId: string): string[] | null {
  const chain: string[] = []
  const visited = new Set<string>()
  let cur: string | undefined = badId
  while (cur && !visited.has(cur)) {
    visited.add(cur)
    if (cur === goodId) {
      return chain.reverse()
    }
    chain.push(cur)
    cur = state.commits[cur]?.parentIds[0]
  }
  return null
}

function stepBisect(next: RepoState): CommandResult {
  const b = next.bisect!
  if (!b.badId || !b.goodId) {
    return {
      ok: true,
      state: next,
      explanation: b.badId
        ? `Marked ${b.badId} as bad. Now mark a known good commit with "git bisect good <commit>".`
        : `Marked ${b.goodId} as good. Now mark a known bad commit with "git bisect bad <commit>".`,
    }
  }

  const range = collectRange(next, b.goodId, b.badId)
  if (!range || range.length === 0) {
    return {
      ok: false,
      state: next,
      explanation: `Invalid bisect range between ${b.goodId} (good) and ${b.badId} (bad).`,
      error: `fatal: '${b.goodId}' is not an ancestor of '${b.badId}'`,
    }
  }

  b.candidates = range
  if (range.length === 1) {
    const culprit = range[0]!
    const msg = next.commits[culprit]?.message ?? ''
    b.currentId = culprit
    next.head = { type: 'detached', commitId: culprit }
    syncWorkingTreeToCommit(next, culprit)
    return {
      ok: true,
      state: next,
      explanation: `Found it! ${culprit} ("${msg}") is the first bad commit. Run "git bisect reset" to return.`,
      output: `${culprit} is the first bad commit\n    ${msg}`,
    }
  }

  const midIdx = Math.floor((range.length - 1) / 2)
  const midId = range[midIdx]!
  b.currentId = midId
  next.head = { type: 'detached', commitId: midId }
  syncWorkingTreeToCommit(next, midId)

  const remaining = range.length - 1
  return {
    ok: true,
    state: next,
    explanation: `Bisecting: checked out ${midId} (${remaining} revision(s) left to test). Run "git bisect good" or "git bisect bad".`,
    output: `Bisecting: ${remaining} revisions left to test after this\n[${midId}] ${next.commits[midId]?.message ?? ''}`,
  }
}

export function handleBisect(state: RepoState, parsed: ParsedCommand): CommandResult {
  const sub = parsed.args[0]

  if (sub === 'start') {
    if (state.bisect) {
      return {
        ok: false,
        state,
        explanation: 'A bisect session is already active. Run "git bisect reset" first.',
        error: 'fatal: bisect already in progress',
      }
    }
    const headId = getHeadCommitId(state)
    if (!headId) {
      return { ok: false, state, explanation: 'No commits yet to bisect.', error: 'fatal: no commits yet' }
    }

    const next = cloneState(state)
    next.bisect = {
      originalHead: { ...state.head },
      candidates: [],
    }

    if (parsed.args[1] && parsed.args[2]) {
      const badId = resolveRef(next, parsed.args[1])
      const goodId = resolveRef(next, parsed.args[2])
      if (!badId || !goodId) {
        return {
          ok: false,
          state,
          explanation: 'Could not resolve bad or good commit.',
          error: `fatal: bad revision`,
        }
      }
      next.bisect.badId = badId
      next.bisect.goodId = goodId
      return stepBisect(next)
    }

    return {
      ok: true,
      state: next,
      explanation: 'Started git bisect. Mark commits with "git bisect bad" and "git bisect good <commit>".',
      output: 'status: waiting for both good and bad commits',
    }
  }

  if (!state.bisect) {
    return {
      ok: false,
      state,
      explanation: 'No bisect session active. Run "git bisect start" first.',
      error: 'You need to start by "git bisect start"',
    }
  }

  if (sub === 'reset') {
    const next = cloneState(state)
    const orig = next.bisect!.originalHead
    delete next.bisect
    next.head = orig
    const restoreId = orig.type === 'branch' ? (next.branches[orig.ref] ?? '') : orig.commitId
    if (restoreId) syncWorkingTreeToCommit(next, restoreId)
    return {
      ok: true,
      state: next,
      explanation: `Exited bisect and restored HEAD to ${orig.type === 'branch' ? orig.ref : orig.commitId}.`,
    }
  }

  if (sub === 'bad' || sub === 'good') {
    const ref = parsed.args[1] ?? 'HEAD'
    const commitId = resolveRef(state, ref)
    if (!commitId) {
      return { ok: false, state, explanation: `Could not resolve "${ref}".`, error: `fatal: bad revision '${ref}'` }
    }
    const next = cloneState(state)
    if (sub === 'bad') {
      next.bisect!.badId = commitId
    } else {
      next.bisect!.goodId = commitId
    }
    return stepBisect(next)
  }

  return {
    ok: false,
    state,
    explanation: 'Use "git bisect start", "git bisect bad", "git bisect good", or "git bisect reset".',
    error: `usage: git bisect [start|bad|good|reset]`,
  }
}
