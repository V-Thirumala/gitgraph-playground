import { describe, it, expect } from 'vitest'
import { createInitialState, getHeadCommitId, resolveRef } from '../store'

describe('Git Engine Store', () => {
  it('creates an initial state with c1 on main and HEAD pointing to main', () => {
    const state = createInitialState()
    expect(state.commits['c1']).toBeDefined()
    expect(state.branches['main']).toBe('c1')
    expect(state.head).toEqual({ type: 'branch', ref: 'main' })
    expect(getHeadCommitId(state)).toBe('c1')
  })

  it('resolves HEAD, branch names, commit IDs, and HEAD~N', () => {
    const state = createInitialState()
    state.commits['c2'] = {
      id: 'c2',
      message: 'second',
      parentIds: ['c1'],
      timestamp: 2,
      tree: {},
    }
    state.branches['main'] = 'c2'

    expect(resolveRef(state, 'HEAD')).toBe('c2')
    expect(resolveRef(state, 'main')).toBe('c2')
    expect(resolveRef(state, 'c1')).toBe('c1')
    expect(resolveRef(state, 'HEAD~1')).toBe('c1')
    expect(resolveRef(state, 'HEAD^')).toBe('c1')
    expect(resolveRef(state, 'nonexistent')).toBeNull()
  })
})
