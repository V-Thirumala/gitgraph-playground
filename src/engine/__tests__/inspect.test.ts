import { describe, expect, it } from 'vitest'
import { executeCommand } from '../commands'
import { createEmptyState } from '../store'

function run(commands: string[]) {
  let state = createEmptyState()
  let lastResult = executeCommand(state, 'git init')
  state = lastResult.state
  for (const cmd of commands) {
    lastResult = executeCommand(state, cmd)
    state = lastResult.state
  }
  return { state, lastResult }
}

describe('git log, show, and diff', () => {
  it('git log lists reachable commits from HEAD in reverse chronological order', () => {
    const { lastResult } = run([
      'touch a.ts',
      'git add a.ts',
      'git commit -m "first"',
      'touch b.ts',
      'git add b.ts',
      'git commit -m "second"',
      'git log',
    ])

    expect(lastResult.ok).toBe(true)
    expect(lastResult.output).toContain('c2')
    expect(lastResult.output).toContain('second')
    expect(lastResult.output).toContain('c1')
    expect(lastResult.output).toContain('first')
    // c2 should appear before c1
    expect(lastResult.output!.indexOf('c2')).toBeLessThan(lastResult.output!.indexOf('c1'))
  })

  it('git log fails gracefully when there are no commits yet', () => {
    const { lastResult } = run(['git log'])
    expect(lastResult.ok).toBe(false)
    expect(lastResult.error).toContain('does not have any commits')
  })

  it('git show displays commit details and file diff against parent', () => {
    const { lastResult } = run([
      'touch a.ts',
      'git add a.ts',
      'git commit -m "init a"',
      'edit a.ts',
      'touch b.ts',
      'git add .',
      'git commit -m "update a and add b"',
      'git show c2',
    ])

    expect(lastResult.ok).toBe(true)
    expect(lastResult.output).toContain('c2')
    expect(lastResult.output).toContain('update a and add b')
    expect(lastResult.output).toContain('+ b.ts')
  })

  it('git show returns error for unknown commit', () => {
    const { lastResult } = run(['git show c999'])
    expect(lastResult.ok).toBe(false)
    expect(lastResult.error).toContain('bad object c999')
  })

  it('git diff shows working tree and staged changes against HEAD', () => {
    const { lastResult } = run([
      'touch a.ts',
      'git add a.ts',
      'git commit -m "init"',
      'edit a.ts',
      'touch b.ts',
      'git diff',
    ])

    expect(lastResult.ok).toBe(true)
    expect(lastResult.output).toContain('~ a.ts')
    expect(lastResult.output).toContain('+ b.ts')
  })

  it('git diff <c1> <c2> compares two commits', () => {
    const { lastResult } = run([
      'touch a.ts',
      'git add a.ts',
      'git commit -m "c1"',
      'touch b.ts',
      'git add b.ts',
      'git commit -m "c2"',
      'git diff c1 c2',
    ])

    expect(lastResult.ok).toBe(true)
    expect(lastResult.output).toContain('+ b.ts')
  })

  it('git diff reports no file changes on a clean working tree with tracked files', () => {
    const { lastResult } = run([
      'touch README.md',
      'git add README.md',
      'git commit -m "init"',
      'git diff',
    ])

    expect(lastResult.ok).toBe(true)
    expect(lastResult.output).toBe('  (no file changes)')
    expect(lastResult.explanation).toContain('no differences')
  })

  it('git diff reports staged deletion from git rm as deleted (-), not modified (~)', () => {
    const { lastResult } = run([
      'touch README.md',
      'git add README.md',
      'git commit -m "init"',
      'git rm README.md',
      'git diff',
    ])

    expect(lastResult.ok).toBe(true)
    expect(lastResult.output).toContain('- README.md')
    expect(lastResult.output).not.toContain('~ README.md')
  })

  it('git diff does not report clean tracked files as deleted when another file is staged', () => {
    const { lastResult } = run([
      'touch README.md',
      'git add README.md',
      'git commit -m "init"',
      'touch app.ts',
      'git add app.ts',
      'git diff',
    ])

    expect(lastResult.ok).toBe(true)
    expect(lastResult.output).toContain('+ app.ts')
    expect(lastResult.output).not.toContain('- README.md')
  })
})
