import { describe, it, expect } from 'vitest'
import { useGitPlayground } from '../../composables/useGitPlayground'

describe('Multi-User Isolation & Remote Sync Fidelity', () => {
  it('does not leak unfetched remote commits into another user local graph or commands before git fetch', () => {
    const pg = useGitPlayground()
    const aliceId = pg.users.value[0]!.id

    // Alice creates c1 and pushes
    pg.run('git init')
    pg.run('touch a1.ts')
    pg.run('git add .')
    pg.run('git commit -m "alice c1"')
    pg.run('git push')

    // Bob clones, commits c2, and pushes
    pg.addUser()
    pg.run('git clone https://github.com/alice/playground.git')
    pg.run('touch b2.ts')
    pg.run('git add .')
    pg.run('git commit -m "bob c2"')
    pg.run('git push')

    // Switch back to Alice without fetching; Alice commits c3 locally
    pg.switchUser(aliceId)
    pg.run('touch a3.ts')
    pg.run('git add .')
    pg.run('git commit -m "alice c3"')

    expect(pg.state.value.commitOrder).not.toContain('c2')
    expect(pg.state.value.commits['c2']).toBeUndefined()

    pg.run('git show c2')
    expect(pg.lastCommandOk.value).toBe(false)

    // Once Alice fetches, c2 becomes visible under origin/main
    pg.run('git fetch')
    expect(pg.state.value.trackingBranches['origin/main']).toBe('c2')
    expect(pg.state.value.commitOrder).toContain('c2')
    expect(pg.state.value.commits['c2']).toBeDefined()
  })

  it('preserves newer shared remote branches when a third user clones an older user snapshot', () => {
    const pg = useGitPlayground()

    // Alice pushes c1
    pg.run('git init')
    pg.run('touch a1.ts')
    pg.run('git add .')
    pg.run('git commit -m "alice c1"')
    pg.run('git push')

    // Bob clones Alice, pushes c2 -> origin/main is now c2
    pg.addUser()
    pg.run('git clone https://github.com/alice/playground.git')
    pg.run('touch b2.ts')
    pg.run('git add .')
    pg.run('git commit -m "bob c2"')
    pg.run('git push')

    // Charlie clones Alice (whose local main is still c1)
    pg.addUser()
    pg.run('git clone https://github.com/alice/playground.git')

    expect(pg.state.value.remoteBranches['main']).toBe('c2')

    // Charlie pulling from origin should fast-forward to Bob's c2
    pg.run('git pull')
    expect(pg.lastCommandOk.value).toBe(true)
    expect(pg.state.value.branches['main']).toBe('c2')
  })

  it('isolates pendingRebase per user session when switching users', () => {
    const pg = useGitPlayground()
    const aliceId = pg.users.value[0]!.id

    pg.run('git init')
    pg.run('touch a.ts')
    pg.run('git add .')
    pg.run('git commit -m "c1"')
    pg.run('git switch -c feat')
    pg.run('touch b.ts')
    pg.run('git add .')
    pg.run('git commit -m "c2"')

    pg.run('git rebase -i main')
    expect(pg.pendingRebase.value).not.toBeNull()

    pg.addUser()
    expect(pg.pendingRebase.value).toBeNull()

    pg.switchUser(aliceId)
    expect(pg.pendingRebase.value).not.toBeNull()
  })

  it('supports multi-user feature branch collaboration via git fetch and git merge origin/<branch>', () => {
    const pg = useGitPlayground()
    const aliceId = pg.users.value[0]!.id

    pg.run('git init')
    pg.run('touch base.ts')
    pg.run('git add .')
    pg.run('git commit -m "base"')
    pg.run('git push')

    // Bob clones and pushes a new feature branch
    pg.addUser()
    pg.run('git clone https://github.com/alice/playground.git')
    pg.run('git switch -c feat-auth')
    pg.run('touch auth.ts')
    pg.run('git add .')
    pg.run('git commit -m "add auth"')
    pg.run('git push origin feat-auth')

    // Alice fetches and merges origin/feat-auth into main
    pg.switchUser(aliceId)
    pg.run('git fetch')
    expect(pg.state.value.trackingBranches['origin/feat-auth']).toBe('c2')

    pg.run('git merge origin/feat-auth')
    expect(pg.lastCommandOk.value).toBe(true)
    expect(pg.state.value.branches['main']).toBe('c2')
    expect(pg.state.value.workingTree['auth.ts']).toBe('clean')
  })

  it('rejects non-fast-forward push across users, resolves pull conflict, and lets user push merged result', () => {
    const pg = useGitPlayground()
    const aliceId = pg.users.value[0]!.id

    pg.run('git init')
    pg.run('touch shared.ts')
    pg.run('git add .')
    pg.run('git commit -m "init"')
    pg.run('git push')

    // Bob clones and pushes conflicting edit to shared.ts
    pg.addUser()
    const bobId = pg.users.value[1]!.id
    pg.run('git clone https://github.com/alice/playground.git')
    pg.run('edit shared.ts')
    pg.run('git add .')
    pg.run('git commit -m "bob edit"')
    pg.run('git push')

    // Alice edits shared.ts locally and tries to push -> rejected
    pg.switchUser(aliceId)
    pg.run('edit shared.ts')
    pg.run('git add .')
    pg.run('git commit -m "alice edit"')
    pg.run('git push')
    expect(pg.lastCommandOk.value).toBe(false)
    expect(pg.lastExplanation.value.toLowerCase()).toContain('rejected')

    // Alice runs git pull -> conflict detected -> resolveConflict('both') -> git push succeeds
    pg.run('git pull')
    expect(pg.state.value.pendingConflict?.files).toContain('shared.ts')
    pg.resolveConflict('both')
    expect(pg.state.value.pendingConflict).toBeUndefined()

    pg.run('git push')
    expect(pg.lastCommandOk.value).toBe(true)

    // Bob pulls Alice's merge resolution cleanly
    pg.switchUser(bobId)
    pg.run('git pull')
    expect(pg.lastCommandOk.value).toBe(true)
    expect(pg.state.value.branches['main']).toBe(pg.state.value.remoteBranches['main'])
  })

  it('keeps undo/redo, terminal logs, and availableRepos strictly isolated across 6 users', () => {
    const pg = useGitPlayground()
    pg.run('git init')
    pg.run('touch a.ts')
    pg.run('git add .')
    pg.run('git commit -m "c1"')

    for (let i = 0; i < 5; i++) {
      pg.addUser()
    }
    expect(pg.users.value.map((u) => u.name)).toEqual([
      'Alice',
      'Bob',
      'Charlie',
      'Dave',
      'Eve',
      'Dev 6',
    ])

    // Only Alice is initialized, so Dev 6 sees only Alice in availableRepos
    expect(pg.availableRepos.value.map((r) => r.ownerName)).toEqual(['Alice'])

    // Dev 6 clones Alice and creates a file, then undoes — Alice's state & log are unaffected
    pg.run('git clone https://github.com/alice/playground.git')
    pg.run('touch dev6.ts')
    expect(pg.state.value.workingTree['dev6.ts']).toBe('untracked')

    pg.undo()
    expect(pg.state.value.workingTree['dev6.ts']).toBeUndefined()
    expect(pg.canRedo.value).toBe(true)

    pg.switchUser(pg.users.value[0]!.id)
    expect(pg.canRedo.value).toBe(false)
    expect(pg.terminalLog.value.some((e) => e.command.includes('dev6.ts'))).toBe(false)
  })
})
