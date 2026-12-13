import { computed, type Ref } from 'vue'
import { getHeadCommitId, getReachableCommitIds } from '../engine/store'
import type { RepoState } from '../engine/types'

export interface LayoutNode {
  id: string
  message: string
  x: number
  y: number
  lane: number
  isReachable: boolean
  isHead: boolean
  branches: string[]
  tags?: string[]
  copiedFromId?: string
}

export interface LayoutEdge {
  id: string
  fromId: string
  toId: string
  d: string
  isReachable: boolean
  isCopyLink?: boolean
}

export interface GraphLayout {
  nodes: LayoutNode[]
  edges: LayoutEdge[]
  width: number
  height: number
}

const LANE_WIDTH = 310
const ROW_HEIGHT = 105
const PADDING_X = 160
const PADDING_Y = 90

export function computeGraphLayout(state: RepoState): GraphLayout {
  const reachable = getReachableCommitIds(state)
  const headCommitId = getHeadCommitId(state)

  const branchMap: Record<string, string[]> = {}
  for (const [branchName, commitId] of Object.entries(state.branches)) {
    if (!branchMap[commitId]) branchMap[commitId] = []
    branchMap[commitId]!.push(branchName)
  }
  for (const [remoteName, commitId] of Object.entries(state.trackingBranches)) {
    if (!branchMap[commitId]) branchMap[commitId] = []
    branchMap[commitId]!.push(remoteName)
  }

  const tagMap: Record<string, string[]> = {}
  for (const [tagName, commitId] of Object.entries(state.tags ?? {})) {
    if (!tagMap[commitId]) tagMap[commitId] = []
    tagMap[commitId]!.push(tagName)
  }

  const laneByCommit: Record<string, number> = {}
  const rowByCommit: Record<string, number> = {}
  const occupiedRowsByLane: Record<number, Set<number>> = {}

  let maxLane = 0
  let maxRow = 0

  for (const id of state.commitOrder) {
    const commit = state.commits[id]
    if (!commit) continue

    const parentId = commit.parentIds[0]
    let lane = parentId !== undefined && laneByCommit[parentId] !== undefined ? laneByCommit[parentId]! : 0
    const parentRows = commit.parentIds
      .map((pid) => rowByCommit[pid])
      .filter((r): r is number => r !== undefined)
    const row = parentRows.length > 0 ? Math.max(...parentRows) + 1 : 0

    while (occupiedRowsByLane[lane]?.has(row)) {
      lane += 1
    }

    if (!occupiedRowsByLane[lane]) occupiedRowsByLane[lane] = new Set()
    occupiedRowsByLane[lane]!.add(row)

    laneByCommit[id] = lane
    rowByCommit[id] = row
    if (lane > maxLane) maxLane = lane
    if (row > maxRow) maxRow = row
  }

  const nodes: LayoutNode[] = []
  const posById: Record<string, { x: number; y: number }> = {}

  for (const id of state.commitOrder) {
    const commit = state.commits[id]
    if (!commit) continue
    const lane = laneByCommit[id] ?? 0
    const row = rowByCommit[id] ?? 0
    const x = PADDING_X + lane * LANE_WIDTH
    const y = PADDING_Y + row * ROW_HEIGHT
    posById[id] = { x, y }

    nodes.push({
      id,
      message: commit.message,
      x,
      y,
      lane,
      isReachable: reachable.has(id),
      isHead: id === headCommitId,
      branches: branchMap[id] ?? [],
      tags: tagMap[id] ?? [],
      copiedFromId: commit.copiedFromId,
    })
  }

  const edges: LayoutEdge[] = []
  for (const id of state.commitOrder) {
    const commit = state.commits[id]
    const to = posById[id]
    if (!commit || !to) continue

    for (const parentId of commit.parentIds) {
      const from = posById[parentId]
      if (!from) continue
      const midY = (from.y + to.y) / 2
      const d = `M ${from.x} ${from.y} C ${from.x} ${midY}, ${to.x} ${midY}, ${to.x} ${to.y}`
      edges.push({
        id: `${parentId}->${id}`,
        fromId: parentId,
        toId: id,
        d,
        isReachable: reachable.has(id) && reachable.has(parentId),
      })
    }

    if (commit.copiedFromId && posById[commit.copiedFromId]) {
      const orig = posById[commit.copiedFromId]!
      const midX = (orig.x + to.x) / 2
      const d = `M ${orig.x} ${orig.y} Q ${midX} ${orig.y - 30}, ${to.x} ${to.y}`
      edges.push({
        id: `copy-${commit.copiedFromId}->${id}`,
        fromId: commit.copiedFromId,
        toId: id,
        d,
        isReachable: true,
        isCopyLink: true,
      })
    }
  }

  return {
    nodes,
    edges,
    width: Math.max(460, PADDING_X * 2 + maxLane * LANE_WIDTH + 120),
    height: Math.max(420, PADDING_Y * 2 + maxRow * ROW_HEIGHT + 60),
  }
}

export function useGraphLayout(state: Ref<RepoState>) {
  return computed(() => computeGraphLayout(state.value))
}
