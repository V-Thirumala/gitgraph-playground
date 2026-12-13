import { describe, it, expect } from 'vitest'
import { createInitialState } from '../store'
import { executeCommand } from '../commands'
import { computeGraphLayout } from '../../composables/useGraphLayout'

describe('v2 Git Commands: tag, branch -m, log -n, diff --staged', () => {
  it('supports git tag, git tag <name> <ref>, git tag -d, and lists tags', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch a.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "c2"').state

    const t1 = executeCommand(state, 'git tag v1.0')
    expect(t1.ok).toBe(true)
    expect(t1.state.tags?.['v1.0']).toBe('c2')

    const t2 = executeCommand(t1.state, 'git tag v0.1 c1')
    expect(t2.ok).toBe(true)
    expect(t2.state.tags?.['v0.1']).toBe('c1')

    const list = executeCommand(t2.state, 'git tag')
    expect(list.ok).toBe(true)
    expect(list.output).toContain('v0.1')
    expect(list.output).toContain('v1.0')

    // Duplicate tag fails
    expect(executeCommand(t2.state, 'git tag v1.0').ok).toBe(false)

    // Delete tag
    const del = executeCommand(t2.state, 'git tag -d v0.1')
    expect(del.ok).toBe(true)
    expect(del.state.tags?.['v0.1']).toBeUndefined()
    expect(executeCommand(del.state, 'git tag -d missing').ok).toBe(false)

    // Layout includes tags on nodes
    const layout = computeGraphLayout(del.state)
    const c2Node = layout.nodes.find((n) => n.id === 'c2')!
    expect(c2Node.tags).toContain('v1.0')
  })

  it('supports git branch -m to rename a branch and update HEAD if checked out', () => {
    let state = createInitialState()
    state = executeCommand(state, 'git switch -c feat').state

    const renameCurrent = executeCommand(state, 'git branch -m feature-auth')
    expect(renameCurrent.ok).toBe(true)
    expect(renameCurrent.state.branches['feat']).toBeUndefined()
    expect(renameCurrent.state.branches['feature-auth']).toBe('c1')
    expect(renameCurrent.state.head).toEqual({ type: 'branch', ref: 'feature-auth' })

    const renameOther = executeCommand(renameCurrent.state, 'git branch -m main primary')
    expect(renameOther.ok).toBe(true)
    expect(renameOther.state.branches['main']).toBeUndefined()
    expect(renameOther.state.branches['primary']).toBe('c1')
  })

  it('supports git log -n <count> to limit commit output', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch a.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "second"').state
    state = executeCommand(state, 'touch b.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "third"').state

    const res = executeCommand(state, 'git log --oneline -n 2')
    expect(res.ok).toBe(true)
    const lines = res.output!.split('\n')
    expect(lines).toHaveLength(2)
    expect(res.output).toContain('c3')
    expect(res.output).toContain('c2')
    expect(res.output).not.toContain('c1')
  })

  it('supports git diff --staged to show only staged changes against HEAD', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch staged.ts').state
    state = executeCommand(state, 'git add staged.ts').state
    state = executeCommand(state, 'touch unstaged.ts').state

    const res = executeCommand(state, 'git diff --staged')
    expect(res.ok).toBe(true)
    expect(res.output).toContain('+ staged.ts')
    expect(res.output).not.toContain('unstaged.ts')
  })
})
