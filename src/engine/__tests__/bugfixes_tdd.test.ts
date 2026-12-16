import { describe, expect, it } from 'vitest'
import { executeCommand } from '../commands'
import { resolveMergeConflict } from '../commands/merge'
import { applyInteractiveRebase } from '../commands/rebase'
import { cloneFromRemote } from '../commands/remote'
import { createEmptyState, createInitialState, getHeadCommitId, getReachableCommitIds } from '../store'

describe('TDD bugfixes for reset, cherry-pick, and revert', () => {
  it('git reset --hard clears stagedContents and restores workingContents to target commit', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch app.ts "v1"').state
    state = executeCommand(state, 'git add app.ts').state
    state = executeCommand(state, 'git commit -m "add app v1"').state

    // Modify and stage app.ts, plus add a new untracked+staged file temp.ts
    state = executeCommand(state, 'edit app.ts "v2"').state
    state = executeCommand(state, 'git add app.ts').state
    state = executeCommand(state, 'touch temp.ts "temp"').state
    state = executeCommand(state, 'git add temp.ts').state

    const res = executeCommand(state, 'git reset --hard HEAD')
    expect(res.ok).toBe(true)
    expect(res.state.stagingArea).toEqual({})
    expect(res.state.stagedContents ?? {}).toEqual({})
    expect(res.state.workingTree['app.ts']).toBe('clean')
    expect(res.state.workingContents?.['app.ts']).toBe('v1')
    expect(res.state.workingTree['temp.ts']).toBeUndefined()
    expect(res.state.workingContents?.['temp.ts']).toBeUndefined()
  })

  it('git reset --mixed marks files present in target commit but absent from working tree as deleted', () => {
    let state = createInitialState()
    state = executeCommand(state, 'git switch -c feat').state
    state = executeCommand(state, 'touch feat.ts "feature"').state
    state = executeCommand(state, 'git add feat.ts').state
    state = executeCommand(state, 'git commit -m "add feat"').state

    // Switch back to main (feat.ts is not in workingTree)
    state = executeCommand(state, 'git switch main').state
    expect(state.workingTree['feat.ts']).toBeUndefined()

    // Mixed reset main to feat: working tree is untouched, so feat.ts is missing -> deleted
    const res = executeCommand(state, 'git reset --mixed feat')
    expect(res.ok).toBe(true)
    expect(res.state.branches.main).toBe(res.state.branches.feat)
    expect(res.state.stagingArea).toEqual({})
    expect(res.state.workingTree['feat.ts']).toBe('deleted')
  })

  it('git cherry-pick detects conflict when HEAD and cherry-picked commit modify the same file', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch app.ts "base"').state
    state = executeCommand(state, 'git add app.ts').state
    state = executeCommand(state, 'git commit -m "base"').state

    // Branch feat modifies app.ts -> c3
    state = executeCommand(state, 'git switch -c feat').state
    state = executeCommand(state, 'edit app.ts "theirs"').state
    state = executeCommand(state, 'git add app.ts').state
    state = executeCommand(state, 'git commit -m "feat change"').state
    const featCommitId = getHeadCommitId(state)

    // Back on main, modify app.ts -> c4
    state = executeCommand(state, 'git switch main').state
    state = executeCommand(state, 'edit app.ts "ours"').state
    state = executeCommand(state, 'git add app.ts').state
    state = executeCommand(state, 'git commit -m "main change"').state
    const mainCommitId = getHeadCommitId(state)

    const cp = executeCommand(state, `git cherry-pick ${featCommitId}`)
    expect(cp.ok).toBe(true)
    expect(cp.state.pendingConflict).toBeDefined()
    expect(cp.state.pendingConflict?.files).toContain('app.ts')
    expect(cp.state.pendingConflict?.previews?.['app.ts']).toContain('ours')
    expect(cp.state.pendingConflict?.previews?.['app.ts']).toContain('theirs')

    const resolved = resolveMergeConflict(cp.state, 'theirs')
    expect(resolved.ok).toBe(true)
    expect(resolved.state.pendingConflict).toBeUndefined()
    const newHeadId = getHeadCommitId(resolved.state)
    const newCommit = resolved.state.commits[newHeadId]!
    expect(newCommit.parentIds).toEqual([mainCommitId])
    expect(newCommit.copiedFromId).toBe(featCommitId)
    expect(newCommit.contents?.['app.ts']).toBe('theirs')
  })

  it('git revert detects conflict when HEAD modified the same file after target commit', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch app.ts "v1"').state
    state = executeCommand(state, 'git add app.ts').state
    state = executeCommand(state, 'git commit -m "v1"').state

    state = executeCommand(state, 'edit app.ts "v2"').state
    state = executeCommand(state, 'git add app.ts').state
    state = executeCommand(state, 'git commit -m "v2"').state
    const v2Id = getHeadCommitId(state)

    state = executeCommand(state, 'edit app.ts "v3"').state
    state = executeCommand(state, 'git add app.ts').state
    state = executeCommand(state, 'git commit -m "v3"').state
    const v3Id = getHeadCommitId(state)

    const rev = executeCommand(state, `git revert ${v2Id}`)
    expect(rev.ok).toBe(true)
    expect(rev.state.pendingConflict).toBeDefined()
    expect(rev.state.pendingConflict?.files).toContain('app.ts')

    const resolved = resolveMergeConflict(rev.state, 'ours')
    expect(resolved.ok).toBe(true)
    expect(resolved.state.pendingConflict).toBeUndefined()
    const newHeadId = getHeadCommitId(resolved.state)
    const newCommit = resolved.state.commits[newHeadId]!
    expect(newCommit.parentIds).toEqual([v3Id])
    expect(newCommit.message).toContain('Revert')
    expect(newCommit.contents?.['app.ts']).toBe('v3')
  })

  it('rm and git rm clean up workingContents and stagedContents', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch tracked.ts "tracked-v1"').state
    state = executeCommand(state, 'git add tracked.ts').state
    state = executeCommand(state, 'git commit -m "add tracked"').state

    // git rm tracked file removes workingContents and stagedContents
    state = executeCommand(state, 'edit tracked.ts "tracked-v2"').state
    state = executeCommand(state, 'git add tracked.ts').state
    const gitRmRes = executeCommand(state, 'git rm tracked.ts')
    expect(gitRmRes.ok).toBe(true)
    expect(gitRmRes.state.workingTree['tracked.ts']).toBeUndefined()
    expect(gitRmRes.state.workingContents?.['tracked.ts']).toBeUndefined()
    expect(gitRmRes.state.stagedContents?.['tracked.ts']).toBeUndefined()

    // rm untracked file removes workingContents
    let state2 = createInitialState()
    state2 = executeCommand(state2, 'touch temp.ts "temp-data"').state
    const rmRes = executeCommand(state2, 'rm temp.ts')
    expect(rmRes.ok).toBe(true)
    expect(rmRes.state.workingTree['temp.ts']).toBeUndefined()
    expect(rmRes.state.workingContents?.['temp.ts']).toBeUndefined()
  })

  it('cloneFromRemote does not leak uncommitted workingContents or stagedContents from source', () => {
    let source = createInitialState()
    source = executeCommand(source, 'touch dirty.ts "uncommitted"').state
    source = executeCommand(source, 'touch staged_only.ts "staged-secret"').state
    source = executeCommand(source, 'git add staged_only.ts').state

    const target = createEmptyState()
    const cloned = cloneFromRemote(target, 'https://git.local/alice', {
      'https://git.local/alice': source,
    })
    expect(cloned.ok).toBe(true)
    expect(cloned.state.workingTree['dirty.ts']).toBeUndefined()
    expect(cloned.state.workingContents?.['dirty.ts']).toBeUndefined()
    expect(cloned.state.stagedContents ?? {}).toEqual({})
  })

  it('git bisect does not mutate bisect state when given an invalid range', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch a.ts "1"').state
    state = executeCommand(state, 'git add a.ts').state
    state = executeCommand(state, 'git commit -m "c2"').state
    const c2Id = getHeadCommitId(state)

    state = executeCommand(state, 'git bisect start').state
    state = executeCommand(state, `git bisect bad ${c2Id}`).state

    // Marking the same bad commit as good produces an empty/invalid range
    const invalidRes = executeCommand(state, `git bisect good ${c2Id}`)
    expect(invalidRes.ok).toBe(false)
    expect(invalidRes.state.bisect?.goodIds ?? []).toEqual([])
    expect(invalidRes.state.bisect?.goodId).toBeUndefined()
  })

  it('applyInteractiveRebase preserves and merges file contents across pick and squash', () => {
    let state = createInitialState()
    state = executeCommand(state, 'git switch -c feat').state
    state = executeCommand(state, 'touch a.ts "alpha"').state
    state = executeCommand(state, 'git add a.ts').state
    state = executeCommand(state, 'git commit -m "c2"').state
    const c2Id = getHeadCommitId(state)

    state = executeCommand(state, 'touch b.ts "beta"').state
    state = executeCommand(state, 'git add b.ts').state
    state = executeCommand(state, 'git commit -m "c3"').state
    const c3Id = getHeadCommitId(state)

    const res = applyInteractiveRebase(state, 'main', [
      { id: c2Id, action: 'pick', message: 'picked' },
      { id: c3Id, action: 'squash', message: 'squashed' },
    ])
    expect(res.ok).toBe(true)
    const tipId = getHeadCommitId(res.state)
    expect(res.state.commits[tipId]?.contents?.['a.ts']).toBe('alpha')
    expect(res.state.commits[tipId]?.contents?.['b.ts']).toBe('beta')
    expect(res.state.workingContents?.['a.ts']).toBe('alpha')
    expect(res.state.workingContents?.['b.ts']).toBe('beta')
  })

  it('git diff <commitA> <commitB> includes line-level content hunks', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch app.ts "line1"').state
    state = executeCommand(state, 'git add app.ts').state
    state = executeCommand(state, 'git commit -m "v1"').state
    const c2Id = getHeadCommitId(state)

    state = executeCommand(state, 'edit app.ts "line2"').state
    state = executeCommand(state, 'git add app.ts').state
    state = executeCommand(state, 'git commit -m "v2"').state
    const c3Id = getHeadCommitId(state)

    const diff = executeCommand(state, `git diff ${c2Id} ${c3Id}`)
    expect(diff.ok).toBe(true)
    expect(diff.output).toContain('- line1')
    expect(diff.output).toContain('+ line2')
  })

  it('git merge --squash stages deletions made on the squashed branch', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch old.ts "legacy"').state
    state = executeCommand(state, 'git add old.ts').state
    state = executeCommand(state, 'git commit -m "add old"').state

    state = executeCommand(state, 'git switch -c cleanup').state
    state = executeCommand(state, 'git rm old.ts').state
    state = executeCommand(state, 'git commit -m "remove old"').state

    state = executeCommand(state, 'git switch main').state
    const squash = executeCommand(state, 'git merge --squash cleanup')
    expect(squash.ok).toBe(true)
    expect(squash.state.stagingArea['old.ts']).toBe('deleted')
    expect(squash.state.workingTree['old.ts']).toBeUndefined()
    expect(squash.state.workingContents?.['old.ts']).toBeUndefined()
  })

  it('git stash reverts staged additions, modifications, and deletions back to HEAD', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch base.ts "v1"').state
    state = executeCommand(state, 'git add base.ts').state
    state = executeCommand(state, 'git commit -m "add base"').state

    // Stage an added file, a modified file (including README.md which has no contents in c1), and a deleted file
    state = executeCommand(state, 'touch staged_new.ts "new-content"').state
    state = executeCommand(state, 'git add staged_new.ts').state
    state = executeCommand(state, 'edit README.md "readme-edited"').state
    state = executeCommand(state, 'git add README.md').state
    state = executeCommand(state, 'git rm base.ts').state

    const stashed = executeCommand(state, 'git stash')
    expect(stashed.ok).toBe(true)
    expect(stashed.state.stagingArea).toEqual({})
    // Newly staged file not in HEAD should be gone from workingTree and workingContents
    expect(stashed.state.workingTree['staged_new.ts']).toBeUndefined()
    expect(stashed.state.workingContents?.['staged_new.ts']).toBeUndefined()
    // Deleted file in HEAD should be restored to clean with HEAD contents
    expect(stashed.state.workingTree['base.ts']).toBe('clean')
    expect(stashed.state.workingContents?.['base.ts']).toBe('v1')
    // README.md had no contents in c1, so stale edited content should be cleared
    expect(stashed.state.workingTree['README.md']).toBe('clean')
    expect(stashed.state.workingContents?.['README.md']).toBeUndefined()
  })

  it('syncWorkingTreeToCommit clears stale workingContents when switching to commit without contents entry', () => {
    let state = createInitialState()
    state = executeCommand(state, 'git switch -c feat').state
    state = executeCommand(state, 'edit README.md "feat-readme"').state
    state = executeCommand(state, 'git add README.md').state
    state = executeCommand(state, 'git commit -m "edit readme"').state
    expect(state.workingContents?.['README.md']).toBe('feat-readme')

    // Switch back to main (c1), where README.md is in tree without a contents entry
    const switched = executeCommand(state, 'git switch main')
    expect(switched.ok).toBe(true)
    expect(switched.state.workingTree['README.md']).toBe('clean')
    expect(switched.state.workingContents?.['README.md']).toBeUndefined()
  })

  it('getReachableCommitIds includes tagged commits', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch t.ts "tag"').state
    state = executeCommand(state, 'git add t.ts').state
    state = executeCommand(state, 'git commit -m "tagged commit"').state
    const taggedId = getHeadCommitId(state)

    state = executeCommand(state, 'git tag v1.0').state
    state = executeCommand(state, 'git reset --hard HEAD~1').state

    const reachable = getReachableCommitIds(state)
    expect(reachable.has(taggedId)).toBe(true)
  })
})
