import { logOrder } from '../sim/dag'
import { diffTrees } from '../sim/diff'
import { ghBranches, ghTip } from '../sim/github'
import { blobData, commitOf, firstLine, treeOf } from '../sim/objects'
import type { Commit, GithubState, GhRepo, Oid } from '../sim/types'

/** 这条提交的作者在 GitHub 上的登录名：按显示名对人物，对不上就看 noreply 邮箱的前缀，再不行算作本人。 */
export function loginOf(users: GithubState['users'], me: string, commit: Commit): string {
  const byName = Object.values(users).find((u) => u.name === commit.author.name)
  if (byName) return byName.login
  return commit.author.email.endsWith('@users.noreply.github.com') ? commit.author.email.split('@')[0]! : me
}

export interface GhEntry {
  name: string
  path: string
  oid: Oid
  dir: boolean
}

/** 某个分支、某个目录下的一层内容：文件夹排前面。 */
export function entriesAt(repo: GhRepo, branch: string, dir: string): GhEntry[] {
  const tip = ghTip(repo, branch)
  const commit = tip ? commitOf(repo, tip) : null
  const tree = commit ? treeOf(repo, commit.tree) : {}
  const prefix = dir ? `${dir}/` : ''
  const out = new Map<string, GhEntry>()
  for (const [path, oid] of Object.entries(tree)) {
    if (!path.startsWith(prefix)) continue
    const rest = path.slice(prefix.length)
    const slash = rest.indexOf('/')
    if (slash === -1) out.set(rest, { name: rest, path, oid, dir: false })
    else if (!out.has(rest.slice(0, slash))) out.set(rest.slice(0, slash), { name: rest.slice(0, slash), path: prefix + rest.slice(0, slash), oid: '', dir: true })
  }
  return [...out.values()].sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name))
}

export function blobAt(repo: GhRepo, branch: string, path: string): string | null {
  const tip = ghTip(repo, branch)
  const commit = tip ? commitOf(repo, tip) : null
  const oid = commit ? treeOf(repo, commit.tree)[path] : undefined
  return oid ? blobData(repo, oid) : null
}

export interface LastCommit {
  oid: Oid
  message: string
  author: string
  at: number
}

/** 每个文件最近一次被哪个提交改动，文件列表的「最后一次提交」一列用它。 */
export function lastCommits(repo: GhRepo, branch: string): Record<string, LastCommit> {
  const tip = ghTip(repo, branch)
  const order = tip ? logOrder(repo, [tip]) : []
  const out: Record<string, LastCommit> = {}
  let prev: Record<string, Oid> = {}
  for (const oid of [...order].reverse()) {
    const c = commitOf(repo, oid)
    if (!c) continue
    const tree = treeOf(repo, c.tree)
    for (const fd of diffTrees(prev, tree, repo)) {
      // 新增、修改、改名都算；删除不算
      if (fd.a === undefined || fd.b !== undefined || fd.from) out[fd.path] = { oid, message: firstLine(c.message), author: c.author.name, at: c.committer.time }
    }
    prev = tree
  }
  return out
}

/** GitHub 上哪些分支有还没并进默认分支的提交、而且没有对应的 PR：仓库页会提示可以发起 PR。 */
export function prCandidates(repo: GhRepo): string[] {
  const base = ghTip(repo, repo.defaultBranch)
  return ghBranches(repo).filter((name) => {
    if (name === repo.defaultBranch) return false
    const tip = ghTip(repo, name)
    if (!tip) return false
    const own = logOrder(repo, [tip], base ? [base] : [])
    if (!own.length) return false
    return !repo.pulls.some((p) => p.headRef === name && p.headRepo === `${repo.owner}/${repo.name}`)
  })
}
