// @vitest-environment happy-dom
import { describe, it, expect, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import App from '../../App.vue'

describe('App Multi-User End-to-End Integration', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('gitgraph-tour-seen', '1')
  })

  it('collaborates between Alice and Bob across Canvas, Working Tree, Terminal, and ExplanationBar', async () => {
    const wrapper = mount(App, {
      global: {
        stubs: {
          Teleport: true,
        },
      },
    })

    // Alice initializes repo via GraphCanvas CTA and commits via Terminal
    const initBtn = wrapper.findAll('button').find((b) => b.text().includes('Initialize Repository'))
    expect(initBtn).toBeDefined()
    await initBtn!.trigger('click')

    const terminalInput = wrapper.find('input[aria-label="Git command input"]')
    const terminalForm = terminalInput.element.closest('form')!
    const submitCmd = async (cmd: string) => {
      await terminalInput.setValue(cmd)
      await wrapper.find('input[aria-label="Git command input"]').trigger('submit')
      void terminalForm
    }

    await submitCmd('touch alice.ts')
    await submitCmd('git add .')
    await submitCmd('git commit -m "alice init"')
    await submitCmd('git push')

    expect(wrapper.text()).toContain('c1')
    expect(wrapper.text()).toContain('alice.ts (tracked)')

    // Add Bob via header Add User button
    const addUserBtn = wrapper.findAll('button').find((b) => b.text().includes('Add User'))
    expect(addUserBtn).toBeDefined()
    await addUserBtn!.trigger('click')

    // Bob's Canvas shows Clone Alice's Repo; Bob's Terminal & Working Tree are isolated
    expect(wrapper.text()).toContain("Clone Alice's Repo")
    expect(wrapper.text()).not.toContain('alice.ts (tracked)')

    const cloneBtn = wrapper.findAll('button').find((b) => b.text().includes("Clone Alice's Repo"))
    await cloneBtn!.trigger('click')

    expect(wrapper.text()).toContain('alice.ts (tracked)')
    expect(wrapper.text()).toContain('origin/main')

    // Bob creates a commit and pushes
    await submitCmd('touch bob.ts')
    await submitCmd('git add .')
    await submitCmd('git commit -m "bob work"')
    await submitCmd('git push')
    expect(wrapper.text()).toContain('c2')

    // Switch back to Alice: Alice hasn't fetched yet so c2 must NOT be on Alice's canvas
    const aliceTab = wrapper.findAll('button').find((b) => b.text() === 'Alice')
    await aliceTab!.trigger('click')
    expect(wrapper.text()).not.toContain('bob work')
    expect(wrapper.text()).not.toContain('bob.ts (tracked)')

    // Alice pulls Bob's work and both Canvas and Working Tree update
    await submitCmd('git pull')
    expect(wrapper.text()).toContain('c2')
    expect(wrapper.text()).toContain('bob.ts (tracked)')
  })

  it('opens ConflictModal on multi-user merge conflict and resolves it cleanly', async () => {
    const wrapper = mount(App, {
      global: {
        stubs: {
          Teleport: true,
        },
      },
    })

    const runCmd = async (cmd: string) => {
      const input = wrapper.find('input[aria-label="Git command input"]')
      await input.setValue(cmd)
      await input.trigger('submit')
    }

    await runCmd('git init')
    await runCmd('touch shared.ts')
    await runCmd('git add .')
    await runCmd('git commit -m "base"')
    await runCmd('git push')

    // Bob clones and edits shared.ts
    await wrapper.findAll('button').find((b) => b.text().includes('Add User'))!.trigger('click')
    await runCmd('git clone https://github.com/alice/playground.git')
    await runCmd('edit shared.ts')
    await runCmd('git add .')
    await runCmd('git commit -m "bob shared"')
    await runCmd('git push')

    // Alice edits shared.ts and pulls -> ConflictModal opens
    await wrapper.findAll('button').find((b) => b.text() === 'Alice')!.trigger('click')
    await runCmd('edit shared.ts')
    await runCmd('git add .')
    await runCmd('git commit -m "alice shared"')
    await runCmd('git pull')

    expect(wrapper.text()).toContain('Merge Conflict Detected')
    expect(wrapper.text()).toContain('shared.ts')

    const acceptBothBtn = wrapper.findAll('button').find((b) => b.text() === 'Accept Both')
    expect(acceptBothBtn).toBeDefined()
    await acceptBothBtn!.trigger('click')

    expect(wrapper.text()).not.toContain('Merge Conflict Detected')
    expect(wrapper.text()).toContain('c4')
  })

  it('supports detached HEAD indicator per user, undo/redo buttons, interactive rebase modal, and playground reset', async () => {
    const wrapper = mount(App, {
      global: {
        stubs: {
          Teleport: true,
        },
      },
    })

    const runCmd = async (cmd: string) => {
      const input = wrapper.find('input[aria-label="Git command input"]')
      await input.setValue(cmd)
      await input.trigger('submit')
    }

    await runCmd('git init')
    await runCmd('touch a.ts')
    await runCmd('git add .')
    await runCmd('git commit -m "c1"')
    await runCmd('git switch -c feat')
    await runCmd('touch b.ts')
    await runCmd('git add .')
    await runCmd('git commit -m "c2"')

    // Alice opens Interactive Rebase modal and applies it
    await runCmd('git rebase -i main')
    expect(wrapper.text()).toContain('Interactive Rebase onto')
    const applyBtn = wrapper.findAll('button').find((b) => b.text() === 'Apply Rebase')
    await applyBtn!.trigger('click')
    expect(wrapper.text()).not.toContain('Interactive Rebase onto')

    // Alice detaches HEAD -> DETACHED HEAD badge appears; switching to Bob hides it
    await runCmd('git checkout c1')
    expect(wrapper.text()).toContain('DETACHED HEAD')

    await wrapper.findAll('button').find((b) => b.text().includes('Add User'))!.trigger('click')
    expect(wrapper.text()).not.toContain('DETACHED HEAD')

    // Undo in Alice works via header Undo button
    await wrapper.findAll('button').find((b) => b.text() === 'Alice')!.trigger('click')
    expect(wrapper.text()).toContain('DETACHED HEAD')
    await wrapper.find('button[aria-label="Undo"]').trigger('click')
    expect(wrapper.text()).not.toContain('DETACHED HEAD')

    // Reset playground restores single Alice empty workspace
    await wrapper.find('button[aria-label="Reset playground"]').trigger('click')
    expect(wrapper.text()).toContain('Start From Scratch')
    expect(wrapper.findAll('button').find((b) => b.text() === 'Bob')).toBeUndefined()
  })
})
