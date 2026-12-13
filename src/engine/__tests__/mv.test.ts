import { describe, it, expect } from 'vitest'
import { createInitialState } from '../store'
import { executeCommand } from '../commands'

describe('File Rename Support (mv and git mv)', () => {
  it('supports git mv on a tracked file and stages deletion + addition with contents', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch old.ts "export const x = 1"').state
    state = executeCommand(state, 'git add old.ts').state
    state = executeCommand(state, 'git commit -m "add old.ts"').state

    const mvRes = executeCommand(state, 'git mv old.ts new.ts')
    expect(mvRes.ok).toBe(true)
    expect(mvRes.state.workingTree['old.ts']).toBeUndefined()
    expect(mvRes.state.workingTree['new.ts']).toBe('clean')
    expect(mvRes.state.stagingArea['old.ts']).toBe('deleted')
    expect(mvRes.state.stagingArea['new.ts']).toBe('added')
    expect(mvRes.state.stagedContents?.['new.ts']).toBe('export const x = 1')

    const committed = executeCommand(mvRes.state, 'git commit -m "rename old to new"').state
    expect(committed.commits['c3']?.tree['old.ts']).toBeUndefined()
    expect(committed.commits['c3']?.tree['new.ts']).toBe('c3')
    expect(committed.commits['c3']?.contents?.['new.ts']).toBe('export const x = 1')
  })

  it('supports shell mv on tracked and untracked files', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch draft.ts "hello"').state

    const mvUntracked = executeCommand(state, 'mv draft.ts notes.ts')
    expect(mvUntracked.ok).toBe(true)
    expect(mvUntracked.state.workingTree['draft.ts']).toBeUndefined()
    expect(mvUntracked.state.workingTree['notes.ts']).toBe('untracked')
    expect(mvUntracked.state.workingContents?.['notes.ts']).toBe('hello')

    const mvTracked = executeCommand(mvUntracked.state, 'mv README.md DOCS.md')
    expect(mvTracked.ok).toBe(true)
    expect(mvTracked.state.workingTree['README.md']).toBe('deleted')
    expect(mvTracked.state.workingTree['DOCS.md']).toBe('untracked')
  })

  it('rejects mv and git mv on missing source, missing args, or existing destination', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch app.ts').state

    expect(executeCommand(state, 'git mv').ok).toBe(false)
    expect(executeCommand(state, 'git mv missing.ts other.ts').ok).toBe(false)
    expect(executeCommand(state, 'git mv README.md app.ts').ok).toBe(false)
    expect(executeCommand(state, 'mv').ok).toBe(false)
    expect(executeCommand(state, 'mv missing.ts other.ts').ok).toBe(false)
    expect(executeCommand(state, 'mv README.md app.ts').ok).toBe(false)
  })
})
