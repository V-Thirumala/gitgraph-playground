import { cloneState, getHeadCommitId, syncWorkingTreeToCommit } from '../store'
import type { CommandResult, ParsedCommand, RepoState } from '../types'
import { applyMergeOrConflict } from './merge'
import { handleRebase } from './rebase'

function isAncestor(state: RepoState, ancestorId: string, descendantId: string): boolean {
  const visited = new Set<string>()
  const queue = [descendantId]
  while (queue.length > 0) {
    const id = queue.shift()!
    if (id === ancestorId) return true
    if (visited.has(id)) continue
    visited.add(id)
    const commit = state.commits[id]
    if (commit) queue.push(...commit.parentIds)
  }
  return false
}

export function handlePush(state: RepoState, parsed: ParsedCommand): CommandResult {
  if (state.head.type !== 'branch') {
    return {
      ok: false,
      state,
      explanation: 'Cannot push from a detached HEAD. Switch to a branch first.',
      error: 'fatal: You are not currently on a branch.',
    }
  }

  const branch =
    parsed.args.length >= 2
      ? parsed.args[1]!
      : parsed.args[0] && parsed.args[0] !== 'origin'
        ? parsed.args[0]
        : state.head.ref
  const localTip = state.branches[branch]
  if (!localTip) {
    return { ok: false, state, explanation: `Branch "${branch}" not found.`, error: `src refspec ${branch} does not match any` }
  }

  const remoteTip = state.remoteBranches[branch]
  const isForce = Boolean(parsed.flags.force || parsed.flags.f)

  if (remoteTip && !isAncestor(state, remoteTip, localTip) && !isForce) {
    return {
      ok: false,
      state,
      explanation: `Push rejected: origin/${branch} (${remoteTip}) has commits you don't have locally. Run "git pull" or "git fetch" first!`,
      error: `! [rejected] ${branch} -> ${branch} (non-fast-forward)`,
    }
  }

  const next = cloneState(state)
  next.remoteBranches[branch] = localTip
  next.trackingBranches[`origin/${branch}`] = localTip

  return {
    ok: true,
    state: next,
    explanation: `Pushed "${branch}" (${localTip}) to origin/${branch}.`,
    output: `To origin\n   ${remoteTip ?? 'new branch'} -> ${branch}`,
  }
}

export function handleFetch(state: RepoState): CommandResult {
  const next = cloneState(state)
  for (const [branch, commitId] of Object.entries(next.remoteBranches)) {
    next.trackingBranches[`origin/${branch}`] = commitId
  }
  return {
    ok: true,
    state: next,
    explanation: 'Fetched latest commits from origin and updated origin/* tracking branches.',
    output: 'From origin\n * fetched remote branches',
  }
}

export function handlePull(state: RepoState, parsed?: ParsedCommand): CommandResult {
  if (state.head.type !== 'branch') {
    return {
      ok: false,
      state,
      explanation: 'Cannot pull into a detached HEAD. Switch to a branch first.',
      error: 'You are not currently on a branch.',
    }
  }

  const fetched = handleFetch(state).state
  const currentBranch = fetched.head.type === 'branch' ? fetched.head.ref : 'main'
  const targetBranch =
    parsed?.args && parsed.args.length >= 2
      ? parsed.args[1]!
      : parsed?.args[0] && parsed.args[0] !== 'origin'
        ? parsed.args[0]
        : currentBranch
  const remoteTip = fetched.trackingBranches[`origin/${targetBranch}`]
  const localTip = fetched.branches[currentBranch]

  if (!remoteTip) {
    return {
      ok: true,
      state: fetched,
      explanation: `No remote branch origin/${targetBranch} found yet. Run "git push" to publish "${targetBranch}".`,
    }
  }

  if (remoteTip === localTip || (localTip && isAncestor(fetched, remoteTip, localTip))) {
    return {
      ok: true,
      state: fetched,
      explanation: `Already up to date with origin/${targetBranch}.`,
    }
  }

  const next = cloneState(fetched)
  if (!localTip || isAncestor(next, localTip, remoteTip)) {
    next.branches[currentBranch] = remoteTip
    syncWorkingTreeToCommit(next, remoteTip)
    return {
      ok: true,
      state: next,
      explanation: !localTip
        ? `Pulled origin/${targetBranch}: initialized "${currentBranch}" at ${remoteTip}.`
        : `Pulled origin/${targetBranch}: fast-forwarded "${currentBranch}" to ${remoteTip}.`,
    }
  }

  if (parsed?.flags.rebase) {
    return handleRebase(next, { program: 'git', command: 'rebase', args: [`origin/${targetBranch}`], flags: {} })
  }

  return applyMergeOrConflict(next, localTip, remoteTip, `origin/${targetBranch}`, 'git pull')
}

export function simulateTeammatePush(state: RepoState): CommandResult {
  const next = cloneState(state)
  if (!next.initialized) {
    next.initialized = true
    next.head = { type: 'branch', ref: 'main' }
  }

  const remoteTip = next.remoteBranches['main'] ?? next.branches['main']
  const newId = `c${next.nextCommitNum}`
  next.nextCommitNum += 1

  next.commits[newId] = {
    id: newId,
    message: `Teammate (Bob): update ${newId}`,
    parentIds: remoteTip ? [remoteTip] : [],
    timestamp: Date.now(),
    tree: { ...(remoteTip ? next.commits[remoteTip]?.tree : {}), [`bob_${newId}.ts`]: 'clean' },
  }
  next.commitOrder.push(newId)
  next.remoteBranches['main'] = newId
  next.trackingBranches['origin/main'] = newId

  return {
    ok: true,
    state: next,
    explanation: `Teammate (Bob) pushed ${newId} to origin/main! Your local main is now behind—try "git pull" or "git push" to see what happens.`,
    output: `Teammate (Bob) pushed ${newId} -> origin/main`,
  }
}

export function cloneFromRemote(
  state: RepoState,
  url: string,
  remotes: Record<string, RepoState>,
): CommandResult {
  if (state.initialized) {
    return {
      ok: false,
      state,
      explanation: 'This workspace is already initialized.',
      error: 'fatal: destination path already exists and is not an empty directory.',
    }
  }

  const source = remotes[url]
  if (!source || !source.initialized) {
    return {
      ok: false,
      state,
      explanation: `Repository "${url}" not found. Check the URL from an initialized user tab.`,
      error: `fatal: repository '${url}' not found`,
    }
  }

  const next = cloneState(source)
  delete next.pendingConflict
  delete next.pendingRebaseConflict
  delete next.bisect
  next.stash = []
  next.workingTree = {}
  next.workingContents = {}
  next.stagingArea = {}
  next.stagedContents = {}
  next.remoteBranches = { ...source.branches, ...source.remoteBranches }
  next.trackingBranches = {}
  for (const [branch, cid] of Object.entries(next.remoteBranches)) {
    next.trackingBranches[`origin/${branch}`] = cid
  }
  const headCommitId = getHeadCommitId(next)
  next.reflog = [
    {
      id: 'r1',
      headBefore: 'none',
      headAfter: headCommitId || 'none',
      command: `git clone ${url}`,
      description: `Cloned repository from ${url}`,
    },
  ]
  syncWorkingTreeToCommit(next, headCommitId)

  return {
    ok: true,
    state: next,
    explanation: `Cloned repository from ${url} with ${next.commitOrder.length} commit(s) and origin/* tracking branches.`,
    output: `Cloning into 'playground'...\ndone.`,
  }
}
