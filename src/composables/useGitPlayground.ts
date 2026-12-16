import { computed, ref, watch } from 'vue'
import { LEVELS } from '../data/levels'
import { executeCommand } from '../engine/commands'
import { resolveMergeConflict } from '../engine/commands/merge'
import { applyInteractiveRebase, getRebasePlan, resolveRebaseConflict as resolveRebaseEngineConflict, type InteractiveRebaseItem } from '../engine/commands/rebase'
import { cloneFromRemote } from '../engine/commands/remote'
import { parseCommand } from '../engine/parser'
import { createEmptyState } from '../engine/store'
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
  repoUrl: string
  history: RepoState[]
  historyIndex: number
  terminalLog: TerminalEntry[]
  lastExplanation: string
  lastCommandOk: boolean
  pendingRebase: { targetRef: string; items: InteractiveRebaseItem[] } | null
}

const DEFAULT_NAMES = ['Alice', 'Bob', 'Charlie', 'Dave', 'Eve']
const STORAGE_KEY = 'gitgraph-playground-state'

interface PersistedPlayground {
  users: UserSession[]
  activeUserId: string
  sharedRemoteBranches: Record<string, string>
  sharedRemoteCommits: Record<string, CommitNode>
  globalNextCommitNum: number
  currentLevelId?: string
}

function loadPersistedState(): PersistedPlayground | null {
  if (typeof localStorage === 'undefined') return null
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as PersistedPlayground
    if (!Array.isArray(parsed.users) || parsed.users.length === 0) return null
    return parsed
  } catch {
    return null
  }
}

export function useGitPlayground() {
  const saved = loadPersistedState()
  const sharedRemoteBranches = ref<Record<string, string>>(saved?.sharedRemoteBranches ?? {})
  const sharedRemoteCommits = ref<Record<string, CommitNode>>(saved?.sharedRemoteCommits ?? {})
  const globalNextCommitNum = ref(saved?.globalNextCommitNum ?? 1)
  const currentLevelId = ref(saved?.currentLevelId ?? LEVELS[0]!.id)
  let entryCounter = 1
  let userCounter = (saved?.users.length ?? 0) + 1

  function createSession(name: string, initial?: RepoState): UserSession {
    const startState = initial ?? createEmptyState()
    return {
      id: `user-${userCounter++}`,
      name,
      repoUrl: `https://github.com/${name.toLowerCase()}/playground.git`,
      history: [startState],
      historyIndex: 0,
      terminalLog: [],
      lastExplanation: `${name}'s workspace is empty. Run "git init" to start, or "git clone <url>" to collaborate!`,
      lastCommandOk: true,
      pendingRebase: null,
    }
  }

  const users = ref<UserSession[]>(saved?.users ?? [createSession('Alice')])
  const activeUserId = ref(saved?.activeUserId ?? users.value[0]!.id)

  function persistState() {
    if (typeof localStorage === 'undefined') return
    try {
      const payload: PersistedPlayground = {
        users: users.value,
        activeUserId: activeUserId.value,
        sharedRemoteBranches: sharedRemoteBranches.value,
        sharedRemoteCommits: sharedRemoteCommits.value,
        globalNextCommitNum: globalNextCommitNum.value,
        currentLevelId: currentLevelId.value,
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
    } catch {
      // ignore storage quota errors
    }
  }

  watch(
    [users, activeUserId, sharedRemoteBranches, sharedRemoteCommits, globalNextCommitNum, currentLevelId],
    persistState,
    { deep: true, flush: 'sync' },
  )

  const activeUser = computed(
    () => users.value.find((u) => u.id === activeUserId.value) ?? users.value[0]!,
  )

  const availableRepos = computed(() =>
    users.value
      .filter((u) => u.id !== activeUser.value.id && u.history[u.historyIndex]!.initialized)
      .map((u) => ({
        ownerName: u.name,
        url: u.repoUrl,
        state: u.history[u.historyIndex]!,
      })),
  )

  const state = computed(() => {
    const u = activeUser.value
    const s = u.history[u.historyIndex]!
    const allAvailableCommits = { ...sharedRemoteCommits.value, ...s.commits }

    // Walk full ancestor chain of trackingBranches so fetched remote commits render without leaking unfetched ones
    const visibleRemoteIds = new Set<string>()
    const queue = Object.values(s.trackingBranches).filter(Boolean)
    while (queue.length > 0) {
      const id = queue.shift()!
      if (visibleRemoteIds.has(id)) continue
      visibleRemoteIds.add(id)
      const c = allAvailableCommits[id]
      if (c) queue.push(...c.parentIds)
    }

    const visibleCommits: Record<string, CommitNode> = { ...s.commits }
    for (const id of visibleRemoteIds) {
      if (!(id in visibleCommits) && sharedRemoteCommits.value[id]) {
        visibleCommits[id] = sharedRemoteCommits.value[id]!
      }
    }

    const extraOrder = Object.keys(sharedRemoteCommits.value).filter(
      (id) => !s.commitOrder.includes(id) && visibleRemoteIds.has(id),
    )
    return {
      ...s,
      remoteBranches: { ...sharedRemoteBranches.value },
      commits: visibleCommits,
      commitOrder: [...s.commitOrder, ...extraOrder],
      nextCommitNum: Math.max(s.nextCommitNum, globalNextCommitNum.value),
    }
  })

  const currentLevel = computed(
    () => LEVELS.find((l) => l.id === currentLevelId.value) ?? LEVELS[0]!,
  )
  const levelGoalReached = computed(() => currentLevel.value.checkGoal(state.value))

  const canUndo = computed(() => activeUser.value.historyIndex > 0)
  const canRedo = computed(() => activeUser.value.historyIndex < activeUser.value.history.length - 1)
  const lastExplanation = computed(() => activeUser.value.lastExplanation)
  const lastCommandOk = computed(() => activeUser.value.lastCommandOk)
  const terminalLog = computed(() => activeUser.value.terminalLog)
  const pendingRebase = computed(() => activeUser.value.pendingRebase)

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
      currentLevelId.value = LEVELS[0]!.id
      resetPlayground(createEmptyState())
      return
    }

    const parsed = parseCommand(trimmed)
    if (parsed?.program === 'git' && parsed.command === 'rebase' && parsed.flags.i) {
      if (!state.value.initialized) {
        u.lastExplanation = 'Not a git repository yet. Run "git init" first!'
        u.lastCommandOk = false
        u.terminalLog.push({
          id: entryCounter++,
          command: trimmed,
          ok: false,
          error: 'fatal: not a git repository (or any of the parent directories): .git',
        })
        return
      }
      if (state.value.pendingConflict || state.value.pendingRebaseConflict) {
        u.lastExplanation = 'Resolve the active conflict before starting an interactive rebase.'
        u.lastCommandOk = false
        u.terminalLog.push({
          id: entryCounter++,
          command: trimmed,
          ok: false,
          error: 'fatal: A conflict is already in progress.',
        })
        return
      }
      const targetRef = parsed.args[0] ?? 'main'
      const items = getRebasePlan(state.value, targetRef)
      if (items.length === 0) {
        const msg = `Nothing to rebase onto "${targetRef}".`
        u.lastExplanation = msg
        u.lastCommandOk = false
        u.terminalLog.push({
          id: entryCounter++,
          command: trimmed,
          ok: false,
          error: msg,
        })
      } else {
        u.pendingRebase = { targetRef, items }
      }
      return
    }

    let result
    if (parsed?.program === 'git' && parsed.command === 'clone') {
      const url = parsed.args[0] ?? ''
      const remotesMap: Record<string, RepoState> = {}
      for (const repo of availableRepos.value) {
        remotesMap[repo.url] = repo.state
      }
      result = cloneFromRemote(state.value, url, remotesMap)
    } else if (parsed?.program === 'git' && parsed.command === 'pull') {
      const remoteAugmentedState: RepoState = {
        ...state.value,
        commits: { ...sharedRemoteCommits.value, ...state.value.commits },
      }
      result = executeCommand(remoteAugmentedState, trimmed)
    } else {
      result = executeCommand(state.value, trimmed)
    }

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
      globalNextCommitNum.value = Math.max(globalNextCommitNum.value, result.state.nextCommitNum)
      if (parsed?.program === 'git' && parsed.command === 'push') {
        sharedRemoteBranches.value = { ...sharedRemoteBranches.value, ...result.state.remoteBranches }
        sharedRemoteCommits.value = { ...sharedRemoteCommits.value, ...result.state.commits }
      } else if (parsed?.program === 'git' && (parsed.command === 'init' || parsed.command === 'clone')) {
        sharedRemoteBranches.value = { ...result.state.remoteBranches, ...sharedRemoteBranches.value }
        sharedRemoteCommits.value = { ...result.state.commits, ...sharedRemoteCommits.value }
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

  function resetPlayground(initialState?: RepoState, explanationOverride?: string) {
    const seed = initialState ?? currentLevel.value.initialState()
    sharedRemoteBranches.value = { ...(seed.remoteBranches ?? {}) }
    sharedRemoteCommits.value =
      Object.keys(seed.remoteBranches ?? {}).length > 0 ? { ...seed.commits } : {}
    globalNextCommitNum.value = seed.nextCommitNum ?? 1
    const session = createSession('Alice', seed)
    if (explanationOverride) {
      session.lastExplanation = explanationOverride
    }
    users.value = [session]
    activeUserId.value = session.id
    if (typeof localStorage !== 'undefined' && currentLevelId.value === LEVELS[0]!.id && !initialState) {
      try {
        localStorage.removeItem(STORAGE_KEY)
      } catch {
        // ignore
      }
    }
  }

  function selectLevel(levelId: string) {
    const level = LEVELS.find((l) => l.id === levelId) ?? LEVELS[0]!
    currentLevelId.value = level.id
    resetPlayground(level.initialState(), level.description)
  }

  function resolveConflict(strategy: 'ours' | 'theirs' | 'both') {
    const u = activeUser.value
    const result = state.value.pendingRebaseConflict
      ? resolveRebaseEngineConflict(state.value, strategy)
      : resolveMergeConflict(state.value, strategy)
    u.lastExplanation = result.explanation
    u.lastCommandOk = result.ok
    if (result.ok) {
      globalNextCommitNum.value = Math.max(globalNextCommitNum.value, result.state.nextCommitNum)
      u.history = [...u.history.slice(0, u.historyIndex + 1), result.state]
      u.historyIndex = u.history.length - 1
    }
  }

  function applyRebase(items: InteractiveRebaseItem[]) {
    const u = activeUser.value
    if (!u.pendingRebase) return
    const result = applyInteractiveRebase(state.value, u.pendingRebase.targetRef, items)
    u.pendingRebase = null
    u.lastExplanation = result.explanation
    u.lastCommandOk = result.ok
    if (result.ok) {
      globalNextCommitNum.value = Math.max(globalNextCommitNum.value, result.state.nextCommitNum)
      u.history = [...u.history.slice(0, u.historyIndex + 1), result.state]
      u.historyIndex = u.history.length - 1
    }
  }

  function cancelRebase() {
    activeUser.value.pendingRebase = null
  }

  return {
    users,
    activeUserId,
    activeUser,
    availableRepos,
    state,
    canUndo,
    canRedo,
    lastExplanation,
    lastCommandOk,
    terminalLog,
    pendingRebase,
    currentLevelId,
    currentLevel,
    levelGoalReached,
    addUser,
    switchUser,
    run,
    undo,
    redo,
    resetPlayground,
    selectLevel,
    resolveConflict,
    applyRebase,
    cancelRebase,
  }
}
