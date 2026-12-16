import { isFileIgnored } from '../ignore'
import { cloneState, getHeadCommitId } from '../store'
import type { CommandResult, ParsedCommand, RepoState } from '../types'

function isTracked(state: RepoState, filename: string): boolean {
  const headId = getHeadCommitId(state)
  const headTree = headId ? (state.commits[headId]?.tree ?? {}) : {}
  const status = state.workingTree[filename]
  return (
    filename in headTree ||
    filename in state.stagingArea ||
    status === 'clean' ||
    status === 'modified'
  )
}

export function handleTouch(state: RepoState, parsed: ParsedCommand): CommandResult {
  const filename = parsed.args[0]
  if (!filename) {
    return { ok: false, state, explanation: 'Missing filename.', error: 'usage: touch <filename>' }
  }
  const next = cloneState(state)
  next.workingTree[filename] = isTracked(next, filename) ? 'modified' : 'untracked'
  next.workingContents = next.workingContents ?? {}
  if (parsed.args[1] !== undefined) {
    next.workingContents[filename] = parsed.args[1]
  } else if (!(filename in next.workingContents)) {
    next.workingContents[filename] = `// ${filename}`
  }
  return {
    ok: true,
    state: next,
    explanation: `Created/updated "${filename}" in the Working Directory.`,
  }
}

export function handleEdit(state: RepoState, parsed: ParsedCommand): CommandResult {
  const filename = parsed.args[0]
  if (!filename) {
    return { ok: false, state, explanation: 'Missing filename.', error: 'usage: edit <filename>' }
  }
  const next = cloneState(state)
  next.workingTree[filename] = isTracked(next, filename) ? 'modified' : 'untracked'
  next.workingContents = next.workingContents ?? {}
  if (parsed.args[1] !== undefined) {
    next.workingContents[filename] = parsed.args[1]
  } else {
    const prev = next.workingContents[filename] ?? `// ${filename}`
    next.workingContents[filename] = `${prev}\n// edited`
  }
  return {
    ok: true,
    state: next,
    explanation: `Modified "${filename}" in the Working Directory.`,
  }
}

function stageStatusFor(
  status: RepoState['workingTree'][string],
  inHeadTree: boolean,
): string {
  if (status === 'deleted') return 'deleted'
  if (status === 'untracked' || !inHeadTree) return 'added'
  return 'modified'
}

export function handleRm(state: RepoState, parsed: ParsedCommand): CommandResult {
  const filename = parsed.args[0]
  if (!filename) {
    return { ok: false, state, explanation: 'Missing filename.', error: 'usage: rm <filename>' }
  }
  const headId = getHeadCommitId(state)
  const headTree = headId ? (state.commits[headId]?.tree ?? {}) : {}
  const inWorking = filename in state.workingTree
  const inStaging = filename in state.stagingArea

  if (!inWorking && !inStaging) {
    return {
      ok: false,
      state,
      explanation: `File "${filename}" not found in Working Directory.`,
      error: `rm: cannot remove '${filename}': No such file or directory`,
    }
  }

  const next = cloneState(state)
  if (filename in headTree) {
    next.workingTree[filename] = 'deleted'
    delete next.workingContents?.[filename]
    return {
      ok: true,
      state: next,
      explanation: `Deleted "${filename}" from the Working Directory. Run "git add ${filename}" to stage the deletion.`,
    }
  }

  delete next.workingTree[filename]
  delete next.workingContents?.[filename]
  delete next.stagingArea[filename]
  delete next.stagedContents?.[filename]
  return {
    ok: true,
    state: next,
    explanation: `Removed untracked file "${filename}" from the Working Directory.`,
  }
}

export function handleGitRm(state: RepoState, parsed: ParsedCommand): CommandResult {
  const filename = parsed.args[0]
  if (!filename) {
    return { ok: false, state, explanation: 'Missing filename.', error: 'usage: git rm <filename>' }
  }
  const headId = getHeadCommitId(state)
  const headTree = headId ? (state.commits[headId]?.tree ?? {}) : {}
  const next = cloneState(state)

  if (!(filename in next.workingTree) && !(filename in next.stagingArea)) {
    return {
      ok: false,
      state,
      explanation: `File "${filename}" did not match any files.`,
      error: `fatal: pathspec '${filename}' did not match any files`,
    }
  }

  if (filename in headTree) {
    delete next.workingTree[filename]
    delete next.workingContents?.[filename]
    next.stagingArea[filename] = 'deleted'
    delete next.stagedContents?.[filename]
    return {
      ok: true,
      state: next,
      explanation: `Removed "${filename}" and staged its deletion.`,
    }
  }

  if (filename in next.stagingArea && !parsed.flags.f) {
    return {
      ok: false,
      state,
      explanation: `"${filename}" has changes staged in the index. Use "rm ${filename}" to remove it.`,
      error: `error: the following file has changes staged in the index: ${filename}`,
    }
  }

  if (next.workingTree[filename] === 'untracked' && !parsed.flags.f) {
    return {
      ok: false,
      state,
      explanation: `"${filename}" is untracked. Use "rm ${filename}" to delete it.`,
      error: `fatal: pathspec '${filename}' did not match any tracked files`,
    }
  }

  delete next.workingTree[filename]
  delete next.workingContents?.[filename]
  delete next.stagingArea[filename]
  delete next.stagedContents?.[filename]
  return {
    ok: true,
    state: next,
    explanation: `Removed "${filename}".`,
  }
}

function validateMvArgs(
  state: RepoState,
  parsed: ParsedCommand,
  usage: string,
): { ok: true; src: string; dest: string } | { ok: false; result: CommandResult } {
  const src = parsed.args[0]
  const dest = parsed.args[1]
  if (!src || !dest) {
    return { ok: false, result: { ok: false, state, explanation: 'Specify source and destination filenames.', error: usage } }
  }
  if (!(src in state.workingTree) || state.workingTree[src] === 'deleted') {
    return {
      ok: false,
      result: {
        ok: false,
        state,
        explanation: `Source file "${src}" not found in Working Directory.`,
        error: `fatal: bad source, source=${src}, destination=${dest}`,
      },
    }
  }
  if (dest in state.workingTree && state.workingTree[dest] !== 'deleted') {
    return {
      ok: false,
      result: {
        ok: false,
        state,
        explanation: `Destination "${dest}" already exists.`,
        error: `fatal: destination exists, source=${src}, destination=${dest}`,
      },
    }
  }
  return { ok: true, src, dest }
}

export function handleMv(state: RepoState, parsed: ParsedCommand): CommandResult {
  const check = validateMvArgs(state, parsed, 'usage: mv <source> <destination>')
  if (!check.ok) return check.result
  const { src, dest } = check

  const next = cloneState(state)
  const headId = getHeadCommitId(next)
  const headTree = headId ? (next.commits[headId]?.tree ?? {}) : {}

  if (next.workingContents?.[src] !== undefined) {
    next.workingContents[dest] = next.workingContents[src]!
    delete next.workingContents[src]
  }

  if (src in headTree) {
    next.workingTree[src] = 'deleted'
  } else {
    delete next.workingTree[src]
    delete next.stagingArea[src]
    delete next.stagedContents?.[src]
  }
  next.workingTree[dest] = 'untracked'

  return {
    ok: true,
    state: next,
    explanation: `Renamed "${src}" to "${dest}" in the Working Directory.`,
  }
}

export function handleGitMv(state: RepoState, parsed: ParsedCommand): CommandResult {
  const check = validateMvArgs(state, parsed, 'usage: git mv <source> <destination>')
  if (!check.ok) return check.result
  const { src, dest } = check

  const next = cloneState(state)
  const headId = getHeadCommitId(next)
  const headTree = headId ? (next.commits[headId]?.tree ?? {}) : {}

  next.workingContents = next.workingContents ?? {}
  next.stagedContents = next.stagedContents ?? {}
  const content = next.workingContents[src] ?? next.commits[headId]?.contents?.[src]
  if (content !== undefined) {
    next.workingContents[dest] = content
    next.stagedContents[dest] = content
    delete next.workingContents[src]
  }

  delete next.workingTree[src]
  delete next.stagedContents[src]
  if (src in headTree) {
    next.stagingArea[src] = 'deleted'
  } else {
    delete next.stagingArea[src]
  }

  next.workingTree[dest] = 'clean'
  next.stagingArea[dest] = 'added'

  return {
    ok: true,
    state: next,
    explanation: `Renamed "${src}" to "${dest}" and staged the rename.`,
  }
}

export function handleIgnore(state: RepoState, parsed: ParsedCommand): CommandResult {
  const pattern = parsed.args[0]?.trim()
  if (!pattern) {
    return { ok: false, state, explanation: 'Missing pattern.', error: 'usage: ignore <pattern>' }
  }
  const next = cloneState(state)
  const patterns = next.ignorePatterns ?? []
  if (!patterns.includes(pattern)) {
    patterns.push(pattern)
  }
  next.ignorePatterns = patterns
  next.workingTree['.gitignore'] = isTracked(next, '.gitignore') ? 'modified' : 'untracked'
  return {
    ok: true,
    state: next,
    explanation: `Added "${pattern}" to .gitignore.`,
  }
}

export function handleUnignore(state: RepoState, parsed: ParsedCommand): CommandResult {
  const pattern = parsed.args[0]?.trim()
  if (!pattern) {
    return { ok: false, state, explanation: 'Missing pattern.', error: 'usage: unignore <pattern>' }
  }
  const next = cloneState(state)
  const patterns = next.ignorePatterns ?? []
  if (!patterns.includes(pattern)) {
    return {
      ok: false,
      state,
      explanation: `Pattern "${pattern}" is not in .gitignore.`,
      error: `pattern '${pattern}' not found in .gitignore`,
    }
  }
  next.ignorePatterns = patterns.filter((p) => p !== pattern)
  if ('.gitignore' in next.workingTree) {
    next.workingTree['.gitignore'] = isTracked(next, '.gitignore') ? 'modified' : 'untracked'
  }
  return {
    ok: true,
    state: next,
    explanation: `Removed "${pattern}" from .gitignore.`,
  }
}

export function handleAdd(state: RepoState, parsed: ParsedCommand): CommandResult {
  const target = parsed.args[0]
  const stageAll = target === '.' || target === '-A' || Boolean(parsed.flags.A) || Boolean(parsed.flags.all)
  if (!target && !stageAll) {
    return { ok: false, state, explanation: 'Specify a file or "." to stage.', error: 'usage: git add <file|.>' }
  }
  const next = cloneState(state)
  const headId = getHeadCommitId(next)
  const headTree = headId ? (next.commits[headId]?.tree ?? {}) : {}
  if (stageAll) {
    let count = 0
    for (const [file, status] of Object.entries(next.workingTree)) {
      if (status !== 'clean' && !isFileIgnored(file, next.ignorePatterns, status)) {
        next.stagingArea[file] = stageStatusFor(status, file in headTree)
        next.stagedContents = next.stagedContents ?? {}
        if (status === 'deleted') {
          delete next.workingTree[file]
          delete next.stagedContents[file]
        } else {
          next.workingTree[file] = 'clean'
          if (next.workingContents?.[file] !== undefined) {
            next.stagedContents[file] = next.workingContents[file]!
          }
        }
        count++
      }
    }
    return {
      ok: true,
      state: next,
      explanation: count > 0
        ? `Staged ${count} file(s) into the Staging Area.`
        : 'Working directory is already clean; nothing to stage.',
    }
  }

  if (!next.workingTree[target]) {
    return { ok: false, state, explanation: `File "${target}" not found.`, error: `pathspec '${target}' did not match any files` }
  }
  const status = next.workingTree[target]
  if (isFileIgnored(target, next.ignorePatterns, status) && !parsed.flags.f) {
    return {
      ok: false,
      state,
      explanation: `"${target}" is ignored by .gitignore. Use "git add -f ${target}" to force-stage it.`,
      error: `The following paths are ignored by one of your .gitignore files: ${target}`,
    }
  }
  if (status === 'clean') {
    return {
      ok: true,
      state,
      explanation: `"${target}" has no changes to stage.`,
    }
  }
  next.stagingArea[target] = stageStatusFor(status, target in headTree)
  next.stagedContents = next.stagedContents ?? {}
  if (status === 'deleted') {
    delete next.workingTree[target]
    delete next.stagedContents[target]
  } else {
    next.workingTree[target] = 'clean'
    if (next.workingContents?.[target] !== undefined) {
      next.stagedContents[target] = next.workingContents[target]!
    }
  }
  return {
    ok: true,
    state: next,
    explanation: `Staged "${target}" into the Staging Area.`,
  }
}

export function handleStatus(state: RepoState): CommandResult {
  const staged = Object.keys(state.stagingArea)
  const unstaged = Object.entries(state.workingTree)
    .filter(([f, s]) => s !== 'clean' && !isFileIgnored(f, state.ignorePatterns, s))
    .map(([f, s]) => `${f} (${s})`)

  const headDesc = state.head.type === 'branch'
    ? `On branch ${state.head.ref}`
    : `HEAD detached at ${state.head.commitId}`

  const lines = [
    headDesc,
    staged.length ? `Changes to be committed: ${staged.join(', ')}` : 'No changes staged for commit.',
    unstaged.length ? `Changes not staged / untracked: ${unstaged.join(', ')}` : 'Working tree clean.',
  ]

  return {
    ok: true,
    state,
    explanation: `${headDesc}. ${staged.length} staged, ${unstaged.length} unstaged.`,
    output: lines.join('\n'),
  }
}
