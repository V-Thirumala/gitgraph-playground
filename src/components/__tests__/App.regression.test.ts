// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import App from '../../App.vue'

describe('App Deployed Regression & User-Experience Tests', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('recovers gracefully from corrupted or invalid localStorage playground state', () => {
    localStorage.setItem('gitgraph-tour-seen', '1')
    localStorage.setItem('gitgraph-playground-state', '{not-valid-json')
    const w1 = mount(App, { global: { stubs: { Teleport: true } } })
    expect(w1.text()).toContain('Start From Scratch')

    localStorage.setItem(
      'gitgraph-playground-state',
      JSON.stringify({ users: [], activeUserId: 'nope', currentLevelId: 'missing-lvl' }),
    )
    const w2 = mount(App, { global: { stubs: { Teleport: true } } })
    expect(w2.text()).toContain('Alice')
    expect(w2.text()).toContain('Start From Scratch')
  })

  it('shows SpotlightTour on first visit and closes cleanly, saving tour-seen flag', async () => {
    const wrapper = mount(App, { global: { stubs: { Teleport: true } } })
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).toContain('Live Commit Graph')

    const skipOrClose = wrapper
      .findAll('button')
      .find((b) => b.text().includes('Skip tour') || b.attributes('aria-label') === 'Close tour')
    expect(skipOrClose).toBeDefined()
    await skipOrClose!.trigger('click')
    expect(localStorage.getItem('gitgraph-tour-seen')).toBe('1')
  })

  it('opens CheatsheetModal, runs git init from it, and updates Canvas state', async () => {
    localStorage.setItem('gitgraph-tour-seen', '1')
    const wrapper = mount(App, { global: { stubs: { Teleport: true } } })

    const cheatsheetBtn = wrapper.findAll('button').find((b) => b.text().includes('Cheatsheet'))!
    await cheatsheetBtn.trigger('click')
    expect(wrapper.text()).toContain('Git Cheatsheet')

    const firstRunBtn = wrapper.findAll('button').find((b) => b.text().trim() === 'Run')!
    await firstRunBtn.trigger('click')
    expect(wrapper.text()).toContain('Repository Initialized (main)')
  })

  it('runs git bisect in full App UI showing DETACHED HEAD, tag pills, and error auto-dismiss', async () => {
    vi.useFakeTimers()
    localStorage.setItem('gitgraph-tour-seen', '1')
    const wrapper = mount(App, { global: { stubs: { Teleport: true } } })

    const runCmd = async (cmd: string) => {
      const input = wrapper.find('input[aria-label="Git command input"]')
      await input.setValue(cmd)
      await input.trigger('submit')
    }

    await runCmd('git init')
    for (let i = 1; i <= 3; i++) {
      await runCmd(`touch f${i}.ts "v${i}"`)
      await runCmd('git add .')
      await runCmd(`git commit -m "c${i}"`)
    }

    await runCmd('git tag v1.0')
    expect(wrapper.text()).toContain('v1.0')

    await runCmd('git bisect start c3 c1')
    expect(wrapper.text()).toContain('DETACHED HEAD')

    await runCmd('git bisect reset')
    expect(wrapper.text()).not.toContain('DETACHED HEAD')

    // Error auto-dismisses after 5 seconds
    await runCmd('unknown-cmd')
    expect(wrapper.find('button[aria-label="Dismiss error"]').exists()).toBe(true)
    vi.advanceTimersByTime(5100)
    await wrapper.vm.$nextTick()
    expect(wrapper.find('button[aria-label="Dismiss error"]').exists()).toBe(false)
    vi.useRealTimers()
  })

  it('autocompletes git bisect on Tab in TerminalPanel', async () => {
    localStorage.setItem('gitgraph-tour-seen', '1')
    const wrapper = mount(App, { global: { stubs: { Teleport: true } } })

    const input = wrapper.find('input[aria-label="Git command input"]')
    await input.setValue('git bi')
    await input.trigger('keydown', { key: 'Tab' })
    expect((input.element as HTMLInputElement).value).toBe('git bisect ')
  })
})
