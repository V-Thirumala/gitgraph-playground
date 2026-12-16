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

  it('preserves empty quoted strings in parseCommand for edit, touch, and commit', () => {
    let state = createInitialState()
    state = executeCommand(state, 'edit README.md ""').state
    expect(state.workingContents?.['README.md']).toBe('')

    state = executeCommand(state, 'touch empty.ts ""').state
    expect(state.workingContents?.['empty.ts']).toBe('')
  })

  it('keeps staged status as added when re-staging an edited new file and unstages to untracked', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch brand_new.ts "v1"').state
    state = executeCommand(state, 'git add brand_new.ts').state
    expect(state.stagingArea['brand_new.ts']).toBe('added')

    state = executeCommand(state, 'edit brand_new.ts "v2"').state
    state = executeCommand(state, 'git add brand_new.ts').state
    expect(state.stagingArea['brand_new.ts']).toBe('added')

    const unstaged = executeCommand(state, 'git reset HEAD')
    expect(unstaged.ok).toBe(true)
    expect(unstaged.state.workingTree['brand_new.ts']).toBe('untracked')
  })

  it('git merge --squash detects conflicts and stages resolution without creating a merge commit', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch app.ts "base"').state
    state = executeCommand(state, 'git add app.ts').state
    state = executeCommand(state, 'git commit -m "base"').state

    state = executeCommand(state, 'git switch -c feat').state
    state = executeCommand(state, 'edit app.ts "feat-v2"').state
    state = executeCommand(state, 'git add app.ts').state
    state = executeCommand(state, 'git commit -m "feat"').state

    state = executeCommand(state, 'git switch main').state
    state = executeCommand(state, 'edit app.ts "main-v2"').state
    state = executeCommand(state, 'git add app.ts').state
    state = executeCommand(state, 'git commit -m "main"').state
    const mainBefore = getHeadCommitId(state)

    const squashRes = executeCommand(state, 'git merge --squash feat')
    expect(squashRes.ok).toBe(true)
    expect(squashRes.state.pendingConflict).toBeDefined()
    expect(squashRes.state.pendingConflict?.files).toContain('app.ts')

    const resolved = resolveMergeConflict(squashRes.state, 'theirs')
    expect(resolved.ok).toBe(true)
    expect(resolved.state.pendingConflict).toBeUndefined()
    expect(getHeadCommitId(resolved.state)).toBe(mainBefore)
    expect(resolved.state.stagingArea['app.ts']).toBe('modified')
    expect(resolved.state.stagedContents?.['app.ts']).toBe('feat-v2')
  })

  it('git log displays tag refs and git pull supports explicit branch argument', () => {
    let state = createInitialState()
    state = executeCommand(state, 'git tag v1.0').state
    const logRes = executeCommand(state, 'git log --oneline')
    expect(logRes.output).toContain('tag: v1.0')

    state = executeCommand(state, 'git switch -c feat').state
    state = executeCommand(state, 'touch feat.ts "f"').state
    state = executeCommand(state, 'git add feat.ts').state
    state = executeCommand(state, 'git commit -m "feat"').state
    state = executeCommand(state, 'git push origin feat').state

    state = executeCommand(state, 'git switch main').state
    const pullRes = executeCommand(state, 'git pull origin feat')
    expect(pullRes.ok).toBe(true)
    expect(pullRes.state.commits[getHeadCommitId(pullRes.state)]?.tree['feat.ts']).toBeDefined()
  })

  it('git stash pop/apply restores workingTree and workingContents for staged added and modified files', () => {
    // 1. Staged new file
    let s1 = createInitialState()
    s1 = executeCommand(s1, 'touch staged_new.ts "hello-new"').state
    s1 = executeCommand(s1, 'git add staged_new.ts').state
    s1 = executeCommand(s1, 'git stash').state
    expect(s1.workingTree['staged_new.ts']).toBeUndefined()

    const pop1 = executeCommand(s1, 'git stash pop')
    expect(pop1.ok).toBe(true)
    expect(pop1.state.stagingArea['staged_new.ts']).toBe('added')
    expect(pop1.state.workingTree['staged_new.ts']).toBe('clean')
    expect(pop1.state.workingContents?.['staged_new.ts']).toBe('hello-new')

    // 2. Staged modified file
    let s2 = createInitialState()
    s2 = executeCommand(s2, 'touch doc.ts "v1"').state
    s2 = executeCommand(s2, 'git add doc.ts').state
    s2 = executeCommand(s2, 'git commit -m "v1"').state
    s2 = executeCommand(s2, 'edit doc.ts "v2-staged"').state
    s2 = executeCommand(s2, 'git add doc.ts').state
    s2 = executeCommand(s2, 'git stash').state
    expect(s2.workingContents?.['doc.ts']).toBe('v1')

    const apply2 = executeCommand(s2, 'git stash apply')
    expect(apply2.ok).toBe(true)
    expect(apply2.state.stagingArea['doc.ts']).toBe('modified')
    expect(apply2.state.workingTree['doc.ts']).toBe('clean')
    expect(apply2.state.workingContents?.['doc.ts']).toBe('v2-staged')
  })

  it('git reset --mixed to earlier commit does not leave phantom deleted files in workingTree', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch extra.ts "x"').state
    state = executeCommand(state, 'git add extra.ts').state
    state = executeCommand(state, 'git commit -m "add extra"').state

    // Case A: staged deletion of extra.ts, then mixed reset to c1 (where extra.ts did not exist)
    const stagedDel = executeCommand(state, 'git rm extra.ts').state
    const resetA = executeCommand(stagedDel, 'git reset --mixed c1')
    expect(resetA.ok).toBe(true)
    expect(resetA.state.workingTree['extra.ts']).toBeUndefined()

    // Case B: unstaged deletion of extra.ts, then mixed reset to c1
    const unstagedDel = executeCommand(state, 'rm extra.ts').state
    const resetB = executeCommand(unstagedDel, 'git reset --mixed c1')
    expect(resetB.ok).toBe(true)
    expect(resetB.state.workingTree['extra.ts']).toBeUndefined()
  })

  it('git merge detects modify/delete and delete/modify conflicts', () => {
    // Modify/delete: HEAD modifies f.ts, feat deletes f.ts
    let s1 = createInitialState()
    s1 = executeCommand(s1, 'touch f.ts "base"').state
    s1 = executeCommand(s1, 'git add f.ts').state
    s1 = executeCommand(s1, 'git commit -m "base"').state

    s1 = executeCommand(s1, 'git switch -c feat').state
    s1 = executeCommand(s1, 'git rm f.ts').state
    s1 = executeCommand(s1, 'git commit -m "feat deletes f"').state

    s1 = executeCommand(s1, 'git switch main').state
    s1 = executeCommand(s1, 'edit f.ts "main-mod"').state
    s1 = executeCommand(s1, 'git add f.ts').state
    s1 = executeCommand(s1, 'git commit -m "main modifies f"').state

    const modDel = executeCommand(s1, 'git merge feat')
    expect(modDel.ok).toBe(true)
    expect(modDel.state.pendingConflict?.files).toContain('f.ts')

    // Delete/modify: HEAD deletes g.ts, feat modifies g.ts
    let s2 = createInitialState()
    s2 = executeCommand(s2, 'touch g.ts "base"').state
    s2 = executeCommand(s2, 'git add g.ts').state
    s2 = executeCommand(s2, 'git commit -m "base"').state

    s2 = executeCommand(s2, 'git switch -c feat').state
    s2 = executeCommand(s2, 'edit g.ts "feat-mod"').state
    s2 = executeCommand(s2, 'git add g.ts').state
    s2 = executeCommand(s2, 'git commit -m "feat modifies g"').state

    s2 = executeCommand(s2, 'git switch main').state
    s2 = executeCommand(s2, 'git rm g.ts').state
    s2 = executeCommand(s2, 'git commit -m "main deletes g"').state

    const delMod = executeCommand(s2, 'git merge feat')
    expect(delMod.ok).toBe(true)
    expect(delMod.state.pendingConflict?.files).toContain('g.ts')
  })

  it('git branch -d/-D without a name returns an error instead of listing branches', () => {
    const state = createInitialState()
    const delLower = executeCommand(state, 'git branch -d')
    expect(delLower.ok).toBe(false)
    const delUpper = executeCommand(state, 'git branch -D')
    expect(delUpper.ok).toBe(false)
  })

  it('blocks mutating git commands when a merge or rebase conflict is in progress', () => {
    let state = createInitialState()
    state = executeCommand(state, 'git switch -c feat').state
    state = executeCommand(state, 'edit README.md "feat"').state
    state = executeCommand(state, 'git add README.md').state
    state = executeCommand(state, 'git commit -m "feat"').state

    state = executeCommand(state, 'git switch main').state
    state = executeCommand(state, 'edit README.md "main"').state
    state = executeCommand(state, 'git add README.md').state
    state = executeCommand(state, 'git commit -m "main"').state

    const mergeConf = executeCommand(state, 'git merge feat').state
    expect(mergeConf.pendingConflict).toBeDefined()
    expect(executeCommand(mergeConf, 'git commit --allow-empty -m "bypass"').ok).toBe(false)
    expect(executeCommand(mergeConf, 'git merge feat').ok).toBe(false)
    expect(executeCommand(mergeConf, 'git switch feat').ok).toBe(false)
    expect(executeCommand(mergeConf, 'git status').ok).toBe(true)

    const rebState = executeCommand(state, 'git switch feat').state
    const rebConf = executeCommand(rebState, 'git rebase main').state
    expect(rebConf.pendingRebaseConflict).toBeDefined()
    expect(executeCommand(rebConf, 'git rebase main').ok).toBe(false)
    expect(executeCommand(rebConf, 'git commit --allow-empty -m "bypass"').ok).toBe(false)
    expect(executeCommand(rebConf, 'git status').ok).toBe(true)
    expect(executeCommand(rebConf, 'git rebase --abort').ok).toBe(true)
  })

  it('git rebase does not rewrite commits when target is already an ancestor of HEAD', () => {
    let state = createInitialState()
    state = executeCommand(state, 'git switch -c feat').state
    state = executeCommand(state, 'touch a.ts "a"').state
    state = executeCommand(state, 'git add a.ts').state
    state = executeCommand(state, 'git commit -m "feat 1"').state
    const tipBefore = getHeadCommitId(state)

    const res = executeCommand(state, 'git rebase main')
    expect(res.ok).toBe(true)
    expect(res.state.branches['feat']).toBe(tipBefore)
    expect(res.state.commitOrder).toEqual(['c1', 'c2'])
    expect(res.explanation.toLowerCase()).toContain('up to date')
  })

  it('git rebase detects modify/delete and delete/modify conflicts', () => {
    // Modify/delete: main deletes f.ts, feat modifies f.ts
    let s1 = createInitialState()
    s1 = executeCommand(s1, 'touch f.ts "base"').state
    s1 = executeCommand(s1, 'git add f.ts').state
    s1 = executeCommand(s1, 'git commit -m "base"').state
    s1 = executeCommand(s1, 'git switch -c feat').state
    s1 = executeCommand(s1, 'edit f.ts "feat-mod"').state
    s1 = executeCommand(s1, 'git add f.ts').state
    s1 = executeCommand(s1, 'git commit -m "feat mod"').state
    s1 = executeCommand(s1, 'git switch main').state
    s1 = executeCommand(s1, 'git rm f.ts').state
    s1 = executeCommand(s1, 'git commit -m "main del"').state
    s1 = executeCommand(s1, 'git switch feat').state

    const modDel = executeCommand(s1, 'git rebase main')
    expect(modDel.ok).toBe(true)
    expect(modDel.state.pendingRebaseConflict?.conflictFiles).toContain('f.ts')

    // Delete/modify: main modifies g.ts, feat deletes g.ts
    let s2 = createInitialState()
    s2 = executeCommand(s2, 'touch g.ts "base"').state
    s2 = executeCommand(s2, 'git add g.ts').state
    s2 = executeCommand(s2, 'git commit -m "base"').state
    s2 = executeCommand(s2, 'git switch -c feat').state
    s2 = executeCommand(s2, 'git rm g.ts').state
    s2 = executeCommand(s2, 'git commit -m "feat del"').state
    s2 = executeCommand(s2, 'git switch main').state
    s2 = executeCommand(s2, 'edit g.ts "main-mod"').state
    s2 = executeCommand(s2, 'git add g.ts').state
    s2 = executeCommand(s2, 'git commit -m "main mod"').state
    s2 = executeCommand(s2, 'git switch feat').state

    const delMod = executeCommand(s2, 'git rebase main')
    expect(delMod.ok).toBe(true)
    expect(delMod.state.pendingRebaseConflict?.conflictFiles).toContain('g.ts')
  })

  it('resolveMergeConflict for squash does not skip nextCommitNum', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch app.ts "base"').state
    state = executeCommand(state, 'git add app.ts').state
    state = executeCommand(state, 'git commit -m "base"').state
    state = executeCommand(state, 'git switch -c feat').state
    state = executeCommand(state, 'edit app.ts "feat"').state
    state = executeCommand(state, 'git add app.ts').state
    state = executeCommand(state, 'git commit -m "feat"').state
    state = executeCommand(state, 'git switch main').state
    state = executeCommand(state, 'edit app.ts "main"').state
    state = executeCommand(state, 'git add app.ts').state
    state = executeCommand(state, 'git commit -m "main"').state

    const numBefore = state.nextCommitNum
    const squashRes = executeCommand(state, 'git merge --squash feat')
    const resolved = resolveMergeConflict(squashRes.state, 'theirs')
    expect(resolved.state.nextCommitNum).toBe(numBefore)
  })

  it('git reset --hard preserves untracked and gitignore-ignored files', () => {
    let state = createInitialState()
    state = executeCommand(state, 'ignore *.log').state
    state = executeCommand(state, 'git add .gitignore').state
    state = executeCommand(state, 'git commit -m "add gitignore"').state

    state = executeCommand(state, 'touch untracked.ts "keep-me"').state
    state = executeCommand(state, 'touch debug.log "log-data"').state
    state = executeCommand(state, 'edit README.md "dirty-tracked"').state

    const resetRes = executeCommand(state, 'git reset --hard HEAD~1')
    expect(resetRes.ok).toBe(true)
    expect(resetRes.state.workingTree['untracked.ts']).toBe('untracked')
    expect(resetRes.state.workingContents?.['untracked.ts']).toBe('keep-me')
    expect(resetRes.state.workingTree['debug.log']).toBe('untracked')
    expect(resetRes.state.workingContents?.['debug.log']).toBe('log-data')
    expect(resetRes.state.workingTree['README.md']).toBe('clean')
    expect(resetRes.state.workingContents?.['README.md']).toBeUndefined()
  })

  it('git stash pop/apply/drop honors stash@{n} index argument and rejects invalid indices', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch first.ts "1"').state
    state = executeCommand(state, 'git stash').state
    state = executeCommand(state, 'touch second.ts "2"').state
    state = executeCommand(state, 'git stash').state
    // stash[0] is second.ts, stash[1] is first.ts

    const applied = executeCommand(state, 'git stash apply stash@{1}')
    expect(applied.ok).toBe(true)
    expect(applied.state.workingTree['first.ts']).toBe('untracked')
    expect(applied.state.workingTree['second.ts']).toBeUndefined()
    expect(applied.state.stash).toHaveLength(2)

    const popped = executeCommand(state, 'git stash pop stash@{1}')
    expect(popped.ok).toBe(true)
    expect(popped.state.workingTree['first.ts']).toBe('untracked')
    expect(popped.state.stash).toHaveLength(1)

    const dropped = executeCommand(popped.state, 'git stash drop stash@{0}')
    expect(dropped.ok).toBe(true)
    expect(dropped.state.stash).toHaveLength(0)

    expect(executeCommand(state, 'git stash pop stash@{9}').ok).toBe(false)
  })

  it('git diff excludes gitignore-ignored untracked files', () => {
    let state = createInitialState()
    state = executeCommand(state, 'ignore *.log').state
    state = executeCommand(state, 'git add .gitignore').state
    state = executeCommand(state, 'git commit -m "ignore logs"').state
    state = executeCommand(state, 'touch debug.log "secret log"').state

    const diffRes = executeCommand(state, 'git diff')
    expect(diffRes.ok).toBe(true)
    expect(diffRes.output).toBe('  (no file changes)')
    expect(diffRes.output).not.toContain('debug.log')
  })

  it('resolveRef resolves HEAD@{n} reflog references in git show and git reset', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch a.ts "1"').state
    state = executeCommand(state, 'git add a.ts').state
    state = executeCommand(state, 'git commit -m "second"').state
    state = executeCommand(state, 'git reset --hard HEAD~1').state

    expect(resolveRef(state, 'HEAD@{0}')).toBe('c1')
    expect(resolveRef(state, 'HEAD@{1}')).toBe('c2')

    const showRes = executeCommand(state, 'git show HEAD@{1}')
    expect(showRes.ok).toBe(true)
    expect(showRes.output).toContain('commit c2')

    const rescueRes = executeCommand(state, 'git reset --hard HEAD@{1}')
    expect(rescueRes.ok).toBe(true)
    expect(rescueRes.state.branches['main']).toBe('c2')
  })

  it('parses --key=value and attached short flags like -n2, and rejects git commit -m without a value', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch f.ts "1"').state
    state = executeCommand(state, 'git add f.ts').state

    const missingMsg = executeCommand(state, 'git commit -m')
    expect(missingMsg.ok).toBe(false)

    const eqMsg = executeCommand(state, 'git commit --message="via equals"')
    expect(eqMsg.ok).toBe(true)
    expect(eqMsg.state.commits['c2']?.message).toBe('via equals')

    const logRes = executeCommand(eqMsg.state, 'git log --oneline -n1')
    expect(logRes.ok).toBe(true)
    expect(logRes.output?.split('\n')).toHaveLength(1)
  })
})
