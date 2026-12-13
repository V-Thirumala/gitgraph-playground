// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import ConflictModal from '../ConflictModal.vue'

describe('ConflictModal', () => {
  it('renders merge conflict markers and emits resolve strategies', async () => {
    const wrapper = mount(ConflictModal, {
      props: {
        open: true,
        mode: 'merge',
        files: ['app.ts'],
        targetRef: 'feat',
        previews: {
          'app.ts': '<<<<<<< HEAD\nmain\n=======\nfeat\n>>>>>>> feat',
        },
      },
      global: { stubs: { Teleport: true } },
    })

    expect(wrapper.text()).toContain('Merge Conflict Detected')
    expect(wrapper.text()).toContain('<<<<<<< HEAD')
    expect(wrapper.findAll('button').find((b) => b.text() === 'Abort Rebase')).toBeUndefined()

    await wrapper.findAll('button').find((b) => b.text() === 'Accept Current')!.trigger('click')
    await wrapper.findAll('button').find((b) => b.text() === 'Accept Incoming')!.trigger('click')
    await wrapper.findAll('button').find((b) => b.text() === 'Accept Both')!.trigger('click')

    expect(wrapper.emitted('resolve')).toEqual([['ours'], ['theirs'], ['both']])
  })

  it('renders rebase conflict mode with Abort Rebase button', async () => {
    const wrapper = mount(ConflictModal, {
      props: {
        open: true,
        mode: 'rebase',
        files: ['shared.ts'],
        targetRef: 'main',
        previews: {
          'shared.ts': '<<<<<<< HEAD\nmain\n=======\nfeat\n>>>>>>> c2',
        },
      },
      global: { stubs: { Teleport: true } },
    })

    expect(wrapper.text()).toContain('Rebase Conflict Detected')
    const abortBtn = wrapper.findAll('button').find((b) => b.text() === 'Abort Rebase')
    expect(abortBtn).toBeDefined()
    await abortBtn!.trigger('click')
    expect(wrapper.emitted('abort')).toEqual([[]])
  })
})
