import { describe, it, expect } from 'vitest'
import { executeCommand } from '../commands'
import { LEVELS } from '../../data/levels'

describe('Guided Levels', () => {
  it('completes "first-branch" level with expected commands', () => {
    const level = LEVELS.find((l) => l.id === 'first-branch')!
    let state = level.initialState()
    expect(level.checkGoal(state)).toBe(false)

    state = executeCommand(state, 'git switch -c feat').state
    state = executeCommand(state, 'git commit -m "feat 1"').state
    expect(level.checkGoal(state)).toBe(true)
  })

  it('completes "rescue-reflog" level with git reset --hard c2', () => {
    const level = LEVELS.find((l) => l.id === 'rescue-reflog')!
    let state = level.initialState()
    expect(level.checkGoal(state)).toBe(false)

    state = executeCommand(state, 'git reset --hard c2').state
    expect(level.checkGoal(state)).toBe(true)
  })
})
