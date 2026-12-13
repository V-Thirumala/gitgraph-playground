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
})
