import { describe, it, expect } from 'vitest'
import { createInitialState } from '../store'
import { executeCommand } from '../commands'
import { resolveMergeConflict } from '../commands/merge'
import { applyInteractiveRebase } from '../commands/rebase'

describe('Merge Conflict & Interactive Rebase', () => {
  it('detects merge conflict when both branches modify the same file and resolves it', () => {
    let state = createInitialState()
    state = executeCommand(state, 'git switch -c feat').state
    state = executeCommand(state, 'touch app.ts').state
    state = executeCommand(state, 'git add app.ts').state
    state = executeCommand(state, 'git commit -m "feat app"').state

    state = executeCommand(state, 'git switch main').state
    state = executeCommand(state, 'touch app.ts').state
    state = executeCommand(state, 'git add app.ts').state
    state = executeCommand(state, 'git commit -m "main app"').state

    const mergeRes = executeCommand(state, 'git merge feat')
    expect(mergeRes.ok).toBe(true)
    expect(mergeRes.state.pendingConflict).toBeDefined()
    expect(mergeRes.state.pendingConflict?.files).toContain('app.ts')

    const resolved = resolveMergeConflict(mergeRes.state, 'both')
    expect(resolved.ok).toBe(true)
    expect(resolved.state.pendingConflict).toBeUndefined()
    const mainTip = resolved.state.branches['main']!
    expect(resolved.state.commits[mainTip]?.parentIds).toHaveLength(2)
  })

  it('applies interactive rebase with squash and drop', () => {
    let state = createInitialState()
    state = executeCommand(state, 'git switch -c feat').state
    state = executeCommand(state, 'touch f1.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "feat 1"').state
    state = executeCommand(state, 'touch f2.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "feat 2"').state
    state = executeCommand(state, 'touch f3.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "wip drop"').state

    const res = applyInteractiveRebase(state, 'main', [
      { id: 'c2', action: 'pick', message: 'feat 1' },
      { id: 'c3', action: 'squash', message: 'feat 1 + 2' },
      { id: 'c4', action: 'drop', message: 'wip drop' },
    ])

    expect(res.ok).toBe(true)
    const featTip = res.state.branches['feat']!
    expect(res.state.commits[featTip]?.message).toBe('feat 1 + 2')
    expect(res.state.commits[featTip]?.parentIds).toEqual(['c1'])
  })
})
