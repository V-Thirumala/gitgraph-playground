import { cloneState, getHeadCommitId, resolveRef, syncWorkingTreeToCommit } from '../store'
import type { CommandResult, CommitNode, ParsedCommand, RepoState } from '../types'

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

function findRebaseConflicts(state: RepoState, currentTipId: string, origId: string): string[] {
  const tipTree = state.commits[currentTipId]?.tree ?? {}
  const orig = state.commits[origId]
  if (!orig) return []
  const origParentTree = orig.parentIds[0] ? (state.commits[orig.parentIds[0]]?.tree ?? {}) : {}

  const allFiles = new Set([...Object.keys(orig.tree), ...Object.keys(origParentTree)])
  const conflicts: string[] = []

  for (const f of allFiles) {
    const inOrig = f in orig.tree
    const inTip = f in tipTree
    const inParent = f in origParentTree

    if (inOrig && inTip) {
      const changedInOrig = !inParent || orig.tree[f] !== origParentTree[f]
      const changedInTip = !inParent || tipTree[f] !== origParentTree[f]
      if (changedInOrig && changedInTip && tipTree[f] !== orig.tree[f]) {
        conflicts.push(f)
      }
    } else if (inParent) {
      if ((inOrig && !inTip && orig.tree[f] !== origParentTree[f]) || (!inOrig && inTip && tipTree[f] !== origParentTree[f])) {
        conflicts.push(f)
      }
    }
  }

  return conflicts
}

function buildRebaseConflictPreviews(
  state: RepoState,
  currentTipId: string,
  pausedCommitId: string,
  conflictFiles: string[],
): Record<string, string> {
  const tipTree = state.commits[currentTipId]?.tree ?? {}
  const origTree = state.commits[pausedCommitId]?.tree ?? {}
  const tipContents = state.commits[currentTipId]?.contents ?? {}
  const origContents = state.commits[pausedCommitId]?.contents ?? {}
  const previews: Record<string, string> = {}
  for (const f of conflictFiles) {
    const ours = f in tipTree ? (tipContents[f] ?? `// ${f} (HEAD)`) : '(deleted)'
    const theirs = f in origTree ? (origContents[f] ?? `// ${f} (${pausedCommitId})`) : '(deleted)'
    previews[f] = `<<<<<<< HEAD\n${ours}\n=======\n${theirs}\n>>>>>>> ${pausedCommitId}`
  }
  return previews
}

function applyCommitDiff(
  targetTree: Record<string, string>,
  targetContents: Record<string, string>,
  orig: CommitNode,
  origParent: CommitNode | undefined,
  commitIdForUpdates: string,
): void {
  const origParentTree = origParent?.tree ?? {}
  const origParentContents = origParent?.contents ?? {}

  for (const file of Object.keys(orig.tree)) {
    const addedOrModified =
      !(file in origParentTree) ||
      orig.tree[file] !== origParentTree[file] ||
      orig.contents?.[file] !== origParentContents[file]
    if (addedOrModified) {
      targetTree[file] = commitIdForUpdates
      if (orig.contents?.[file] !== undefined) {
        targetContents[file] = orig.contents[file]!
      } else {
        delete targetContents[file]
      }
    }
  }
  for (const file of Object.keys(origParentTree)) {
    if (!(file in orig.tree)) {
      delete targetTree[file]
      delete targetContents[file]
    }
  }
}

function replayCommit(
  next: RepoState,
  currentTip: string,
  origId: string,
  conflictFiles: string[] = [],
  strategy: 'ours' | 'theirs' | 'both' = 'theirs',
  messageOverride?: string,
): string {
  const orig = next.commits[origId]!
  const origParent = orig.parentIds[0] ? next.commits[orig.parentIds[0]] : undefined
  const tipCommit = next.commits[currentTip]
  const newId = `c${next.nextCommitNum}`
  next.nextCommitNum += 1

  const mergedTree: Record<string, string> = { ...(tipCommit?.tree ?? {}) }
  const mergedContents: Record<string, string> = { ...(tipCommit?.contents ?? {}) }

  applyCommitDiff(mergedTree, mergedContents, orig, origParent, newId)

  for (const f of conflictFiles) {
    if (strategy === 'ours') {
      if (tipCommit?.tree[f] !== undefined) {
        mergedTree[f] = tipCommit.tree[f]!
      } else {
        delete mergedTree[f]
      }
      if (tipCommit?.contents?.[f] !== undefined) {
        mergedContents[f] = tipCommit.contents[f]!
      } else {
        delete mergedContents[f]
      }
    } else if (strategy === 'both') {
      mergedTree[f] = newId
      const oursText = tipCommit?.contents?.[f] ?? ''
      const theirsText = orig.contents?.[f] ?? ''
      if (oursText || theirsText) {
        mergedContents[f] = `${oursText}\n${theirsText}`.trim()
      }
    }
  }

  next.commits[newId] = {
    id: newId,
    message: messageOverride ?? orig.message,
    parentIds: [currentTip],
    timestamp: Date.now(),
    tree: mergedTree,
    ...(Object.keys(mergedContents).length > 0 ? { contents: mergedContents } : {}),
    copiedFromId: origId,
  }
  next.commitOrder.push(newId)
  return newId
}

function continueRebaseFromConflict(
  state: RepoState,
  strategy: 'ours' | 'theirs' | 'both' = 'theirs',
  commandLabel = 'git rebase --continue',
): CommandResult {
  const pending = state.pendingRebaseConflict
  if (!pending) {
    return { ok: false, state, explanation: 'No rebase in progress.', error: 'fatal: No rebase in progress?' }
  }
  const next = cloneState(state)
  let currentTip = replayCommit(next, pending.currentTip, pending.pausedCommitId, pending.conflictFiles, strategy)

  for (let i = 0; i < pending.remainingIds.length; i++) {
    const nextOrigId = pending.remainingIds[i]!
    const conflicts = findRebaseConflicts(next, currentTip, nextOrigId)
    if (conflicts.length > 0) {
      next.pendingRebaseConflict = {
        targetRef: pending.targetRef,
        currentTip,
        pausedCommitId: nextOrigId,
        remainingIds: pending.remainingIds.slice(i + 1),
        conflictFiles: conflicts,
        previews: buildRebaseConflictPreviews(next, currentTip, nextOrigId, conflicts),
        originalHead: pending.originalHead,
      }
      return {
        ok: true,
        state: next,
        explanation: `Rebase conflict in ${conflicts.join(', ')}! Resolve or run "git rebase --continue" / "--abort".`,
      }
    }
    currentTip = replayCommit(next, currentTip, nextOrigId)
  }

  delete next.pendingRebaseConflict
  if (next.head.type === 'branch') {
    next.branches[next.head.ref] = currentTip
  } else {
    next.head = { type: 'detached', commitId: currentTip }
  }
  syncWorkingTreeToCommit(next, currentTip)
  next.reflog.push({
    id: `r${next.reflog.length + 1}`,
    headBefore: pending.originalHead,
    headAfter: currentTip,
    command: commandLabel,
    description: `Completed rebase onto ${pending.targetRef}`,
  })
  return {
    ok: true,
    state: next,
    explanation: `Completed rebase onto ${pending.targetRef}.`,
  }
}

export function resolveRebaseConflict(
  state: RepoState,
  strategy: 'ours' | 'theirs' | 'both',
): CommandResult {
  return continueRebaseFromConflict(state, strategy, `git rebase (resolved: ${strategy})`)
}

export function handleRebase(state: RepoState, parsed: ParsedCommand): CommandResult {
  if (parsed.flags.abort) {
    const pending = state.pendingRebaseConflict
    if (!pending) {
      return { ok: false, state, explanation: 'No rebase in progress.', error: 'fatal: No rebase in progress?' }
    }
    const next = cloneState(state)
    if (next.head.type === 'branch') {
      next.branches[next.head.ref] = pending.originalHead
    } else {
      next.head = { type: 'detached', commitId: pending.originalHead }
    }
    delete next.pendingRebaseConflict
    syncWorkingTreeToCommit(next, pending.originalHead)
    return {
      ok: true,
      state: next,
      explanation: `Aborted rebase and restored HEAD to ${pending.originalHead}.`,
    }
  }

  if (parsed.flags.continue) {
    return continueRebaseFromConflict(state, 'theirs', 'git rebase --continue')
  }

  const targetRef = parsed.args[0]
  if (!targetRef) {
    return { ok: false, state, explanation: 'Specify a target branch to rebase onto.', error: 'usage: git rebase <branch>' }
  }

  const targetId = resolveRef(state, targetRef)
  if (!targetId) {
    return { ok: false, state, explanation: `Target "${targetRef}" not found.`, error: `invalid upstream '${targetRef}'` }
  }

  const headId = getHeadCommitId(state)
  if (headId && collectAncestors(state, headId).has(targetId)) {
    return { ok: true, state, explanation: `Current branch is already up to date with "${targetRef}".` }
  }
  const targetAncestors = collectAncestors(state, targetId)

  const toReplay: string[] = []
  let cur: string | undefined = headId
  while (cur && !targetAncestors.has(cur)) {
    toReplay.unshift(cur)
    cur = state.commits[cur]?.parentIds[0]
  }

  if (toReplay.length === 0) {
    if (headId !== targetId) {
      const next = cloneState(state)
      if (next.head.type === 'branch') {
        next.branches[next.head.ref] = targetId
      } else {
        next.head = { type: 'detached', commitId: targetId }
      }
      syncWorkingTreeToCommit(next, targetId)
      next.reflog.push({
        id: `r${next.reflog.length + 1}`,
        headBefore: headId,
        headAfter: targetId,
        command: `git rebase ${targetRef}`,
        description: `Fast-forwarded to ${targetRef} (${targetId})`,
      })
      return {
        ok: true,
        state: next,
        explanation: `Fast-forwarded current branch to ${targetRef} (${targetId}).`,
      }
    }
    return { ok: true, state, explanation: `Current branch is already up to date with "${targetRef}".` }
  }

  const next = cloneState(state)
  let currentTip = targetId

  for (let i = 0; i < toReplay.length; i++) {
    const origId = toReplay[i]!
    const conflicts = findRebaseConflicts(next, currentTip, origId)
    if (conflicts.length > 0) {
      next.pendingRebaseConflict = {
        targetRef,
        currentTip,
        pausedCommitId: origId,
        remainingIds: toReplay.slice(i + 1),
        conflictFiles: conflicts,
        previews: buildRebaseConflictPreviews(next, currentTip, origId, conflicts),
        originalHead: headId,
      }
      return {
        ok: true,
        state: next,
        explanation: `Rebase paused due to conflict in ${conflicts.join(', ')}. Run "git rebase --continue" or "git rebase --abort".`,
      }
    }
    currentTip = replayCommit(next, currentTip, origId)
  }

  if (next.head.type === 'branch') {
    next.branches[next.head.ref] = currentTip
  } else {
    next.head = { type: 'detached', commitId: currentTip }
  }
  syncWorkingTreeToCommit(next, currentTip)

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

export interface InteractiveRebaseItem {
  id: string
  action: 'pick' | 'squash' | 'reword' | 'drop'
  message: string
}

export function getRebasePlan(state: RepoState, targetRef: string): InteractiveRebaseItem[] {
  const targetId = resolveRef(state, targetRef)
  if (!targetId) return []
  const headId = getHeadCommitId(state)
  const targetAncestors = collectAncestors(state, targetId)

  const items: InteractiveRebaseItem[] = []
  let cur: string | undefined = headId
  while (cur && !targetAncestors.has(cur)) {
    const c: CommitNode | undefined = state.commits[cur]
    if (c) {
      items.unshift({ id: c.id, action: 'pick', message: c.message })
    }
    cur = c?.parentIds[0]
  }
  return items
}

export function applyInteractiveRebase(
  state: RepoState,
  targetRef: string,
  items: InteractiveRebaseItem[],
): CommandResult {
  const targetId = resolveRef(state, targetRef)
  if (!targetId) {
    return { ok: false, state, explanation: `Target "${targetRef}" not found.` }
  }

  const next = cloneState(state)
  const headBefore = getHeadCommitId(next)
  let currentTip = targetId
  let lastCreatedId: string | null = null

  for (const item of items) {
    if (item.action === 'drop') continue
    const orig = next.commits[item.id]
    if (!orig) continue

    if (item.action === 'squash') {
      if (!lastCreatedId || !next.commits[lastCreatedId]) {
        return {
          ok: false,
          state,
          explanation: 'Cannot squash the first commit — pick or reword a commit before squashing.',
          error: 'fatal: cannot squash without a previous commit',
        }
      }
      const targetCommit = next.commits[lastCreatedId]!
      const origParent = orig.parentIds[0] ? next.commits[orig.parentIds[0]] : undefined
      const squashedContents = { ...(targetCommit.contents ?? {}) }
      applyCommitDiff(targetCommit.tree, squashedContents, orig, origParent, lastCreatedId)
      targetCommit.message = item.message
      if (Object.keys(squashedContents).length > 0) {
        targetCommit.contents = squashedContents
      } else {
        delete targetCommit.contents
      }
      continue
    }

    currentTip = replayCommit(next, currentTip, item.id, [], 'theirs', item.message)
    lastCreatedId = currentTip
  }

  if (next.head.type === 'branch') {
    next.branches[next.head.ref] = currentTip
  } else {
    next.head = { type: 'detached', commitId: currentTip }
  }
  syncWorkingTreeToCommit(next, currentTip)

  next.reflog.push({
    id: `r${next.reflog.length + 1}`,
    headBefore,
    headAfter: currentTip,
    command: `git rebase -i ${targetRef}`,
    description: `Interactive rebase onto ${targetRef} (${targetId})`,
  })

  return {
    ok: true,
    state: next,
    explanation: `Completed interactive rebase onto ${targetRef}.`,
  }
}
