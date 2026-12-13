// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import VisualLearnerBar from '../VisualLearnerBar.vue'

describe('VisualLearnerBar', () => {
  const steps = [
    { label: '1. Start tracking this folder', why: 'Turns this folder into a trackable project.', command: 'git init' },
    { label: '2. Create your first file', why: 'Adds a file to your desk.', command: 'touch README.md' },
  ]

  it('renders the 3-zone pipeline and current action-first step with muted command preview', async () => {
    const wrapper = mount(VisualLearnerBar, {
      props: {
        steps,
        initialized: false,
        hasDirtyFiles: false,
        hasStagedFiles: false,
        hasCommits: false,
        goalReached: false,
      },
    })

    expect(wrapper.text()).toContain('Your Desk')
    expect(wrapper.text()).toContain('Save Box')
    expect(wrapper.text()).toContain('Saved Checkpoints')
    expect(wrapper.text()).toContain('1. Start tracking this folder')
    expect(wrapper.text()).toContain('Runs: git init')

    const actionBtn = wrapper.find('button[data-visual-action="next-step"]')
    expect(actionBtn.exists()).toBe(true)
    await actionBtn.trigger('click')
    expect(wrapper.emitted('run')).toEqual([['git init']])
  })

  it('emits plain-English visual quick actions without requiring CLI typing', async () => {
    const wrapper = mount(VisualLearnerBar, {
      props: {
        steps,
        initialized: true,
        hasDirtyFiles: true,
        hasStagedFiles: false,
        hasCommits: true,
        goalReached: false,
      },
    })

    const newFileBtn = wrapper.findAll('button').find((b) => b.text().includes('New File'))!
    const packBtn = wrapper.findAll('button').find((b) => b.text().includes('Pack Changes'))!
    const expBtn = wrapper.findAll('button').find((b) => b.text().includes('New Experiment'))!

    await newFileBtn.trigger('click')
    await packBtn.trigger('click')
    await expBtn.trigger('click')

    expect(wrapper.emitted('run')).toEqual([
      ['touch note.md'],
      ['git add .'],
      ['git switch -c feat'],
    ])
  })
})
