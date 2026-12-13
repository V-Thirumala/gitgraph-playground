import { cloneState } from '../store'
import type { CommandResult, RepoState } from '../types'

export function handleInit(state: RepoState): CommandResult {
  if (state.initialized) {
    return {
      ok: true,
      state,
      explanation: 'Repository is already initialized.',
      output: 'Reinitialized existing Git repository.',
    }
  }

  const next = cloneState(state)
  next.initialized = true
  next.head = { type: 'branch', ref: 'main' }
  return {
    ok: true,
    state: next,
    explanation: 'Initialized an empty Git repository on branch "main". Create a file (touch README.md), stage it (git add .), and commit it to create c1!',
    output: 'Initialized empty Git repository in /playground/.git/',
  }
}
