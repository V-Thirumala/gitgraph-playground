import { cloneState, getHeadCommitId, resolveRef } from '../store'
import type { CommandResult, ParsedCommand, RepoState } from '../types'

export function handleReset(state: RepoState, parsed: ParsedCommand): CommandResult {
  const targetRef = parsed.args[0] ?? 'HEAD'
  const targetId = resolveRef(state, targetRef)
  if (!targetId) {
    return { ok: false, state, explanation: `Could not resolve "${targetRef}".`, error: `ambiguous argument '${targetRef}': unknown revision` }
  }

  const mode = parsed.flags.soft ? 'soft' : parsed.flags.hard ? 'hard' : 'mixed'
  const next = cloneState(state)
  const headBefore = getHeadCommitId(next)

  if (next.head.type === 'branch') {
    next.branches[next.head.ref] = targetId
  } else {
    next.head = { type: 'detached', commitId: targetId }
  }

  if (mode === 'mixed') {
    const beforeTree = next.commits[headBefore]?.tree ?? {}
    const beforeContents = next.commits[headBefore]?.contents ?? {}
    const targetTree = next.commits[targetId]?.tree ?? {}
    const targetContents = next.commits[targetId]?.contents ?? {}
    for (const file of Object.keys(beforeTree)) {
      if (!(file in targetTree)) {
        if (next.workingTree[file] === 'deleted') {
          delete next.workingTree[file]
          delete next.workingContents?.[file]
        } else if (file in next.workingTree) {
          next.workingTree[file] = 'untracked'
        }
      }
    }
    for (const [file, stagedStatus] of Object.entries(next.stagingArea)) {
      if (stagedStatus === 'deleted') {
        if (file in targetTree) {
          next.workingTree[file] = 'deleted'
        } else {
          delete next.workingTree[file]
          delete next.workingContents?.[file]
        }
      } else if (next.workingTree[file] === 'deleted') {
        delete next.workingTree[file]
        delete next.workingContents?.[file]
      } else if (stagedStatus === 'added' || !(file in targetTree)) {
        next.workingTree[file] = 'untracked'
      } else {
        next.workingTree[file] = 'modified'
      }
    }
    for (const file of Object.keys(targetTree)) {
      if (!(file in next.workingTree)) {
        next.workingTree[file] = 'deleted'
      } else if (
        next.workingTree[file] === 'clean' &&
        (beforeTree[file] !== targetTree[file] || beforeContents[file] !== targetContents[file])
      ) {
        next.workingTree[file] = 'modified'
      }
    }
    next.stagingArea = {}
    next.stagedContents = {}
  } else if (mode === 'hard') {
    next.stagingArea = {}
    next.stagedContents = {}
    const restoredTree: Record<string, 'clean' | 'untracked'> = {}
    const restoredContents: Record<string, string> = {}
    const targetTree = next.commits[targetId]?.tree ?? {}
    const targetContents = next.commits[targetId]?.contents ?? {}
    for (const [file, status] of Object.entries(next.workingTree)) {
      if (status === 'untracked' && !(file in targetTree)) {
        restoredTree[file] = 'untracked'
        if (next.workingContents?.[file] !== undefined) {
          restoredContents[file] = next.workingContents[file]!
        }
      }
    }
    for (const file of Object.keys(targetTree)) {
      restoredTree[file] = 'clean'
      if (file in targetContents) {
        restoredContents[file] = targetContents[file]!
      }
    }
    next.workingTree = restoredTree
    next.workingContents = restoredContents
  }

  next.reflog.push({
    id: `r${next.reflog.length + 1}`,
    headBefore,
    headAfter: targetId,
    command: `git reset --${mode} ${targetRef}`,
    description: `Reset (${mode}) from ${headBefore} to ${targetId}`,
  })

  return {
    ok: true,
    state: next,
    explanation: `Reset (${mode}) HEAD from ${headBefore} to ${targetId}. Unreachable commits remain recoverable via reflog.`,
  }
}
