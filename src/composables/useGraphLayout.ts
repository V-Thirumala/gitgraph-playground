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
  const childrenByCommit: Record<string, string[]> = {}
  const layers: Record<number, string[]> = {}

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
    if (!layers[row]) layers[row] = []
    layers[row]!.push(id)

    for (const pid of commit.parentIds) {
      if (!childrenByCommit[pid]) childrenByCommit[pid] = []
      childrenByCommit[pid]!.push(id)
    }

    if (lane > maxLane) maxLane = lane
    if (row > maxRow) maxRow = row
  }

  // Sugiyama barycenter sweeps to minimize edge crossings across layers
  const avgLane = (ids: string[], fallback: number): number => {
    const valid = ids.map((nid) => laneByCommit[nid]).filter((l): l is number => l !== undefined)
    if (valid.length === 0) return fallback
    return valid.reduce((sum, l) => sum + l, 0) / valid.length
  }

  for (let sweep = 0; sweep < 4; sweep++) {
    // Upward sweep: order each layer by children's average lane
    for (let r = maxRow - 1; r >= 0; r--) {
      const layer = layers[r]
      if (!layer || layer.length <= 1) continue
      const scored = layer.map((id) => ({
        id,
        score: avgLane(childrenByCommit[id] ?? [], laneByCommit[id] ?? 0),
        prev: laneByCommit[id] ?? 0,
      }))
      scored.sort((a, b) => a.score - b.score || a.prev - b.prev)
      scored.forEach((item, idx) => {
        laneByCommit[item.id] = idx
      })
    }

    // Downward sweep: order each layer by parents' average lane
    for (let r = 1; r <= maxRow; r++) {
      const layer = layers[r]
      if (!layer || layer.length <= 1) continue
      const scored = layer.map((id) => ({
        id,
        score: avgLane(state.commits[id]?.parentIds ?? [], laneByCommit[id] ?? 0),
        prev: laneByCommit[id] ?? 0,
      }))
      scored.sort((a, b) => a.score - b.score || a.prev - b.prev)
      scored.forEach((item, idx) => {
        laneByCommit[item.id] = idx
      })
    }
  }

  maxLane = 0
  for (const lane of Object.values(laneByCommit)) {
    if (lane > maxLane) maxLane = lane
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
