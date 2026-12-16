# Contributing to GitGraph Playground

Thank you for considering contributing! This project is designed to be modular and easy to extend.

## Architecture Overview

- `src/engine/` — Pure TypeScript Git simulation (zero Vue or DOM dependencies).
  - `types.ts`: Core data structures (`RepoState`, `CommitNode`, `CommandResult`).
  - `store.ts`: Immutable state helpers and ref resolution (`HEAD~N`, `HEAD^`, `HEAD@{n}`, branches, tags, `origin/*` tracking refs, commit IDs).
  - `ignore.ts`: `.gitignore` pattern matching (`*.ext`, `dir/`, etc.).
  - `parser.ts`: Parses raw terminal strings into `ParsedCommand`.
  - `commands/`: Individual command handlers (`commit.ts`, `branch.ts`, `merge.ts`, `rebase.ts`, `cherryPick.ts`, `reset.ts`, `stash.ts`, `bisect.ts`, `inspect.ts`, `remote.ts`, `tag.ts`, `reflog.ts`, `workingTree.ts`).
- `src/data/levels/` — Guided challenge definitions and Visual Learner step sequences.
- `src/composables/` — Vue 3 Composition API bridges (`useGitPlayground.ts`, `useGraphLayout.ts`, `useTheme.ts`).
- `src/components/` — Vue UI components (`GraphCanvas.vue`, `TerminalPanel.vue`, `WorkingTreePanel.vue`, `CheatsheetModal.vue`, `ConflictModal.vue`, `InteractiveRebaseModal.vue`, `VisualLearnerBar.vue`, `ExplanationBar.vue`).

## Adding a New Git Command

1. Add a handler in `src/engine/commands/<your-command>.ts` that returns a `CommandResult` with a new immutable `RepoState` and a plain-English `explanation`.
2. Register the command in `src/engine/commands/index.ts`, and (if helpful) add it to `GIT_SUBCOMMANDS` in `src/components/TerminalPanel.vue` and `CheatsheetModal.vue`.
3. Write unit tests in `src/engine/__tests__/` (and E2E tests in `e2e/` for UI-facing flows).
4. Run `npm test`, `npm run typecheck`, `npm run build`, and `npm run test:e2e` to verify everything passes.
