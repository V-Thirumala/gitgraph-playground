import { describe, it, expect } from 'vitest'
import { createInitialState } from '../../engine/store'
import { executeCommand } from '../../engine/commands'
import { computeGraphLayout } from '../useGraphLayout'

describe('computeGraphLayout', () => {
  it('assigns non-overlapping coordinates and edges for branched commits', () => {
    let state = createInitialState()
    state = executeCommand(state, 'git switch -c feat').state
    state = executeCommand(state, 'touch feat.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "feat 1"').state
    state = executeCommand(state, 'git switch main').state
    state = executeCommand(state, 'touch main.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "main 2"').state

    const layout = computeGraphLayout(state)
    expect(layout.nodes).toHaveLength(3)
    expect(layout.edges).toHaveLength(2)

    const c2 = layout.nodes.find((n) => n.id === 'c2')!
    const c3 = layout.nodes.find((n) => n.id === 'c3')!
    expect(c2.x !== c3.x || c2.y !== c3.y).toBe(true)
    expect(c2.isReachable).toBe(true)
  })

  it('marks reset commits as unreachable', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch file.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "c2"').state
    state = executeCommand(state, 'git reset --hard HEAD~1').state

    const layout = computeGraphLayout(state)
    const c2 = layout.nodes.find((n) => n.id === 'c2')!
    expect(c2.isReachable).toBe(false)
  })

  it('produces two parent edges for merge commits and copy links for rebased/cherry-picked commits', () => {
    let state = createInitialState()
    state = executeCommand(state, 'git switch -c feat').state
    state = executeCommand(state, 'touch feat.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "feat 1"').state
    state = executeCommand(state, 'git switch main').state
    state = executeCommand(state, 'git switch -c other').state
    state = executeCommand(state, 'touch other.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "other 1"').state
    state = executeCommand(state, 'git switch main').state
    state = executeCommand(state, 'touch main.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "main 2"').state
    state = executeCommand(state, 'git cherry-pick c3').state
    state = executeCommand(state, 'git merge feat').state

    const layout = computeGraphLayout(state)
    const copyEdge = layout.edges.find((e) => e.id === 'copy-c3->c5')
    expect(copyEdge).toBeDefined()
    expect(copyEdge?.isCopyLink).toBe(true)

    const mergeEdges = layout.edges.filter((e) => e.toId === 'c6')
    expect(mergeEdges).toHaveLength(2)
  })

  it('attaches tracking branches like origin/main to layout nodes', () => {
    const state = createInitialState()
    const layout = computeGraphLayout(state)
    const c1 = layout.nodes.find((n) => n.id === 'c1')!
    expect(c1.branches).toContain('main')
    expect(c1.branches).toContain('origin/main')
    expect(c1.isHead).toBe(true)
  })
})
