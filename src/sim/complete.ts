import { tokenize } from './args'
import type { GitSim } from './sim'
import { allBranches } from './status'

const GIT_CMDS = ['add', 'branch', 'checkout', 'clone', 'commit', 'config', 'diff', 'fetch', 'init', 'log', 'merge', 'mv', 'pull', 'push', 'rebase', 'remote', 'reset', 'restore', 'rm', 'show', 'stash', 'switch', 'tag']
const SHELL_CMDS = ['cat', 'cd', 'clear', 'echo', 'help', 'ls', 'pwd', 'touch']

/** 每个子命令最常用的几个选项，Tab 补全时提示给学习者。 */
const OPTIONS: Record<string, string[]> = {
  add: ['.'],
  commit: ['-m', '-a', '-am', '--amend'],
  log: ['--oneline', '--graph', '--all', '--stat', '-p', '-n'],
  diff: ['--staged', '--stat'],
  reset: ['--soft', '--mixed', '--hard', 'HEAD~1'],
  restore: ['--staged', '.'],
  stash: ['pop', 'list', 'show'],
  push: ['-u', 'origin'],
  pull: ['--rebase', 'origin'],
  switch: ['-c', 'main'],
  checkout: ['-b'],
  merge: ['--no-ff', '--abort', '--ff-only'],
  rebase: ['--continue', '--abort'],
  branch: ['-d', '-a', '-m'],
  tag: ['v1.0'],
  remote: ['add', '-v', 'remove'],
  fetch: ['-p', 'origin'],
}

/** 这些子命令后面经常跟分支名，补全时把分支也列出来。 */
const TAKES_BRANCH = new Set(['checkout', 'switch', 'merge', 'rebase', 'branch', 'log', 'reset', 'show', 'diff', 'pull', 'push'])

export interface Completion {
  /** 光标前这个单词在输入框里的起止位置 */
  start: number
  end: number
  list: string[]
}

const dirsOf = (files: string[]): string[] => [...new Set(files.filter((f) => f.includes('/')).map((f) => f.slice(0, f.indexOf('/'))))]

/** 候选词：当前目录的文件和一层目录，按需加上本地分支。 */
function candidates(sim: GitSim, sub: string | undefined): string[] {
  const files = Object.keys(sim.folder.files)
  const branches = sub && TAKES_BRANCH.has(sub) && sim.repo ? allBranches(sim.repo) : []
  return [...new Set([...dirsOf(files).map((d) => `${d}/`), ...files, ...branches])]
}

/** 按 Tab 时的补全：找出光标所在单词，返回以它开头的候选。 */
export function complete(sim: GitSim, input: string, cursor = input.length): Completion | null {
  const before = input.slice(0, cursor)
  const start = before.search(/\S*$/)
  const word = before.slice(start)
  const tokens = tokenize(before.slice(0, start).trim())
  let list: string[] = []
  if (!tokens.length) list = ['git', ...SHELL_CMDS]
  else if (tokens.length === 1 && tokens[0] === 'git') list = GIT_CMDS
  else if (tokens[0] === 'git') list = [...new Set([...(OPTIONS[tokens[1] ?? ''] ?? []), ...candidates(sim, tokens[1])])]
  else if (tokens[0] === 'cd') list = ['~', '..', ...dirsOf(Object.keys(sim.folder.files)).map((d) => `${d}/`)]
  else list = Object.keys(sim.folder.files)
  const hits = list.filter((x) => x.startsWith(word) && x !== word)
  return hits.length ? { start, end: cursor, list: hits } : null
}

/** 应用补全：只有一个候选就补全并补一个空格；多个候选先补到公共前缀。 */
export function applyComplete(input: string, c: Completion): { input: string; cursor: number } {
  const tail = input.slice(c.end)
  if (c.list.length === 1) {
    const hit = c.list[0]
    const sep = hit.endsWith('/') ? '' : ' '
    const head = input.slice(0, c.start) + hit + sep
    return { input: head + tail, cursor: head.length }
  }
  let prefix = c.list[0]
  for (const x of c.list) {
    let i = 0
    while (i < prefix.length && i < x.length && prefix[i] === x[i]) i++
    prefix = prefix.slice(0, i)
  }
  const head = input.slice(0, c.start) + prefix
  return { input: head + tail, cursor: head.length }
}
