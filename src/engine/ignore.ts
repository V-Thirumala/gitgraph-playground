import type { FileStatus } from './types'

export function matchesIgnorePattern(file: string, rawPattern: string): boolean {
  const pattern = rawPattern.trim().replace(/^\/+/, '')
  if (!pattern) return false

  if (pattern.endsWith('/')) {
    const dir = pattern.slice(0, -1)
    return file === dir || file.startsWith(`${dir}/`) || file.includes(`/${dir}/`)
  }

  const escaped = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
    .replace(/\?/g, '.')
  const regex = new RegExp(`^${escaped}$`)
  const basename = file.split('/').pop() ?? file
  return regex.test(file) || (!pattern.includes('/') && regex.test(basename))
}

export function isFileIgnored(
  file: string,
  ignorePatterns: string[] | undefined,
  status: FileStatus | undefined,
): boolean {
  if (status !== 'untracked' || !ignorePatterns || ignorePatterns.length === 0) {
    return false
  }
  return ignorePatterns.some((pattern) => matchesIgnorePattern(file, pattern))
}
