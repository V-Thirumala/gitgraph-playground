// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import WorkingTreePanel from '../WorkingTreePanel.vue'

describe('WorkingTreePanel', () => {
  it('shows tracked (clean) files in Working Directory alongside Clean status', () => {
    const wrapper = mount(WorkingTreePanel, {
      props: {
        workingTree: { 'README.md': 'clean' },
        stagingArea: {},
      },
    })

    expect(wrapper.text()).toContain('Clean')
    expect(wrapper.text()).toContain('README.md')
    expect(wrapper.text()).toContain('tracked')
  })

  it('emits edit command when clicking a tracked (clean) file in Working Directory', async () => {
    const wrapper = mount(WorkingTreePanel, {
      props: {
        workingTree: { 'README.md': 'clean' },
        stagingArea: {},
      },
    })

    const fileBtn = wrapper.findAll('button').find((b) => b.text().includes('README.md'))
    expect(fileBtn).toBeDefined()
    await fileBtn!.trigger('click')
    expect(wrapper.emitted('run')).toEqual([['edit README.md']])
  })

  it('shows dirty files and Stage All button when untracked or modified files exist', async () => {
    const wrapper = mount(WorkingTreePanel, {
      props: {
        workingTree: { 'README.md': 'clean', 'app.ts': 'untracked' },
        stagingArea: {},
      },
    })

    expect(wrapper.text()).toContain('app.ts (untracked)')
    const stageBtn = wrapper.findAll('button').find((b) => b.text().includes('Stage All'))
    expect(stageBtn).toBeDefined()
    await stageBtn!.trigger('click')
    expect(wrapper.emitted('run')).toEqual([['git add .']])
  })

  it('emits rm command when clicking delete button on untracked or tracked file', async () => {
    const wrapper = mount(WorkingTreePanel, {
      props: {
        workingTree: { 'README.md': 'clean', 'app.ts': 'untracked' },
        stagingArea: {},
      },
    })

    await wrapper.find('button[aria-label="Remove app.ts"]').trigger('click')
    await wrapper.find('button[aria-label="Remove README.md"]').trigger('click')

    expect(wrapper.emitted('run')).toEqual([['rm app.ts'], ['rm README.md']])
  })

  it('chooses a non-colliding filename when clicking + File', async () => {
    const wrapper = mount(WorkingTreePanel, {
      props: {
        workingTree: { 'file2.ts': 'untracked' },
        stagingArea: {},
      },
    })

    const addFileBtn = wrapper.findAll('button').find((b) => b.text().includes('+ File'))
    await addFileBtn!.trigger('click')
    expect(wrapper.emitted('run')).toEqual([['touch file1.ts']])
  })
})
