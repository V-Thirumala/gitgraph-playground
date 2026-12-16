// @vitest-environment happy-dom
import { describe, it, expect, beforeEach } from 'vitest'
import { useGitPlayground } from '../useGitPlayground'

describe('useGitPlayground', () => {
  beforeEach(() => {
    localStorage.clear()
  })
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

  it('persists workspace state to localStorage and restores it on reload', () => {
    const pg1 = useGitPlayground()
    pg1.run('git init')
    pg1.run('touch persisted.ts')
    pg1.run('git add .')
    pg1.run('git commit -m "persisted commit"')
    pg1.addUser()

    const pg2 = useGitPlayground()
    expect(pg2.users.value).toHaveLength(2)
    expect(pg2.activeUser.value.name).toBe('Bob')
    pg2.switchUser(pg2.users.value[0]!.id)
    expect(pg2.state.value.commits['c1']?.message).toBe('persisted commit')

    pg2.resetPlayground()
    const pg3 = useGitPlayground()
    expect(pg3.users.value).toHaveLength(1)
    expect(pg3.state.value.initialized).toBe(false)
  })

  it('supports selectLevel, tracks levelGoalReached, and seeds remote state for Level 10 (remote-sync)', () => {
    const pg = useGitPlayground()
    expect(pg.currentLevelId.value).toBe('free-play')
    expect(pg.levelGoalReached.value).toBe(false)

    pg.selectLevel('remote-sync')
    expect(pg.currentLevelId.value).toBe('remote-sync')
    expect(pg.state.value.remoteBranches['main']).toBe('c2')
    expect(pg.levelGoalReached.value).toBe(false)

    pg.run('git pull --rebase')
    expect(pg.lastCommandOk.value).toBe(true)
    expect(pg.levelGoalReached.value).toBe(true)
  })

  it('rejects git rebase -i before git init and logs error to terminalLog', () => {
    const pg = useGitPlayground()
    pg.run('git rebase -i main')
    expect(pg.lastCommandOk.value).toBe(false)
    expect(pg.lastExplanation.value).toContain('Not a git repository')
    expect(pg.terminalLog.value).toHaveLength(1)
    expect(pg.terminalLog.value[0]?.ok).toBe(false)

    // Also logs to terminalLog when initialized but nothing to rebase
    pg.run('git init')
    pg.run('touch a.ts')
    pg.run('git add a.ts')
    pg.run('git commit -m "c1"')
    const logLenBefore = pg.terminalLog.value.length
    pg.run('git rebase -i main')
    expect(pg.lastCommandOk.value).toBe(false)
    expect(pg.terminalLog.value).toHaveLength(logLenBefore + 1)
    expect(pg.terminalLog.value[logLenBefore]?.ok).toBe(false)
  })
})
