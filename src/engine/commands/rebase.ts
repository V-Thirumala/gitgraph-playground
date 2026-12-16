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

  return Object.keys(orig.tree).filter((f) => {
    if (!(f in tipTree)) return false
    const changedInOrig = !(f in origParentTree) || orig.tree[f] !== origParentTree[f]
    const changedInTip = !(f in origParentTree) || tipTree[f] !== origParentTree[f]
    return changedInOrig && changedInTip && tipTree[f] !== orig.tree[f]
  })
}

function buildRebaseConflictPreviews(
  state: RepoState,
  currentTipId: string,
  pausedCommitId: string,
  conflictFiles: string[],
): Record<string, string> {
  const tipContents = state.commits[currentTipId]?.contents ?? {}
  const origContents = state.commits[pausedCommitId]?.contents ?? {}
  const previews: Record<string, string> = {}
  for (const f of conflictFiles) {
    const ours = tipContents[f] ?? `// ${f} (HEAD)`
    const theirs = origContents[f] ?? `// ${f} (${pausedCommitId})`
    previews[f] = `<<<<<<< HEAD\n${ours}\n=======\n${theirs}\n>>>>>>> ${pausedCommitId}`
  }
  return previews
}

function replayCommit(
  next: RepoState,
  currentTip: string,
  origId: string,
  conflictFiles: string[] = [],
  strategy: 'ours' | 'theirs' | 'both' = 'theirs',
): string {
  const orig = next.commits[origId]!
  const origParent = orig.parentIds[0] ? next.commits[orig.parentIds[0]] : undefined
  const origParentTree = origParent?.tree ?? {}
  const origParentContents = origParent?.contents ?? {}
  const tipCommit = next.commits[currentTip]
  const newId = `c${next.nextCommitNum}`
  next.nextCommitNum += 1

  const mergedTree: Record<string, string> = { ...(tipCommit?.tree ?? {}) }
  const mergedContents: Record<string, string> = { ...(tipCommit?.contents ?? {}) }

  for (const file of Object.keys(orig.tree)) {
    const addedOrModified =
      !(file in origParentTree) ||
      orig.tree[file] !== origParentTree[file] ||
      orig.contents?.[file] !== origParentContents[file]
    if (addedOrModified) {
      mergedTree[file] = newId
      if (orig.contents?.[file] !== undefined) {
        mergedContents[file] = orig.contents[file]!
      } else {
        delete mergedContents[file]
      }
    }
  }
  for (const file of Object.keys(origParentTree)) {
    if (!(file in orig.tree)) {
      delete mergedTree[file]
      delete mergedContents[file]
    }
  }

  for (const f of conflictFiles) {
    if (strategy === 'ours') {
      if (tipCommit?.tree[f] !== undefined) mergedTree[f] = tipCommit.tree[f]!
      if (tipCommit?.contents?.[f] !== undefined) mergedContents[f] = tipCommit.contents[f]!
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
    message: orig.message,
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

    if (item.action === 'squash' && lastCreatedId && next.commits[lastCreatedId]) {
      next.commits[lastCreatedId]!.message = item.message
      next.commits[lastCreatedId]!.tree = {
        ...next.commits[lastCreatedId]!.tree,
        ...orig.tree,
      }
      if (orig.contents) {
        next.commits[lastCreatedId]!.contents = {
          ...(next.commits[lastCreatedId]!.contents ?? {}),
          ...orig.contents,
        }
      }
      continue
    }

    const newId = `c${next.nextCommitNum}`
    next.nextCommitNum += 1
    next.commits[newId] = {
      id: newId,
      message: item.message,
      parentIds: [currentTip],
      timestamp: Date.now(),
      tree: { ...orig.tree },
      ...(orig.contents ? { contents: { ...orig.contents } } : {}),
      copiedFromId: item.id,
    }
    next.commitOrder.push(newId)
    currentTip = newId
    lastCreatedId = newId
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
