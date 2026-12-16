import { describe, expect, it } from 'vitest'
import { executeCommand } from '../commands'
import { resolveMergeConflict } from '../commands/merge'
import { createInitialState, getHeadCommitId } from '../store'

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
})
