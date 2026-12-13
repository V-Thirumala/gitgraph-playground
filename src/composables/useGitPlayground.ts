import { computed, ref } from 'vue'
import { executeCommand } from '../engine/commands'
import { cloneState, createEmptyState } from '../engine/store'
import type { CommitNode, RepoState } from '../engine/types'

export interface TerminalEntry {
  id: number
  command: string
  ok: boolean
  output?: string
  error?: string
}

export interface UserSession {
  id: string
  name: string
  history: RepoState[]
  historyIndex: number
  terminalLog: TerminalEntry[]
  lastExplanation: string
  lastCommandOk: boolean
}

const DEFAULT_NAMES = ['Alice', 'Bob', 'Charlie', 'Dave', 'Eve']

export function useGitPlayground() {
  const sharedRemoteBranches = ref<Record<string, string>>({})
  const sharedRemoteCommits = ref<Record<string, CommitNode>>({})
  let entryCounter = 1
  let userCounter = 1

  function createSession(name: string, initial?: RepoState): UserSession {
    let startState = initial ?? createEmptyState()
    if (!initial && Object.keys(sharedRemoteBranches.value).length > 0) {
      startState = cloneState(startState)
      startState.initialized = true
      startState.commits = JSON.parse(JSON.stringify(sharedRemoteCommits.value))
      startState.commitOrder = Object.keys(startState.commits)
      startState.remoteBranches = { ...sharedRemoteBranches.value }
      for (const [b, cid] of Object.entries(sharedRemoteBranches.value)) {
        startState.branches[b] = cid
        startState.trackingBranches[`origin/${b}`] = cid
      }
      startState.head = { type: 'branch', ref: 'main' }
      startState.nextCommitNum = startState.commitOrder.length + 1
    }

    return {
      id: `user-${userCounter++}`,
      name,
      history: [startState],
      historyIndex: 0,
      terminalLog: [],
      lastExplanation:
        startState.initialized
          ? `${name} cloned from origin. Ready to commit, branch, or pull!`
          : `${name}'s workspace is empty. Run "git init" (or click Initialize Repository) to start!`,
      lastCommandOk: true,
    }
  }

  const users = ref<UserSession[]>([createSession('Alice')])
  const activeUserId = ref(users.value[0]!.id)

  const activeUser = computed(
    () => users.value.find((u) => u.id === activeUserId.value) ?? users.value[0]!,
  )

  const state = computed(() => {
    const u = activeUser.value
    const s = u.history[u.historyIndex]!
    return {
      ...s,
      remoteBranches: { ...sharedRemoteBranches.value },
      commits: { ...sharedRemoteCommits.value, ...s.commits },
    }
  })

  const canUndo = computed(() => activeUser.value.historyIndex > 0)
  const canRedo = computed(() => activeUser.value.historyIndex < activeUser.value.history.length - 1)
  const lastExplanation = computed(() => activeUser.value.lastExplanation)
  const lastCommandOk = computed(() => activeUser.value.lastCommandOk)
  const terminalLog = computed(() => activeUser.value.terminalLog)

  function addUser() {
    const nextName = DEFAULT_NAMES[users.value.length] ?? `Dev ${users.value.length + 1}`
    const session = createSession(nextName)
    users.value.push(session)
    activeUserId.value = session.id
  }

  function switchUser(id: string) {
    activeUserId.value = id
  }

  function run(rawInput: string) {
    const trimmed = rawInput.trim()
    if (!trimmed) return

    const u = activeUser.value
    if (trimmed === 'undo') {
      undo()
      return
    }
    if (trimmed === 'redo') {
      redo()
      return
    }
    if (trimmed === 'clear') {
      u.terminalLog = []
      return
    }
    if (trimmed === 'reset-playground') {
      resetPlayground()
      return
    }

    const result = executeCommand(state.value, trimmed)
    u.lastExplanation = result.explanation
    u.lastCommandOk = result.ok

    u.terminalLog.push({
      id: entryCounter++,
      command: trimmed,
      ok: result.ok,
      output: result.output,
      error: result.error,
    })

    if (result.ok && result.state !== state.value) {
      if (trimmed.startsWith('git push')) {
        sharedRemoteBranches.value = { ...result.state.remoteBranches }
        sharedRemoteCommits.value = { ...sharedRemoteCommits.value, ...result.state.commits }
      }
      u.history = [...u.history.slice(0, u.historyIndex + 1), result.state]
      u.historyIndex = u.history.length - 1
    }
  }

  function undo() {
    const u = activeUser.value
    if (u.historyIndex <= 0) return
    u.historyIndex -= 1
    u.lastExplanation = 'Undid last command.'
    u.lastCommandOk = true
  }

  function redo() {
    const u = activeUser.value
    if (u.historyIndex >= u.history.length - 1) return
    u.historyIndex += 1
    u.lastExplanation = 'Redid command.'
    u.lastCommandOk = true
  }

  function resetPlayground(initialState?: RepoState) {
    sharedRemoteBranches.value = {}
    sharedRemoteCommits.value = {}
    users.value = [createSession('Alice', initialState)]
    activeUserId.value = users.value[0]!.id
  }

  return {
    users,
    activeUserId,
    state,
    canUndo,
    canRedo,
    lastExplanation,
    lastCommandOk,
    terminalLog,
    addUser,
    switchUser,
    run,
    undo,
    redo,
    resetPlayground,
  }
}
