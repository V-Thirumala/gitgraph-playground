import { describe, expect, it } from 'vitest'
import { executeCommand } from '../commands'
import { resolveMergeConflict } from '../commands/merge'
import { applyInteractiveRebase, resolveRebaseConflict } from '../commands/rebase'
import { cloneFromRemote } from '../commands/remote'
import { createEmptyState, createInitialState, getHeadCommitId, resolveRef } from '../store'

describe('Git Commands Regression Suite', () => {
  it('resolves tags in resolveRef and git commands (checkout, show, diff, reset)', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch a.ts "v1"').state
    state = executeCommand(state, 'git add a.ts').state
    state = executeCommand(state, 'git commit -m "c2"').state
    state = executeCommand(state, 'git tag v1.0').state

    state = executeCommand(state, 'edit a.ts "v2"').state
    state = executeCommand(state, 'git add a.ts').state
    state = executeCommand(state, 'git commit -m "c3"').state

    expect(resolveRef(state, 'v1.0')).toBe('c2')
    expect(resolveRef(state, 'v1.0~1')).toBe('c1')

    const showRes = executeCommand(state, 'git show v1.0')
    expect(showRes.ok).toBe(true)
    expect(showRes.output).toContain('commit c2')

    const diffRes = executeCommand(state, 'git diff v1.0 main')
    expect(diffRes.ok).toBe(true)
    expect(diffRes.output).toContain('~ a.ts')

    const checkoutRes = executeCommand(state, 'git checkout v1.0')
    expect(checkoutRes.ok).toBe(true)
    expect(checkoutRes.state.head).toEqual({ type: 'detached', commitId: 'c2' })

    const resetRes = executeCommand(state, 'git reset --hard v1.0')
    expect(resetRes.ok).toBe(true)
    expect(resetRes.state.branches['main']).toBe('c2')
  })

  it('git reset --mixed marks modified tracked files as modified and staged deletions as deleted', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch app.ts "v1"').state
    state = executeCommand(state, 'git add app.ts').state
    state = executeCommand(state, 'git commit -m "v1"').state

    state = executeCommand(state, 'edit app.ts "v2"').state
    state = executeCommand(state, 'git add app.ts').state
    state = executeCommand(state, 'git commit -m "v2"').state

    const mixedRes = executeCommand(state, 'git reset HEAD~1')
    expect(mixedRes.ok).toBe(true)
    expect(mixedRes.state.branches['main']).toBe('c2')
    expect(mixedRes.state.workingTree['app.ts']).toBe('modified')
    expect(mixedRes.state.workingContents?.['app.ts']).toBe('v2')

    const statusRes = executeCommand(mixedRes.state, 'git status')
    expect(statusRes.output).toContain('app.ts (modified)')

    // Unstaging a staged deletion via git reset HEAD should mark it deleted, not modified
    let state2 = createInitialState()
    state2 = executeCommand(state2, 'git rm README.md').state
    const unstageDel = executeCommand(state2, 'git reset HEAD')
    expect(unstageDel.ok).toBe(true)
    expect(unstageDel.state.stagingArea).toEqual({})
    expect(unstageDel.state.workingTree['README.md']).toBe('deleted')
  })

  it('git rebase fast-forwards current branch when it is strictly behind target', () => {
    let state = createInitialState()
    state = executeCommand(state, 'git switch -c feat').state
    state = executeCommand(state, 'git switch main').state
    state = executeCommand(state, 'touch main.ts "from-main"').state
    state = executeCommand(state, 'git add main.ts').state
    state = executeCommand(state, 'git commit -m "main advance"').state
    const mainTip = getHeadCommitId(state)

    state = executeCommand(state, 'git switch feat').state
    const rebaseRes = executeCommand(state, 'git rebase main')
    expect(rebaseRes.ok).toBe(true)
    expect(rebaseRes.state.branches['feat']).toBe(mainTip)
    expect(rebaseRes.state.workingTree['main.ts']).toBe('clean')
    expect(rebaseRes.state.workingContents?.['main.ts']).toBe('from-main')
  })

  it('applyInteractiveRebase preserves target branch files, removes dropped commit files, and rejects leading squash', () => {
    let state = createInitialState()
    state = executeCommand(state, 'git switch -c feat').state
    state = executeCommand(state, 'touch dropme.ts "drop-content"').state
    state = executeCommand(state, 'git add dropme.ts').state
    state = executeCommand(state, 'git commit -m "feat drop"').state
    const c2Id = getHeadCommitId(state)

    state = executeCommand(state, 'touch keep.ts "keep-content"').state
    state = executeCommand(state, 'git add keep.ts').state
    state = executeCommand(state, 'git commit -m "feat keep"').state
    const c3Id = getHeadCommitId(state)

    state = executeCommand(state, 'git switch main').state
    state = executeCommand(state, 'touch target.ts "target-content"').state
    state = executeCommand(state, 'git add target.ts').state
    state = executeCommand(state, 'git commit -m "main work"').state

    state = executeCommand(state, 'git switch feat').state
    const rebased = applyInteractiveRebase(state, 'main', [
      { id: c2Id, action: 'drop', message: 'feat drop' },
      { id: c3Id, action: 'pick', message: 'feat keep' },
    ])
    expect(rebased.ok).toBe(true)
    const featTip = rebased.state.branches['feat']!
    expect(rebased.state.commits[featTip]?.tree['target.ts']).toBeDefined()
    expect(rebased.state.commits[featTip]?.contents?.['target.ts']).toBe('target-content')
    expect(rebased.state.commits[featTip]?.tree['keep.ts']).toBeDefined()
    expect(rebased.state.commits[featTip]?.tree['dropme.ts']).toBeUndefined()
    expect(rebased.state.workingTree['dropme.ts']).toBeUndefined()
    expect(rebased.state.workingTree['target.ts']).toBe('clean')

    // Leading squash with no prior pick/reword should fail cleanly
    const badSquash = applyInteractiveRebase(state, 'main', [
      { id: c2Id, action: 'squash', message: 'cannot squash first' },
    ])
    expect(badSquash.ok).toBe(false)
  })

  it('resolveMergeConflict preserves non-conflicting changes and deletions on both sides', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch shared.ts "base"').state
    state = executeCommand(state, 'touch headOnly.ts "base-h"').state
    state = executeCommand(state, 'touch featOnly.ts "base-f"').state
    state = executeCommand(state, 'touch delOnHead.ts "bye-h"').state
    state = executeCommand(state, 'touch delOnFeat.ts "bye-f"').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "base"').state

    state = executeCommand(state, 'git switch -c feat').state
    state = executeCommand(state, 'edit shared.ts "feat-shared"').state
    state = executeCommand(state, 'edit featOnly.ts "feat-updated"').state
    state = executeCommand(state, 'git rm delOnFeat.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "feat changes"').state

    state = executeCommand(state, 'git switch main').state
    state = executeCommand(state, 'edit shared.ts "main-shared"').state
    state = executeCommand(state, 'edit headOnly.ts "main-updated"').state
    state = executeCommand(state, 'git rm delOnHead.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "main changes"').state

    const mergeRes = executeCommand(state, 'git merge feat')
    expect(mergeRes.state.pendingConflict?.files).toEqual(['shared.ts'])

    const oursRes = resolveMergeConflict(mergeRes.state, 'ours')
    const oursTip = oursRes.state.commits[oursRes.state.branches['main']!]!
    expect(oursTip.contents?.['shared.ts']).toBe('main-shared')
    expect(oursTip.contents?.['headOnly.ts']).toBe('main-updated')
    expect(oursTip.contents?.['featOnly.ts']).toBe('feat-updated')
    expect(oursTip.tree['delOnHead.ts']).toBeUndefined()
    expect(oursTip.tree['delOnFeat.ts']).toBeUndefined()

    const theirsRes = resolveMergeConflict(mergeRes.state, 'theirs')
    const theirsTip = theirsRes.state.commits[theirsRes.state.branches['main']!]!
    expect(theirsTip.contents?.['shared.ts']).toBe('feat-shared')
    expect(theirsTip.contents?.['headOnly.ts']).toBe('main-updated')
    expect(theirsTip.contents?.['featOnly.ts']).toBe('feat-updated')
    expect(theirsTip.tree['delOnHead.ts']).toBeUndefined()
    expect(theirsTip.tree['delOnFeat.ts']).toBeUndefined()
  })

  it('git stash pop after git rm does not leave deleted file in workingTree after commit', () => {
    let state = createInitialState()
    state = executeCommand(state, 'git rm README.md').state
    state = executeCommand(state, 'git stash').state
    expect(state.workingTree['README.md']).toBe('clean')

    const popped = executeCommand(state, 'git stash pop')
    expect(popped.ok).toBe(true)
    expect(popped.state.stagingArea['README.md']).toBe('deleted')
    expect(popped.state.workingTree['README.md']).toBeUndefined()

    const committed = executeCommand(popped.state, 'git commit -m "remove readme"')
    expect(committed.ok).toBe(true)
    expect(committed.state.workingTree['README.md']).toBeUndefined()
  })

  it('git diff reports staged-then-deleted file as deleted (-), not modified (~)', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch app.ts "v1"').state
    state = executeCommand(state, 'git add app.ts').state
    state = executeCommand(state, 'git commit -m "add app"').state

    state = executeCommand(state, 'edit app.ts "v2"').state
    state = executeCommand(state, 'git add app.ts').state
    state = executeCommand(state, 'rm app.ts').state

    const diffRes = executeCommand(state, 'git diff')
    expect(diffRes.ok).toBe(true)
    expect(diffRes.output).toContain('- app.ts')
    expect(diffRes.output).not.toContain('~ app.ts')
  })

  it('cloneFromRemote does not leak pendingConflict, pendingRebaseConflict, bisect, or stash', () => {
    let source = createInitialState()
    source = executeCommand(source, 'touch wip.ts "secret"').state
    source = executeCommand(source, 'git stash').state
    source.pendingConflict = {
      targetRef: 'feat',
      targetId: 'c1',
      files: ['README.md'],
    }
    source.bisect = {
      originalHead: { type: 'branch', ref: 'main' },
      candidates: ['c1'],
    }

    const cloned = cloneFromRemote(createEmptyState(), 'https://github.com/alice/playground.git', {
      'https://github.com/alice/playground.git': source,
    })
    expect(cloned.ok).toBe(true)
    expect(cloned.state.pendingConflict).toBeUndefined()
    expect(cloned.state.pendingRebaseConflict).toBeUndefined()
    expect(cloned.state.bisect).toBeUndefined()
    expect(cloned.state.stash).toEqual([])
  })

  it('clears stale contents on revert deletion conflict and rebase ours resolution when base has no contents', () => {
    // 1. Revert of deletion when parent (c1) had no contents and HEAD re-created file with contents
    let revState = createInitialState()
    revState = executeCommand(revState, 'git rm README.md').state
    revState = executeCommand(revState, 'git commit -m "del readme"').state
    const delId = getHeadCommitId(revState)

    revState = executeCommand(revState, 'touch README.md "recreated"').state
    revState = executeCommand(revState, 'git add README.md').state
    revState = executeCommand(revState, 'git commit -m "recreate"').state

    const revRes = executeCommand(revState, `git revert ${delId}`)
    expect(revRes.state.pendingConflict?.files).toContain('README.md')
    expect(revRes.state.pendingConflict?.theirsContents?.['README.md']).toBeUndefined()

    // 2. Rebase conflict resolved with 'ours' when ours (c1) has no contents for README.md
    let rebState = createInitialState()
    rebState = executeCommand(rebState, 'git switch -c feat').state
    rebState = executeCommand(rebState, 'edit README.md "feat-text"').state
    rebState = executeCommand(rebState, 'git add README.md').state
    rebState = executeCommand(rebState, 'git commit -m "feat edit"').state

    // Simulate c1 vs feat conflict by adding another commit on main touching README.md?
    // Actually c1 has no contents, so if main is at c1 and feat modified README.md, there's no conflict.
    // Instead: c1 (no contents) -> c2 on main? No, c1 has no contents, so we test when ours commit has no contents.
    rebState = executeCommand(rebState, 'git switch main').state
    rebState = executeCommand(rebState, 'git rm README.md').state
    rebState = executeCommand(rebState, 'git commit -m "rm"').state
    // Re-add empty README.md without contents via commit tree or touch? touch sets contents.
    // Direct check: if ours commit in rebase has tree['README.md'] without contents entry:
    const tipId = getHeadCommitId(rebState)
    rebState.commits[tipId]!.tree['README.md'] = tipId
    delete rebState.commits[tipId]!.contents

    rebState = executeCommand(rebState, 'git switch feat').state
    const rebaseRes = executeCommand(rebState, 'git rebase main')
    expect(rebaseRes.state.pendingRebaseConflict?.conflictFiles).toContain('README.md')
    const resolvedRebase = resolveRebaseConflict(rebaseRes.state, 'ours')
    const newTip = getHeadCommitId(resolvedRebase.state)
    expect(resolvedRebase.state.commits[newTip]?.contents?.['README.md']).toBeUndefined()
  })
})
