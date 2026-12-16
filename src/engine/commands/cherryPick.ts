import { cloneState, getHeadCommitId, resolveRef, syncWorkingTreeToCommit } from '../store'
import type { CommandResult, ParsedCommand, RepoState } from '../types'

function buildPatchConflict(
  kind: 'cherry-pick' | 'revert',
  targetRef: string,
  targetId: string,
  conflictFiles: string[],
  headContents: Record<string, string>,
  theirsTree: Record<string, string>,
  theirsContents: Record<string, string>,
) {
  const previews: Record<string, string> = {}
  for (const f of conflictFiles) {
    const ours = headContents[f] ?? `// ${f} (HEAD)`
    const theirs = theirsContents[f] ?? `// ${f} (${targetRef})`
    previews[f] = `<<<<<<< HEAD\n${ours}\n=======\n${theirs}\n>>>>>>> ${targetRef}`
  }
  return {
    targetRef,
    targetId,
    files: conflictFiles,
    previews,
    kind,
    theirsTree,
    theirsContents,
  }
}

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

  const origParent = orig.parentIds[0] ? next.commits[orig.parentIds[0]] : undefined
  const origParentTree = origParent?.tree ?? {}
  const origParentContents = origParent?.contents ?? {}
  const headTree = next.commits[headId]?.tree ?? {}
  const headContents = next.commits[headId]?.contents ?? {}
  const newTree = { ...headTree }
  const newContents = { ...headContents }
  const conflictFiles: string[] = []

  for (const file of Object.keys(orig.tree)) {
    const addedOrModified =
      !(file in origParentTree) ||
      orig.tree[file] !== origParentTree[file] ||
      orig.contents?.[file] !== origParentContents[file]
    if (addedOrModified) {
      const headChanged =
        file in headTree &&
        (!(file in origParentTree) ||
          headTree[file] !== origParentTree[file] ||
          headContents[file] !== origParentContents[file]) &&
        (headTree[file] !== orig.tree[file] || headContents[file] !== orig.contents?.[file])
      if (headChanged) {
        conflictFiles.push(file)
      }
      newTree[file] = newId
      if (orig.contents?.[file] !== undefined) {
        newContents[file] = orig.contents[file]!
      } else {
        delete newContents[file]
      }
    }
  }
  for (const file of Object.keys(origParentTree)) {
    if (!(file in orig.tree)) {
      if (
        file in headTree &&
        (headTree[file] !== origParentTree[file] || headContents[file] !== origParentContents[file])
      ) {
        conflictFiles.push(file)
      }
      delete newTree[file]
      delete newContents[file]
    }
  }

  if (conflictFiles.length > 0) {
    next.pendingConflict = buildPatchConflict(
      'cherry-pick',
      targetRef,
      targetId,
      conflictFiles,
      headContents,
      newTree,
      newContents,
    )
    return {
      ok: true,
      state: next,
      explanation: `Cherry-pick conflict in ${conflictFiles.join(', ')}! Resolve the conflict to complete the cherry-pick.`,
    }
  }

  next.nextCommitNum += 1

  next.commits[newId] = {
    id: newId,
    message: orig.message,
    parentIds: headId ? [headId] : [],
    timestamp: Date.now(),
    tree: newTree,
    ...(Object.keys(newContents).length > 0 ? { contents: newContents } : {}),
    copiedFromId: targetId,
  }
  next.commitOrder.push(newId)

  if (next.head.type === 'branch') {
    next.branches[next.head.ref] = newId
  } else {
    next.head = { type: 'detached', commitId: newId }
  }
  syncWorkingTreeToCommit(next, newId)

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

  const origParent = orig.parentIds[0] ? next.commits[orig.parentIds[0]] : undefined
  const origParentTree = origParent?.tree ?? {}
  const origParentContents = origParent?.contents ?? {}
  const headTree = next.commits[headId]?.tree ?? {}
  const headContents = next.commits[headId]?.contents ?? {}
  const newTree = { ...headTree }
  const newContents = { ...headContents }
  const conflictFiles: string[] = []

  for (const file of Object.keys(orig.tree)) {
    if (!(file in origParentTree)) {
      if (file in headTree && (headTree[file] !== orig.tree[file] || headContents[file] !== orig.contents?.[file])) {
        conflictFiles.push(file)
      }
      delete newTree[file]
      delete newContents[file]
    } else if (
      orig.tree[file] !== origParentTree[file] ||
      orig.contents?.[file] !== origParentContents[file]
    ) {
      if (file in headTree && (headTree[file] !== orig.tree[file] || headContents[file] !== orig.contents?.[file])) {
        conflictFiles.push(file)
      }
      newTree[file] = newId
      if (origParentContents[file] !== undefined) {
        newContents[file] = origParentContents[file]!
      } else {
        delete newContents[file]
      }
    }
  }
  for (const file of Object.keys(origParentTree)) {
    if (!(file in orig.tree)) {
      if (file in headTree) {
        conflictFiles.push(file)
      }
      newTree[file] = newId
      if (origParentContents[file] !== undefined) {
        newContents[file] = origParentContents[file]!
      } else {
        delete newContents[file]
      }
    }
  }

  if (conflictFiles.length > 0) {
    next.pendingConflict = buildPatchConflict(
      'revert',
      targetRef,
      targetId,
      conflictFiles,
      headContents,
      newTree,
      newContents,
    )
    return {
      ok: true,
      state: next,
      explanation: `Revert conflict in ${conflictFiles.join(', ')}! Resolve the conflict to complete the revert.`,
    }
  }

  next.nextCommitNum += 1

  next.commits[newId] = {
    id: newId,
    message: `Revert "${orig.message}"`,
    parentIds: headId ? [headId] : [],
    timestamp: Date.now(),
    tree: newTree,
    ...(Object.keys(newContents).length > 0 ? { contents: newContents } : {}),
  }
  next.commitOrder.push(newId)

  if (next.head.type === 'branch') {
    next.branches[next.head.ref] = newId
  } else {
    next.head = { type: 'detached', commitId: newId }
  }
  syncWorkingTreeToCommit(next, newId)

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
