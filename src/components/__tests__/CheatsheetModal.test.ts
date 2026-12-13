// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import CheatsheetModal from '../CheatsheetModal.vue'
import { parseCommand } from '../../engine/parser'
import { createInitialState } from '../../engine/store'
import { executeCommand } from '../../engine/commands'

describe('CheatsheetModal', () => {
  it('lists updated commands including git tag, git mv, git branch -m, git diff --staged, git stash apply, and git bisect start', () => {
    const wrapper = mount(CheatsheetModal, {
      props: { open: true },
    })

    const text = wrapper.text()
    expect(text).toContain('git tag v1.0')
    expect(text).toContain('git mv app.ts main.ts')
    expect(text).toContain('git branch -m new-name')
    expect(text).toContain('git diff --staged')
    expect(text).toContain('git stash apply')
    expect(text).toContain('git bisect start')
  })

  it('every cheatsheet command is parseable and supported by the engine (no dead/unsupported commands)', () => {
    const wrapper = mount(CheatsheetModal, {
      props: { open: true },
    })

    const codes = wrapper.findAll('code').map((el) => el.text().trim())
    expect(codes.length).toBeGreaterThan(15)

    const baseState = createInitialState()
    for (const cmd of codes) {
      const parsed = parseCommand(cmd)
      expect(parsed).not.toBeNull()
      if (parsed?.program === 'git' && parsed.command !== 'clone') {
        const res = executeCommand(baseState, cmd)
        expect(res.error ?? '').not.toContain('not supported in this playground yet')
      }
    }
  })

  it('emits run and close when clicking a Run button', async () => {
    const wrapper = mount(CheatsheetModal, {
      props: { open: true },
    })

    const runBtn = wrapper.findAll('button').find((b) => b.text().includes('Run'))!
    await runBtn.trigger('click')
    expect(wrapper.emitted('run')).toHaveLength(1)
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('displays a plain-English Git in 30 Seconds analogy card for zero-knowledge users', () => {
    const wrapper = mount(CheatsheetModal, {
      props: { open: true },
    })

    expect(wrapper.text()).toContain('Git in 30 Seconds')
    expect(wrapper.text()).toContain('Your desk')
    expect(wrapper.text()).toContain('saved checkpoint')
  })
})
