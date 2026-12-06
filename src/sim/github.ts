import { ancestors, logOrder } from './dag'
import { diffTrees, type FileDiff } from './diff'
import { mergeTrees } from './merge'
import { commitOf, putBlob, putCommit, treeOf, writeTree } from './objects'
import type { GhComment, GhIssue, GhPull, GhRepo, GhReview, GhReviewState, GitObject, Oid, Signature, World } from './types'

export type ObjectSink = { objects: Record<Oid, GitObject> }
export type MergeStrategy = 'merge' | 'squash' | 'rebase'

/** 面向用户的错误：界面直接把 message 显示出来。 */
export class GhError extends Error {}

export const ghKey = (owner: string, name: string): string => `${owner}/${name}`
export const ghWeb = (r: GhRepo): string => `https://github.com/${r.owner}/${r.name}`
export const ghUrl = (r: GhRepo): string => `${ghWeb(r)}.git`
export const branchRef = (name: string): string => `refs/heads/${name}`

export function parseGhUrl(url: string): string | null {
  const m = url.trim().match(/^(?:https?:\/\/(?:www\.)?github\.com\/|git@github\.com:)([^/\s]+)\/([^/\s#?]+?)(?:\.git)?\/?$/)
  return m ? ghKey(m[1], m[2]) : null
}

export const ghFind = (w: World, url: string): GhRepo | null => {
  const key = parseGhUrl(url)
  return key ? (w.github.repos[key] ?? null) : null
}

export const ghCanPush = (w: World, repo: GhRepo): boolean => repo.owner === w.github.me || repo.collaborators.includes(w.github.me)

export const ghBranches = (repo: GhRepo): string[] =>
  Object.keys(repo.refs)
    .filter((r) => r.startsWith('refs/heads/'))
    .map((r) => r.slice('refs/heads/'.length))
    .sort()

export const ghTip = (repo: GhRepo, branch: string): Oid | null => repo.refs[branchRef(branch)] ?? null

export const ghCommits = (repo: GhRepo, branch: string): Oid[] => {
  const tip = ghTip(repo, branch)
  return tip ? logOrder(repo, [tip]) : []
}

export function ghSignature(w: World, login: string, time: number, tz: string): Signature {
  const actor = w.github.users[login]
  return { name: actor?.name ?? login, email: `${login}@users.noreply.github.com`, time, tz }
}

/** 在远程仓库的某个分支上直接产生一个提交（网页端操作、队友推送、场景预设都用它）。 */
export function ghWrite(w: World, repo: GhRepo, branch: string, message: string, changes: Record<string, string | null>, author: string, time: number, tz: string): Oid {
  const tip = ghTip(repo, branch)
  const files = tip && commitOf(repo, tip) ? treeOf(repo, commitOf(repo, tip)!.tree) : {}
  for (const [p, content] of Object.entries(changes)) {
    if (content === null) delete files[p]
    else files[p] = putBlob(repo, content)
  }
  const tree = writeTree(repo, files)
  const oid = putCommit(repo, { tree, parents: tip ? [tip] : [], message, author: ghSignature(w, author, time, tz) })
  repo.refs[branchRef(branch)] = oid
  repo.pushedAt = time
  return oid
}

/** 把 starts 可达的对象复制到另一个对象库，返回复制的对象个数。 */
export function ghCopyReachable(src: ObjectSink, dst: ObjectSink, starts: Oid[]): number {
  const had = new Set(Object.keys(dst.objects))
  const done = new Set<Oid>()
  let count = 0
  const copyBlob = (oid: Oid) => {
    if (had.has(oid) || done.has(oid)) return
    done.add(oid)
    const o = src.objects[oid]
    if (o) {
      dst.objects[oid] = o
      count++
    }
  }
  const copyTree = (oid: Oid) => {
    if (had.has(oid) || done.has(oid)) return
    done.add(oid)
    const o = src.objects[oid]
    if (!o) return
    dst.objects[oid] = o
    count++
    if (o.type === 'tree') for (const e of o.entries) {
      if (e.mode === '40000') copyTree(e.oid)
      else copyBlob(e.oid)
    }
  }
  const stack = [...starts]
  while (stack.length) {
    const oid = stack.pop() as Oid
    if (done.has(oid) || had.has(oid)) continue
    const c = commitOf(src, oid)
    if (!c) continue
    done.add(oid)
    dst.objects[oid] = c
    count++
    copyTree(c.tree)
    stack.push(...c.parents)
  }
  return count
}

/** 估算对象体积（字节），用于 push / clone 时的传输进度输出。 */
export function objectBytes(o: GitObject): number {
  if (o.type === 'blob') return new TextEncoder().encode(o.data).length
  if (o.type === 'tree') return 40 + o.entries.reduce((s, e) => s + e.name.length + 28, 0)
  return 180 + new TextEncoder().encode(o.message).length + o.parents.length * 48
}

export function ghCreateRepo(w: World, input: { name: string; description: string; isPrivate: boolean; withReadme: boolean }, time: number, tz: string): GhRepo {
  const name = input.name.trim()
  if (!/^[A-Za-z0-9_.-]{1,100}$/.test(name)) throw new GhError('仓库名只能使用字母、数字和 - _ .')
  if (name === '.') throw new GhError('仓库名不能是 .')
  const key = ghKey(w.github.me, name)
  if (w.github.repos[key]) throw new GhError('你已经有一个同名仓库了，换一个名字')
  const repo: GhRepo = {
    owner: w.github.me,
    name,
    description: input.description.trim(),
    isPrivate: input.isPrivate,
    at: time,
    pushedAt: 0,
    refs: {},
    objects: {},
    defaultBranch: 'main',
    stars: { base: 0, me: false },
    forks: 0,
    issues: [],
    pulls: [],
    nextNumber: 1,
    collaborators: [w.github.me],
  }
  w.github.repos[key] = repo
  if (input.withReadme) ghWrite(w, repo, 'main', 'Initial commit', { 'README.md': `# ${name}\n\n${input.description.trim()}\n` }, w.github.me, time, tz)
  return repo
}

export function ghCreateIssue(w: World, repo: GhRepo, title: string, body: string, time: number): GhIssue {
  const issue: GhIssue = { number: repo.nextNumber++, title: title.trim(), body: body.trim(), author: w.github.me, state: 'open', at: time, comments: [] }
  repo.issues.push(issue)
  return issue
}

export function ghSetIssueState(repo: GhRepo, number: number, state: 'open' | 'closed'): GhIssue | null {
  const issue = repo.issues.find((i) => i.number === number)
  if (issue) issue.state = state
  return issue ?? null
}

export function ghComment(w: World, target: GhIssue | GhPull, body: string, author: string, time: number): GhComment {
  const comment: GhComment = { id: w.github.nextComment++, author, body: body.trim(), at: time }
  target.comments.push(comment)
  return comment
}

export interface PrInput {
  title: string
  body: string
  author: string
  headRepo: string
  headRef: string
  baseRepo: string
  baseRef: string
}

/** head 历史里第一个同时存在于 base 历史中的提交，即双方的公共祖先。 */
export function ghMergeBase(head: GhRepo, base: GhRepo, headOid: Oid, baseOid: Oid): Oid | null {
  const inBase = ancestors(base, [baseOid])
  for (const oid of logOrder(head, [headOid])) if (inBase.has(oid)) return oid
  return null
}

export function ghPrCommits(w: World, pull: GhPull): Oid[] {
  const head = w.github.repos[pull.headRepo]
  const base = w.github.repos[pull.baseRepo]
  const h = ghTip(head, pull.headRef)
  if (!h) return []
  const b = ghTip(base, pull.baseRef)
  if (!b) return logOrder(head, [h])
  const mb = ghMergeBase(head, base, h, b)
  return mb ? logOrder(head, [h], [mb]) : logOrder(head, [h])
}

export function ghPrFiles(w: World, pull: GhPull): FileDiff[] {
  const head = w.github.repos[pull.headRepo]
  const base = w.github.repos[pull.baseRepo]
  const h = ghTip(head, pull.headRef)
  const b = ghTip(base, pull.baseRef)
  if (!h || !b) return []
  const mb = ghMergeBase(head, base, h, b)
  const treeAt = (store: GhRepo, oid: Oid | null) => (oid && commitOf(store, oid) ? treeOf(store, commitOf(store, oid)!.tree) : {})
  return diffTrees(treeAt(head, mb), treeAt(head, h), head)
}

/** 试算一次三方合并，判断 PR 能不能直接合并。 */
export function ghPrMergeable(w: World, pull: GhPull): boolean {
  const base = w.github.repos[pull.baseRepo]
  const head = w.github.repos[pull.headRepo]
  const h = ghTip(head, pull.headRef)
  const b = ghTip(base, pull.baseRef)
  if (!h || !b) return false
  const mb = ghMergeBase(head, base, h, b)
  const treeAt = (store: GhRepo, oid: Oid | null) => (oid && commitOf(store, oid) ? treeOf(store, commitOf(store, oid)!.tree) : {})
  const scratch: ObjectSink = { objects: Object.assign(Object.create(base.objects) as Record<Oid, GitObject>, head.objects) }
  const merged = mergeTrees(scratch, treeAt(head, mb), treeAt(base, b), treeAt(head, h), pull.baseRef, pull.headRef)
  return !merged.conflicted
}

export function ghCreatePull(w: World, input: PrInput, time: number): GhPull {
  const base = w.github.repos[input.baseRepo]
  const head = w.github.repos[input.headRepo]
  if (!base || !head) throw new GhError('仓库不存在')
  if (!ghTip(head, input.headRef) || !ghTip(base, input.baseRef)) throw new GhError('要比较的分支不存在，先把分支 push 上去')
  const dup = base.pulls.find((p) => p.state === 'open' && p.headRepo === input.headRepo && p.headRef === input.headRef && p.baseRef === input.baseRef)
  if (dup) throw new GhError(`已经有一个 PR（#${dup.number}）在比较这两个分支了`)
  const commits = ghPrCommits(w, { ...input, state: 'open', number: 0, comments: [], reviews: [], checks: 'pending', at: time })
  if (!commits.length) throw new GhError('两个分支之间没有差异，没什么可合并的')
  const pull: GhPull = {
    number: base.nextNumber++,
    title: input.title.trim(),
    body: input.body.trim(),
    author: input.author,
    headRepo: input.headRepo,
    headRef: input.headRef,
    baseRepo: input.baseRepo,
    baseRef: input.baseRef,
    state: 'open',
    at: time,
    comments: [],
    reviews: [],
    checks: 'pending',
  }
  base.pulls.push(pull)
  return pull
}

export function ghMergePull(w: World, key: string, number: number, strategy: MergeStrategy, time: number, tz: string): GhPull {
  const repo = w.github.repos[key]
  const pull = repo?.pulls.find((p) => p.number === number)
  if (!repo || !pull) throw new GhError('找不到这个 PR')
  if (pull.state !== 'open') throw new GhError('这个 PR 已经关闭或合并了')
  if (pull.checks !== 'pass') throw new GhError('检查还没通过，稍等一下再合并')
  const head = w.github.repos[pull.headRepo]
  const headOid = ghTip(head, pull.headRef)
  const baseOid = ghTip(repo, pull.baseRef)
  if (!headOid || !baseOid) throw new GhError('分支已经不存在了')
  if (head !== repo) ghCopyReachable(head, repo, [headOid])
  const mb = ghMergeBase(head, repo, headOid, baseOid)
  const treeAt = (oid: Oid | null) => (oid && commitOf(repo, oid) ? treeOf(repo, commitOf(repo, oid)!.tree) : {})
  const merged = mergeTrees(repo, treeAt(mb), treeAt(baseOid), treeAt(headOid), pull.baseRef, pull.headRef)
  if (merged.conflicted) throw new GhError('两个分支有冲突，不能直接合并')
  const me = ghSignature(w, w.github.me, time, tz)
  let newOid: Oid
  if (strategy === 'merge') {
    newOid = putCommit(repo, { tree: writeTree(repo, merged.files), parents: [baseOid, headOid], message: `Merge pull request #${number} from ${head.owner}/${pull.headRef}\n\n${pull.title}`, author: me })
  } else if (strategy === 'squash') {
    newOid = putCommit(repo, { tree: writeTree(repo, merged.files), parents: [baseOid], message: `${pull.title} (#${number})`, author: me })
  } else {
    let tip = baseOid
    for (const oid of [...ghPrCommits(w, pull)].reverse()) {
      const src = commitOf(repo, oid)
      if (!src) continue
      const step = mergeTrees(repo, treeAt(src.parents[0] ?? null), treeAt(tip), treeOf(repo, src.tree), pull.baseRef, pull.headRef)
      tip = putCommit(repo, { tree: writeTree(repo, step.files), parents: [tip], message: src.message, author: src.author, committer: me })
    }
    newOid = tip
  }
  repo.refs[branchRef(pull.baseRef)] = newOid
  repo.pushedAt = time
  pull.state = 'merged'
  pull.mergedAt = time
  pull.mergeStrategy = strategy
  return pull
}

export function ghClosePull(repo: GhRepo, number: number): GhPull | null {
  const pull = repo.pulls.find((p) => p.number === number)
  if (pull && pull.state === 'open') pull.state = 'closed'
  return pull ?? null
}

export function ghReview(w: World, repo: GhRepo, number: number, state: GhReviewState, body: string, author: string, time: number): GhReview {
  const pull = repo.pulls.find((p) => p.number === number)
  if (!pull) throw new GhError('找不到这个 PR')
  const review: GhReview = { id: w.github.nextComment++, author, state, body: body.trim(), at: time }
  pull.reviews.push(review)
  if (body.trim()) pull.comments.push({ id: w.github.nextComment++, author, body: body.trim(), at: time })
  return review
}

export function ghFinishChecks(repo: GhRepo, number: number): void {
  const pull = repo.pulls.find((p) => p.number === number)
  if (pull && pull.state === 'open') pull.checks = 'pass'
}

export function ghDeleteBranch(repo: GhRepo, branch: string): void {
  delete repo.refs[branchRef(branch)]
}

export function ghFork(w: World, key: string, time: number): GhRepo {
  const src = w.github.repos[key]
  if (!src) throw new GhError('仓库不存在')
  if (src.owner === w.github.me) throw new GhError('这是你自己的仓库，不需要 fork')
  const mine = ghKey(w.github.me, src.name)
  if (w.github.repos[mine]) throw new GhError('你已经 fork 过这个仓库了')
  const fork: GhRepo = {
    ...src,
    owner: w.github.me,
    objects: { ...src.objects },
    refs: { ...src.refs },
    stars: { base: 0, me: false },
    forks: 0,
    issues: [],
    pulls: [],
    collaborators: [w.github.me],
    forkedFrom: key,
    at: time,
  }
  src.forks++
  w.github.repos[mine] = fork
  return fork
}

/** GitHub 界面上的相对时间：just now、5 minutes ago、yesterday、2 weeks ago。 */
export function humanTime(now: number, t: number): string {
  const s = Math.max(0, now - t)
  if (s < 45) return 'just now'
  const min = Math.round(s / 60)
  if (min < 60) return `${Math.max(1, min)} minute${min === 1 ? '' : 's'} ago`
  const h = Math.round(min / 60)
  if (h < 24) return `${h} hour${h === 1 ? '' : 's'} ago`
  const d = Math.round(h / 24)
  if (d === 1) return 'yesterday'
  if (d < 30) return `${d} days ago`
  if (d < 365) {
    const mo = Math.round(d / 30)
    return `${mo} month${mo === 1 ? '' : 's'} ago`
  }
  const y = Math.round(d / 365)
  return `${y} year${y === 1 ? '' : 's'} ago`
}
