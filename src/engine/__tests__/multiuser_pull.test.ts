import { describe, it, expect } from 'vitest'
import { resolveRef } from '../store'
import { useGitPlayground } from '../../composables/useGitPlayground'

describe('Multi-User git pull & fetch workflow', () => {
  it('fast-forwards an unborn branch on git pull instead of creating a merge commit', () => {
    const pg = useGitPlayground()
    pg.run('git init')
    pg.addUser() // Bob
    pg.run('git clone https://github.com/alice/playground.git')
    pg.run('touch b1.ts')
    pg.run('git add .')
    pg.run('git commit -m "bob c1"')
    pg.run('git push')

    // Alice has 0 commits (unborn main) and runs git pull
    pg.switchUser(pg.users.value[0]!.id)
    pg.run('git pull')

    expect(pg.state.value.branches['main']).toBe('c1')
    expect(pg.state.value.commitOrder).toEqual(['c1'])
    expect(pg.state.value.commits['c1']?.parentIds).toEqual([])
  })

  it('resolves origin/main in resolveRef so git fetch + git merge origin/main works', () => {
    const pg = useGitPlayground()
    pg.run('git init')
    pg.run('touch a1.ts')
    pg.run('git add .')
    pg.run('git commit -m "alice c1"')
    pg.run('git push')

    pg.addUser() // Bob
    pg.run('git clone https://github.com/alice/playground.git')
    pg.run('touch b2.ts')
    pg.run('git add .')
    pg.run('git commit -m "bob c2"')
    pg.run('git push')

    // Alice commits c3 locally, then runs git fetch + git merge origin/main
    pg.switchUser(pg.users.value[0]!.id)
    pg.run('touch a3.ts')
    pg.run('git add .')
    pg.run('git commit -m "alice c3"')
    pg.run('git fetch')

    expect(resolveRef(pg.state.value, 'origin/main')).toBe('c2')

    pg.run('git merge origin/main')
    const mainTip = pg.state.value.branches['main']!
    expect(pg.state.value.commits[mainTip]?.parentIds).toEqual(['c3', 'c2'])
  })

  it('explains clearly when pulling a branch not on origin', () => {
    const pg = useGitPlayground()
    pg.run('git init')
    pg.run('touch c1.ts')
    pg.run('git add .')
    pg.run('git commit -m "c1"')
    pg.run('git switch -c local-only')
    pg.run('git pull')

    expect(pg.lastCommandOk.value).toBe(true)
    expect(pg.lastExplanation.value).toContain('origin/local-only')
  })

  it('supports git pull --rebase to replay local commits onto origin/main', () => {
    const pg = useGitPlayground()
    pg.run('git init')
    pg.run('touch a1.ts')
    pg.run('git add .')
    pg.run('git commit -m "alice c1"')
    pg.run('git push')

    pg.addUser() // Bob
    pg.run('git clone https://github.com/alice/playground.git')
    pg.run('touch b2.ts')
    pg.run('git add .')
    pg.run('git commit -m "bob c2"')
    pg.run('git push')

    pg.switchUser(pg.users.value[0]!.id)
    pg.run('touch a3.ts')
    pg.run('git add .')
    pg.run('git commit -m "alice c3"')
    pg.run('git pull --rebase')

    const mainTip = pg.state.value.branches['main']!
    expect(pg.state.value.commits[mainTip]?.parentIds).toEqual(['c2'])
    expect(pg.state.value.commits[mainTip]?.copiedFromId).toBe('c3')
  })
})
