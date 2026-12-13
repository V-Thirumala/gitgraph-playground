// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import InteractiveRebaseModal from '../InteractiveRebaseModal.vue'

describe('InteractiveRebaseModal', () => {
  const sampleItems = [
    { id: 'c2', action: 'pick' as const, message: 'first feat' },
    { id: 'c3', action: 'pick' as const, message: 'second feat' },
  ]

  it('reorders commits using Move up and Move down buttons and emits reordered items on Apply', async () => {
    const wrapper = mount(InteractiveRebaseModal, {
      props: {
        open: true,
        targetRef: 'main',
        items: sampleItems,
      },
      global: { stubs: { Teleport: true } },
    })

    const moveDownC2 = wrapper.find('button[aria-label="Move c2 down"]')
    expect(moveDownC2.exists()).toBe(true)
    await moveDownC2.trigger('click')

    const applyBtn = wrapper.findAll('button').find((b) => b.text() === 'Apply Rebase')!
    await applyBtn.trigger('click')

    expect(wrapper.emitted('apply')).toEqual([
      [
        [
          { id: 'c3', action: 'pick', message: 'second feat' },
          { id: 'c2', action: 'pick', message: 'first feat' },
        ],
      ],
    ])
  })

  it('reorders commits via drag-and-drop events', async () => {
    const wrapper = mount(InteractiveRebaseModal, {
      props: {
        open: true,
        targetRef: 'main',
        items: sampleItems,
      },
      global: { stubs: { Teleport: true } },
    })

    const rows = wrapper.findAll('[data-rebase-row]')
    expect(rows).toHaveLength(2)

    await rows[1]!.trigger('dragstart')
    await rows[0]!.trigger('dragover')
    await rows[0]!.trigger('drop')

    const applyBtn = wrapper.findAll('button').find((b) => b.text() === 'Apply Rebase')!
    await applyBtn.trigger('click')

    expect(wrapper.emitted('apply')).toEqual([
      [
        [
          { id: 'c3', action: 'pick', message: 'second feat' },
          { id: 'c2', action: 'pick', message: 'first feat' },
        ],
      ],
    ])
  })
})
