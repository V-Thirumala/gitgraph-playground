import { describe, it, expect } from 'vitest'
import { createEmptyState, createInitialState } from '../store'
import { executeCommand } from '../commands'
import { LEVELS } from '../../data/levels'
import { useGitPlayground } from '../../composables/useGitPlayground'

describe('Deployed Edge Cases & Regressive Stress Tests', () => {
  it('handles bisect 1-commit range and rejects non-ancestor good/bad commits cleanly', () => {
    let state = createInitialState() // c1
    state = executeCommand(state, 'git switch -c feat').state
    state = executeCommand(state, 'touch feat.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "feat"').state // c2

    state = executeCommand(state, 'git switch main').state
    state = executeCommand(state, 'touch main.ts').state
    state = executeCommand(state, 'git add .').state
    state = executeCommand(state, 'git commit -m "main"').state // c3

    // c2 (feat) is NOT an ancestor of c3 (main)
    const badRange = executeCommand(state, 'git bisect start c3 c2')
    expect(badRange.ok).toBe(false)
    expect(badRange.error).toContain('not an ancestor')

    // 1-commit range: c1 (good) .. c3 (bad) -> immediately finds c3
    const immediate = executeCommand(state, 'git bisect start c3 c1')
    expect(immediate.ok).toBe(true)
    expect(immediate.output).toContain('c3 is the first bad commit')
  })

  it('rejects git tag on unborn repo and git branch -m on detached HEAD', () => {
    let state = createEmptyState()
    state = executeCommand(state, 'git init').state
    expect(executeCommand(state, 'git tag v1.0').ok).toBe(false)

    state = createInitialState()
    state = executeCommand(state, 'git checkout c1').state
    expect(executeCommand(state, 'git branch -m renamed').ok).toBe(false)
  })

  it('allows git mv onto a previously deleted tracked filename', () => {
    let state = createInitialState()
    state = executeCommand(state, 'touch replacement.ts "new readme"').state
    state = executeCommand(state, 'rm README.md').state

    const res = executeCommand(state, 'git mv replacement.ts README.md')
    expect(res.ok).toBe(true)
    expect(res.state.stagingArea['README.md']).toBe('added')
    expect(res.state.stagedContents?.['README.md']).toBe('new readme')
  })

  it('loads every non-sandbox guided level cleanly via useGitPlayground with goal initially false', () => {
    const pg = useGitPlayground()
    for (const lvl of LEVELS) {
      pg.selectLevel(lvl.id)
      expect(pg.currentLevelId.value).toBe(lvl.id)
      expect(pg.levelGoalReached.value).toBe(false)
    }
  })
})
