import { describe, it, expect } from 'vitest'
import { createInitialState } from '../store'
import { executeCommand } from '../commands'

describe('Niche Git Commands: git merge --squash and git blame', () => {
  it('supports git merge --squash to stage all branch changes without creating a merge commit', () => {
    let state = createInitialState()
    state = executeCommand(state, 'git switch -c feat').state
    state = executeCommand(state, 'touch a.ts "const a = 1"').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "feat 1"').state
    state = executeCommand(state, 'touch b.ts "const b = 2"').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "feat 2"').state

    state = executeCommand(state, 'git switch main').state
    const squashRes = executeCommand(state, 'git merge --squash feat')
    expect(squashRes.ok).toBe(true)
    // HEAD on main must still be c1 (no commit created yet), and a.ts & b.ts are staged
    expect(squashRes.state.branches['main']).toBe('c1')
    expect(squashRes.state.stagingArea['a.ts']).toBe('added')
    expect(squashRes.state.stagingArea['b.ts']).toBe('added')
    expect(squashRes.state.stagedContents?.['a.ts']).toBe('const a = 1')
    expect(squashRes.state.stagedContents?.['b.ts']).toBe('const b = 2')

    const committed = executeCommand(squashRes.state, 'git commit -m "squashed feat"')
    expect(committed.ok).toBe(true)
    const tip = committed.state.branches['main']!
    expect(committed.state.commits[tip]?.parentIds).toEqual(['c1'])
    expect(committed.state.commits[tip]?.tree['a.ts']).toBeDefined()
    expect(committed.state.commits[tip]?.tree['b.ts']).toBeDefined()
  })

  it('git merge --squash does not overwrite newer files on HEAD that feat never modified', () => {
    let state = createInitialState()
    state = executeCommand(state, 'git switch -c feat').state
    state = executeCommand(state, 'touch feat.ts "feat"').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "feat"').state

    state = executeCommand(state, 'git switch main').state
    state = executeCommand(state, 'edit README.md "main updated readme"').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "main readme"').state

    const squashRes = executeCommand(state, 'git merge --squash feat')
    expect(squashRes.ok).toBe(true)
    expect(squashRes.state.stagingArea['README.md']).toBeUndefined()
    expect(squashRes.state.stagingArea['feat.ts']).toBe('added')
  })

  it('supports git blame <file> attributing each line to the commit that introduced or last modified it', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch app.ts "line 1\\nline 2"').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "init app"').state // c2

    state = executeCommand(state, 'edit app.ts "line 1\\nline 2 edited\\nline 3"').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "update app"').state // c3

    const blame = executeCommand(state, 'git blame app.ts')
    expect(blame.ok).toBe(true)
    const lines = blame.output!.split('\n')
    expect(lines).toHaveLength(3)
    expect(lines[0]).toContain('c2')
    expect(lines[0]).toContain('line 1')
    expect(lines[1]).toContain('c3')
    expect(lines[1]).toContain('line 2 edited')
    expect(lines[2]).toContain('c3')
    expect(lines[2]).toContain('line 3')

    expect(executeCommand(state, 'git blame').ok).toBe(false)
    expect(executeCommand(state, 'git blame missing.ts').ok).toBe(false)
  })
})
