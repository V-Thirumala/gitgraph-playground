import { describe, it, expect } from 'vitest'
import { createInitialState } from '../store'
import { executeCommand } from '../commands'

describe('git bisect', () => {
  function buildFiveCommitHistory() {
    let state = createInitialState() // c1 (good)
    for (let i = 2; i <= 5; i++) {
      state = executeCommand(state, `touch f${i}.ts "step ${i}"`).state
      state = executeCommand(state, 'git add .').state
      state = executeCommand(state, `git commit -m "commit ${i}"`).state
    }
    return state
  }

  it('binary-searches between good and bad commits to identify the first bad commit and resets cleanly', () => {
    let state = buildFiveCommitHistory() // c1..c5, HEAD on main (c5)

    const start = executeCommand(state, 'git bisect start')
    expect(start.ok).toBe(true)
    expect(start.state.bisect).toBeDefined()

    // Mark c5 bad and c1 good -> candidates [c2, c3, c4, c5], mid is c3
    const bad = executeCommand(start.state, 'git bisect bad')
    expect(bad.ok).toBe(true)

    const good = executeCommand(bad.state, 'git bisect good c1')
    expect(good.ok).toBe(true)
    expect(good.state.head).toEqual({ type: 'detached', commitId: 'c3' })
    expect(good.state.workingTree['f4.ts']).toBeUndefined()

    // Suppose c3 is bad -> first bad must be in [c2, c3], mid is c2
    const markC3Bad = executeCommand(good.state, 'git bisect bad')
    expect(markC3Bad.ok).toBe(true)
    expect(markC3Bad.state.head).toEqual({ type: 'detached', commitId: 'c2' })

    // Suppose c2 is good -> c3 is the first bad commit!
    const markC2Good = executeCommand(markC3Bad.state, 'git bisect good')
    expect(markC2Good.ok).toBe(true)
    expect(markC2Good.output).toContain('c3 is the first bad commit')

    // Reset restores original branch (main at c5)
    const reset = executeCommand(markC2Good.state, 'git bisect reset')
    expect(reset.ok).toBe(true)
    expect(reset.state.bisect).toBeUndefined()
    expect(reset.state.head).toEqual({ type: 'branch', ref: 'main' })
    expect(reset.state.workingTree['f5.ts']).toBe('clean')
  })

  it('supports git bisect start <bad> <good> shorthand and validates error states', () => {
    const state = buildFiveCommitHistory()

    expect(executeCommand(state, 'git bisect bad').ok).toBe(false)
    expect(executeCommand(state, 'git bisect good').ok).toBe(false)
    expect(executeCommand(state, 'git bisect reset').ok).toBe(false)
    expect(executeCommand(state, 'git bisect unknown').ok).toBe(false)

    const quick = executeCommand(state, 'git bisect start c5 c1')
    expect(quick.ok).toBe(true)
    expect(quick.state.head.type).toBe('detached')

    // Duplicate start while active errors clearly
    expect(executeCommand(quick.state, 'git bisect start').ok).toBe(false)
  })

  it('bisects across merged feature branches (non-first-parent DAG commits)', () => {
    let state = createInitialState() // c1 (good)
    state = executeCommand(state, 'git switch -c feat').state
    state = executeCommand(state, 'touch feat1.ts "ok"').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "feat 1"').state // c2
    state = executeCommand(state, 'touch feat2.ts "buggy"').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "feat 2 (bug)"').state // c3

    state = executeCommand(state, 'git switch main').state
    state = executeCommand(state, 'touch main1.ts "ok"').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "main 1"').state // c4

    // Merge feat (c3) into main (c4) -> c5 (merge commit, first parent is c4, second parent is c3)
    state = executeCommand(state, 'git merge feat').state // c5

    const started = executeCommand(state, 'git bisect start c5 c1')
    expect(started.ok).toBe(true)
    // Candidates across the full DAG should include c2 and c3 from the merged feat branch
    expect(started.state.bisect?.candidates).toContain('c2')
    expect(started.state.bisect?.candidates).toContain('c3')

    // Mark c4 (main) good, c2 (feat1) good -> narrows down to c3 or c5; mark c5 bad -> finds c3 if c3 tested bad
    let cur = started.state
    while (cur.bisect && cur.bisect.candidates.length > 1) {
      const id = cur.bisect.currentId!
      const isBad = id === 'c3' || id === 'c5'
      cur = executeCommand(cur, isBad ? 'git bisect bad' : 'git bisect good').state
    }
    expect(cur.bisect?.currentId).toBe('c3')
  })
})
