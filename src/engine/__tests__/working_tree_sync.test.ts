import { describe, it, expect } from 'vitest'
import { createEmptyState, createInitialState } from '../store'
import { executeCommand } from '../commands'
import { cloneFromRemote, simulateTeammatePush } from '../commands/remote'
import { resolveMergeConflict } from '../commands/merge'
import { applyInteractiveRebase } from '../commands/rebase'

describe('Working Tree Sync & Unborn Branch Fidelity', () => {
  it('syncs workingTree with newly merged files on fast-forward git merge', () => {
    let state = createInitialState()
    state = executeCommand(state, 'git switch -c feat').state
    state = executeCommand(state, 'touch feat.ts').state
    state = executeCommand(state, 'git add feat.ts').state
    state = executeCommand(state, 'git commit -m "add feat.ts"').state
    state = executeCommand(state, 'git switch main').state
    expect(state.workingTree['feat.ts']).toBeUndefined()

    const res = executeCommand(state, 'git merge feat')
    expect(res.ok).toBe(true)
    expect(res.state.workingTree['feat.ts']).toBe('clean')
  })

  it('syncs workingTree with incoming files on 3-way git merge', () => {
    let state = createInitialState()
    state = executeCommand(state, 'git switch -c feat').state
    state = executeCommand(state, 'touch feat.ts').state
    state = executeCommand(state, 'git add feat.ts').state
    state = executeCommand(state, 'git commit -m "add feat.ts"').state

    state = executeCommand(state, 'git switch main').state
    state = executeCommand(state, 'touch main.ts').state
    state = executeCommand(state, 'git add main.ts').state
    state = executeCommand(state, 'git commit -m "add main.ts"').state

    const res = executeCommand(state, 'git merge feat')
    expect(res.ok).toBe(true)
    expect(res.state.workingTree['feat.ts']).toBe('clean')
    expect(res.state.workingTree['main.ts']).toBe('clean')
  })

  it('syncs workingTree after resolving a merge conflict', () => {
    let state = createInitialState()
    state = executeCommand(state, 'git switch -c feat').state
    state = executeCommand(state, 'touch shared.ts').state
    state = executeCommand(state, 'touch only-feat.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "feat changes"').state

    state = executeCommand(state, 'git switch main').state
    state = executeCommand(state, 'touch shared.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "main changes"').state

    const mergeRes = executeCommand(state, 'git merge feat')
    expect(mergeRes.state.pendingConflict).toBeDefined()

    const resolved = resolveMergeConflict(mergeRes.state, 'both')
    expect(resolved.ok).toBe(true)
    expect(resolved.state.workingTree['only-feat.ts']).toBe('clean')
  })

  it('syncs workingTree with cherry-picked commit files', () => {
    let state = createInitialState()
    state = executeCommand(state, 'git switch -c feat').state
    state = executeCommand(state, 'touch cp.ts').state
    state = executeCommand(state, 'git add cp.ts').state
    state = executeCommand(state, 'git commit -m "add cp.ts"').state
    state = executeCommand(state, 'git switch main').state

    const res = executeCommand(state, 'git cherry-pick c2')
    expect(res.ok).toBe(true)
    expect(res.state.workingTree['cp.ts']).toBe('clean')
  })

  it('syncs workingTree with pulled files on fast-forward git pull', () => {
    let state = createInitialState()
    state = executeCommand(state, 'git push').state
    state = simulateTeammatePush(state).state

    const res = executeCommand(state, 'git pull')
    expect(res.ok).toBe(true)
    expect(res.state.workingTree['bob_c2.ts']).toBe('clean')
  })

  it('populates workingTree with tracked files from HEAD on git clone', () => {
    const alice = createInitialState()
    const bob = createEmptyState()
    const url = 'https://github.com/alice/playground.git'

    const res = cloneFromRemote(bob, url, { [url]: alice })
    expect(res.ok).toBe(true)
    expect(res.state.workingTree['README.md']).toBe('clean')
  })

  it('removes dropped commit files from clean workingTree on interactive rebase', () => {
    let state = createInitialState()
    state = executeCommand(state, 'git switch -c feat').state
    state = executeCommand(state, 'touch keep.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "keep"').state
    state = executeCommand(state, 'touch dropme.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "dropme"').state

    const res = applyInteractiveRebase(state, 'main', [
      { id: 'c2', action: 'pick', message: 'keep' },
      { id: 'c3', action: 'drop', message: 'dropme' },
    ])
    expect(res.ok).toBe(true)
    expect(res.state.workingTree['keep.ts']).toBe('clean')
    expect(res.state.workingTree['dropme.ts']).toBeUndefined()
  })

  it('does not create an empty-string branch entry on unborn git switch -c', () => {
    let state = createEmptyState()
    state = executeCommand(state, 'git init').state

    const res = executeCommand(state, 'git switch -c feat')
    expect(res.ok).toBe(true)
    expect(res.state.head).toEqual({ type: 'branch', ref: 'feat' })
    expect(res.state.branches['feat']).toBeUndefined()
  })

  it('stages deleted tracked files on git commit -a', () => {
    let state = createInitialState()
    state = executeCommand(state, 'rm README.md').state
    const res = executeCommand(state, 'git commit -a -m "remove readme"')
    expect(res.ok).toBe(true)
    const tip = res.state.branches['main']!
    expect(res.state.commits[tip]?.tree['README.md']).toBeUndefined()
    expect(res.state.workingTree['README.md']).toBeUndefined()
  })
})
