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
    explanation: 'Initialized an empty Git repository on branch "main". Now create a file or run "git commit" to make your first commit!',
    output: 'Initialized empty Git repository in /playground/.git/',
  }
}
