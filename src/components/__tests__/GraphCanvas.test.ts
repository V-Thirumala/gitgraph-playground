// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import GraphCanvas from '../GraphCanvas.vue'
import type { GraphLayout } from '../../composables/useGraphLayout'
import type { CommitNode } from '../../engine/types'

function makeLayout(nodes: GraphLayout['nodes'] = []): GraphLayout {
  return {
    nodes,
    edges: [],
    width: 600,
    height: 400,
  }
}

function makeCommit(id: string, message = 'init'): CommitNode {
  return {
    id,
    message,
    parentIds: [],
    tree: { 'README.md': 'hello' },
    timestamp: 1000,
  }
}

describe('GraphCanvas', () => {
  it('clears selectedCommitId when the selected commit is removed from commits', async () => {
    const c1 = makeCommit('c1', 'first')
    const layout = makeLayout([
      {
        id: 'c1',
        message: 'first',
        x: 100,
        y: 100,
        lane: 0,
        branches: ['main'],
        isHead: true,
        isReachable: true,
      },
    ])

    const wrapper = mount(GraphCanvas, {
      props: {
        layout,
        initialized: true,
        commits: { c1 },
      },
    })

    // Click commit node c1 to open inspector
    await wrapper.find('g.cursor-pointer').trigger('click')
    expect(wrapper.find('[aria-label="Close commit inspector"]').exists()).toBe(true)

    // Simulate repo reset / re-init where c1 is removed
    await wrapper.setProps({
      layout: makeLayout([]),
      commits: {},
    })
    expect(wrapper.find('[aria-label="Close commit inspector"]').exists()).toBe(false)

    // Later a new c1 is created; inspector should stay closed
    const newC1 = makeCommit('c1', 'new first')
    await wrapper.setProps({
      layout,
      commits: { c1: newC1 },
    })
    expect(wrapper.find('[aria-label="Close commit inspector"]').exists()).toBe(false)
  })

  it('renders uninitialized empty state and emits git init on click', async () => {
    const wrapper = mount(GraphCanvas, {
      props: {
        layout: makeLayout([]),
        initialized: false,
      },
    })

    expect(wrapper.text()).toContain('Start From Scratch')
    const initBtn = wrapper.findAll('button').find((b) => b.text().includes('Initialize Repository'))
    expect(initBtn).toBeDefined()
    await initBtn!.trigger('click')
    expect(wrapper.emitted('run')).toEqual([['git init']])
  })

  it('renders initialized empty state with 3-step guided flow (touch -> add -> commit)', async () => {
    const wrapper = mount(GraphCanvas, {
      props: {
        layout: makeLayout([]),
        initialized: true,
        hasWorkingFiles: false,
        hasStagedFiles: false,
      },
    })

    expect(wrapper.text()).toContain('Repository Initialized (main)')
    const touchBtn = wrapper.findAll('button').find((b) => b.text().includes('touch README.md'))
    expect(touchBtn).toBeDefined()
    await touchBtn!.trigger('click')
    expect(wrapper.emitted('run')?.[0]).toEqual(['touch README.md'])

    await wrapper.setProps({ hasWorkingFiles: true, hasStagedFiles: false })
    const addBtn = wrapper.findAll('button').find((b) => b.text().includes('git add .'))
    expect(addBtn).toBeDefined()
    await addBtn!.trigger('click')
    expect(wrapper.emitted('run')?.[1]).toEqual(['git add .'])

    await wrapper.setProps({ hasWorkingFiles: true, hasStagedFiles: true })
    const commitBtn = wrapper.findAll('button').find((b) => b.text().includes('Make First Commit'))
    expect(commitBtn).toBeDefined()
    await commitBtn!.trigger('click')
    expect(wrapper.emitted('run')?.[2]).toEqual(['git commit -m "Initial commit"'])
  })

  it('updates zoom percentage with zoom in, zoom out, and reset buttons', async () => {
    const wrapper = mount(GraphCanvas, {
      props: {
        layout: makeLayout([]),
        initialized: true,
      },
    })

    expect(wrapper.text()).toContain('100%')
    await wrapper.find('button[aria-label="Zoom in"]').trigger('click')
    expect(wrapper.text()).toContain('110%')
    await wrapper.find('button[aria-label="Zoom out"]').trigger('click')
    expect(wrapper.text()).toContain('100%')
    await wrapper.find('button[aria-label="Zoom out"]').trigger('click')
    expect(wrapper.text()).toContain('90%')
    await wrapper.find('button[aria-label="Reset zoom"]').trigger('click')
    expect(wrapper.text()).toContain('100%')
  })

  it('emits checkout and cherry-pick commands from commit inspector', async () => {
    const c1 = makeCommit('c1', 'first')
    const layout = makeLayout([
      {
        id: 'c1',
        message: 'first',
        x: 100,
        y: 100,
        lane: 0,
        branches: ['main'],
        isHead: true,
        isReachable: true,
      },
    ])

    const wrapper = mount(GraphCanvas, {
      props: {
        layout,
        initialized: true,
        commits: { c1 },
      },
    })

    await wrapper.find('g.cursor-pointer').trigger('click')
    const checkoutBtn = wrapper.findAll('button').find((b) => b.text() === 'Checkout')
    await checkoutBtn!.trigger('click')
    expect(wrapper.emitted('run')?.[0]).toEqual(['git checkout c1'])

    await wrapper.find('g.cursor-pointer').trigger('click')
    const cherryPickBtn = wrapper.findAll('button').find((b) => b.text() === 'Cherry-Pick')
    await cherryPickBtn!.trigger('click')
    expect(wrapper.emitted('run')?.[1]).toEqual(['git cherry-pick c1'])
  })
})
