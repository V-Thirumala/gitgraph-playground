import { cloneState, getHeadCommitId, resolveRef } from '../store'
import type { CommandResult, ParsedCommand, RepoState } from '../types'

function collectAncestors(state: RepoState, startId: string): Set<string> {
  const visited = new Set<string>()
  const queue = [startId]
  while (queue.length > 0) {
    const id = queue.shift()!
    if (visited.has(id)) continue
    visited.add(id)
    const commit = state.commits[id]
    if (commit) queue.push(...commit.parentIds)
  }
  return visited
}

export function handleRebase(state: RepoState, parsed: ParsedCommand): CommandResult {
  const targetRef = parsed.args[0]
  if (!targetRef) {
    return { ok: false, state, explanation: 'Specify a target branch to rebase onto.', error: 'usage: git rebase <branch>' }
  }

  const targetId = resolveRef(state, targetRef)
  if (!targetId) {
    return { ok: false, state, explanation: `Target "${targetRef}" not found.`, error: `invalid upstream '${targetRef}'` }
  }

  const headId = getHeadCommitId(state)
  const targetAncestors = collectAncestors(state, targetId)

  const toReplay: string[] = []
  let cur: string | undefined = headId
  while (cur && !targetAncestors.has(cur)) {
    toReplay.unshift(cur)
    cur = state.commits[cur]?.parentIds[0]
  }

  if (toReplay.length === 0) {
    return { ok: true, state, explanation: `Current branch is already up to date with "${targetRef}".` }
  }

  const next = cloneState(state)
  let currentTip = targetId

  for (const origId of toReplay) {
    const orig = next.commits[origId]!
    const newId = `c${next.nextCommitNum}`
    next.nextCommitNum += 1
    next.commits[newId] = {
      id: newId,
      message: orig.message,
      parentIds: [currentTip],
      timestamp: Date.now(),
      tree: { ...orig.tree },
      copiedFromId: origId,
    }
    next.commitOrder.push(newId)
    currentTip = newId
  }

  if (next.head.type === 'branch') {
    next.branches[next.head.ref] = currentTip
  } else {
    next.head = { type: 'detached', commitId: currentTip }
  }

  next.reflog.push({
    id: `r${next.reflog.length + 1}`,
    headBefore: headId,
    headAfter: currentTip,
    command: `git rebase ${targetRef}`,
    description: `Rebased ${toReplay.length} commit(s) onto ${targetRef} (${targetId})`,
  })

  return {
    ok: true,
    state: next,
    explanation: `Rebased ${toReplay.length} commit(s) onto ${targetRef} (${targetId}). Original commits remain in reflog.`,
  }
}
