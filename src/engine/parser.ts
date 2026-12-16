import type { ParsedCommand } from './types'

function tokenize(input: string): string[] {
  const tokens: string[] = []
  let current = ''
  let quote: '"' | "'" | null = null
  let inToken = false

  for (let i = 0; i < input.length; i++) {
    const ch = input[i]!
    if (quote) {
      if (ch === '\\' && i + 1 < input.length) {
        const next = input[i + 1]!
        current += next === 'n' ? '\n' : next
        i += 1
      } else if (ch === quote) {
        quote = null
      } else {
        current += ch
      }
    } else if (ch === '"' || ch === "'") {
      quote = ch
      inToken = true
    } else if (/\s/.test(ch)) {
      if (inToken) {
        tokens.push(current)
        current = ''
        inToken = false
      }
    } else {
      current += ch
      inToken = true
    }
  }

  if (inToken) {
    tokens.push(current)
  }
  return tokens
}

export function parseCommand(raw: string): ParsedCommand | null {
  const tokens = tokenize(raw.trim())
  if (tokens.length === 0) return null

  const first = tokens[0]!
  if (first === 'touch' || first === 'edit' || first === 'rm' || first === 'mv' || first === 'ignore' || first === 'unignore') {
    return {
      program: first,
      command: first,
      args: tokens.slice(1),
      flags: {},
    }
  }

  if (first === 'undo' || first === 'redo' || first === 'reset-playground' || first === 'clear') {
    return {
      program: 'playground',
      command: first,
      args: tokens.slice(1),
      flags: {},
    }
  }

  if (first !== 'git') {
    return null
  }

  const command = tokens[1] ?? ''
  const args: string[] = []
  const flags: Record<string, string | boolean> = {}

  for (let i = 2; i < tokens.length; i++) {
    const tok = tokens[i]!
    if (tok.startsWith('--')) {
      const rawFlag = tok.slice(2)
      const eqIdx = rawFlag.indexOf('=')
      if (eqIdx !== -1) {
        flags[rawFlag.slice(0, eqIdx)] = rawFlag.slice(eqIdx + 1)
      } else if (rawFlag === 'message' && i + 1 < tokens.length) {
        flags[rawFlag] = tokens[i + 1]!
        i += 1
      } else {
        flags[rawFlag] = true
      }
    } else if (tok.startsWith('-') && tok.length > 1) {
      const key = tok.slice(1)
      for (let j = 0; j < key.length; j++) {
        const ch = key[j]!
        if (ch === 'm' || ch === 'n') {
          if (j + 1 < key.length) {
            flags[ch] = key.slice(j + 1)
            break
          } else if (i + 1 < tokens.length) {
            flags[ch] = tokens[i + 1]!
            i += 1
          } else {
            flags[ch] = true
          }
        } else {
          flags[ch] = true
        }
      }
    } else {
      args.push(tok)
    }
  }

  return {
    program: 'git',
    command,
    args,
    flags,
  }
}
