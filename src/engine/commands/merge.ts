import { cloneState, getHeadCommitId, resolveRef, syncWorkingTreeToCommit } from '../store'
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

function findCommonAncestor(state: RepoState, idA: string, idB: string): string | null {
  if (!idA || !idB) return null
  const ancestorsA = new Set<string>()
  const queueA = [idA]
  while (queueA.length > 0) {
    const id = queueA.shift()!
    if (ancestorsA.has(id)) continue
    ancestorsA.add(id)
    const commit = state.commits[id]
    if (commit) queueA.push(...commit.parentIds)
  }

  const visitedB = new Set<string>()
  const queueB = [idB]
  while (queueB.length > 0) {
    const id = queueB.shift()!
    if (ancestorsA.has(id)) return id
    if (visitedB.has(id)) continue
    visitedB.add(id)
    const commit = state.commits[id]
    if (commit) queueB.push(...commit.parentIds)
  }
  return null
}

function buildThreeWayMerge(
  next: RepoState,
  headId: string,
  targetId: string,
): { mergedTree: Record<string, string>; mergedContents: Record<string, string> } {
  const headTree = next.commits[headId]?.tree ?? {}
  const targetTree = next.commits[targetId]?.tree ?? {}
  const baseId = findCommonAncestor(next, headId, targetId)
  const baseTree = baseId ? (next.commits[baseId]?.tree ?? {}) : {}
  const headContents = next.commits[headId]?.contents ?? {}
  const targetContents = next.commits[targetId]?.contents ?? {}
  const baseContents = baseId ? (next.commits[baseId]?.contents ?? {}) : {}

  const mergedTree: Record<string, string> = { ...headTree }
  const mergedContents: Record<string, string> = { ...headContents }

  for (const file of Object.keys(targetTree)) {
    const changedInTarget =
      !(file in baseTree) ||
      targetTree[file] !== baseTree[file] ||
      targetContents[file] !== baseContents[file]
    if (changedInTarget) {
      mergedTree[file] = targetTree[file]!
      if (targetContents[file] !== undefined) {
        mergedContents[file] = targetContents[file]!
      } else {
        delete mergedContents[file]
      }
    }
  }
  for (const file of Object.keys(baseTree)) {
    const deletedInTarget = !(file in targetTree)
    const untouchedInHead = headTree[file] === baseTree[file] && headContents[file] === baseContents[file]
    if (deletedInTarget && untouchedInHead) {
      delete mergedTree[file]
      delete mergedContents[file]
    }
  }

  return { mergedTree, mergedContents }
}

function findConflictingFiles(
  state: RepoState,
  headId: string,
  targetId: string,
): string[] {
  const headTree = state.commits[headId]?.tree ?? {}
  const targetTree = state.commits[targetId]?.tree ?? {}
  const baseId = findCommonAncestor(state, headId, targetId)
  const baseTree = baseId ? (state.commits[baseId]?.tree ?? {}) : {}

  const allFiles = new Set([...Object.keys(headTree), ...Object.keys(targetTree)])
  const conflicts: string[] = []

  for (const f of allFiles) {
    const inHead = f in headTree
    const inTarget = f in targetTree
    const inBase = f in baseTree

    if (inHead && inTarget) {
      if (
        !inBase ||
        (headTree[f] !== baseTree[f] && targetTree[f] !== baseTree[f] && headTree[f] !== targetTree[f])
      ) {
        conflicts.push(f)
      }
    } else if (inBase) {
      // Modify/delete or delete/modify conflict
      if ((inHead && headTree[f] !== baseTree[f]) || (inTarget && targetTree[f] !== baseTree[f])) {
        conflicts.push(f)
      }
    }
  }

  return conflicts
}

function buildConflictPreviews(
  state: RepoState,
  headId: string,
  targetId: string,
  targetRef: string,
  conflictingFiles: string[],
): Record<string, string> {
  const headTree = state.commits[headId]?.tree ?? {}
  const targetTree = state.commits[targetId]?.tree ?? {}
  const headContents = state.commits[headId]?.contents ?? {}
  const targetContents = state.commits[targetId]?.contents ?? {}
  const previews: Record<string, string> = {}
  for (const f of conflictingFiles) {
    const ours = f in headTree ? (headContents[f] ?? `// ${f} (HEAD)`) : '(deleted)'
    const theirs = f in targetTree ? (targetContents[f] ?? `// ${f} (${targetRef})`) : '(deleted)'
    previews[f] = `<<<<<<< HEAD\n${ours}\n=======\n${theirs}\n>>>>>>> ${targetRef}`
  }
  return previews
}

function stageSquashChanges(
  next: RepoState,
  headId: string,
  mergedTree: Record<string, string>,
  mergedContents: Record<string, string>,
): number {
  const headTree = next.commits[headId]?.tree ?? {}
  const headContents = next.commits[headId]?.contents ?? {}
  next.stagedContents = next.stagedContents ?? {}
  next.workingContents = next.workingContents ?? {}

  let stagedCount = 0
  for (const [file, val] of Object.entries(mergedTree)) {
    const inHead = file in headTree
    const changed = !inHead || headTree[file] !== val || headContents[file] !== mergedContents[file]
    if (!changed) continue
    next.stagingArea[file] = inHead ? 'modified' : 'added'
    next.workingTree[file] = 'clean'
    if (mergedContents[file] !== undefined) {
      next.stagedContents[file] = mergedContents[file]!
      next.workingContents[file] = mergedContents[file]!
    } else {
      delete next.stagedContents[file]
      delete next.workingContents[file]
    }
    stagedCount++
  }
  for (const file of Object.keys(headTree)) {
    if (!(file in mergedTree)) {
      next.stagingArea[file] = 'deleted'
      delete next.workingTree[file]
      delete next.workingContents[file]
      delete next.stagedContents[file]
      stagedCount++
    }
  }
  return stagedCount
}

export function applyMergeOrConflict(
  next: RepoState,
  headId: string,
  targetId: string,
  targetRef: string,
  commandLabel: string,
): CommandResult {
  const conflictingFiles = findConflictingFiles(next, headId, targetId)

  if (conflictingFiles.length > 0) {
    next.pendingConflict = {
      targetRef,
      targetId,
      files: conflictingFiles,
      previews: buildConflictPreviews(next, headId, targetId, targetRef, conflictingFiles),
    }
    return {
      ok: true,
      state: next,
      explanation: `Merge conflict in ${conflictingFiles.join(', ')}! Resolve the conflict to complete the merge.`,
    }
  }

  const mergeId = `c${next.nextCommitNum}`
  next.nextCommitNum += 1
  const { mergedTree, mergedContents } = buildThreeWayMerge(next, headId, targetId)

  next.commits[mergeId] = {
    id: mergeId,
    message: `Merge ${targetRef} into ${next.head.type === 'branch' ? next.head.ref : 'HEAD'}`,
    parentIds: headId ? [headId, targetId] : [targetId],
    timestamp: Date.now(),
    tree: mergedTree,
    ...(Object.keys(mergedContents).length > 0 ? { contents: mergedContents } : {}),
  }
  next.commitOrder.push(mergeId)

  if (next.head.type === 'branch') {
    next.branches[next.head.ref] = mergeId
  } else {
    next.head = { type: 'detached', commitId: mergeId }
  }
  syncWorkingTreeToCommit(next, mergeId)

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

  if (parsed.flags.squash) {
    const conflictingFiles = findConflictingFiles(next, headId, targetId)
    if (conflictingFiles.length > 0) {
      next.pendingConflict = {
        targetRef,
        targetId,
        files: conflictingFiles,
        previews: buildConflictPreviews(next, headId, targetId, targetRef, conflictingFiles),
        kind: 'squash',
      }
      return {
        ok: true,
        state: next,
        explanation: `Squash merge conflict in ${conflictingFiles.join(', ')}! Resolve the conflict to stage the squashed changes.`,
      }
    }

    const { mergedTree, mergedContents } = buildThreeWayMerge(next, headId, targetId)
    const stagedCount = stageSquashChanges(next, headId, mergedTree, mergedContents)

    return {
      ok: true,
      state: next,
      explanation: `Squash merge: staged ${stagedCount} file change(s) from "${targetRef}" without committing. Run "git commit" to create a single commit.`,
      output: `Squash commit -- not updating HEAD\nAutomatic squash went well; stopped before committing as requested`,
    }
  }

  if (isAncestor(next, headId, targetId) && !parsed.flags['no-ff']) {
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
  const headTree = next.commits[headId]?.tree ?? {}
  const headContents = next.commits[headId]?.contents ?? {}

  if (conflict.kind === 'squash') {
    const targetTree = next.commits[conflict.targetId]?.tree ?? {}
    const targetContents = next.commits[conflict.targetId]?.contents ?? {}
    const { mergedTree, mergedContents } = buildThreeWayMerge(next, headId, conflict.targetId)
    for (const f of conflict.files) {
      if (strategy === 'ours') {
        if (f in headTree) mergedTree[f] = headTree[f]!
        else delete mergedTree[f]
        if (headContents[f] !== undefined) mergedContents[f] = headContents[f]!
        else delete mergedContents[f]
      } else if (strategy === 'theirs') {
        if (f in targetTree) mergedTree[f] = targetTree[f]!
        else delete mergedTree[f]
        if (targetContents[f] !== undefined) mergedContents[f] = targetContents[f]!
        else delete mergedContents[f]
      } else {
        mergedTree[f] = 'squash-merged'
        const combined = `${headContents[f] ?? ''}\n${targetContents[f] ?? ''}`.trim()
        if (combined) mergedContents[f] = combined
        else delete mergedContents[f]
      }
    }
    delete next.pendingConflict
    const stagedCount = stageSquashChanges(next, headId, mergedTree, mergedContents)
    return {
      ok: true,
      state: next,
      explanation: `Resolved squash merge conflict (${strategy}) and staged ${stagedCount} change(s). Run "git commit" to finish.`,
    }
  }

  const mergeId = `c${next.nextCommitNum}`
  next.nextCommitNum += 1

  if (conflict.kind === 'cherry-pick' || conflict.kind === 'revert') {
    const theirsTree = conflict.theirsTree ?? {}
    const theirsContents = conflict.theirsContents ?? {}
    const mergedTree: Record<string, string> = { ...theirsTree }
    const mergedContents: Record<string, string> = { ...theirsContents }

    for (const f of conflict.files) {
      if (strategy === 'ours') {
        if (f in headTree) {
          mergedTree[f] = headTree[f]!
        } else {
          delete mergedTree[f]
        }
        if (headContents[f] !== undefined) {
          mergedContents[f] = headContents[f]!
        } else {
          delete mergedContents[f]
        }
      } else if (strategy === 'both') {
        mergedTree[f] = mergeId
        const combined = `${headContents[f] ?? ''}\n${theirsContents[f] ?? ''}`.trim()
        if (combined) {
          mergedContents[f] = combined
        } else {
          delete mergedContents[f]
        }
      }
    }

    const orig = next.commits[conflict.targetId]
    const message =
      conflict.kind === 'cherry-pick'
        ? (orig?.message ?? `Cherry-pick ${conflict.targetRef} (${strategy})`)
        : `Revert "${orig?.message ?? conflict.targetRef}"`

    next.commits[mergeId] = {
      id: mergeId,
      message,
      parentIds: headId ? [headId] : [],
      timestamp: Date.now(),
      tree: mergedTree,
      ...(Object.keys(mergedContents).length > 0 ? { contents: mergedContents } : {}),
      ...(conflict.kind === 'cherry-pick' ? { copiedFromId: conflict.targetId } : {}),
    }
    next.commitOrder.push(mergeId)
    delete next.pendingConflict

    if (next.head.type === 'branch') {
      next.branches[next.head.ref] = mergeId
    } else {
      next.head = { type: 'detached', commitId: mergeId }
    }
    syncWorkingTreeToCommit(next, mergeId)

    next.reflog.push({
      id: `r${next.reflog.length + 1}`,
      headBefore: headId,
      headAfter: mergeId,
      command: `git ${conflict.kind} ${conflict.targetRef} (resolved: ${strategy})`,
      description: `Resolved ${conflict.kind} conflict and created commit ${mergeId}`,
    })

    return {
      ok: true,
      state: next,
      explanation: `Resolved ${conflict.kind} conflict (${strategy}) and created commit ${mergeId}.`,
    }
  }

  const targetTree = next.commits[conflict.targetId]?.tree ?? {}
  const targetContents = next.commits[conflict.targetId]?.contents ?? {}
  const { mergedTree, mergedContents } = buildThreeWayMerge(next, headId, conflict.targetId)

  for (const f of conflict.files) {
    if (strategy === 'ours') {
      if (f in headTree) {
        mergedTree[f] = headTree[f]!
      } else {
        delete mergedTree[f]
      }
      if (headContents[f] !== undefined) {
        mergedContents[f] = headContents[f]!
      } else {
        delete mergedContents[f]
      }
    } else if (strategy === 'theirs') {
      if (f in targetTree) {
        mergedTree[f] = targetTree[f]!
      } else {
        delete mergedTree[f]
      }
      if (targetContents[f] !== undefined) {
        mergedContents[f] = targetContents[f]!
      } else {
        delete mergedContents[f]
      }
    } else {
      mergedTree[f] = mergeId
      const combined = `${headContents[f] ?? ''}\n${targetContents[f] ?? ''}`.trim()
      if (combined) {
        mergedContents[f] = combined
      } else {
        delete mergedContents[f]
      }
    }
  }

  delete next.pendingConflict

  next.commits[mergeId] = {
    id: mergeId,
    message: `Merge ${conflict.targetRef} into ${next.head.type === 'branch' ? next.head.ref : 'HEAD'} (${strategy})`,
    parentIds: [headId, conflict.targetId],
    timestamp: Date.now(),
    tree: mergedTree,
    ...(Object.keys(mergedContents).length > 0 ? { contents: mergedContents } : {}),
  }
  next.commitOrder.push(mergeId)

  if (next.head.type === 'branch') {
    next.branches[next.head.ref] = mergeId
  } else {
    next.head = { type: 'detached', commitId: mergeId }
  }
  syncWorkingTreeToCommit(next, mergeId)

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
