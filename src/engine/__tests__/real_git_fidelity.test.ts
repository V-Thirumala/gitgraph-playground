import { describe, it, expect } from 'vitest'
import { createEmptyState, createInitialState } from '../store'
import { executeCommand } from '../commands'

describe('Real Git Fidelity (False-Positive Prevention)', () => {
  it('rejects git commit when working tree is clean and nothing is staged', () => {
    const state = createInitialState()
    const res = executeCommand(state, 'git commit -m "empty spam"')
    expect(res.ok).toBe(false)
    expect(res.error?.toLowerCase()).toContain('nothing to commit')
    expect(res.state.commitOrder).toEqual(['c1'])
  })

  it('rejects git commit right after git init when nothing is staged', () => {
    let state = createEmptyState()
    state = executeCommand(state, 'git init').state
    const res = executeCommand(state, 'git commit -m "empty first"')
    expect(res.ok).toBe(false)
    expect(res.error?.toLowerCase()).toContain('nothing to commit')
    expect(res.state.commitOrder).toHaveLength(0)
  })

  it('rejects git commit when files are modified/untracked but not staged', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch app.ts').state
    const res = executeCommand(state, 'git commit -m "forgot git add"')
    expect(res.ok).toBe(false)
    expect(res.error?.toLowerCase()).toContain('no changes added to commit')
  })

  it('allows git commit --allow-empty to intentionally create an empty commit', () => {
    const state = createInitialState()
    const res = executeCommand(state, 'git commit --allow-empty -m "trigger ci"')
    expect(res.ok).toBe(true)
    expect(res.state.branches['main']).toBe('c2')
  })

  it('supports git commit -am to stage modified tracked files and commit', () => {
    let state = createInitialState()
    state = executeCommand(state, 'edit README.md').state
    const res = executeCommand(state, 'git commit -am "update readme"').state
    expect(res.branches['main']).toBe('c2')
    expect(res.workingTree['README.md']).toBe('clean')
    expect(res.stagingArea).toEqual({})
  })

  it('does not stage a clean file when running git add <clean-file>', () => {
    const state = createInitialState()
    const res = executeCommand(state, 'git add README.md')
    expect(res.ok).toBe(true)
    expect(res.state.stagingArea).toEqual({})
  })

  it('keeps a modified tracked file as modified when touch is run on it again', () => {
    let state = createInitialState()
    state = executeCommand(state, 'edit README.md').state
    expect(state.workingTree['README.md']).toBe('modified')
    state = executeCommand(state, 'touch README.md').state
    expect(state.workingTree['README.md']).toBe('modified')
  })

  it('rejects git branch <name> on an unborn repository with no commits', () => {
    let state = createEmptyState()
    state = executeCommand(state, 'git init').state
    const res = executeCommand(state, 'git branch feat')
    expect(res.ok).toBe(false)
    expect(res.state.branches['feat']).toBeUndefined()
  })

  it('syncs clean workingTree files when switching branches', () => {
    let state = createInitialState()
    state = executeCommand(state, 'git switch -c feat').state
    state = executeCommand(state, 'touch feat.ts').state
    state = executeCommand(state, 'git add feat.ts').state
    state = executeCommand(state, 'git commit -m "add feat.ts"').state
    expect(state.workingTree['feat.ts']).toBe('clean')

    state = executeCommand(state, 'git switch main').state
    expect(state.workingTree['feat.ts']).toBeUndefined()
    expect(state.workingTree['README.md']).toBe('clean')

    state = executeCommand(state, 'git switch feat').state
    expect(state.workingTree['feat.ts']).toBe('clean')
  })

  it('moves newly added files from reset commit back to untracked on git reset --mixed', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch app.ts').state
    state = executeCommand(state, 'git add app.ts').state
    state = executeCommand(state, 'git commit -m "add app.ts"').state

    const res = executeCommand(state, 'git reset --mixed HEAD~1')
    expect(res.ok).toBe(true)
    expect(res.state.branches['main']).toBe('c1')
    expect(res.state.stagingArea).toEqual({})
    expect(res.state.workingTree['app.ts']).toBe('untracked')
  })

  it('removes files added by the reverted commit on git revert', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch bug.ts').state
    state = executeCommand(state, 'git add bug.ts').state
    state = executeCommand(state, 'git commit -m "bad commit"').state

    const res = executeCommand(state, 'git revert c2')
    expect(res.ok).toBe(true)
    const headId = res.state.branches['main']!
    expect(res.state.commits[headId]?.tree['bug.ts']).toBeUndefined()
    expect(res.state.workingTree['bug.ts']).toBeUndefined()
  })

  it('does not trigger a false-positive merge conflict on untouched inherited files', () => {
    let state = createEmptyState()
    state = executeCommand(state, 'git init').state
    state = executeCommand(state, 'touch shared.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "base"').state

    state = executeCommand(state, 'git switch -c feat').state
    state = executeCommand(state, 'touch feat.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "feat"').state

    state = executeCommand(state, 'git switch main').state
    state = executeCommand(state, 'touch main.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "main"').state

    const mergeRes = executeCommand(state, 'git merge feat')
    expect(mergeRes.ok).toBe(true)
    expect(mergeRes.state.pendingConflict).toBeUndefined()
    const mainTip = mergeRes.state.branches['main']!
    expect(mergeRes.state.commits[mainTip]?.parentIds).toEqual(['c3', 'c2'])
  })

  it('records file modification in git show when a tracked file is edited and committed', () => {
    let state = createInitialState()
    state = executeCommand(state, 'edit README.md').state
    state = executeCommand(state, 'git add README.md').state
    state = executeCommand(state, 'git commit -m "edit readme"').state

    const showRes = executeCommand(state, 'git show c2')
    expect(showRes.ok).toBe(true)
    expect(showRes.output).toContain('~ README.md')
  })

  it('removes an untracked file immediately with rm', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch temp.ts').state
    expect(state.workingTree['temp.ts']).toBe('untracked')

    const res = executeCommand(state, 'rm temp.ts')
    expect(res.ok).toBe(true)
    expect(res.state.workingTree['temp.ts']).toBeUndefined()
  })

  it('marks a tracked file as deleted with rm and removes it from tree on git add + git commit', () => {
    let state = createInitialState()
    const rmRes = executeCommand(state, 'rm README.md')
    expect(rmRes.ok).toBe(true)
    expect(rmRes.state.workingTree['README.md']).toBe('deleted')

    const addRes = executeCommand(rmRes.state, 'git add README.md')
    expect(addRes.ok).toBe(true)
    expect(addRes.state.stagingArea['README.md']).toBe('deleted')
    expect(addRes.state.workingTree['README.md']).toBeUndefined()

    const commitRes = executeCommand(addRes.state, 'git commit -m "remove readme"')
    expect(commitRes.ok).toBe(true)
    const headId = commitRes.state.branches['main']!
    expect(commitRes.state.commits[headId]?.tree['README.md']).toBeUndefined()
  })

  it('stages tracked file removal directly with git rm', () => {
    const state = createInitialState()
    const res = executeCommand(state, 'git rm README.md')
    expect(res.ok).toBe(true)
    expect(res.state.stagingArea['README.md']).toBe('deleted')
    expect(res.state.workingTree['README.md']).toBeUndefined()
  })

  it('restores modified file contents when reverting a commit with git revert', () => {
    let state = createInitialState()
    state = executeCommand(state, 'edit README.md "v1"').state
    state = executeCommand(state, 'git add README.md').state
    state = executeCommand(state, 'git commit -m "set v1"').state

    state = executeCommand(state, 'edit README.md "v2-bad"').state
    state = executeCommand(state, 'git add README.md').state
    state = executeCommand(state, 'git commit -m "bad edit"').state

    const res = executeCommand(state, 'git revert c3')
    expect(res.ok).toBe(true)
    const headId = res.state.branches['main']!
    expect(res.state.commits[headId]?.contents?.['README.md']).toBe('v1')
    expect(res.state.workingContents?.['README.md']).toBe('v1')
  })

  it('applies only the diff of the target commit on git cherry-pick', () => {
    let state = createInitialState()
    state = executeCommand(state, 'edit README.md "base"').state
    state = executeCommand(state, 'touch keep.ts').state
    state = executeCommand(state, 'edit keep.ts "keep-base"').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "base"').state

    state = executeCommand(state, 'git switch -c feat').state
    state = executeCommand(state, 'touch feat.ts').state
    state = executeCommand(state, 'edit feat.ts "from-feat"').state
    state = executeCommand(state, 'git rm keep.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "feat change"').state

    state = executeCommand(state, 'git switch main').state
    state = executeCommand(state, 'edit README.md "main-updated"').state
    state = executeCommand(state, 'git add README.md').state
    state = executeCommand(state, 'git commit -m "main update"').state

    const res = executeCommand(state, 'git cherry-pick c3')
    expect(res.ok).toBe(true)
    const headId = res.state.branches['main']!
    expect(res.state.commits[headId]?.contents?.['README.md']).toBe('main-updated')
    expect(res.state.commits[headId]?.contents?.['feat.ts']).toBe('from-feat')
    expect(res.state.commits[headId]?.tree['keep.ts']).toBeUndefined()
    expect(res.state.workingTree['keep.ts']).toBeUndefined()
  })

  it('preserves HEAD changes and contents during 3-way git merge', () => {
    let state = createInitialState()
    state = executeCommand(state, 'edit README.md "base"').state
    state = executeCommand(state, 'touch drop.ts').state
    state = executeCommand(state, 'edit drop.ts "to-drop"').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "base"').state

    state = executeCommand(state, 'git switch -c feat').state
    state = executeCommand(state, 'touch feat.ts').state
    state = executeCommand(state, 'edit feat.ts "from-feat"').state
    state = executeCommand(state, 'git rm drop.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "feat change"').state

    state = executeCommand(state, 'git switch main').state
    state = executeCommand(state, 'edit README.md "main-v2"').state
    state = executeCommand(state, 'git add README.md').state
    state = executeCommand(state, 'git commit -m "main edit"').state

    const res = executeCommand(state, 'git merge feat')
    expect(res.ok).toBe(true)
    const headId = res.state.branches['main']!
    expect(res.state.commits[headId]?.contents?.['README.md']).toBe('main-v2')
    expect(res.state.commits[headId]?.contents?.['feat.ts']).toBe('from-feat')
    expect(res.state.commits[headId]?.tree['drop.ts']).toBeUndefined()
    expect(res.state.workingContents?.['README.md']).toBe('main-v2')
  })

  it('preserves new base changes and applies commit diff on git rebase', () => {
    let state = createInitialState()
    state = executeCommand(state, 'edit README.md "base"').state
    state = executeCommand(state, 'touch drop.ts').state
    state = executeCommand(state, 'edit drop.ts "to-drop"').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "base"').state

    state = executeCommand(state, 'git switch -c feat').state
    state = executeCommand(state, 'touch feat.ts').state
    state = executeCommand(state, 'edit feat.ts "from-feat"').state
    state = executeCommand(state, 'git rm drop.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "feat change"').state

    state = executeCommand(state, 'git switch main').state
    state = executeCommand(state, 'edit README.md "main-v2"').state
    state = executeCommand(state, 'git add README.md').state
    state = executeCommand(state, 'git commit -m "main edit"').state

    state = executeCommand(state, 'git switch feat').state
    const res = executeCommand(state, 'git rebase main')
    expect(res.ok).toBe(true)
    const headId = res.state.branches['feat']!
    expect(res.state.commits[headId]?.contents?.['README.md']).toBe('main-v2')
    expect(res.state.commits[headId]?.contents?.['feat.ts']).toBe('from-feat')
    expect(res.state.commits[headId]?.tree['drop.ts']).toBeUndefined()
    expect(res.state.workingContents?.['README.md']).toBe('main-v2')
  })
})
