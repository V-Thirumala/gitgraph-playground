import { computed, ref } from 'vue'
import { executeCommand } from '../engine/commands'
import { simulateTeammatePush } from '../engine/commands/remote'
import { createEmptyState } from '../engine/store'
import type { RepoState } from '../engine/types'

export interface TerminalEntry {
  id: number
  command: string
  ok: boolean
  output?: string
  error?: string
}

export function useGitPlayground() {
  const history = ref<RepoState[]>([createEmptyState()])
  const historyIndex = ref(0)
  const lastExplanation = ref(
    'Empty workspace. Run "git init" (or click Initialize Repository) to start from scratch!',
  )
  const lastCommandOk = ref(true)
  const terminalLog = ref<TerminalEntry[]>([])
  let entryCounter = 1

  const state = computed(() => history.value[historyIndex.value]!)
  const canUndo = computed(() => historyIndex.value > 0)
  const canRedo = computed(() => historyIndex.value < history.value.length - 1)

  function run(rawInput: string) {
    const trimmed = rawInput.trim()
    if (!trimmed) return

    if (trimmed === 'undo') {
      undo()
      return
    }
    if (trimmed === 'redo') {
      redo()
      return
    }
    if (trimmed === 'clear') {
      terminalLog.value = []
      return
    }
    if (trimmed === 'reset-playground') {
      resetPlayground()
      return
    }

    const result = executeCommand(state.value, trimmed)
    lastExplanation.value = result.explanation
    lastCommandOk.value = result.ok

    terminalLog.value.push({
      id: entryCounter++,
      command: trimmed,
      ok: result.ok,
      output: result.output,
      error: result.error,
    })

    if (result.ok && result.state !== state.value) {
      history.value = [...history.value.slice(0, historyIndex.value + 1), result.state]
      historyIndex.value = history.value.length - 1
    }
  }

  function undo() {
    if (!canUndo.value) return
    historyIndex.value -= 1
    lastExplanation.value = 'Undid last command.'
    lastCommandOk.value = true
  }

  function redo() {
    if (!canRedo.value) return
    historyIndex.value += 1
    lastExplanation.value = 'Redid command.'
    lastCommandOk.value = true
  }

  function resetPlayground(initialState?: RepoState) {
    history.value = [initialState ?? createEmptyState()]
    historyIndex.value = 0
    terminalLog.value = []
    lastExplanation.value = 'Playground reset to initial state.'
    lastCommandOk.value = true
  }

  function teammatePush() {
    const result = simulateTeammatePush(state.value)
    lastExplanation.value = result.explanation
    lastCommandOk.value = result.ok
    terminalLog.value.push({
      id: entryCounter++,
      command: '[teammate] git push origin main',
      ok: result.ok,
      output: result.output,
      error: result.error,
    })
    if (result.ok) {
      history.value = [...history.value.slice(0, historyIndex.value + 1), result.state]
      historyIndex.value = history.value.length - 1
    }
  }

  return {
    state,
    canUndo,
    canRedo,
    lastExplanation,
    lastCommandOk,
    terminalLog,
    run,
    undo,
    redo,
    resetPlayground,
    teammatePush,
  }
}
