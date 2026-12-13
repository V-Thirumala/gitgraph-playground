# GitGraph Playground

An open-source, 100% browser-based interactive Git & Branching Playground built to help developers—from beginners to advanced—visually understand how Git works.

**Live Demo:** https://v-thirumala.github.io/gitgraph-playground/

![GitGraph Playground](public/screenshot.png)

## Features

- **Start from Scratch:** Begins with an empty canvas (`git init`) so you watch `HEAD`, `main`, and `c1` come to life.
- **Live SVG Commit Graph:** Pan/zoom DAG with branch pills, `HEAD` indicator, dimmed unreachable commits (`reflog`), and dashed copy links (`rebase` / `cherry-pick`).
- **Working Tree & Staging Area:** Visualize `touch`, `edit`, `git add`, and `git reset --soft / --mixed / --hard`.
- **Plain-English Explanations:** Every command shows a 1-sentence breakdown of what just happened.
- **Interactive Cheatsheet & Graph Legend:** Built-in reference with 1-click **Run** buttons.
- **Dark & Light Mode:** Toggleable theme with `localStorage` persistence.

## Tech Stack

- **Vue 3** (Composition API, `<script setup lang="ts">`)
- **Vite** + **TypeScript**
- **Tailwind CSS**
- **Vitest** (unit tests for the pure-TS Git engine)
- **Lucide Icons** (`lucide-vue-next`)

## Local Setup

```bash
npm install
npm run dev
```

### Run Tests & Build

```bash
npx vitest run
npm run build
```

## License

[MIT](LICENSE)
