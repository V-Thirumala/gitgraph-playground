import { describe, it, expect } from 'vitest'
import { createInitialState } from '../store'
import { executeCommand } from '../commands'

describe('Basic & Working Tree Commands', () => {
  it('supports touch, git add, and git commit', () => {
    let state = createInitialState()

    let res = executeCommand(state, 'touch app.ts')
    expect(res.ok).toBe(true)
    expect(res.state.workingTree['app.ts']).toBe('untracked')

    res = executeCommand(res.state, 'git add app.ts')
    expect(res.ok).toBe(true)
    expect(res.state.stagingArea['app.ts']).toBe('added')

    res = executeCommand(res.state, 'git commit -m "add app.ts"')
    expect(res.ok).toBe(true)
    expect(res.state.branches['main']).toBe('c2')
    expect(res.state.commits['c2']?.parentIds).toEqual(['c1'])
    expect(res.state.stagingArea).toEqual({})
  })

  it('supports git branch, git switch -c, and detached HEAD via git checkout', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch b.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "second"').state

    let res = executeCommand(state, 'git switch -c feature')
    expect(res.ok).toBe(true)
    expect(res.state.head).toEqual({ type: 'branch', ref: 'feature' })
    expect(res.state.branches['feature']).toBe('c2')

    res = executeCommand(res.state, 'git checkout c1')
    expect(res.ok).toBe(true)
    expect(res.state.head).toEqual({ type: 'detached', commitId: 'c1' })
  })

  it('supports git commit --amend', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch wip.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "wip"').state
    const res = executeCommand(state, 'git commit --amend -m "final msg"')
    expect(res.ok).toBe(true)
    const headId = res.state.branches['main']!
    expect(res.state.commits[headId]?.message).toBe('final msg')
    expect(res.state.commits[headId]?.copiedFromId).toBe('c2')
  })
})
