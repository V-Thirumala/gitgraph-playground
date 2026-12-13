# Contributing to GitGraph Playground

Thank you for considering contributing! This project is designed to be modular and easy to extend.

## Architecture Overview

- `src/engine/` — Pure TypeScript Git simulation (zero Vue or DOM dependencies).
  - `types.ts`: Core data structures (`RepoState`, `CommitNode`, `CommandResult`).
  - `store.ts`: Immutable state helpers and ref resolution (`HEAD~1`, branches, commit IDs).
  - `parser.ts`: Parses raw terminal strings into `ParsedCommand`.
  - `commands/`: Individual command handlers (`commit.ts`, `branch.ts`, `merge.ts`, `rebase.ts`, etc.).
- `src/composables/` — Vue 3 Composition API bridges (`useGitPlayground.ts`, `useGraphLayout.ts`, `useTheme.ts`).
- `src/components/` — Vue UI components (`GraphCanvas.vue`, `TerminalPanel.vue`, `WorkingTreePanel.vue`, `CheatsheetModal.vue`, `ExplanationBar.vue`).

## Adding a New Git Command

1. Add a handler in `src/engine/commands/<your-command>.ts` that returns a `CommandResult` with a new immutable `RepoState` and a plain-English `explanation`.
2. Register the command in `src/engine/commands/index.ts`.
3. Write unit tests in `src/engine/__tests__/`.
4. Run `npx vitest run` and `npm run build` to verify everything passes.
