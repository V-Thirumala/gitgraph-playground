import { isFileIgnored } from '../ignore'
import { resolveRef } from '../store'
import type { CommandResult, ParsedCommand, RepoState } from '../types'

export interface TreeDiffEntry {
  file: string
  status: 'added' | 'modified' | 'deleted'
}

export function diffTrees(
  baseTree: Record<string, string>,
  targetTree: Record<string, string>,
): TreeDiffEntry[] {
  const allFiles = Array.from(
    new Set([...Object.keys(baseTree), ...Object.keys(targetTree)]),
  ).sort()

  const entries: TreeDiffEntry[] = []
  for (const file of allFiles) {
    const inBase = file in baseTree
    const inTarget = file in targetTree
    if (!inBase && inTarget) {
      entries.push({ file, status: 'added' })
    } else if (inBase && !inTarget) {
      entries.push({ file, status: 'deleted' })
    } else if (baseTree[file] !== targetTree[file]) {
      entries.push({ file, status: 'modified' })
    }
  }
  return entries
}

function diffLines(oldText: string, newText: string): string[] {
  const oldLines = oldText ? oldText.split('\n') : []
  const newLines = newText ? newText.split('\n') : []
  const hunks: string[] = []
  const maxLen = Math.max(oldLines.length, newLines.length)
  for (let i = 0; i < maxLen; i++) {
    const o = oldLines[i]
    const n = newLines[i]
    if (o === n) continue
    if (o !== undefined) hunks.push(`    - ${o}`)
    if (n !== undefined) hunks.push(`    + ${n}`)
  }
  return hunks
}

function formatDiffEntries(
  entries: TreeDiffEntry[],
  baseContents?: Record<string, string>,
  targetContents?: Record<string, string>,
): string {
  if (entries.length === 0) return '  (no file changes)'
  return entries
    .map((e) => {
      const symbol = e.status === 'added' ? '+' : e.status === 'deleted' ? '-' : '~'
      const header = `  ${symbol} ${e.file}`
      const oldText = baseContents?.[e.file]
      const newText = targetContents?.[e.file]
      if (oldText !== undefined || newText !== undefined) {
        const hunks = diffLines(oldText ?? '', newText ?? '')
        if (hunks.length > 0) {
          return `${header}\n${hunks.join('\n')}`
        }
      }
      return header
    })
    .join('\n')
}

export function handleLog(state: RepoState, parsed: ParsedCommand): CommandResult {
  const headId = resolveRef(state, 'HEAD')
  if (!headId) {
    return {
      ok: false,
      state,
      explanation: 'No commits yet on the current branch.',
      error: 'fatal: your current branch does not have any commits yet',
    }
  }

  const oneline = Boolean(parsed.flags.oneline)
  const visited = new Set<string>()
  const queue = [headId]
  const orderedIds: string[] = []

  while (queue.length > 0) {
    const id = queue.shift()!
    if (visited.has(id)) continue
    visited.add(id)
    const commit = state.commits[id]
    if (!commit) continue
    orderedIds.push(id)
    for (const parentId of commit.parentIds) {
      queue.push(parentId)
    }
  }

  const limit = typeof parsed.flags.n === 'string' ? Number.parseInt(parsed.flags.n, 10) : NaN
  const displayIds = Number.isFinite(limit) && limit > 0 ? orderedIds.slice(0, limit) : orderedIds

  const lines = displayIds.map((id) => {
    const c = state.commits[id]!
    const refs: string[] = []
    if (state.head.type === 'detached' && state.head.commitId === id) {
      refs.push('HEAD')
    }
    for (const [branch, target] of Object.entries(state.branches)) {
      if (target === id) {
        if (state.head.type === 'branch' && state.head.ref === branch) {
          refs.push(`HEAD -> ${branch}`)
        } else {
          refs.push(branch)
        }
      }
    }
    for (const [tag, target] of Object.entries(state.tags ?? {})) {
      if (target === id) {
        refs.push(`tag: ${tag}`)
      }
    }
    const refStr = refs.length ? ` (${refs.join(', ')})` : ''
    if (oneline) {
      return `${c.id}${refStr} ${c.message}`
    }
    return `commit ${c.id}${refStr}\n    ${c.message}`
  })

  return {
    ok: true,
    state,
    explanation: `Listed ${displayIds.length} commit${displayIds.length === 1 ? '' : 's'} reachable from HEAD.`,
    output: lines.join(oneline ? '\n' : '\n\n'),
  }
}

export function handleShow(state: RepoState, parsed: ParsedCommand): CommandResult {
  const targetRef = parsed.args[0] ?? 'HEAD'
  const commitId = resolveRef(state, targetRef)

  if (!commitId || !state.commits[commitId]) {
    return {
      ok: false,
      state,
      explanation: `Could not find commit "${targetRef}".`,
      error: `fatal: bad object ${targetRef}`,
    }
  }

  const commit = state.commits[commitId]!
  const parentCommit = commit.parentIds[0] ? state.commits[commit.parentIds[0]] : undefined
  const parentTree = parentCommit?.tree ?? {}
  const diff = diffTrees(parentTree, commit.tree)

  const output = [
    `commit ${commit.id}`,
    `Parents: ${commit.parentIds.length ? commit.parentIds.join(', ') : 'none (root)'}`,
    `Message: ${commit.message}`,
    'Changes:',
    formatDiffEntries(diff, parentCommit?.contents, commit.contents),
  ].join('\n')

  return {
    ok: true,
    state,
    explanation: `Inspected commit ${commit.id} ("${commit.message}").`,
    output,
  }
}

export function handleDiff(state: RepoState, parsed: ParsedCommand): CommandResult {
  if (parsed.args.length >= 2) {
    const idA = resolveRef(state, parsed.args[0]!)
    const idB = resolveRef(state, parsed.args[1]!)
    if (!idA || !state.commits[idA]) {
      return {
        ok: false,
        state,
        explanation: `Unknown revision "${parsed.args[0]}".`,
        error: `fatal: bad revision '${parsed.args[0]}'`,
      }
    }
    if (!idB || !state.commits[idB]) {
      return {
        ok: false,
        state,
        explanation: `Unknown revision "${parsed.args[1]}".`,
        error: `fatal: bad revision '${parsed.args[1]}'`,
      }
    }
    const diff = diffTrees(state.commits[idA]!.tree, state.commits[idB]!.tree)
    return {
      ok: true,
      state,
      explanation: `Compared ${idA} and ${idB}.`,
      output: formatDiffEntries(diff, state.commits[idA]!.contents, state.commits[idB]!.contents),
    }
  }

  const headId = resolveRef(state, 'HEAD')
  const headTree = headId ? (state.commits[headId]?.tree ?? {}) : {}

  if (parsed.flags.staged || parsed.flags.cached) {
    const stagedSnapshot: Record<string, string> = { ...headTree }
    for (const [file, stagedStatus] of Object.entries(state.stagingArea)) {
      if (stagedStatus === 'deleted') {
        delete stagedSnapshot[file]
      } else {
        stagedSnapshot[file] = `staged:${stagedStatus}:${file}`
      }
    }
    const diff = diffTrees(headTree, stagedSnapshot)
    const headContents = headId ? (state.commits[headId]?.contents ?? {}) : {}
    return {
      ok: true,
      state,
      explanation: diff.length
        ? `Found ${diff.length} staged file change${diff.length === 1 ? '' : 's'} compared to HEAD.`
        : 'No staged changes compared to HEAD.',
      output: formatDiffEntries(diff, headContents, state.stagedContents),
    }
  }

  const workingSnapshot: Record<string, string> = {}

  for (const [file, status] of Object.entries(state.workingTree)) {
    if (status === 'clean') {
      if (file in headTree) {
        workingSnapshot[file] = headTree[file]!
      }
    } else if (status === 'untracked') {
      if (!isFileIgnored(file, state.ignorePatterns, status)) {
        workingSnapshot[file] = `untracked:${file}`
      }
    } else if (status === 'modified') {
      workingSnapshot[file] = `modified:${file}`
    }
  }

  for (const [file, stagedStatus] of Object.entries(state.stagingArea)) {
    if (state.workingTree[file] === 'deleted') continue
    if (stagedStatus === 'deleted') {
      delete workingSnapshot[file]
    } else {
      workingSnapshot[file] = `staged:${stagedStatus}:${file}`
    }
  }

  const diff = diffTrees(headTree, workingSnapshot)
  const headContents = headId ? (state.commits[headId]?.contents ?? {}) : {}
  const targetContents: Record<string, string> = {
    ...headContents,
    ...(state.stagedContents ?? {}),
    ...(state.workingContents ?? {}),
  }
  for (const file of Object.keys(targetContents)) {
    if (!(file in workingSnapshot)) {
      delete targetContents[file]
    }
  }
  return {
    ok: true,
    state,
    explanation: diff.length
      ? `Found ${diff.length} changed file${diff.length === 1 ? '' : 's'} compared to HEAD.`
      : 'Working tree matches HEAD with no differences.',
    output: formatDiffEntries(diff, headContents, targetContents),
  }
}

function getCommitLines(state: RepoState, commitId: string, file: string): string[] | null {
  const commit = state.commits[commitId]
  if (!commit || !(file in commit.tree)) return null
  const text = commit.contents?.[file]
  return text !== undefined ? text.split('\n') : [`// ${file}`]
}

export function handleBlame(state: RepoState, parsed: ParsedCommand): CommandResult {
  const file = parsed.args[0]
  if (!file) {
    return { ok: false, state, explanation: 'Specify a file to blame.', error: 'usage: git blame <file>' }
  }

  const headId = resolveRef(state, 'HEAD')
  if (!headId || !state.commits[headId] || !(file in state.commits[headId]!.tree)) {
    return {
      ok: false,
      state,
      explanation: `File "${file}" not found in HEAD.`,
      error: `fatal: no such path '${file}' in HEAD`,
    }
  }

  const headLines = getCommitLines(state, headId, file) ?? []
  const outputLines = headLines.map((lineText, idx) => {
    let culpritId = headId
    let curId: string | undefined = headId

    while (curId) {
      const curLines = getCommitLines(state, curId, file)
      if (!curLines) break
      const parentId: string | undefined = state.commits[curId]?.parentIds[0]
      if (!parentId) {
        culpritId = curId
        break
      }
      const parentLines = getCommitLines(state, parentId, file)
      const parentHasLine =
        parentLines !== null &&
        (parentLines[idx] === lineText || (parentLines.length !== curLines.length && parentLines.includes(lineText)))
      if (!parentHasLine) {
        culpritId = curId
        break
      }
      culpritId = parentId
      curId = parentId
    }

    const msg = state.commits[culpritId]?.message ?? ''
    return `${culpritId} (${msg}) ${idx + 1}) ${lineText}`
  })

  return {
    ok: true,
    state,
    explanation: `Annotated ${outputLines.length} line(s) of "${file}" with originating commits.`,
    output: outputLines.join('\n'),
  }
}
