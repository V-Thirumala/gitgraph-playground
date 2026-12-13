import { describe, it, expect } from 'vitest'
import { executeCommand } from '../commands'
import { resolveMergeConflict } from '../commands/merge'
import { applyInteractiveRebase, getRebasePlan } from '../commands/rebase'
import { LEVELS } from '../../data/levels'

describe('Guided Levels', () => {
  it('completes "first-branch" level with expected commands', () => {
    const level = LEVELS.find((l) => l.id === 'first-branch')!
    let state = level.initialState()
    expect(level.checkGoal(state)).toBe(false)

    state = executeCommand(state, 'git switch -c feat').state
    state = executeCommand(state, 'touch feat.ts').state
    state = executeCommand(state, 'git add .').state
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

  it('completes "cherry-pick-fix" level with git cherry-pick', () => {
    const level = LEVELS.find((l) => l.id === 'cherry-pick-fix')!
    expect(level).toBeDefined()
    let state = level.initialState()
    expect(level.checkGoal(state)).toBe(false)

    state = executeCommand(state, 'git cherry-pick c3').state
    expect(level.checkGoal(state)).toBe(true)
  })

  it('completes "revert-commit" level with git revert', () => {
    const level = LEVELS.find((l) => l.id === 'revert-commit')!
    expect(level).toBeDefined()
    let state = level.initialState()
    expect(level.checkGoal(state)).toBe(false)

    state = executeCommand(state, 'git revert c2').state
    expect(level.checkGoal(state)).toBe(true)
  })

  it('completes "stash-and-pop" level with git stash and git stash pop', () => {
    const level = LEVELS.find((l) => l.id === 'stash-and-pop')!
    expect(level).toBeDefined()
    let state = level.initialState()
    expect(level.checkGoal(state)).toBe(false)

    state = executeCommand(state, 'git stash').state
    state = executeCommand(state, 'touch fix.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "urgent fix"').state
    state = executeCommand(state, 'git stash pop').state
    expect(level.checkGoal(state)).toBe(true)
  })

  it('completes "merge-conflict" level by resolving conflict and merging', () => {
    const level = LEVELS.find((l) => l.id === 'merge-conflict')!
    expect(level).toBeDefined()
    let state = level.initialState()
    expect(level.checkGoal(state)).toBe(false)

    state = executeCommand(state, 'git merge feat').state
    state = resolveMergeConflict(state, 'theirs').state
    expect(level.checkGoal(state)).toBe(true)
  })

  it('completes "interactive-rebase" level by squashing commits onto main', () => {
    const level = LEVELS.find((l) => l.id === 'interactive-rebase')!
    expect(level).toBeDefined()
    let state = level.initialState()
    expect(level.checkGoal(state)).toBe(false)

    const plan = getRebasePlan(state, 'main')
    expect(plan.length).toBe(2)
    const items = plan.map((item, i) => ({
      ...item,
      action: i === 1 ? ('squash' as const) : ('pick' as const),
    }))
    state = applyInteractiveRebase(state, 'main', items).state
    expect(level.checkGoal(state)).toBe(true)
  })

  it('completes "remote-sync" level with git pull --rebase', () => {
    const level = LEVELS.find((l) => l.id === 'remote-sync')!
    expect(level).toBeDefined()
    let state = level.initialState()
    expect(level.checkGoal(state)).toBe(false)

    state = executeCommand(state, 'git pull --rebase').state
    expect(level.checkGoal(state)).toBe(true)
  })
})
