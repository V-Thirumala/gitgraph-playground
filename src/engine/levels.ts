import type { RepoState } from './types'

export type Difficulty = 'Beginner' | 'Intermediate' | 'Advanced'

export interface LevelDefinition {
  id: string
  title: string
  difficulty: Difficulty
  description: string
  goalDescription: string
  hints: string[]
  initialState: () => RepoState
  checkGoal: (state: RepoState) => boolean
}
