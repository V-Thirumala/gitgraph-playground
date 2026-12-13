import type { CommandResult, RepoState } from '../types'

export function handleReflog(state: RepoState): CommandResult {
  const lines = [...state.reflog]
    .reverse()
    .map((entry, idx) => `${entry.headAfter} HEAD@{${idx}}: ${entry.command} — ${entry.description}`)

  return {
    ok: true,
    state,
    explanation: `Showing ${state.reflog.length} reflog entries (most recent first).`,
    output: lines.join('\n'),
  }
}
