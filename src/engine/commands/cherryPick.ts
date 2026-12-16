import { cloneState, getHeadCommitId, resolveRef, syncWorkingTreeToCommit } from '../store'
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

  const origParent = orig.parentIds[0] ? next.commits[orig.parentIds[0]] : undefined
  const origParentTree = origParent?.tree ?? {}
  const origParentContents = origParent?.contents ?? {}
  const newTree = { ...(next.commits[headId]?.tree ?? {}) }
  const newContents = { ...(next.commits[headId]?.contents ?? {}) }

  for (const file of Object.keys(orig.tree)) {
    const addedOrModified =
      !(file in origParentTree) ||
      orig.tree[file] !== origParentTree[file] ||
      orig.contents?.[file] !== origParentContents[file]
    if (addedOrModified) {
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
      delete newTree[file]
      delete newContents[file]
    }
  }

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
  next.nextCommitNum += 1

  const origParent = orig.parentIds[0] ? next.commits[orig.parentIds[0]] : undefined
  const origParentTree = origParent?.tree ?? {}
  const origParentContents = origParent?.contents ?? {}
  const newTree = { ...(next.commits[headId]?.tree ?? {}) }
  const newContents = { ...(next.commits[headId]?.contents ?? {}) }

  for (const file of Object.keys(orig.tree)) {
    if (!(file in origParentTree)) {
      delete newTree[file]
      delete newContents[file]
    } else if (
      orig.tree[file] !== origParentTree[file] ||
      orig.contents?.[file] !== origParentContents[file]
    ) {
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
      newTree[file] = newId
      if (origParentContents[file] !== undefined) {
        newContents[file] = origParentContents[file]!
      }
    }
  }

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
