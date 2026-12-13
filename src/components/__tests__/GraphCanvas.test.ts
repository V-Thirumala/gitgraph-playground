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

  it('clamps zoom between 60% and 160%', async () => {
    const wrapper = mount(GraphCanvas, {
      props: {
        layout: makeLayout([]),
        initialized: true,
      },
    })

    const zoomOut = wrapper.find('button[aria-label="Zoom out"]')
    for (let i = 0; i < 8; i++) await zoomOut.trigger('click')
    expect(wrapper.text()).toContain('60%')

    const zoomIn = wrapper.find('button[aria-label="Zoom in"]')
    for (let i = 0; i < 15; i++) await zoomIn.trigger('click')
    expect(wrapper.text()).toContain('160%')
  })

  it('renders clone targets when uninitialized and emits git clone command', async () => {
    const wrapper = mount(GraphCanvas, {
      props: {
        layout: makeLayout([]),
        initialized: false,
        cloneTargets: [{ ownerName: 'Alice', url: 'https://github.com/alice/playground.git' }],
      },
    })

    expect(wrapper.text()).toContain('git clone https://github.com/alice/playground.git')
    const cloneBtn = wrapper.findAll('button').find((b) => b.text().includes("Clone Alice's Repo"))
    expect(cloneBtn).toBeDefined()
    await cloneBtn!.trigger('click')
    expect(wrapper.emitted('run')).toEqual([['git clone https://github.com/alice/playground.git']])
  })

  it('shows commit inspector details, file diffs, closes on X, and resets on repoUrl change', async () => {
    const c1: CommitNode = {
      id: 'c1',
      message: 'Initial commit',
      parentIds: [],
      tree: { 'README.md': 'c1' },
      timestamp: 1,
    }
    const c2: CommitNode = {
      id: 'c2',
      message: 'A very long commit message for truncation',
      parentIds: ['c1'],
      tree: { 'README.md': 'c2', 'app.ts': 'c2' },
      timestamp: 2,
    }
    const layout: GraphLayout = {
      nodes: [
        { id: 'c1', message: c1.message, x: 160, y: 90, lane: 0, branches: [], isHead: false, isReachable: false },
        { id: 'c2', message: c2.message, x: 160, y: 195, lane: 0, branches: ['main', 'origin/main'], isHead: true, isReachable: true },
      ],
      edges: [
        { id: 'c1->c2', fromId: 'c1', toId: 'c2', d: 'M 160 90 L 160 195', isReachable: true },
        { id: 'copy-c1->c2', fromId: 'c1', toId: 'c2', d: 'M 160 90 Q 160 60, 160 195', isReachable: true, isCopyLink: true },
      ],
      width: 600,
      height: 400,
    }

    const wrapper = mount(GraphCanvas, {
      props: {
        layout,
        initialized: true,
        commits: { c1, c2 },
        repoUrl: 'https://github.com/alice/playground.git',
      },
    })

    // Long message truncation & orphan opacity & copy link edge
    expect(wrapper.text()).toContain('A very long commit…')
    const nodeGroups = wrapper.findAll('g.cursor-pointer')
    expect(nodeGroups[0]!.attributes('opacity')).toBe('0.35')
    expect(nodeGroups[1]!.attributes('opacity')).toBe('1')
    const graphSvg = wrapper.find('svg.w-full')
    const paths = graphSvg.findAll('path')
    expect(paths[1]!.attributes('stroke')).toBe('#F59E0B')

    // Click c2 to inspect
    await nodeGroups[1]!.trigger('click')
    expect(wrapper.text()).toContain('Parents:c1')
    expect(wrapper.text()).toContain('+app.ts')
    expect(wrapper.text()).toContain('~README.md')

    // Close via X button
    await wrapper.find('button[aria-label="Close commit inspector"]').trigger('click')
    expect(wrapper.find('[aria-label="Close commit inspector"]').exists()).toBe(false)

    // Reopen and verify repoUrl change clears selection
    await nodeGroups[1]!.trigger('click')
    expect(wrapper.find('[aria-label="Close commit inspector"]').exists()).toBe(true)
    await wrapper.setProps({ repoUrl: 'https://github.com/bob/playground.git' })
    expect(wrapper.find('[aria-label="Close commit inspector"]').exists()).toBe(false)
  })

  it('renders tag pills cleanly and displays root commit and deleted file diffs in inspector', async () => {
    const c1: CommitNode = {
      id: 'c1',
      message: 'root',
      parentIds: [],
      tree: { 'README.md': 'c1', 'old.ts': 'c1' },
      timestamp: 1,
    }
    const c2: CommitNode = {
      id: 'c2',
      message: 'drop old.ts',
      parentIds: ['c1'],
      tree: { 'README.md': 'c1' },
      timestamp: 2,
    }
    const layout: GraphLayout = {
      nodes: [
        { id: 'c1', message: 'root', x: 160, y: 90, lane: 0, branches: [], tags: ['v0.1'], isHead: false, isReachable: true },
        { id: 'c2', message: 'drop old.ts', x: 160, y: 195, lane: 0, branches: ['main'], tags: ['v1.0'], isHead: true, isReachable: true },
      ],
      edges: [{ id: 'c1->c2', fromId: 'c1', toId: 'c2', d: 'M 160 90 L 160 195', isReachable: true }],
      width: 600,
      height: 400,
    }

    const wrapper = mount(GraphCanvas, {
      props: { layout, initialized: true, commits: { c1, c2 } },
    })

    expect(wrapper.text()).toContain('v0.1')
    expect(wrapper.text()).toContain('v1.0')

    const nodeGroups = wrapper.findAll('g.cursor-pointer')
    await nodeGroups[0]!.trigger('click')
    expect(wrapper.text()).toContain('Parents:none (root)')

    await nodeGroups[1]!.trigger('click')
    expect(wrapper.text()).toContain('-old.ts')
  })

  it('renders Guided Basics CTA on uninitialized screen and plain-English tooltips on legend', async () => {
    const wrapper = mount(GraphCanvas, {
      props: {
        layout: makeLayout([]),
        initialized: false,
      },
    })

    const basicsBtn = wrapper.findAll('button').find((b) => b.text().includes('Start Guided Basics'))
    expect(basicsBtn).toBeDefined()
    await basicsBtn!.trigger('click')
    expect(wrapper.emitted('start-basics')).toEqual([[]])

    const headLegend = wrapper.find('[data-legend="head"]')
    expect(headLegend.attributes('title')).toContain('currently standing')
  })
})
