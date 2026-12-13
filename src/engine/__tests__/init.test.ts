import { describe, it, expect } from 'vitest'
import { createEmptyState } from '../store'
import { executeCommand } from '../commands'

describe('Empty Canvas & git init', () => {
  it('starts uninitialized with 0 commits and 0 branches', () => {
    const state = createEmptyState()
    expect(state.initialized).toBe(false)
    expect(state.commitOrder).toHaveLength(0)
    expect(Object.keys(state.branches)).toHaveLength(0)
  })

  it('rejects git commit before git init', () => {
    const state = createEmptyState()
    const res = executeCommand(state, 'git commit -m "first"')
    expect(res.ok).toBe(false)
    expect(res.explanation.toLowerCase()).toContain('git init')
  })

  it('initializes repo with git init and creates c1 on first commit', () => {
    let state = createEmptyState()
    let res = executeCommand(state, 'git init')
    expect(res.ok).toBe(true)
    expect(res.state.initialized).toBe(true)
    expect(res.state.head).toEqual({ type: 'branch', ref: 'main' })

    res = executeCommand(res.state, 'touch README.md')
    res = executeCommand(res.state, 'git add .')
    res = executeCommand(res.state, 'git commit -m "first"')
    expect(res.ok).toBe(true)
    expect(res.state.commits['c1']).toBeDefined()
    expect(res.state.branches['main']).toBe('c1')
  })
})
