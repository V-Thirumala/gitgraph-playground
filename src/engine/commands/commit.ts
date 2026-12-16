import { isFileIgnored } from '../ignore'
import { cloneState, getHeadCommitId } from '../store'
import type { CommandResult, ParsedCommand, RepoState } from '../types'

export function handleCommit(state: RepoState, parsed: ParsedCommand): CommandResult {
  const next = cloneState(state)
  const headCommitId = getHeadCommitId(next)
  const isAmend = Boolean(parsed.flags.amend)
  const allowEmpty = Boolean(parsed.flags['allow-empty'])

  if (isAmend && !headCommitId) {
    return {
      ok: false,
      state,
      explanation: 'Nothing to amend — no commits exist yet.',
      error: 'fatal: You have nothing to amend.',
    }
  }

  if (parsed.flags.a) {
    next.stagedContents = next.stagedContents ?? {}
    for (const [file, status] of Object.entries(next.workingTree)) {
      if (status === 'modified') {
        next.stagingArea[file] = 'modified'
        next.workingTree[file] = 'clean'
        if (next.workingContents?.[file] !== undefined) {
          next.stagedContents[file] = next.workingContents[file]!
        }
      } else if (status === 'deleted') {
        next.stagingArea[file] = 'deleted'
        delete next.workingTree[file]
        delete next.stagedContents[file]
      }
    }
  }

  if (Object.keys(next.stagingArea).length === 0 && !isAmend && !allowEmpty) {
    const hasDirty = Object.entries(next.workingTree).some(
      ([file, s]) => s !== 'clean' && !isFileIgnored(file, next.ignorePatterns, s),
    )
    if (hasDirty) {
      return {
        ok: false,
        state,
        explanation: 'Nothing staged for commit. Run "git add ." first (or "git commit -a" for modified tracked files).',
        error: 'no changes added to commit (use "git add" and/or "git commit -a")',
      }
    }
    return {
      ok: false,
      state,
      explanation: 'Nothing to commit — working tree is clean. Create or edit a file and stage it with "git add .", or pass "--allow-empty".',
      error: 'nothing to commit, working tree clean',
    }
  }

  if (parsed.flags.m === true || parsed.flags.message === true) {
    return {
      ok: false,
      state,
      explanation: 'Missing commit message after -m / --message.',
      error: 'error: switch `m` requires a value',
    }
  }

  const rawMsg = typeof parsed.flags.m === 'string'
    ? parsed.flags.m
    : typeof parsed.flags.message === 'string'
      ? parsed.flags.message
      : undefined

  const message = rawMsg !== undefined
    ? rawMsg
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
  const newContents = { ...(parentCommit?.contents ?? {}) }
  for (const [file, stagedStatus] of Object.entries(next.stagingArea)) {
    if (stagedStatus === 'deleted') {
      delete newTree[file]
      delete newContents[file]
      if (next.workingTree[file] === 'clean') {
        delete next.workingTree[file]
        delete next.workingContents?.[file]
      }
    } else {
      newTree[file] = newId
      if (next.stagedContents?.[file] !== undefined) {
        newContents[file] = next.stagedContents[file]!
      }
    }
  }

  next.commits[newId] = {
    id: newId,
    message,
    parentIds,
    timestamp: Date.now(),
    tree: newTree,
    ...(Object.keys(newContents).length > 0 ? { contents: newContents } : {}),
    ...(isAmend ? { copiedFromId: headCommitId } : {}),
  }
  next.commitOrder.push(newId)
  next.stagingArea = {}
  next.stagedContents = {}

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
