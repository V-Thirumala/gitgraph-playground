import { describe, it, expect } from 'vitest'
import { createInitialState } from '../store'
import { executeCommand } from '../commands'
import { resolveMergeConflict } from '../commands/merge'

describe('Real File Contents, Line-Level Diffs & Conflict Markers', () => {
  it('stores file contents via touch/edit, stages, commits, and shows line-level diff in git diff and git show', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch app.ts "const x = 1"').state
    expect(state.workingContents?.['app.ts']).toBe('const x = 1')

    state = executeCommand(state, 'git add app.ts').state
    state = executeCommand(state, 'git commit -m "add app"').state
    expect(state.commits['c2']?.contents?.['app.ts']).toBe('const x = 1')

    state = executeCommand(state, 'edit app.ts "const x = 2"').state
    const diffRes = executeCommand(state, 'git diff')
    expect(diffRes.ok).toBe(true)
    expect(diffRes.output).toContain('- const x = 1')
    expect(diffRes.output).toContain('+ const x = 2')

    state = executeCommand(state, 'git add app.ts').state
    state = executeCommand(state, 'git commit -m "update app"').state
    const showRes = executeCommand(state, 'git show c3')
    expect(showRes.ok).toBe(true)
    expect(showRes.output).toContain('- const x = 1')
    expect(showRes.output).toContain('+ const x = 2')
  })

  it('generates <<<<<<< / ======= / >>>>>>> conflict marker previews on merge conflict', () => {
    let state = createInitialState()
    state = executeCommand(state, 'git switch -c feat').state
    state = executeCommand(state, 'touch cfg.ts "port = 4000"').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "feat cfg"').state

    state = executeCommand(state, 'git switch main').state
    state = executeCommand(state, 'touch cfg.ts "port = 3000"').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "main cfg"').state

    const mergeRes = executeCommand(state, 'git merge feat')
    expect(mergeRes.state.pendingConflict).toBeDefined()
    const preview = mergeRes.state.pendingConflict?.previews?.['cfg.ts']
    expect(preview).toContain('<<<<<<< HEAD')
    expect(preview).toContain('port = 3000')
    expect(preview).toContain('=======')
    expect(preview).toContain('port = 4000')
    expect(preview).toContain('>>>>>>> feat')

    const resolved = resolveMergeConflict(mergeRes.state, 'ours')
    expect(resolved.ok).toBe(true)
    const tip = resolved.state.branches['main']!
    expect(resolved.state.commits[tip]?.contents?.['cfg.ts']).toBe('port = 3000')
  })
})
