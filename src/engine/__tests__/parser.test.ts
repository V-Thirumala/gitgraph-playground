import { describe, it, expect } from 'vitest'
import { parseCommand } from '../parser'

describe('Command Parser', () => {
  it('parses git commit -m "init feature"', () => {
    const parsed = parseCommand('git commit -m "init feature"')
    expect(parsed).toEqual({
      program: 'git',
      command: 'commit',
      args: [],
      flags: { m: 'init feature' },
    })
  })

  it('parses git switch -c feature/login', () => {
    const parsed = parseCommand('git switch -c feature/login')
    expect(parsed).toEqual({
      program: 'git',
      command: 'switch',
      args: ['feature/login'],
      flags: { c: true },
    })
  })

  it('parses git reset --hard HEAD~1', () => {
    const parsed = parseCommand('git reset --hard HEAD~1')
    expect(parsed).toEqual({
      program: 'git',
      command: 'reset',
      args: ['HEAD~1'],
      flags: { hard: true },
    })
  })

  it('parses touch app.ts', () => {
    const parsed = parseCommand('touch app.ts')
    expect(parsed).toEqual({
      program: 'touch',
      command: 'touch',
      args: ['app.ts'],
      flags: {},
    })
  })

  it('parses single-quoted strings and combined short flags like -am', () => {
    const parsed = parseCommand("git commit -am 'quick fix'")
    expect(parsed).toEqual({
      program: 'git',
      command: 'commit',
      args: [],
      flags: { a: true, m: 'quick fix' },
    })
  })

  it('parses file, ignore, and playground utility commands and returns null on empty input', () => {
    expect(parseCommand('   ')).toBeNull()
    expect(parseCommand('unknown')).toBeNull()

    expect(parseCommand('edit README.md')?.program).toBe('edit')
    expect(parseCommand('rm old.ts')?.program).toBe('rm')
    expect(parseCommand('ignore *.log')).toEqual({
      program: 'ignore',
      command: 'ignore',
      args: ['*.log'],
      flags: {},
    })
    expect(parseCommand('unignore *.log')?.command).toBe('unignore')

    for (const cmd of ['undo', 'redo', 'clear', 'reset-playground']) {
      expect(parseCommand(cmd)).toEqual({
        program: 'playground',
        command: cmd,
        args: [],
        flags: {},
      })
    }
  })

  it('parses escaped quotes and newlines inside quoted edit/touch content', () => {
    const parsed = parseCommand('edit app.ts "const msg = \\"hi\\"\\nexport default msg"')
    expect(parsed).toEqual({
      program: 'edit',
      command: 'edit',
      args: ['app.ts', 'const msg = "hi"\nexport default msg'],
      flags: {},
    })
  })
})
