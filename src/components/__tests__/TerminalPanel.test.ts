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

  it('autocompletes log, show, diff, and rm git subcommands on Tab', async () => {
    const wrapper = mount(TerminalPanel, {
      props: { entries: [] },
    })

    const input = wrapper.find('input[aria-label="Git command input"]')

    await input.setValue('git lo')
    await input.trigger('keydown', { key: 'Tab' })
    expect((input.element as HTMLInputElement).value).toBe('git log ')

    await input.setValue('git sh')
    await input.trigger('keydown', { key: 'Tab' })
    expect((input.element as HTMLInputElement).value).toBe('git show ')

    await input.setValue('git di')
    await input.trigger('keydown', { key: 'Tab' })
    expect((input.element as HTMLInputElement).value).toBe('git diff ')

    await input.setValue('git rm')
    await input.trigger('keydown', { key: 'Tab' })
    expect((input.element as HTMLInputElement).value).toBe('git rm ')
  })

  it('ignores empty or whitespace-only submissions and clamps ArrowUp/ArrowDown history bounds', async () => {
    const wrapper = mount(TerminalPanel, {
      props: { entries: [] },
    })

    const input = wrapper.find('input[aria-label="Git command input"]')
    const form = wrapper.find('form')

    await input.setValue('   ')
    await form.trigger('submit')
    expect(wrapper.emitted('run')).toBeUndefined()

    await input.setValue('touch app.ts')
    await form.trigger('submit')
    expect(wrapper.emitted('run')).toEqual([['touch app.ts']])
    expect((input.element as HTMLInputElement).value).toBe('')

    // ArrowDown when not browsing history keeps input empty
    await input.trigger('keydown', { key: 'ArrowDown' })
    expect((input.element as HTMLInputElement).value).toBe('')

    // Multiple ArrowUp presses clamp at oldest entry
    await input.trigger('keydown', { key: 'ArrowUp' })
    await input.trigger('keydown', { key: 'ArrowUp' })
    expect((input.element as HTMLInputElement).value).toBe('touch app.ts')
  })

  it('autocompletes HEAD~1 and origin/main refs on Tab', async () => {
    const wrapper = mount(TerminalPanel, {
      props: { entries: [], branches: ['main'] },
    })

    const input = wrapper.find('input[aria-label="Git command input"]')
    await input.setValue('git reset --hard HE')
    await input.trigger('keydown', { key: 'Tab' })
    expect((input.element as HTMLInputElement).value).toBe('git reset --hard HEAD~1')

    await input.setValue('git merge orig')
    await input.trigger('keydown', { key: 'Tab' })
    expect((input.element as HTMLInputElement).value).toBe('git merge origin/main')

    await input.setValue('git ta')
    await input.trigger('keydown', { key: 'Tab' })
    expect((input.element as HTMLInputElement).value).toBe('git tag ')

    await input.setValue('git me')
    await input.trigger('keydown', { key: 'Tab' })
    expect((input.element as HTMLInputElement).value).toBe('git merge ')

    await input.setValue('git mv')
    await input.trigger('keydown', { key: 'Tab' })
    expect((input.element as HTMLInputElement).value).toBe('git mv ')
  })
})
