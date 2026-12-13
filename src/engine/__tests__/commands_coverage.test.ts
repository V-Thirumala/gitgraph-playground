import { describe, it, expect } from 'vitest'
import { createEmptyState, createInitialState, getHeadCommitId } from '../store'
import { executeCommand } from '../commands'
import { resolveMergeConflict } from '../commands/merge'
import { applyInteractiveRebase, getRebasePlan } from '../commands/rebase'

describe('Comprehensive Git Commands Coverage', () => {
  describe('Initialization and dispatch errors', () => {
    it('reinitializes an already initialized repo without losing commits', () => {
      const state = createInitialState()
      const res = executeCommand(state, 'git init')
      expect(res.ok).toBe(true)
      expect(res.output).toContain('Reinitialized')
      expect(res.state.commits['c1']).toBeDefined()
    })

    it('rejects git commands before git init', () => {
      const state = createEmptyState()
      const res = executeCommand(state, 'git status')
      expect(res.ok).toBe(false)
      expect(res.error).toContain('not a git repository')
    })

    it('rejects unrecognized non-git commands and unsupported git subcommands', () => {
      const state = createInitialState()
      const unknown = executeCommand(state, 'foobar')
      expect(unknown.ok).toBe(false)
      expect(unknown.error).toContain('command not found: foobar')

      const unsupported = executeCommand(state, 'git submodule')
      expect(unsupported.ok).toBe(false)
      expect(unsupported.error).toContain("'submodule' is not supported")
    })
  })

  describe('Working tree, staging, rm, ignore, and status', () => {
    it('supports git add -A and git status on branch and detached HEAD', () => {
      let state = createInitialState()
      state = executeCommand(state, 'touch a.ts').state
      state = executeCommand(state, 'edit README.md').state

      const statusDirty = executeCommand(state, 'git status')
      expect(statusDirty.ok).toBe(true)
      expect(statusDirty.output).toContain('On branch main')
      expect(statusDirty.output).toContain('a.ts (untracked)')
      expect(statusDirty.output).toContain('README.md (modified)')

      const addAll = executeCommand(state, 'git add -A')
      expect(addAll.ok).toBe(true)
      expect(addAll.state.stagingArea).toEqual({ 'a.ts': 'added', 'README.md': 'modified' })

      const statusStaged = executeCommand(addAll.state, 'git status')
      expect(statusStaged.output).toContain('Changes to be committed: README.md, a.ts')

      const detached = executeCommand(addAll.state, 'git checkout c1')
      const statusDetached = executeCommand(detached.state, 'git status')
      expect(statusDetached.output).toContain('HEAD detached at c1')
    })

    it('handles rm and git rm error and force paths', () => {
      let state = createInitialState()
      expect(executeCommand(state, 'rm').ok).toBe(false)
      expect(executeCommand(state, 'rm nope.ts').ok).toBe(false)
      expect(executeCommand(state, 'git rm').ok).toBe(false)
      expect(executeCommand(state, 'git rm nope.ts').ok).toBe(false)

      state = executeCommand(state, 'touch temp.ts').state
      expect(executeCommand(state, 'git rm temp.ts').ok).toBe(false)
      const forceUntracked = executeCommand(state, 'git rm -f temp.ts')
      expect(forceUntracked.ok).toBe(true)
      expect(forceUntracked.state.workingTree['temp.ts']).toBeUndefined()

      state = executeCommand(forceUntracked.state, 'touch staged.ts').state
      state = executeCommand(state, 'git add staged.ts').state
      expect(executeCommand(state, 'git rm staged.ts').ok).toBe(false)
      const forceStaged = executeCommand(state, 'git rm -f staged.ts')
      expect(forceStaged.ok).toBe(true)
      expect(forceStaged.state.stagingArea['staged.ts']).toBeUndefined()
    })

    it('validates ignore and unignore error paths', () => {
      const state = createInitialState()
      expect(executeCommand(state, 'ignore').ok).toBe(false)
      expect(executeCommand(state, 'unignore').ok).toBe(false)
      expect(executeCommand(state, 'unignore *.tmp').ok).toBe(false)
    })
  })

  describe('Commit, branch, switch, and checkout', () => {
    it('rejects --amend on unborn repo and supports default message and detached commits', () => {
      let state = createEmptyState()
      state = executeCommand(state, 'git init').state
      expect(executeCommand(state, 'git commit --amend').ok).toBe(false)

      state = executeCommand(state, 'touch a.ts').state
      state = executeCommand(state, 'git add .').state
      const c1 = executeCommand(state, 'git commit')
      expect(c1.ok).toBe(true)
      expect(c1.state.commits['c1']?.message).toBe('Commit 1')

      const detached = executeCommand(c1.state, 'git checkout c1')
      const emptyDetached = executeCommand(detached.state, 'git commit --allow-empty -m "det"')
      expect(emptyDetached.ok).toBe(true)
      expect(emptyDetached.state.head).toEqual({ type: 'detached', commitId: 'c2' })
    })

    it('lists, creates, and deletes branches with git branch', () => {
      let state = createInitialState()
      state = executeCommand(state, 'git branch feat').state

      const list = executeCommand(state, 'git branch')
      expect(list.ok).toBe(true)
      expect(list.output).toContain('* main')
      expect(list.output).toContain('  feat')

      expect(executeCommand(state, 'git branch feat').ok).toBe(false)
      expect(executeCommand(state, 'git branch -d main').ok).toBe(false)
      expect(executeCommand(state, 'git branch -d missing').ok).toBe(false)

      const del = executeCommand(state, 'git branch -D feat')
      expect(del.ok).toBe(true)
      expect(del.state.branches['feat']).toBeUndefined()
    })

    it('supports git checkout -b and rejects invalid switch targets', () => {
      let state = createInitialState()
      expect(executeCommand(state, 'git switch').ok).toBe(false)
      expect(executeCommand(state, 'git switch does-not-exist').ok).toBe(false)
      expect(executeCommand(state, 'git switch -c main').ok).toBe(false)

      const co = executeCommand(state, 'git checkout -b topic')
      expect(co.ok).toBe(true)
      expect(co.state.head).toEqual({ type: 'branch', ref: 'topic' })
      expect(co.state.branches['topic']).toBe('c1')
    })
  })

  describe('Merge, rebase, cherry-pick, revert, and reset', () => {
    it('supports git merge --no-ff and handles error/no-op merge cases', () => {
      let state = createInitialState()
      expect(executeCommand(state, 'git merge').ok).toBe(false)
      expect(executeCommand(state, 'git merge unknown').ok).toBe(false)
      expect(executeCommand(state, 'git merge main').explanation).toContain('Already up to date')

      state = executeCommand(state, 'git switch -c feat').state
      state = executeCommand(state, 'touch feat.ts').state
      state = executeCommand(state, 'git add .').state
      state = executeCommand(state, 'git commit -m "feat"').state
      state = executeCommand(state, 'git switch main').state

      const noFf = executeCommand(state, 'git merge --no-ff feat')
      expect(noFf.ok).toBe(true)
      const tip = noFf.state.branches['main']!
      expect(noFf.state.commits[tip]?.parentIds).toEqual(['c1', 'c2'])
    })

    it('resolves merge conflicts with ours and theirs strategies and rejects when none pending', () => {
      let state = createInitialState()
      expect(resolveMergeConflict(state, 'ours').ok).toBe(false)

      state = executeCommand(state, 'git switch -c feat').state
      state = executeCommand(state, 'edit README.md').state
      state = executeCommand(state, 'touch feat-only.ts').state
      state = executeCommand(state, 'git add .').state
      state = executeCommand(state, 'git commit -m "feat readme"').state

      state = executeCommand(state, 'git switch main').state
      state = executeCommand(state, 'edit README.md').state
      state = executeCommand(state, 'touch main-only.ts').state
      state = executeCommand(state, 'git add .').state
      state = executeCommand(state, 'git commit -m "main readme"').state

      const conflict = executeCommand(state, 'git merge feat')
      expect(conflict.state.pendingConflict?.files).toContain('README.md')

      const ours = resolveMergeConflict(conflict.state, 'ours')
      expect(ours.ok).toBe(true)
      const oursTip = ours.state.branches['main']!
      expect(ours.state.commits[oursTip]?.tree['README.md']).toBe('c3')

      const theirs = resolveMergeConflict(conflict.state, 'theirs')
      expect(theirs.ok).toBe(true)
      const theirsTip = theirs.state.branches['main']!
      expect(theirs.state.commits[theirsTip]?.tree['README.md']).toBe('c2')
    })

    it('handles git rebase errors, up-to-date, and interactive plan/reword', () => {
      let state = createInitialState()
      expect(executeCommand(state, 'git rebase').ok).toBe(false)
      expect(executeCommand(state, 'git rebase missing').ok).toBe(false)
      expect(executeCommand(state, 'git rebase main').explanation).toContain('already up to date')

      state = executeCommand(state, 'git switch -c feat').state
      state = executeCommand(state, 'touch f.ts').state
      state = executeCommand(state, 'git add .').state
      state = executeCommand(state, 'git commit -m "orig"').state

      const plan = getRebasePlan(state, 'main')
      expect(plan).toEqual([{ id: 'c2', action: 'pick', message: 'orig' }])

      const reworded = applyInteractiveRebase(state, 'main', [
        { id: 'c2', action: 'reword', message: 'renamed commit' },
      ])
      expect(reworded.ok).toBe(true)
      expect(reworded.state.commits[reworded.state.branches['feat']!]?.message).toBe('renamed commit')
    })

    it('restores deleted files when reverting a deletion commit and handles cherry-pick/revert errors', () => {
      let state = createInitialState()
      expect(executeCommand(state, 'git cherry-pick').ok).toBe(false)
      expect(executeCommand(state, 'git cherry-pick c99').ok).toBe(false)
      expect(executeCommand(state, 'git revert').ok).toBe(false)
      expect(executeCommand(state, 'git revert c99').ok).toBe(false)

      state = executeCommand(state, 'git rm README.md').state
      state = executeCommand(state, 'git commit -m "delete readme"').state

      const reverted = executeCommand(state, 'git revert c2')
      expect(reverted.ok).toBe(true)
      const tip = getHeadCommitId(reverted.state)
      expect(reverted.state.commits[tip]?.tree['README.md']).toBeDefined()
      expect(reverted.state.workingTree['README.md']).toBe('clean')
    })

    it('supports git reset --soft, default --mixed, and error cases', () => {
      let state = createInitialState()
      expect(executeCommand(state, 'git reset c99').ok).toBe(false)

      state = executeCommand(state, 'touch a.ts').state
      state = executeCommand(state, 'git add a.ts').state
      state = executeCommand(state, 'git commit -m "add a"').state

      const soft = executeCommand(state, 'git reset --soft HEAD~1')
      expect(soft.ok).toBe(true)
      expect(soft.state.branches['main']).toBe('c1')
      expect(soft.state.workingTree['a.ts']).toBe('clean')

      const mixed = executeCommand(state, 'git reset HEAD~1')
      expect(mixed.ok).toBe(true)
      expect(mixed.state.branches['main']).toBe('c1')
      expect(mixed.state.stagingArea).toEqual({})
      expect(mixed.state.workingTree['a.ts']).toBe('untracked')
    })
  })

  describe('Remote, stash, and inspect edge cases', () => {
    it('supports git push --force after diverged history and blocks detached HEAD push/pull', () => {
      let state = createInitialState()
      state = executeCommand(state, 'touch a.ts').state
      state = executeCommand(state, 'git add .').state
      state = executeCommand(state, 'git commit -m "c2"').state
      state = executeCommand(state, 'git push').state

      state = executeCommand(state, 'git reset --hard HEAD~1').state
      expect(executeCommand(state, 'git push').ok).toBe(false)

      const forced = executeCommand(state, 'git push --force')
      expect(forced.ok).toBe(true)
      expect(forced.state.remoteBranches['main']).toBe('c1')

      const detached = executeCommand(forced.state, 'git checkout c1')
      expect(executeCommand(detached.state, 'git push').ok).toBe(false)
      expect(executeCommand(detached.state, 'git pull').ok).toBe(false)
    })

    it('handles empty git stash list/pop and stashes staged files', () => {
      let state = createInitialState()
      const emptyList = executeCommand(state, 'git stash list')
      expect(emptyList.ok).toBe(true)
      expect(emptyList.output).toContain('no stashed changes')
      expect(executeCommand(state, 'git stash pop').ok).toBe(false)

      state = executeCommand(state, 'touch staged.ts').state
      state = executeCommand(state, 'git add staged.ts').state
      const stashed = executeCommand(state, 'git stash')
      expect(stashed.ok).toBe(true)
      expect(stashed.state.stagingArea).toEqual({})

      const popped = executeCommand(stashed.state, 'git stash pop')
      expect(popped.ok).toBe(true)
      expect(popped.state.stagingArea['staged.ts']).toBe('added')
    })

    it('supports git log --oneline, default git show, and git diff errors', () => {
      const state = createInitialState()
      const oneline = executeCommand(state, 'git log --oneline')
      expect(oneline.ok).toBe(true)
      expect(oneline.output).toContain('c1 (HEAD -> main) Initial commit')

      const showHead = executeCommand(state, 'git show')
      expect(showHead.ok).toBe(true)
      expect(showHead.output).toContain('commit c1')

      expect(executeCommand(state, 'git diff c99 c1').ok).toBe(false)
      expect(executeCommand(state, 'git diff c1 c99').ok).toBe(false)
    })
  })
})
