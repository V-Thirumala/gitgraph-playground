import { describe, it, expect } from 'vitest'
import { createInitialState } from '../store'
import { executeCommand } from '../commands'
import { computeGraphLayout } from '../../composables/useGraphLayout'

describe('Rebase Conflict Pausing & DAG Layout Scaling', () => {
  it('pauses git rebase on conflict and supports --abort and --continue', () => {
    let state = createInitialState()
    state = executeCommand(state, 'git switch -c feat').state
    state = executeCommand(state, 'touch shared.ts "feat v1"').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "feat shared"').state
    state = executeCommand(state, 'touch feat2.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "feat 2"').state

    state = executeCommand(state, 'git switch main').state
    state = executeCommand(state, 'touch shared.ts "main v1"').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "main shared"').state

    state = executeCommand(state, 'git switch feat').state
    const paused = executeCommand(state, 'git rebase main')
    expect(paused.ok).toBe(true)
    expect(paused.state.pendingRebaseConflict).toBeDefined()
    expect(paused.state.pendingRebaseConflict?.conflictFiles).toContain('shared.ts')

    // Abort restores original feat tip (c3)
    const aborted = executeCommand(paused.state, 'git rebase --abort')
    expect(aborted.ok).toBe(true)
    expect(aborted.state.pendingRebaseConflict).toBeUndefined()
    expect(aborted.state.branches['feat']).toBe('c3')

    // Re-run rebase, then --continue to finish replaying feat2.ts
    const pausedAgain = executeCommand(aborted.state, 'git rebase main')
    const continued = executeCommand(pausedAgain.state, 'git rebase --continue')
    expect(continued.ok).toBe(true)
    expect(continued.state.pendingRebaseConflict).toBeUndefined()
    const newTip = continued.state.branches['feat']!
    expect(continued.state.commits[newTip]?.message).toBe('feat 2')
    expect(continued.state.commits[newTip]?.copiedFromId).toBe('c3')
  })

  it('places merge commits strictly below all parent commits in DAG layout', () => {
    let state = createInitialState()
    state = executeCommand(state, 'git switch -c feat').state
    state = executeCommand(state, 'touch f1.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "feat 1"').state
    state = executeCommand(state, 'touch f2.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "feat 2"').state

    state = executeCommand(state, 'git switch main').state
    state = executeCommand(state, 'git merge --no-ff feat').state

    const layout = computeGraphLayout(state)
    const featTip = layout.nodes.find((n) => n.id === 'c3')!
    const mergeNode = layout.nodes.find((n) => n.id === 'c4')!
    expect(mergeNode.y).toBeGreaterThan(featTip.y)
  })
})
