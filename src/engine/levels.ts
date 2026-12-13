import type { RepoState } from './types'

export type Difficulty = 'Beginner' | 'Intermediate' | 'Advanced'

export interface LevelStep {
  label: string
  why: string
  command: string
}

export interface LevelDefinition {
  id: string
  title: string
  difficulty: Difficulty
  description: string
  goalDescription: string
  hints: string[]
  steps?: LevelStep[]
  initialState: () => RepoState
  checkGoal: (state: RepoState) => boolean
}
