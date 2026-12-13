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

  it('minimizes edge crossings using Sugiyama barycenter ordering when distant branches merge', () => {
    let state = createInitialState() // c1
    // Create 3 branches from c1: main (c2, lane 0), mid (c3, lane 1), far (c4, lane 2)
    state = executeCommand(state, 'touch main.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "main 1"').state // c2

    state = executeCommand(state, 'git switch -c mid c1').state
    state = executeCommand(state, 'touch mid.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "mid 1"').state // c3

    state = executeCommand(state, 'git switch -c far c1').state
    state = executeCommand(state, 'touch far.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "far 1"').state // c4

    // Advance mid to row 2 (c5), and merge far (c4) into main (c2) at row 2 (c6)
    state = executeCommand(state, 'git switch mid').state
    state = executeCommand(state, 'touch mid2.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "mid 2"').state // c5

    state = executeCommand(state, 'git switch main').state
    state = executeCommand(state, 'git merge far').state // c6 (parents: c2, c4)

    const layout = computeGraphLayout(state)
    const nodeById = Object.fromEntries(layout.nodes.map((n) => [n.id, n]))
    // Edge (c3 -> c5) and edge (c4 -> c6) must NOT cross!
    const c3 = nodeById['c3']!
    const c4 = nodeById['c4']!
    const c5 = nodeById['c5']!
    const c6 = nodeById['c6']!
    const crosses = (c3.lane - c4.lane) * (c5.lane - c6.lane) < 0
    expect(crosses).toBe(false)
  })

  it('handles dense 25-branch graphs with zero overlapping coordinates and strictly downward edges', () => {
    let state = createInitialState()
    for (let i = 1; i <= 25; i++) {
      state = executeCommand(state, `git switch -c b${i} c1`).state
      state = executeCommand(state, `touch f${i}.ts`).state
      state = executeCommand(state, 'git add .').state
      state = executeCommand(state, `git commit -m "branch ${i}"`).state
    }
    state = executeCommand(state, 'git switch main').state
    for (const i of [5, 12, 20, 25]) {
      state = executeCommand(state, `git merge b${i}`).state
    }

    const layout = computeGraphLayout(state)
    const coords = new Set(layout.nodes.map((n) => `${n.x},${n.y}`))
    expect(coords.size).toBe(layout.nodes.length)

    const nodeById = Object.fromEntries(layout.nodes.map((n) => [n.id, n]))
    for (const edge of layout.edges) {
      if (edge.isCopyLink) continue
      expect(nodeById[edge.fromId]!.y).toBeLessThan(nodeById[edge.toId]!.y)
    }
  })
})
