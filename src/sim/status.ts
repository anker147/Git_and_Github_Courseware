import { commitOf, hashBytes, treeOf } from './objects'
import { IgnoreRules } from './ignore'
import { utf8 } from './sha1'
import { logOrder } from './dag'
import type { ConflictEntry, Folder, Oid, Repo } from './types'

export const HEADS = 'refs/heads/'
export const TAGS = 'refs/tags/'
export const REMOTES = 'refs/remotes/'

export type UnmergedKind = 'UU' | 'AA' | 'DU' | 'UD' | 'AU' | 'UA'

export interface Entry {
  path: string
  code: 'M' | 'A' | 'D' | 'R'
  from?: string
  kind?: UnmergedKind
}

export interface UpstreamInfo {
  remote: string
  branch: string
  oid: Oid | null
  ahead: number
  behind: number
}

export interface Status {
  branch: string | null
  detached: Oid | null
  unborn: boolean
  upstream: UpstreamInfo | null
  staged: Entry[]
  unstaged: Entry[]
  untracked: string[]
  unmerged: Entry[]
  inMerge: boolean
  inRebase: boolean
}

export function branchName(repo: Repo): string | null {
  return repo.headRef?.startsWith(HEADS) ? repo.headRef.slice(HEADS.length) : null
}

export function headOid(repo: Repo): Oid | null {
  return repo.headRef ? (repo.refs[repo.headRef] ?? null) : repo.headOid
}

export function headCommit(repo: Repo) {
  const oid = headOid(repo)
  return oid ? commitOf(repo, oid) : null
}

export function headTree(repo: Repo): Record<string, Oid> {
  const c = headCommit(repo)
  return c ? treeOf(repo, c.tree) : {}
}

const byPath = (a: Entry, b: Entry) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)

export const UNMERGED_LABEL: Record<UnmergedKind, string> = {
  UU: 'both modified',
  AA: 'both added',
  AU: 'added by us',
  UA: 'added by them',
  DU: 'deleted by us',
  UD: 'deleted by them',
}

export function unmergedKind(c: ConflictEntry): UnmergedKind {
  if (c.ours && c.theirs) return c.base ? 'UU' : 'AA'
  if (c.ours && !c.base) return 'AU'
  if (c.theirs && !c.base) return 'UA'
  return c.ours ? 'UD' : 'DU'
}

export const blobId = (text: string): Oid => hashBytes('blob', utf8(text))

export function statusOf(repo: Repo, folder: Folder): Status {
  const base = headTree(repo)
  const idx = repo.index
  const branch = branchName(repo)
  const staged: Entry[] = []
  const unstaged: Entry[] = []
  const untracked: string[] = []
  const unmerged: Entry[] = []

  const gone: [string, Oid][] = []
  const fresh: [string, Oid][] = []
  for (const [path, oid] of Object.entries(base)) if (!(path in idx)) gone.push([path, oid])
  // 冲突中的文件在真实 Git 的 index 里是 1/2/3 三个阶段，没有第 0 阶段，所以不会出现在「待提交」里
  for (const [path, oid] of Object.entries(idx)) {
    if (repo.conflicts[path]) continue
    if (!(path in base)) fresh.push([path, oid])
    else if (base[path] !== oid) staged.push({ path, code: 'M' })
  }
  for (const [path, oid] of gone) {
    const hit = fresh.find(([, o]) => o === oid)
    if (hit) {
      fresh.splice(fresh.indexOf(hit), 1)
      staged.push({ path: hit[0], code: 'R', from: path })
    } else staged.push({ path, code: 'D' })
  }
  for (const [path] of fresh) staged.push({ path, code: 'A' })
  staged.sort(byPath)

  const ignore = new IgnoreRules(folder.files)
  const paths = new Set([...Object.keys(idx), ...Object.keys(folder.files)])
  for (const path of paths) {
    const c = repo.conflicts[path]
    if (c) {
      unmerged.push({ path, code: 'M', kind: unmergedKind(c) })
      continue
    }
    const i = idx[path]
    const w = folder.files[path]
    if (i === undefined) {
      if (!ignore.ignored(path)) untracked.push(path)
    } else if (w === undefined) unstaged.push({ path, code: 'D' })
    else if (blobId(w) !== i) unstaged.push({ path, code: 'M' })
  }
  unstaged.sort(byPath)
  untracked.sort()
  unmerged.sort(byPath)

  // 整个目录都没被跟踪时，像真实 Git 一样只显示目录名
  const collapsed: string[] = []
  for (const p of untracked) {
    const slash = p.indexOf('/')
    if (slash === -1) {
      collapsed.push(p)
      continue
    }
    const dir = p.slice(0, slash)
    if (collapsed.includes(`${dir}/`)) continue
    if (Object.keys(idx).some((k) => k.startsWith(`${dir}/`))) collapsed.push(p)
    else collapsed.push(`${dir}/`)
  }

  let upstream: UpstreamInfo | null = null
  const up = branch ? repo.upstreams[branch] : undefined
  if (branch && up) {
    const oid = repo.refs[`${REMOTES}${up.remote}/${up.branch}`] ?? null
    const head = headOid(repo)
    upstream = {
      remote: up.remote,
      branch: up.branch,
      oid,
      ahead: head && oid ? logOrder(repo, [head], [oid]).length : 0,
      behind: head && oid ? logOrder(repo, [oid], [head]).length : 0,
    }
  }
  return {
    branch,
    detached: branch ? null : headOid(repo),
    unborn: !headOid(repo),
    upstream,
    staged,
    unstaged,
    untracked: collapsed,
    unmerged,
    inMerge: repo.merge !== null,
    inRebase: repo.rebase !== null,
  }
}

/** 工作区里某个文件相对 index 是否有未暂存的改动（含被删除）。 */
export function isDirty(repo: Repo, folder: Folder, path: string): boolean {
  const w = folder.files[path]
  const i = repo.index[path]
  if (w === undefined) return i !== undefined
  return i === undefined || blobId(w) !== i
}

export const allBranches = (repo: Repo): string[] => Object.keys(repo.refs).filter((r) => r.startsWith(HEADS)).map((r) => r.slice(HEADS.length)).sort()
