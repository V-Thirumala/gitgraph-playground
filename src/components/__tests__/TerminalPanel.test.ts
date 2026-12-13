// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import TerminalPanel from '../TerminalPanel.vue'

describe('TerminalPanel', () => {
  it('does not add duplicate consecutive commands to history', async () => {
    const wrapper = mount(TerminalPanel, {
      props: {
        entries: [],
      },
    })

    const input = wrapper.find('input[aria-label="Git command input"]')
    const form = wrapper.find('form')

    await input.setValue('git init')
    await form.trigger('submit')

    await input.setValue('git status')
    await form.trigger('submit')

    await input.setValue('git status')
    await form.trigger('submit')

    await input.setValue('git log')
    await form.trigger('submit')

    // ArrowUp once -> 'git log'
    await input.trigger('keydown', { key: 'ArrowUp' })
    expect((input.element as HTMLInputElement).value).toBe('git log')

    // ArrowUp twice -> 'git status'
    await input.trigger('keydown', { key: 'ArrowUp' })
    expect((input.element as HTMLInputElement).value).toBe('git status')

    // ArrowUp third time -> 'git init' (no duplicate 'git status')
    await input.trigger('keydown', { key: 'ArrowUp' })
    expect((input.element as HTMLInputElement).value).toBe('git init')

    // ArrowDown back to empty
    await input.trigger('keydown', { key: 'ArrowDown' })
    await input.trigger('keydown', { key: 'ArrowDown' })
    await input.trigger('keydown', { key: 'ArrowDown' })
    expect((input.element as HTMLInputElement).value).toBe('')
  })

  it('autocompletes git subcommands even with leading whitespace', async () => {
    const wrapper = mount(TerminalPanel, {
      props: {
        entries: [],
      },
    })

    const input = wrapper.find('input[aria-label="Git command input"]')
    await input.setValue('  git ch')
    await input.trigger('keydown', { key: 'Tab' })

    expect((input.element as HTMLInputElement).value).toBe('git checkout ')
  })

  it('autocompletes branch names on Tab', async () => {
    const wrapper = mount(TerminalPanel, {
      props: {
        entries: [],
        branches: ['main', 'feature-login'],
      },
    })

    const input = wrapper.find('input[aria-label="Git command input"]')
    await input.setValue('git switch feat')
    await input.trigger('keydown', { key: 'Tab' })

    expect((input.element as HTMLInputElement).value).toBe('git switch feature-login')
  })

  it('emits run when clicking a quick-action chip', async () => {
    const wrapper = mount(TerminalPanel, {
      props: {
        entries: [],
      },
    })

    const chip = wrapper.findAll('button').find((b) => b.text() === 'git reflog')
    expect(chip).toBeDefined()
    await chip!.trigger('click')
    expect(wrapper.emitted('run')).toEqual([['git reflog']])
  })

  it('renders terminal entries with output and error messages', () => {
    const wrapper = mount(TerminalPanel, {
      props: {
        entries: [
          { id: 1, command: 'git init', output: 'Initialized empty Git repository', ok: true },
          { id: 2, command: 'git checkout nope', output: '', error: 'error: pathspec nope did not match', ok: false },
        ],
      },
    })

    expect(wrapper.text()).toContain('git init')
    expect(wrapper.text()).toContain('Initialized empty Git repository')
    expect(wrapper.text()).toContain('error: pathspec nope did not match')
  })
})
