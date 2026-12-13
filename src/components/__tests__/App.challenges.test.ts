// @vitest-environment happy-dom
import { describe, it, expect, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import App from '../../App.vue'

describe('App Guided Challenges & Rebase Conflict UI', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('gitgraph-tour-seen', '1')
  })

  it('switches to a guided challenge via LevelSelector, shows hints, completes goal, and advances to next challenge', async () => {
    const wrapper = mount(App, {
      global: { stubs: { Teleport: true } },
    })

    const select = wrapper.find('select#level-select')
    expect(select.exists()).toBe(true)

    await select.setValue('rescue-reflog')
    expect(wrapper.text()).toContain('Restore "main" back to commit c2.')
    expect(wrapper.text()).toContain('In Progress')

    // Toggle hints
    const hintsBtn = wrapper.findAll('button').find((b) => b.text().includes('Hints'))
    expect(hintsBtn).toBeDefined()
    await hintsBtn!.trigger('click')
    expect(wrapper.text()).toContain('git reset --hard c2')

    // Complete the challenge via Terminal
    const input = wrapper.find('input[aria-label="Git command input"]')
    await input.setValue('git reset --hard c2')
    await input.trigger('submit')

    expect(wrapper.text()).toContain('Level Complete!')
    const nextBtn = wrapper.findAll('button').find((b) => b.text().includes('Next Challenge'))
    expect(nextBtn).toBeDefined()
    await nextBtn!.trigger('click')
    expect((select.element as HTMLSelectElement).value).toBe('cherry-pick-fix')
  })

  it('opens ConflictModal in rebase mode with Abort Rebase when git rebase hits a conflict', async () => {
    const wrapper = mount(App, {
      global: { stubs: { Teleport: true } },
    })

    const runCmd = async (cmd: string) => {
      const input = wrapper.find('input[aria-label="Git command input"]')
      await input.setValue(cmd)
      await input.trigger('submit')
    }

    await runCmd('git init')
    await runCmd('touch app.ts "base"')
    await runCmd('git add .')
    await runCmd('git commit -m "base"')
    await runCmd('git switch -c feat')
    await runCmd('edit app.ts "feat-change"')
    await runCmd('git add .')
    await runCmd('git commit -m "feat change"')
    await runCmd('git switch main')
    await runCmd('edit app.ts "main-change"')
    await runCmd('git add .')
    await runCmd('git commit -m "main change"')
    await runCmd('git switch feat')
    await runCmd('git rebase main')

    expect(wrapper.text()).toContain('Rebase Conflict Detected')
    expect(wrapper.text()).toContain('<<<<<<< HEAD')

    const acceptIncoming = wrapper.findAll('button').find((b) => b.text() === 'Accept Incoming')
    await acceptIncoming!.trigger('click')
    expect(wrapper.text()).not.toContain('Rebase Conflict Detected')
  })

  it('aborts rebase via ConflictModal Abort Rebase button and edits file inline for line-level git diff', async () => {
    const wrapper = mount(App, {
      global: { stubs: { Teleport: true } },
    })

    const runCmd = async (cmd: string) => {
      const input = wrapper.find('input[aria-label="Git command input"]')
      await input.setValue(cmd)
      await input.trigger('submit')
    }

    await runCmd('git init')
    await runCmd('touch code.ts "v1"')
    await runCmd('git add .')
    await runCmd('git commit -m "v1"')

    // Edit code.ts via WorkingTreePanel inline editor
    await wrapper.find('button[aria-label="Edit code.ts content"]').trigger('click')
    const editor = wrapper.find('textarea[aria-label="File content editor"]')
    await editor.setValue('v2')
    await wrapper.find('form[aria-label="Inline file editor"]').trigger('submit')

    await runCmd('git diff')
    expect(wrapper.text()).toContain('- v1')
    expect(wrapper.text()).toContain('+ v2')

    // Setup rebase conflict and click Abort Rebase
    await runCmd('git add .')
    await runCmd('git commit -m "main v2"')
    await runCmd('git switch -c topic c1')
    await runCmd('edit code.ts "topic v2"')
    await runCmd('git add .')
    await runCmd('git commit -m "topic v2"')
    await runCmd('git rebase main')

    expect(wrapper.text()).toContain('Rebase Conflict Detected')
    const abortBtn = wrapper.findAll('button').find((b) => b.text() === 'Abort Rebase')
    await abortBtn!.trigger('click')
    expect(wrapper.text()).not.toContain('Rebase Conflict Detected')
    expect(wrapper.text()).toContain('Aborted rebase')
  })

  it('starts Guided Basics from empty state and lets beginners run command hints in 1 click', async () => {
    const wrapper = mount(App, {
      global: { stubs: { Teleport: true } },
    })

    const basicsBtn = wrapper.findAll('button').find((b) => b.text().includes('Start Guided Basics'))!
    await basicsBtn.trigger('click')

    expect((wrapper.find('select#level-select').element as HTMLSelectElement).value).toBe('init-first-commit')
    await wrapper.findAll('button').find((b) => b.text().includes('Hints'))!.trigger('click')

    for (const cmd of ['git init', 'touch README.md', 'git add .', 'git commit -m "initial commit"']) {
      const hintBtn = wrapper.findAll('button').find((b) => b.text().trim() === cmd)!
      expect(hintBtn).toBeDefined()
      await hintBtn.trigger('click')
    }

    expect(wrapper.text()).toContain('Level Complete!')
  })
})
