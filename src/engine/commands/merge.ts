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

  const mergeId = `c${next.nextCommitNum}`
  next.nextCommitNum += 1
  next.commits[mergeId] = {
    id: mergeId,
    message: `Merge ${targetRef} into ${next.head.type === 'branch' ? next.head.ref : 'HEAD'}`,
    parentIds: [headId, targetId],
    timestamp: Date.now(),
    tree: { ...(next.commits[headId]?.tree ?? {}), ...(next.commits[targetId]?.tree ?? {}) },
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
    command: `git merge ${targetRef}`,
    description: `Created 3-way merge commit ${mergeId}`,
  })

  return {
    ok: true,
    state: next,
    explanation: `Created 3-way merge commit ${mergeId} combining ${headId} and ${targetId} (${targetRef}).`,
  }
}
