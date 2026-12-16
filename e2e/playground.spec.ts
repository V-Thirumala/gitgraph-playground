import { test, expect, type Page } from '@playwright/test'

async function runTerminal(page: Page, command: string) {
  const input = page.getByLabel('Git command input')
  await input.fill(command)
  await input.press('Enter')
}

test.describe('GitGraph Playground Real-Browser E2E', () => {
  test('first-visit tour, init -> commit flow, and localStorage persistence across reload', async ({ page }) => {
    await page.goto('')

    // SpotlightTour opens on first visit
    await expect(page.getByText('Live Commit Graph')).toBeVisible()
    await page.getByRole('button', { name: 'Skip tour' }).click()
    await expect(page.getByText('Start From Scratch')).toBeVisible()

    // Guided empty-state flow
    await page.getByRole('button', { name: /Initialize Repository/i }).click()
    await expect(page.getByText('Repository Initialized (main)')).toBeVisible()

    await runTerminal(page, 'touch app.ts "const x = 1"')
    await runTerminal(page, 'git add .')
    await runTerminal(page, 'git commit -m "initial app"')
    await expect(page.locator('svg.w-full')).toContainText('c1')

    // Reload browser and confirm state & tour-seen survive
    await page.reload()
    await expect(page.getByText('Live Commit Graph')).not.toBeVisible()
    await expect(page.locator('svg.w-full')).toContainText('c1')
    await expect(page.getByText('app.ts (tracked)')).toBeVisible()
  })

  test('inline file editor -> line-level git diff -> guided challenge completion', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('gitgraph-tour-seen', '1')
    })
    await page.goto('')

    await runTerminal(page, 'git init')
    await runTerminal(page, 'touch code.ts "v1"')
    await runTerminal(page, 'git add .')
    await runTerminal(page, 'git commit -m "v1"')

    // Edit via inline file editor in WorkingTreePanel
    await page.getByRole('button', { name: 'Edit code.ts content' }).click()
    const editor = page.getByLabel('File content editor')
    await expect(editor).toHaveValue('v1')
    await editor.fill('v2')
    await page.getByRole('button', { name: 'Save' }).click()

    await runTerminal(page, 'git diff')
    await expect(page.getByText('- v1')).toBeVisible()
    await expect(page.getByText('+ v2')).toBeVisible()

    // Switch to a guided challenge, verify Hints & Level Complete
    await page.locator('#level-select').selectOption('rescue-reflog')
    await expect(page.getByText('Restore "main" back to commit c2.')).toBeVisible()
    await page.getByRole('button', { name: 'Hints' }).click()
    await expect(page.getByRole('button', { name: 'git reset --hard c2' })).toBeVisible()

    await runTerminal(page, 'git reset --hard c2')
    await expect(page.getByText('Level Complete!')).toBeVisible()
  })

  test('multi-user Alice & Bob collaboration and ConflictModal resolution', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('gitgraph-tour-seen', '1')
    })
    await page.goto('')

    await runTerminal(page, 'git init')
    await runTerminal(page, 'touch shared.ts "base"')
    await runTerminal(page, 'git add .')
    await runTerminal(page, 'git commit -m "base"')
    await runTerminal(page, 'git push')

    // Add Bob and clone Alice
    await page.getByRole('button', { name: 'Add User' }).click()
    await page.getByRole('button', { name: "Clone Alice's Repo" }).click()
    await runTerminal(page, 'edit shared.ts "bob edit"')
    await runTerminal(page, 'git add .')
    await runTerminal(page, 'git commit -m "bob edit"')
    await runTerminal(page, 'git push')

    // Switch back to Alice, create conflicting edit, pull, and resolve in modal
    await page.getByRole('button', { name: 'Alice', exact: true }).click()
    await runTerminal(page, 'edit shared.ts "alice edit"')
    await runTerminal(page, 'git add .')
    await runTerminal(page, 'git commit -m "alice edit"')
    await runTerminal(page, 'git pull')

    await expect(page.getByText('Merge Conflict Detected')).toBeVisible()
    await expect(page.getByText('<<<<<<< HEAD')).toBeVisible()
    await page.getByRole('button', { name: 'Accept Both' }).click()
    await expect(page.getByText('Merge Conflict Detected')).not.toBeVisible()
    await expect(page.locator('svg.w-full')).toContainText('c4')
  })

  test('responsive layout has no horizontal overflow on desktop and mobile viewports', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('gitgraph-tour-seen', '1')
    })

    for (const vp of [
      { width: 1280, height: 800 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(vp)
      await page.goto('')
      await expect(page.getByLabel('Git command input')).toBeVisible()
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      )
      expect(overflow).toBe(false)
    }
  })

  test('local git merge conflict + Cheatsheet Run + multi-user git clone & git fetch + git merge origin/main', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('gitgraph-tour-seen', '1')
    })
    await page.goto('')

    // Use Cheatsheet Run button for git init
    await page.getByRole('button', { name: 'Cheatsheet' }).click()
    await page.getByRole('button', { name: 'Run', exact: true }).first().click()
    await expect(page.getByText('Repository Initialized (main)')).toBeVisible()

    // Local git merge conflict between feat and main
    await runTerminal(page, 'touch app.ts "base"')
    await runTerminal(page, 'git add .')
    await runTerminal(page, 'git commit -m "base"')
    await runTerminal(page, 'git switch -c feat')
    await runTerminal(page, 'edit app.ts "feat-v1"')
    await runTerminal(page, 'git add .')
    await runTerminal(page, 'git commit -m "feat"')
    await runTerminal(page, 'git switch main')
    await runTerminal(page, 'edit app.ts "main-v1"')
    await runTerminal(page, 'git add .')
    await runTerminal(page, 'git commit -m "main"')
    await runTerminal(page, 'git merge feat')

    await expect(page.getByText('Merge Conflict Detected')).toBeVisible()
    await page.getByRole('button', { name: 'Accept Current' }).click()
    await expect(page.getByText('Merge Conflict Detected')).not.toBeVisible()
    await runTerminal(page, 'git push')

    // Bob clones via terminal command, pushes new commit, Alice runs git fetch + git merge origin/main
    await page.getByRole('button', { name: 'Add User' }).click()
    await runTerminal(page, 'git clone https://github.com/alice/playground.git')
    await runTerminal(page, 'touch bob-feature.ts "bob"')
    await runTerminal(page, 'git add .')
    await runTerminal(page, 'git commit -m "bob commit"')
    await runTerminal(page, 'git push')

    await page.getByRole('button', { name: 'Alice', exact: true }).click()
    await runTerminal(page, 'git fetch')
    await expect(page.locator('svg.w-full')).toContainText('origin/main')
    await runTerminal(page, 'git merge origin/main')
    await expect(page.getByText('bob-feature.ts (tracked)')).toBeVisible()
  })

  test('interactive rebase modal reorders commits via drag-and-drop / up-down and replays in new order', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('gitgraph-tour-seen', '1')
    })
    await page.goto('')

    await runTerminal(page, 'git init')
    await runTerminal(page, 'touch base.ts "base"')
    await runTerminal(page, 'git add .')
    await runTerminal(page, 'git commit -m "base"')

    await runTerminal(page, 'git switch -c feat')
    await runTerminal(page, 'touch f1.ts "1"')
    await runTerminal(page, 'git add .')
    await runTerminal(page, 'git commit -m "first feat"')
    await runTerminal(page, 'touch f2.ts "2"')
    await runTerminal(page, 'git add .')
    await runTerminal(page, 'git commit -m "second feat"')

    await runTerminal(page, 'git rebase -i main')
    await expect(page.getByText('Interactive Rebase onto')).toBeVisible()

    // Drag second row (c3) onto first row (c2)
    const rows = page.locator('[data-rebase-row]')
    await rows.nth(1).dragTo(rows.nth(0))
    await page.getByRole('button', { name: 'Apply Rebase' }).click()

    await expect(page.getByRole('button', { name: 'Apply Rebase' })).not.toBeVisible()
    // Replayed tip c5 should be "first feat" (since c3 was replayed before c2)
    await expect(page.locator('svg.w-full')).toContainText('c5')
    await runTerminal(page, 'git log --oneline -n 2')
    await expect(page.getByText('c5 (HEAD -> feat) first feat')).toBeVisible()
  })

  test('zero-knowledge beginner can start Guided Basics and complete it in 1-click steps', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('gitgraph-tour-seen', '1')
    })
    await page.goto('')

    await page.getByRole('button', { name: /Start Guided Basics/i }).click()
    await expect(page.locator('#level-select')).toHaveValue('init-first-commit')

    await page.getByRole('button', { name: 'Hints' }).click()
    for (const cmd of ['git init', 'touch README.md', 'git add .', 'git commit -m "initial commit"']) {
      await page.locator('section').getByRole('button', { name: cmd, exact: true }).click()
    }

    await expect(page.getByText('Level Complete!')).toBeVisible()
    await expect(page.locator('svg.w-full')).toContainText('c1')
  })

  test('pure beginner completes Level 0 via VisualLearnerBar Do This Step without Hints or CLI', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('gitgraph-tour-seen', '1')
    })
    await page.goto('')

    await page.getByRole('button', { name: /Start Guided Basics/i }).click()
    await expect(page.getByText('1. Start tracking this folder')).toBeVisible()
    await expect(page.getByText('Runs: git init')).toBeVisible()

    for (let i = 0; i < 4; i++) {
      await page.getByRole('button', { name: 'Do This Step' }).click()
    }

    await expect(page.getByText('Level Complete!')).toBeVisible()
    await expect(page.locator('svg.w-full')).toContainText('c1')
  })

  test('regression: git rebase -i before init errors, git stash pop restores staged file to working tree, and tags resolve', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('gitgraph-tour-seen', '1')
    })
    await page.goto('')

    // git rebase -i before git init should log an error
    await runTerminal(page, 'git rebase -i main')
    await expect(page.getByText('fatal: not a git repository')).toBeVisible()

    // Initialize, create & stage a file, stash, then pop -> file must appear in Working Directory & Staging Area
    await runTerminal(page, 'git init')
    await runTerminal(page, 'touch app.ts "v1"')
    await runTerminal(page, 'git add app.ts')
    await runTerminal(page, 'git stash')
    await runTerminal(page, 'git stash pop')
    await expect(page.getByText('app.ts (tracked)')).toBeVisible()
    await expect(page.getByText('app.ts (added)')).toBeVisible()

    // Commit, tag, advance, then checkout tag
    await runTerminal(page, 'git commit -m "c1"')
    await runTerminal(page, 'git tag v1.0')
    await runTerminal(page, 'edit app.ts "v2"')
    await runTerminal(page, 'git add app.ts')
    await runTerminal(page, 'git commit -m "c2"')
    await runTerminal(page, 'git checkout v1.0')
    await expect(page.getByText('DETACHED HEAD')).toBeVisible()
    await runTerminal(page, 'git log --oneline')
    await expect(page.getByText('tag: v1.0')).toBeVisible()

    // Switch back to main, create untracked file, hard reset to HEAD~1 (keeps untracked), then rescue via HEAD@{1}
    await runTerminal(page, 'git switch main')
    await runTerminal(page, 'touch keep.ts "untracked"')
    await runTerminal(page, 'git reset --hard HEAD~1')
    await expect(page.getByText('keep.ts (untracked)')).toBeVisible()
    await runTerminal(page, 'git reset --hard HEAD@{1}')
    await expect(page.getByText('Reset (hard) HEAD from c1 to c2.')).toBeVisible()
  })
})
