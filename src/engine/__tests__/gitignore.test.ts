import { describe, it, expect } from 'vitest'
import { createInitialState } from '../store'
import { executeCommand } from '../commands'

describe('.gitignore Support', () => {
  it('adds ignore pattern via ignore command and tracks .gitignore in workingTree', () => {
    const state = createInitialState()
    const res = executeCommand(state, 'ignore *.log')
    expect(res.ok).toBe(true)
    expect(res.state.ignorePatterns).toContain('*.log')
    expect(res.state.workingTree['.gitignore']).toBe('untracked')
  })

  it('skips ignored untracked files in git add . and reports clean in git status', () => {
    let state = createInitialState()
    state = executeCommand(state, 'ignore *.log').state
    state = executeCommand(state, 'git add .gitignore').state
    state = executeCommand(state, 'git commit -m "add gitignore"').state

    state = executeCommand(state, 'touch debug.log').state
    const statusRes = executeCommand(state, 'git status')
    expect(statusRes.ok).toBe(true)
    expect(statusRes.output).toContain('Working tree clean')

    const addRes = executeCommand(state, 'git add .')
    expect(addRes.ok).toBe(true)
    expect(addRes.state.stagingArea['debug.log']).toBeUndefined()
  })

  it('rejects explicit git add on an ignored file unless -f is passed', () => {
    let state = createInitialState()
    state = executeCommand(state, 'ignore .env').state
    state = executeCommand(state, 'touch .env').state

    const failRes = executeCommand(state, 'git add .env')
    expect(failRes.ok).toBe(false)
    expect(failRes.error?.toLowerCase()).toContain('ignored')

    const forceRes = executeCommand(state, 'git add -f .env')
    expect(forceRes.ok).toBe(true)
    expect(forceRes.state.stagingArea['.env']).toBe('added')
  })

  it('does not ignore files that are already tracked in HEAD', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch app.log').state
    state = executeCommand(state, 'git add app.log').state
    state = executeCommand(state, 'git commit -m "track app.log"').state

    state = executeCommand(state, 'ignore *.log').state
    state = executeCommand(state, 'edit app.log').state
    const statusRes = executeCommand(state, 'git status')
    expect(statusRes.output).toContain('app.log (modified)')

    const addRes = executeCommand(state, 'git add .')
    expect(addRes.state.stagingArea['app.log']).toBe('modified')
  })

  it('supports directory/prefix patterns like dist/ and unignore', () => {
    let state = createInitialState()
    state = executeCommand(state, 'ignore dist/').state
    state = executeCommand(state, 'git add .gitignore').state
    state = executeCommand(state, 'git commit -m "ignore dist"').state
    state = executeCommand(state, 'touch dist/bundle.js').state

    const statusRes = executeCommand(state, 'git status')
    expect(statusRes.output).toContain('Working tree clean')

    const unignoreRes = executeCommand(state, 'unignore dist/')
    expect(unignoreRes.ok).toBe(true)
    expect(unignoreRes.state.ignorePatterns).not.toContain('dist/')

    const statusAfter = executeCommand(unignoreRes.state, 'git status')
    expect(statusAfter.output).toContain('dist/bundle.js (untracked)')
  })
})
