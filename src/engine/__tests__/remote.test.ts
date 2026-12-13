import { describe, it, expect } from 'vitest'
import { createInitialState } from '../store'
import { executeCommand } from '../commands'
import { simulateTeammatePush } from '../commands/remote'

describe('Remote & Multi-User Simulation', () => {
  it('pushes local main to origin/main when fast-forward', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch work.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "local work"').state

    const res = executeCommand(state, 'git push')
    expect(res.ok).toBe(true)
    expect(res.state.remoteBranches['main']).toBe('c2')
    expect(res.state.trackingBranches['origin/main']).toBe('c2')
  })

  it('rejects git push when teammate pushed ahead, then succeeds after git pull', () => {
    let state = createInitialState()
    state = executeCommand(state, 'git push').state

    // Teammate (Bob) pushes c2 to origin/main
    const teamRes = simulateTeammatePush(state)
    expect(teamRes.ok).toBe(true)
    state = teamRes.state
    expect(state.remoteBranches['main']).toBe('c2')
    expect(state.branches['main']).toBe('c1')

    // Local user commits c3 on main and tries to push -> rejected!
    state = executeCommand(state, 'touch my.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "my work"').state
    const pushFail = executeCommand(state, 'git push')
    expect(pushFail.ok).toBe(false)
    expect(pushFail.explanation.toLowerCase()).toContain('rejected')

    // Local user runs git pull -> merges origin/main (c2) into main (c3) -> c4
    const pullRes = executeCommand(state, 'git pull')
    expect(pullRes.ok).toBe(true)
    expect(pullRes.state.commits[pullRes.state.branches['main']!]?.parentIds).toHaveLength(2)

    // Now git push succeeds
    const pushOk = executeCommand(pullRes.state, 'git push')
    expect(pushOk.ok).toBe(true)
  })

  it('supports git push origin <branch> and git push origin', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch c2.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "c2"').state

    const pushWithRemoteAndBranch = executeCommand(state, 'git push origin main')
    expect(pushWithRemoteAndBranch.ok).toBe(true)
    expect(pushWithRemoteAndBranch.state.remoteBranches['main']).toBe('c2')

    state = executeCommand(pushWithRemoteAndBranch.state, 'touch c3.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "c3"').state
    const pushWithRemoteOnly = executeCommand(state, 'git push origin')
    expect(pushWithRemoteOnly.ok).toBe(true)
    expect(pushWithRemoteOnly.state.remoteBranches['main']).toBe('c3')
  })
})
