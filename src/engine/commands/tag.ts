import { cloneState, getHeadCommitId, resolveRef } from '../store'
import type { CommandResult, ParsedCommand, RepoState } from '../types'

export function handleTag(state: RepoState, parsed: ParsedCommand): CommandResult {
  const name = parsed.args[0]
  const tags = state.tags ?? {}

  if (!name) {
    const list = Object.keys(tags).sort().join('\n')
    return {
      ok: true,
      state,
      explanation: `Listed ${Object.keys(tags).length} tag(s).`,
      output: list || '(no tags)',
    }
  }

  if (parsed.flags.d) {
    if (!tags[name]) {
      return { ok: false, state, explanation: `Tag "${name}" not found.`, error: `error: tag '${name}' not found.` }
    }
    const next = cloneState(state)
    delete next.tags?.[name]
    return { ok: true, state: next, explanation: `Deleted tag "${name}".` }
  }

  if (tags[name]) {
    return { ok: false, state, explanation: `Tag "${name}" already exists.`, error: `fatal: tag '${name}' already exists` }
  }

  const targetRef = parsed.args[1]
  const commitId = targetRef ? resolveRef(state, targetRef) : getHeadCommitId(state)
  if (!commitId) {
    return {
      ok: false,
      state,
      explanation: `Could not resolve "${targetRef ?? 'HEAD'}".`,
      error: `fatal: Failed to resolve '${targetRef ?? 'HEAD'}' as a valid ref.`,
    }
  }

  const next = cloneState(state)
  next.tags = { ...(next.tags ?? {}), [name]: commitId }
  return {
    ok: true,
    state: next,
    explanation: `Created tag "${name}" pointing at ${commitId}.`,
  }
}
