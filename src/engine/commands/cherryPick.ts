import { cloneState, getHeadCommitId, resolveRef } from '../store'
import type { CommandResult, ParsedCommand, RepoState } from '../types'

export function handleCherryPick(state: RepoState, parsed: ParsedCommand): CommandResult {
  const targetRef = parsed.args[0]
  if (!targetRef) {
    return { ok: false, state, explanation: 'Specify a commit to cherry-pick.', error: 'usage: git cherry-pick <commit>' }
  }

  const targetId = resolveRef(state, targetRef)
  if (!targetId || !state.commits[targetId]) {
    return { ok: false, state, explanation: `Commit "${targetRef}" not found.`, error: `bad revision '${targetRef}'` }
  }

  const next = cloneState(state)
  const headId = getHeadCommitId(next)
  const orig = next.commits[targetId]!
  const newId = `c${next.nextCommitNum}`
  next.nextCommitNum += 1

  next.commits[newId] = {
    id: newId,
    message: orig.message,
    parentIds: headId ? [headId] : [],
    timestamp: Date.now(),
    tree: { ...(next.commits[headId]?.tree ?? {}), ...orig.tree },
    copiedFromId: targetId,
  }
  next.commitOrder.push(newId)

  if (next.head.type === 'branch') {
    next.branches[next.head.ref] = newId
  } else {
    next.head = { type: 'detached', commitId: newId }
  }

  next.reflog.push({
    id: `r${next.reflog.length + 1}`,
    headBefore: headId,
    headAfter: newId,
    command: `git cherry-pick ${targetRef}`,
    description: `Cherry-picked ${targetId} as ${newId}`,
  })

  return {
    ok: true,
    state: next,
    explanation: `Cherry-picked ${targetId} ("${orig.message}") onto current HEAD as ${newId}.`,
  }
}

export function handleRevert(state: RepoState, parsed: ParsedCommand): CommandResult {
  const targetRef = parsed.args[0]
  if (!targetRef) {
    return { ok: false, state, explanation: 'Specify a commit to revert.', error: 'usage: git revert <commit>' }
  }

  const targetId = resolveRef(state, targetRef)
  if (!targetId || !state.commits[targetId]) {
    return { ok: false, state, explanation: `Commit "${targetRef}" not found.`, error: `bad revision '${targetRef}'` }
  }

  const next = cloneState(state)
  const headId = getHeadCommitId(next)
  const orig = next.commits[targetId]!
  const newId = `c${next.nextCommitNum}`
  next.nextCommitNum += 1

  next.commits[newId] = {
    id: newId,
    message: `Revert "${orig.message}"`,
    parentIds: headId ? [headId] : [],
    timestamp: Date.now(),
    tree: { ...(next.commits[headId]?.tree ?? {}) },
  }
  next.commitOrder.push(newId)

  if (next.head.type === 'branch') {
    next.branches[next.head.ref] = newId
  } else {
    next.head = { type: 'detached', commitId: newId }
  }

  next.reflog.push({
    id: `r${next.reflog.length + 1}`,
    headBefore: headId,
    headAfter: newId,
    command: `git revert ${targetRef}`,
    description: `Reverted ${targetId} with new commit ${newId}`,
  })

  return {
    ok: true,
    state: next,
    explanation: `Created revert commit ${newId} undoing changes from ${targetId} without rewriting history.`,
  }
}
