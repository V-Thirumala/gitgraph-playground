import { describe, it, expect } from 'vitest'
import { createEmptyState, createInitialState } from '../store'
import { cloneFromRemote } from '../commands/remote'

describe('git clone <url>', () => {
  it('rejects unknown repository URLs', () => {
    const bob = createEmptyState()
    const alice = createInitialState()
    const res = cloneFromRemote(bob, 'https://github.com/random/nope.git', {
      'https://github.com/alice/playground.git': alice,
    })
    expect(res.ok).toBe(false)
    expect(res.error).toContain('not found')
  })

  it('clones commits and sets origin/* tracking branches when URL matches', () => {
    const bob = createEmptyState()
    const alice = createInitialState()
    const url = 'https://github.com/alice/playground.git'

    const res = cloneFromRemote(bob, url, { [url]: alice })
    expect(res.ok).toBe(true)
    expect(res.state.initialized).toBe(true)
    expect(res.state.commits['c1']).toBeDefined()
    expect(res.state.branches['main']).toBe('c1')
    expect(res.state.trackingBranches['origin/main']).toBe('c1')
  })
})
