import { test, expect, type Page } from '@playwright/test'

async function runTerminal(page: Page, command: string) {
  const input = page.getByLabel('Git command input')
  await input.fill(command)
  await input.press('Enter')
}

test.describe('GraphCanvas Real-Browser E2E', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('gitgraph-tour-seen', '1')
    })
    await page.goto('')
  })

  test('zoom controls update percentage and SVG transform scale', async ({ page }) => {
    const svg = page.locator('svg.w-full')
    await expect(page.getByText('100%')).toBeVisible()

    await page.getByRole('button', { name: 'Zoom in' }).click()
    await expect(page.getByText('110%')).toBeVisible()
    await expect(svg).toHaveCSS('transform', /matrix\(1\.1/)

    await page.getByRole('button', { name: 'Zoom out' }).click()
    await page.getByRole('button', { name: 'Zoom out' }).click()
    await expect(page.getByText('90%')).toBeVisible()

    await page.getByRole('button', { name: 'Reset zoom' }).click()
    await expect(page.getByText('100%')).toBeVisible()
  })

  test('renders branch pills, tag pills, dimmed orphan commits, and dashed copy-link edges', async ({ page }) => {
    await runTerminal(page, 'git init')
    await runTerminal(page, 'touch a.ts "v1"')
    await runTerminal(page, 'git add .')
    await runTerminal(page, 'git commit -m "first"')
    await runTerminal(page, 'git tag v1.0')

    await runTerminal(page, 'git switch -c feat')
    await runTerminal(page, 'touch b.ts "feat"')
    await runTerminal(page, 'git add .')
    await runTerminal(page, 'git commit -m "feat commit"')

    // Reset feat back to c1 so c2 becomes an orphaned (dimmed) commit
    await runTerminal(page, 'git reset --hard c1')
    const svg = page.locator('svg.w-full')
    await expect(svg).toContainText('v1.0')
    await expect(svg).toContainText('feat')
    await expect(svg).toContainText('main')

    const c2Node = svg.locator('g.cursor-pointer', { hasText: 'c2' })
    await expect(c2Node).toHaveAttribute('opacity', '0.35')

    // Cherry-pick orphaned c2 onto feat -> creates c3 with dashed amber copy-link path
    await runTerminal(page, 'git cherry-pick c2')
    const copyLink = svg.locator('path[stroke="#F59E0B"]')
    await expect(copyLink).toHaveCount(1)
  })

  test('commit inspector shows diffs, runs Checkout / Cherry-Pick, and closes on user switch', async ({ page }) => {
    await runTerminal(page, 'git init')
    await runTerminal(page, 'touch app.ts "const a = 1"')
    await runTerminal(page, 'git add .')
    await runTerminal(page, 'git commit -m "init app"')

    await runTerminal(page, 'touch extra.ts "const b = 2"')
    await runTerminal(page, 'git add .')
    await runTerminal(page, 'git commit -m "add extra"')

    const svg = page.locator('svg.w-full')
    // Click c1 node to open inspector and checkout c1 -> DETACHED HEAD
    await svg.locator('g.cursor-pointer text', { hasText: /^c1$/ }).click()
    await expect(page.getByRole('button', { name: 'Close commit inspector' })).toBeVisible()
    await expect(page.getByText('Parents:none (root)')).toBeVisible()

    await page.getByRole('button', { name: 'Checkout' }).click()
    await expect(page.getByText('DETACHED HEAD')).toBeVisible()

    // Click c2 node, verify +extra.ts diff, then switch user -> inspector closes
    await svg.locator('g.cursor-pointer text', { hasText: /^c2$/ }).click()
    await expect(page.getByText('+extra.ts')).toBeVisible()

    await page.getByRole('button', { name: 'Add User' }).click()
    await expect(page.getByRole('button', { name: 'Close commit inspector' })).not.toBeVisible()

    // Switch back to Alice, open c2, and click Cherry-Pick
    await page.getByRole('button', { name: 'Alice', exact: true }).click()
    await svg.locator('g.cursor-pointer text', { hasText: /^c2$/ }).click()
    await page.getByRole('button', { name: 'Cherry-Pick' }).click()
    await expect(svg).toContainText('c3')
  })
})
