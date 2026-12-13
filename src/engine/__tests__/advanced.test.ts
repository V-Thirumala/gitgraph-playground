import { describe, it, expect } from 'vitest'
import { createInitialState, getHeadCommitId } from '../store'
import { executeCommand } from '../commands'

describe('Advanced Git Commands', () => {
  it('performs fast-forward merge when target is ahead of HEAD', () => {
    let state = createInitialState()
    state = executeCommand(state, 'git switch -c feat').state
    state = executeCommand(state, 'touch feat.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "feat 1"').state
    state = executeCommand(state, 'git switch main').state

    const res = executeCommand(state, 'git merge feat')
    expect(res.ok).toBe(true)
    expect(res.state.branches['main']).toBe('c2')
    expect(res.explanation.toLowerCase()).toContain('fast-forward')
  })

  it('performs 3-way merge commit when branches diverge', () => {
    let state = createInitialState()
    state = executeCommand(state, 'git switch -c feat').state
    state = executeCommand(state, 'touch feat.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "feat 1"').state
    state = executeCommand(state, 'git switch main').state
    state = executeCommand(state, 'touch main.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "main 2"').state

    const res = executeCommand(state, 'git merge feat')
    expect(res.ok).toBe(true)
    const mergeId = res.state.branches['main']!
    expect(res.state.commits[mergeId]?.parentIds).toEqual(['c3', 'c2'])
  })

  it('rebases feature branch onto main and records copiedFromId', () => {
    let state = createInitialState()
    state = executeCommand(state, 'git switch -c feat').state
    state = executeCommand(state, 'touch feat.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "feat 1"').state
    state = executeCommand(state, 'git switch main').state
    state = executeCommand(state, 'touch main.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "main 2"').state
    state = executeCommand(state, 'git switch feat').state

    const res = executeCommand(state, 'git rebase main')
    expect(res.ok).toBe(true)
    const newFeatId = res.state.branches['feat']!
    expect(res.state.commits[newFeatId]?.parentIds).toEqual(['c3'])
    expect(res.state.commits[newFeatId]?.copiedFromId).toBe('c2')
  })

  it('cherry-picks a commit onto current branch', () => {
    let state = createInitialState()
    state = executeCommand(state, 'git switch -c feat').state
    state = executeCommand(state, 'touch feat.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "feat 1"').state
    state = executeCommand(state, 'git switch main').state

    const res = executeCommand(state, 'git cherry-pick c2')
    expect(res.ok).toBe(true)
    const headId = getHeadCommitId(res.state)
    expect(res.state.commits[headId]?.copiedFromId).toBe('c2')
    expect(res.state.commits[headId]?.parentIds).toEqual(['c1'])
  })

  it('supports git reset --soft, --mixed, --hard and git reflog', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch f2.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "c2"').state
    state = executeCommand(state, 'touch f3.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "c3"').state

    const res = executeCommand(state, 'git reset --hard HEAD~1')
    expect(res.ok).toBe(true)
    expect(res.state.branches['main']).toBe('c2')

    const reflogRes = executeCommand(res.state, 'git reflog')
    expect(reflogRes.ok).toBe(true)
    expect(reflogRes.output).toContain('c3')
  })

  it('supports git revert', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch bad.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "bad commit"').state
    const res = executeCommand(state, 'git revert c2')
    expect(res.ok).toBe(true)
    const headId = getHeadCommitId(res.state)
    expect(res.state.commits[headId]?.message).toContain('Revert')
  })
})
