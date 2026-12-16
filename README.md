# GitGraph Playground

An open-source, 100% browser-based interactive Git & Branching Playground built to help developers—from beginners to advanced—visually understand how Git works.

**Live Demo:** https://v-thirumala.github.io/gitgraph-playground/

![GitGraph Playground](public/screenshot.png)

### Branching & Merge Conflict Resolution

![Branching & Merge Conflict Resolution](public/demo.gif)

### Multi-User Collaboration

![Multi-User Collaboration](public/multi-user.gif)

## Features

- **Start from Scratch:** Begins with an empty canvas (`git init`) so you watch `HEAD`, `main`, and `c1` come to life.
- **Live SVG Commit Graph:** Pan/zoom DAG with branch pills, tags, `HEAD` indicator, dimmed unreachable commits (`reflog`), and dashed copy links (`rebase` / `cherry-pick`).
- **Working Tree & Staging Area:** Visualize `touch`, `edit` (including inline file content editing), `rm`, `mv`, `.gitignore` (`ignore`/`unignore`), `git add`, `git diff` / `git diff --staged`, and `git reset --soft / --mixed / --hard`.
- **Advanced Git Workflows:** Supports `merge` (3-way, `--no-ff`, `--squash`, and conflict resolution), `rebase` (including interactive `rebase -i` & conflict abort/resolve), `cherry-pick`, `revert`, `tag`, `stash` (`list`/`apply`/`pop`/`drop` with `stash@{n}`), `bisect`, `blame`, `show`, `log`, and `reflog` (`HEAD@{n}`).
- **Multi-User Collaboration:** Simulate teammates (e.g., Alice & Bob) with `git clone`, `fetch`, `pull` (`--rebase`), and `push` (`-f`) against a shared `origin`.
- **Guided Challenges & Visual Learner Mode:** Step-by-step levels with hints, goal detection, and action-first buttons alongside the full CLI terminal (`undo`, `redo`, `clear`, `reset-playground`).
- **Plain-English Explanations & Cheatsheet:** Every command shows a 1-sentence breakdown, plus a built-in cheatsheet with 1-click **Run** buttons and a spotlight tour.
- **Dark & Light Mode:** Toggleable theme with `localStorage` persistence.

## Tech Stack

- **Vue 3** (Composition API, `<script setup lang="ts">`)
- **Vite** + **TypeScript**
- **Tailwind CSS**
- **Vitest** (unit & component tests) + **Playwright** (E2E tests)
- **Lucide Icons** (`lucide-vue-next`)

## Local Setup

```bash
npm install
npm run dev
```

### Run Tests, Typecheck & Build

```bash
npm test
npm run test:e2e
npm run typecheck
npm run build
```

## License

[MIT](LICENSE)
