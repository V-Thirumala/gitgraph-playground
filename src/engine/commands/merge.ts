import { cloneState, getHeadCommitId, resolveRef } from '../store'
import type { CommandResult, ParsedCommand, RepoState } from '../types'

function isAncestor(state: RepoState, ancestorId: string, descendantId: string): boolean {
  const visited = new Set<string>()
  const queue = [descendantId]
  while (queue.length > 0) {
    const id = queue.shift()!
    if (id === ancestorId) return true
    if (visited.has(id)) continue
    visited.add(id)
    const commit = state.commits[id]
    if (commit) {
      queue.push(...commit.parentIds)
    }
  }
  return false
}

export function applyMergeOrConflict(
  next: RepoState,
  headId: string,
  targetId: string,
  targetRef: string,
  commandLabel: string,
): CommandResult {
  const headTree = next.commits[headId]?.tree ?? {}
  const targetTree = next.commits[targetId]?.tree ?? {}
  const conflictingFiles = Object.keys(targetTree).filter(
    (f) => f in headTree && f !== 'README.md',
  )

  if (conflictingFiles.length > 0) {
    next.pendingConflict = {
      targetRef,
      targetId,
      files: conflictingFiles,
    }
    return {
      ok: true,
      state: next,
      explanation: `Merge conflict in ${conflictingFiles.join(', ')}! Resolve the conflict to complete the merge.`,
    }
  }

  const mergeId = `c${next.nextCommitNum}`
  next.nextCommitNum += 1
  next.commits[mergeId] = {
    id: mergeId,
    message: `Merge ${targetRef} into ${next.head.type === 'branch' ? next.head.ref : 'HEAD'}`,
    parentIds: headId ? [headId, targetId] : [targetId],
    timestamp: Date.now(),
    tree: { ...headTree, ...targetTree },
  }
  next.commitOrder.push(mergeId)

  if (next.head.type === 'branch') {
    next.branches[next.head.ref] = mergeId
  } else {
    next.head = { type: 'detached', commitId: mergeId }
  }

  next.reflog.push({
    id: `r${next.reflog.length + 1}`,
    headBefore: headId,
    headAfter: mergeId,
    command: commandLabel,
    description: `Created 3-way merge commit ${mergeId}`,
  })

  return {
    ok: true,
    state: next,
    explanation: `Created 3-way merge commit ${mergeId} combining ${headId || 'empty'} and ${targetId} (${targetRef}).`,
  }
}

export function handleMerge(state: RepoState, parsed: ParsedCommand): CommandResult {
  const targetRef = parsed.args[0]
  if (!targetRef) {
    return { ok: false, state, explanation: 'Specify a branch or commit to merge.', error: 'usage: git merge <branch>' }
  }

  const targetId = resolveRef(state, targetRef)
  if (!targetId) {
    return { ok: false, state, explanation: `Branch or commit "${targetRef}" not found.`, error: `merge: ${targetRef} - not something we can merge` }
  }

  const headId = getHeadCommitId(state)
  if (headId === targetId || isAncestor(state, targetId, headId)) {
    return { ok: true, state, explanation: `Already up to date with "${targetRef}".` }
  }

  const next = cloneState(state)

  if (isAncestor(next, headId, targetId) && !parsed.flags['no-ff']) {
    if (next.head.type === 'branch') {
      next.branches[next.head.ref] = targetId
    } else {
      next.head = { type: 'detached', commitId: targetId }
    }
    next.reflog.push({
      id: `r${next.reflog.length + 1}`,
      headBefore: headId,
      headAfter: targetId,
      command: `git merge ${targetRef}`,
      description: `Fast-forward merged ${targetRef} (${targetId})`,
    })
    return {
      ok: true,
      state: next,
      explanation: `Fast-forward merge: moved pointer from ${headId} to ${targetId} (${targetRef}).`,
    }
  }

  return applyMergeOrConflict(next, headId, targetId, targetRef, `git merge ${targetRef}`)
}

export function resolveMergeConflict(
  state: RepoState,
  strategy: 'ours' | 'theirs' | 'both',
): CommandResult {
  const conflict = state.pendingConflict
  if (!conflict) {
    return { ok: false, state, explanation: 'No pending merge conflict.' }
  }

  const next = cloneState(state)
  const headId = getHeadCommitId(next)
  const mergeId = `c${next.nextCommitNum}`
  next.nextCommitNum += 1

  next.commits[mergeId] = {
    id: mergeId,
    message: `Merge ${conflict.targetRef} into ${next.head.type === 'branch' ? next.head.ref : 'HEAD'} (${strategy})`,
    parentIds: [headId, conflict.targetId],
    timestamp: Date.now(),
    tree: { ...(next.commits[headId]?.tree ?? {}), ...(next.commits[conflict.targetId]?.tree ?? {}) },
  }
  next.commitOrder.push(mergeId)
  delete next.pendingConflict

  if (next.head.type === 'branch') {
    next.branches[next.head.ref] = mergeId
  } else {
    next.head = { type: 'detached', commitId: mergeId }
  }

  next.reflog.push({
    id: `r${next.reflog.length + 1}`,
    headBefore: headId,
    headAfter: mergeId,
    command: `git merge ${conflict.targetRef} (resolved: ${strategy})`,
    description: `Resolved conflict and created merge commit ${mergeId}`,
  })

  return {
    ok: true,
    state: next,
    explanation: `Resolved conflict (${strategy}) and created merge commit ${mergeId}.`,
  }
}
