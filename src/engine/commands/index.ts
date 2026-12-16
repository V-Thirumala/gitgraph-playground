import { parseCommand } from '../parser'
import type { CommandResult, RepoState } from '../types'
import { handleBisect } from './bisect'
import { handleBranch, handleSwitch } from './branch'
import { handleCherryPick, handleRevert } from './cherryPick'
import { handleCommit } from './commit'
import { handleInit } from './init'
import { handleBlame, handleDiff, handleLog, handleShow } from './inspect'
import { handleMerge } from './merge'
import { handleRebase } from './rebase'
import { handleReflog } from './reflog'
import { handleFetch, handlePull, handlePush } from './remote'
import { handleReset } from './reset'
import { handleStash } from './stash'
import { handleTag } from './tag'
import { handleAdd, handleEdit, handleGitMv, handleGitRm, handleIgnore, handleMv, handleRm, handleStatus, handleTouch, handleUnignore } from './workingTree'

export function executeCommand(state: RepoState, rawInput: string): CommandResult {
  const parsed = parseCommand(rawInput)
  if (!parsed) {
    return {
      ok: false,
      state,
      explanation: `Unrecognized command "${rawInput.trim()}". Try "git commit", "git switch -c feat", or "touch app.ts".`,
      error: `command not found: ${rawInput.trim()}`,
    }
  }

  if (parsed.program === 'touch') return handleTouch(state, parsed)
  if (parsed.program === 'edit') return handleEdit(state, parsed)
  if (parsed.program === 'rm') return handleRm(state, parsed)
  if (parsed.program === 'mv') return handleMv(state, parsed)
  if (parsed.program === 'ignore') return handleIgnore(state, parsed)
  if (parsed.program === 'unignore') return handleUnignore(state, parsed)

  if (parsed.command === 'init') {
    return handleInit(state)
  }

  if (!state.initialized) {
    return {
      ok: false,
      state,
      explanation: 'Not a git repository yet. Run "git init" first!',
      error: 'fatal: not a git repository (or any of the parent directories): .git',
    }
  }

  const READ_ONLY_COMMANDS = new Set(['status', 'log', 'show', 'diff', 'blame', 'reflog'])

  if (state.pendingRebaseConflict) {
    const isRebaseControl = parsed.command === 'rebase' && Boolean(parsed.flags.abort || parsed.flags.continue)
    if (!isRebaseControl && !READ_ONLY_COMMANDS.has(parsed.command)) {
      return {
        ok: false,
        state,
        explanation: 'A rebase conflict is in progress. Resolve the conflict or run "git rebase --abort" first.',
        error: 'fatal: A rebase is already in progress. Resolve the conflict or run "git rebase --abort".',
      }
    }
  }

  if (state.pendingConflict && !READ_ONLY_COMMANDS.has(parsed.command)) {
    return {
      ok: false,
      state,
      explanation: 'You have an unresolved conflict. Resolve it before running other Git commands.',
      error: 'fatal: You have unmerged paths. Resolve the conflict before running this command.',
    }
  }

  switch (parsed.command) {
    case 'add':
      return handleAdd(state, parsed)
    case 'rm':
      return handleGitRm(state, parsed)
    case 'mv':
      return handleGitMv(state, parsed)
    case 'status':
      return handleStatus(state)
    case 'commit':
      return handleCommit(state, parsed)
    case 'branch':
      return handleBranch(state, parsed)
    case 'tag':
      return handleTag(state, parsed)
    case 'switch':
    case 'checkout':
      return handleSwitch(state, parsed)
    case 'merge':
      return handleMerge(state, parsed)
    case 'rebase':
      return handleRebase(state, parsed)
    case 'cherry-pick':
      return handleCherryPick(state, parsed)
    case 'revert':
      return handleRevert(state, parsed)
    case 'reset':
      return handleReset(state, parsed)
    case 'reflog':
      return handleReflog(state)
    case 'push':
      return handlePush(state, parsed)
    case 'fetch':
      return handleFetch(state)
    case 'pull':
      return handlePull(state, parsed)
    case 'stash':
      return handleStash(state, parsed)
    case 'bisect':
      return handleBisect(state, parsed)
    case 'log':
      return handleLog(state, parsed)
    case 'show':
      return handleShow(state, parsed)
    case 'diff':
      return handleDiff(state, parsed)
    case 'blame':
      return handleBlame(state, parsed)
    default:
      return {
        ok: false,
        state,
        explanation: `Unsupported git command "git ${parsed.command}".`,
        error: `git: '${parsed.command}' is not supported in this playground yet.`,
      }
  }
}
