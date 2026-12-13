import { describe, it, expect } from 'vitest'
import { createInitialState } from '../store'
import { executeCommand } from '../commands'

describe('Aggressive Bug Hunt: Contents, Stash, Diff --staged, Commit -a, Switch', () => {
  it('git diff --staged shows line-level diff hunks for staged file contents', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch app.ts "line 1"').state
    state = executeCommand(state, 'git add app.ts').state
    state = executeCommand(state, 'git commit -m "c2"').state

    state = executeCommand(state, 'edit app.ts "line 2"').state
    state = executeCommand(state, 'git add app.ts').state

    const res = executeCommand(state, 'git diff --staged')
    expect(res.ok).toBe(true)
    expect(res.output).toContain('- line 1')
    expect(res.output).toContain('+ line 2')
  })

  it('git commit -am updates commit contents from workingContents', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch app.ts "v1"').state
    state = executeCommand(state, 'git add app.ts').state
    state = executeCommand(state, 'git commit -m "v1"').state

    state = executeCommand(state, 'edit app.ts "v2"').state
    const res = executeCommand(state, 'git commit -am "v2"').state
    expect(res.commits['c3']?.contents?.['app.ts']).toBe('v2')
  })

  it('git switch syncs workingContents to the target branch commit contents', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch app.ts "main-v1"').state
    state = executeCommand(state, 'git add app.ts').state
    state = executeCommand(state, 'git commit -m "main"').state

    state = executeCommand(state, 'git switch -c feat').state
    state = executeCommand(state, 'edit app.ts "feat-v2"').state
    state = executeCommand(state, 'git add app.ts').state
    state = executeCommand(state, 'git commit -m "feat"').state
    expect(state.workingContents?.['app.ts']).toBe('feat-v2')

    state = executeCommand(state, 'git switch main').state
    expect(state.workingContents?.['app.ts']).toBe('main-v1')
  })

  it('git stash and git stash pop preserve workingContents and stagedContents', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch wip.ts "secret = 42"').state
    state = executeCommand(state, 'git stash').state
    expect(state.workingContents?.['wip.ts']).toBeUndefined()

    const popped = executeCommand(state, 'git stash pop').state
    expect(popped.workingTree['wip.ts']).toBe('untracked')
    expect(popped.workingContents?.['wip.ts']).toBe('secret = 42')
  })
})
