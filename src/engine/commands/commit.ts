import { cloneState, getHeadCommitId } from '../store'
import type { CommandResult, ParsedCommand, RepoState } from '../types'

export function handleCommit(state: RepoState, parsed: ParsedCommand): CommandResult {
  const next = cloneState(state)
  const headCommitId = getHeadCommitId(next)
  const isAmend = Boolean(parsed.flags.amend)
  const message = typeof parsed.flags.m === 'string'
    ? parsed.flags.m
    : isAmend
      ? (next.commits[headCommitId]?.message ?? 'Amended commit')
      : `Commit ${next.nextCommitNum}`

  const newId = `c${next.nextCommitNum}`
  next.nextCommitNum += 1

  const parentCommit = next.commits[headCommitId]
  const parentIds = isAmend
    ? [...(parentCommit?.parentIds ?? [])]
    : (headCommitId ? [headCommitId] : [])

  const newTree = { ...(parentCommit?.tree ?? {}) }
  for (const file of Object.keys(next.stagingArea)) {
    newTree[file] = 'clean'
  }

  next.commits[newId] = {
    id: newId,
    message,
    parentIds,
    timestamp: Date.now(),
    tree: newTree,
    ...(isAmend ? { copiedFromId: headCommitId } : {}),
  }
  next.commitOrder.push(newId)
  next.stagingArea = {}

  if (next.head.type === 'branch') {
    next.branches[next.head.ref] = newId
  } else {
    next.head = { type: 'detached', commitId: newId }
  }

  next.reflog.push({
    id: `r${next.reflog.length + 1}`,
    headBefore: headCommitId,
    headAfter: newId,
    command: isAmend ? `git commit --amend -m "${message}"` : `git commit -m "${message}"`,
    description: isAmend
      ? `Amended ${headCommitId} into ${newId} ("${message}")`
      : `Created commit ${newId} ("${message}")`,
  })

  return {
    ok: true,
    state: next,
    explanation: isAmend
      ? `Amended ${headCommitId} into new commit ${newId} ("${message}").`
      : `Created commit ${newId} ("${message}") with parent ${headCommitId || 'none'}.`,
  }
}
