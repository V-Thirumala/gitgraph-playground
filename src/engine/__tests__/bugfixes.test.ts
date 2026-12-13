import { describe, it, expect } from 'vitest'
import { createInitialState } from '../store'
import { executeCommand } from '../commands'
import { resolveMergeConflict } from '../commands/merge'
import { useGitPlayground } from '../../composables/useGitPlayground'

describe('Bugfix Regression Tests', () => {
  it('git pull detects merge conflict when local and remote modified the same file', () => {
    let state = createInitialState()
    // Simulate remote having c2 that touched app.ts
    state.commits['c2'] = {
      id: 'c2',
      message: 'remote app.ts',
      parentIds: ['c1'],
      timestamp: 2,
      tree: { 'README.md': 'clean', 'app.ts': 'clean' },
    }
    state.commitOrder.push('c2')
    state.remoteBranches['main'] = 'c2'
    state.nextCommitNum = 3

    // Local commits c3 touching app.ts
    state = executeCommand(state, 'touch app.ts').state
    state = executeCommand(state, 'git add app.ts').state
    state = executeCommand(state, 'git commit -m "local app.ts"').state

    const pullRes = executeCommand(state, 'git pull')
    expect(pullRes.ok).toBe(true)
    expect(pullRes.state.pendingConflict).toBeDefined()
    expect(pullRes.state.pendingConflict?.files).toContain('app.ts')

    const resolved = resolveMergeConflict(pullRes.state, 'both')
    expect(resolved.ok).toBe(true)
    expect(resolved.state.pendingConflict).toBeUndefined()
    expect(resolved.state.commits[resolved.state.branches['main']!]?.parentIds).toHaveLength(2)
  })

  it('prevents commit ID collisions across users and includes all fetched ancestors in commitOrder', () => {
    const pg = useGitPlayground()
    pg.run('git init')
    pg.run('touch a1.ts')
    pg.run('git add .')
    pg.run('git commit -m "alice c1"')
    pg.run('git push')

    // Add Bob and clone Alice
    pg.addUser()
    pg.run('git clone https://github.com/alice/playground.git')
    pg.run('touch b2.ts')
    pg.run('git add .')
    pg.run('git commit -m "bob c2"')
    pg.run('touch b3.ts')
    pg.run('git add .')
    pg.run('git commit -m "bob c3"')
    pg.run('git push')

    // Switch back to Alice and commit independently — ID must not collide with Bob's c2/c3
    pg.switchUser(pg.users.value[0]!.id)
    pg.run('touch a4.ts')
    pg.run('git add .')
    pg.run('git commit -m "alice c4"')
    expect(pg.state.value.branches['main']).toBe('c4')

    // Alice fetches Bob's 2-commit push — both c2 and c3 must be in commitOrder
    pg.run('git fetch')
    expect(pg.state.value.commitOrder).toContain('c2')
    expect(pg.state.value.commitOrder).toContain('c3')
    expect(pg.state.value.commitOrder).toContain('c4')
  })
})
