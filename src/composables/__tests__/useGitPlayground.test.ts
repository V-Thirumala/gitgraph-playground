import { describe, it, expect } from 'vitest'
import { useGitPlayground } from '../useGitPlayground'

describe('useGitPlayground', () => {
  it('supports undo, redo, clear, and reset-playground commands', () => {
    const pg = useGitPlayground()
    pg.run('git init')
    pg.run('touch app.ts')
    expect(pg.state.value.workingTree['app.ts']).toBe('untracked')
    expect(pg.terminalLog.value).toHaveLength(2)
    expect(pg.canUndo.value).toBe(true)

    pg.run('undo')
    expect(pg.state.value.workingTree['app.ts']).toBeUndefined()
    expect(pg.canRedo.value).toBe(true)

    pg.run('redo')
    expect(pg.state.value.workingTree['app.ts']).toBe('untracked')

    pg.run('clear')
    expect(pg.terminalLog.value).toHaveLength(0)

    pg.addUser()
    expect(pg.users.value).toHaveLength(2)
    pg.run('reset-playground')
    expect(pg.users.value).toHaveLength(1)
    expect(pg.state.value.initialized).toBe(false)
  })

  it('handles interactive rebase flow (pendingRebase, cancelRebase, applyRebase, and empty rebase)', () => {
    const pg = useGitPlayground()
    pg.run('git init')
    pg.run('touch a.ts')
    pg.run('git add .')
    pg.run('git commit -m "c1"')

    // Nothing to rebase onto main
    pg.run('git rebase -i main')
    expect(pg.pendingRebase.value).toBeNull()
    expect(pg.lastCommandOk.value).toBe(false)

    pg.run('git switch -c feat')
    pg.run('touch b.ts')
    pg.run('git add .')
    pg.run('git commit -m "feat 1"')

    pg.run('git rebase -i main')
    expect(pg.pendingRebase.value?.items).toHaveLength(1)

    pg.cancelRebase()
    expect(pg.pendingRebase.value).toBeNull()

    pg.run('git rebase -i main')
    pg.applyRebase([{ id: 'c2', action: 'reword', message: 'feat reworded' }])
    expect(pg.pendingRebase.value).toBeNull()
    const featTip = pg.state.value.branches['feat']!
    expect(pg.state.value.commits[featTip]?.message).toBe('feat reworded')
  })

  it('handles merge conflict resolution flow via resolveConflict', () => {
    const pg = useGitPlayground()
    pg.run('git init')
    pg.run('touch base.ts')
    pg.run('git add .')
    pg.run('git commit -m "base"')

    pg.run('git switch -c feat')
    pg.run('edit base.ts')
    pg.run('git add .')
    pg.run('git commit -m "feat edit"')

    pg.run('git switch main')
    pg.run('edit base.ts')
    pg.run('git add .')
    pg.run('git commit -m "main edit"')

    pg.run('git merge feat')
    expect(pg.state.value.pendingConflict?.files).toContain('base.ts')

    pg.resolveConflict('both')
    expect(pg.state.value.pendingConflict).toBeUndefined()
    expect(pg.lastCommandOk.value).toBe(true)
    const mainTip = pg.state.value.branches['main']!
    expect(pg.state.value.commits[mainTip]?.parentIds).toHaveLength(2)
  })
})
