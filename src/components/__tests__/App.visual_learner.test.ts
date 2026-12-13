// @vitest-environment happy-dom
import { describe, it, expect, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import App from '../../App.vue'

describe('App Visual Learner Workspace', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('gitgraph-tour-seen', '1')
  })

  it('completes Level 0 purely via action-first VisualLearnerBar buttons without opening Hints or typing CLI', async () => {
    const wrapper = mount(App, {
      global: { stubs: { Teleport: true } },
    })

    await wrapper.findAll('button').find((b) => b.text().includes('Start Guided Basics'))!.trigger('click')

    // Action-first step is immediately visible without clicking Hints
    expect(wrapper.text()).toContain('Start tracking this folder')
    expect(wrapper.text()).toContain('Runs: git init')

    for (let i = 0; i < 4; i++) {
      const btn = wrapper.find('button[data-visual-action="next-step"]')
      expect(btn.exists()).toBe(true)
      await btn.trigger('click')
    }

    expect(wrapper.text()).toContain('Level Complete!')
    expect(wrapper.text()).toContain('c1')
  })
})
