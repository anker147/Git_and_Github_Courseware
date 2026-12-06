import { matchPathspec } from './args'
import { commitOf, treeOf } from './objects'
import type { Ctx } from './sim'
import { branchName, headOid } from './status'
import type { Line, Outcome, Oid, Repo, Seg } from './types'

export interface Handler {
  (c: Ctx, args: string[]): Outcome
}

export const ok = (out: Line[] = [], zh?: string): Outcome => ({ out, zh })

export const fail = (out: Line[] = [], zh?: string): Outcome => ({ out, err: true, zh })

const textOf = (s: string | Seg): string => (typeof s === 'string' ? s : s.t)

/** 把带颜色的输出还原成纯文本，测试和日志用。 */
export const plain = (lines: Line[]): string =>
  lines.map((l) => (typeof l === 'string' ? l : Array.isArray(l) ? l.map(textOf).join('') : l.t)).join('\n')

export function needRepo(c: Ctx): Outcome | null {
  if (c.repo) return null
  return fail(['fatal: not a git repository (or any of the parent directories): .git'], '当前目录还不是 Git 仓库：先执行 git init')
}

/** HEAD 指向分支时移动分支，处于分离头指针时直接移动 HEAD。 */
export const setHead = (repo: Repo, oid: Oid): void => {
  if (repo.headRef) repo.refs[repo.headRef] = oid
  else repo.headOid = oid
}

/** 某个提交对应的文件快照（路径 → blob id）；没有提交时为空。 */
export function treeAt(repo: Repo, oid: Oid | null): Record<string, Oid> {
  const c = oid ? commitOf(repo, oid) : null
  return c ? treeOf(repo, c.tree) : {}
}

/** 当前分支还没有任何提交时给出与真实 Git 相同的报错。 */
export function requireHead(c: Ctx): Outcome | null {
  if (headOid(c.repo as Repo)) return null
  const name = branchName(c.repo as Repo) ?? 'main'
  return fail([`fatal: your current branch '${name}' does not have any commits yet`], '这个分支还没有任何提交：先 git add，再 git commit')
}

/** index 和工作区里所有匹配 pathspec 的文件路径。 */
export function matchingFiles(c: Ctx, pats: string[]): string[] {
  const repo = c.repo as Repo
  const files = new Set([...Object.keys(repo.index), ...Object.keys(c.folder.files)])
  return [...files].filter((p) => pats.some((x) => matchPathspec(p, x))).sort()
}

/** 没有配置提交身份时，真实 Git 给出的那段提示。 */
export const IDENTITY: Line[] = [
  'Author identity unknown',
  '',
  '*** Please tell me who you are.',
  '',
  'Run',
  '',
  '  git config --global user.email "you@example.com"',
  '  git config --global user.name "Your Name"',
  '',
  "to set your account's default identity.",
  'Omit --global to set the identity only in this repository.',
  '',
  'fatal: unable to auto-detect email address',
]

export const identityMissing = (): Outcome => fail(IDENTITY, 'Git 不知道是谁在提交：先执行 git config --global user.name "你的名字" 和 git config --global user.email "邮箱"')

export const unknownOption = (args: string[]): Outcome | null => {
  const bad = args.find((a) => a.startsWith('-') && a !== '--')
  return bad ? fail([`error: unknown option '${bad}'`], '模拟器只支持教学里最常用的选项') : null
}
