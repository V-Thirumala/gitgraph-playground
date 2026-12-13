import { describe, it, expect } from 'vitest'
import { createInitialState } from '../store'
import { executeCommand } from '../commands'

describe('git stash', () => {
  it('stashes dirty working tree and restores it with git stash pop', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch wip.ts').state

    const stashRes = executeCommand(state, 'git stash')
    expect(stashRes.ok).toBe(true)
    expect(stashRes.state.stash).toHaveLength(1)
    expect(stashRes.state.workingTree['wip.ts']).toBeUndefined()

    const listRes = executeCommand(stashRes.state, 'git stash list')
    expect(listRes.ok).toBe(true)
    expect(listRes.output).toContain('stash@{0}')

    const popRes = executeCommand(stashRes.state, 'git stash pop')
    expect(popRes.ok).toBe(true)
    expect(popRes.state.stash).toHaveLength(0)
    expect(popRes.state.workingTree['wip.ts']).toBe('untracked')
  })

  it('reports when there are no local changes to stash', () => {
    const state = createInitialState()
    const res = executeCommand(state, 'git stash')
    expect(res.ok).toBe(false)
    expect(res.explanation.toLowerCase()).toContain('no local changes')
  })

  it('resets modified tracked files to clean when stashing', () => {
    let state = createInitialState()
    state = executeCommand(state, 'edit README.md').state
    expect(state.workingTree['README.md']).toBe('modified')

    const stashRes = executeCommand(state, 'git stash')
    expect(stashRes.ok).toBe(true)
    expect(stashRes.state.workingTree['README.md']).toBe('clean')

    const popRes = executeCommand(stashRes.state, 'git stash pop')
    expect(popRes.ok).toBe(true)
    expect(popRes.state.workingTree['README.md']).toBe('modified')
  })
})
