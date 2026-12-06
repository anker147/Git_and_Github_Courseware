import { commitOf } from './objects'
import { HEADS, REMOTES, headOid } from './status'
import type { Oid, World } from './types'

/** 一次操作前后各拍一张「世界快照」，对比两张快照就能知道发生了什么，可视化据此做动画。 */
export interface Snapshot {
  cwd: string
  /** 当前分支名；分离头指针时是 HEAD */
  head: string | null
  headOid: Oid | null
  commits: Oid[]
  refs: Record<string, Oid>
  index: Record<string, Oid>
  files: Record<string, string>
  conflicts: string[]
  remotes: string[]
  upstreams: Record<string, { remote: string; branch: string }>
  merging: boolean
  rebasing: boolean
  stashes: number
  /** 每个文件夹里本地仓库的全部提交（clone 会把新仓库建在别的目录，所以要按目录分别记） */
  folders: Record<string, Oid[]>
  /** 每个远程仓库的引用表和全部提交 */
  gh: Record<string, Record<string, Oid>>
  ghCommits: Record<string, Oid[]>
  flags: Record<string, number>
}

export function takeSnapshot(w: World): Snapshot {
  const repo = w.folders[w.cwd].repo
  const gh: Snapshot['gh'] = {}
  const ghCommits: Snapshot['ghCommits'] = {}
  for (const [key, r] of Object.entries(w.github.repos)) {
    gh[key] = { ...r.refs }
    ghCommits[key] = Object.keys(r.objects).filter((k) => r.objects[k].type === 'commit')
  }
  return {
    cwd: w.cwd,
    head: repo ? (repo.headRef ? repo.headRef.slice(HEADS.length) : 'HEAD') : null,
    headOid: repo ? headOid(repo) : null,
    commits: repo ? Object.keys(repo.objects).filter((k) => repo.objects[k].type === 'commit') : [],
    folders: Object.fromEntries(Object.entries(w.folders).map(([path, f]) => [path, f.repo ? Object.keys(f.repo.objects).filter((k) => f.repo!.objects[k].type === 'commit') : []])),
    refs: repo ? { ...repo.refs } : {},
    index: repo ? { ...repo.index } : {},
    files: { ...w.folders[w.cwd].files },
    conflicts: repo ? Object.keys(repo.conflicts) : [],
    remotes: repo ? Object.keys(repo.remotes) : [],
    upstreams: repo ? JSON.parse(JSON.stringify(repo.upstreams)) as Snapshot['upstreams'] : {},
    merging: !!repo?.merge,
    rebasing: !!repo?.rebase,
    stashes: repo?.stashes.length ?? 0,
    gh,
    ghCommits,
    flags: { ...w.flags },
  }
}

export interface RemoteChange {
  key: string
  branch: string
  oid: Oid | null
  /** push 是你推上去的；fetch 是你拉下来的；edit 是 GitHub 网页或队友改的 */
  action: 'push' | 'fetch' | 'edit'
}

export interface SimEvents {
  /** 你在本地新产生的提交（commit、merge、rebase） */
  commits: Oid[]
  /** 从远程拿到的提交（fetch、pull、clone） */
  received: Oid[]
  head: { from: string | null; to: string | null } | null
  /** 本地分支和标签的移动 */
  moved: { ref: string; from: Oid | null; to: Oid | null }[]
  staged: string[]
  unstaged: string[]
  /** 内容被命令改写的工作区文件（checkout、merge、restore、stash 等） */
  rewritten: string[]
  conflict: string[]
  resolved: string[]
  remote: RemoteChange[]
  /** 远程跟踪分支的移动 */
  fetched: { ref: string; from: Oid | null; to: Oid | null }[]
  stash: 'push' | 'pop' | 'drop' | null
  dirChanged: boolean
  flags: Record<string, number>
}

/** 这条提交是 GitHub 上别人做的（队友推送、网页端合并），不是学习者在本机提交的。 */
const isGithubSide = (w: World, oid: Oid): boolean => {
  for (const f of Object.values(w.folders)) {
    const c = f.repo ? commitOf(f.repo, oid) : null
    if (c) return c.author.email.endsWith('@users.noreply.github.com') && c.author.name !== w.github.users[w.github.me]?.name
  }
  return false
}

export function diffSnapshots(w: World, b: Snapshot, a: Snapshot): SimEvents {
  const flags: Record<string, number> = {}
  for (const k of new Set([...Object.keys(b.flags), ...Object.keys(a.flags)])) {
    const d = (a.flags[k] ?? 0) - (b.flags[k] ?? 0)
    if (d) flags[k] = d
  }
  const onGithubBefore = new Set(Object.values(b.ghCommits).flat())
  const commits: Oid[] = []
  const received: Oid[] = []
  for (const [path, list] of Object.entries(a.folders)) {
    const had = new Set(b.folders[path] ?? [])
    for (const oid of list) {
      if (had.has(oid)) continue
      ;(onGithubBefore.has(oid) || isGithubSide(w, oid) ? received : commits).push(oid)
    }
  }
  const moved: SimEvents['moved'] = []
  const fetched: SimEvents['fetched'] = []
  for (const ref of new Set([...Object.keys(b.refs), ...Object.keys(a.refs)])) {
    const from = b.refs[ref] ?? null
    const to = a.refs[ref] ?? null
    if (from === to) continue
    const item = { ref, from, to }
    if (ref.startsWith(REMOTES)) fetched.push(item)
    else moved.push(item)
  }
  const staged: string[] = []
  const unstaged: string[] = []
  for (const path of new Set([...Object.keys(b.index), ...Object.keys(a.index)])) {
    if (b.index[path] === a.index[path]) continue
    ;(a.index[path] === undefined ? unstaged : staged).push(path)
  }
  const rewritten = [...new Set([...Object.keys(b.files), ...Object.keys(a.files)])].filter((p) => b.cwd === a.cwd && b.files[p] !== a.files[p])
  const wasConflict = new Set(b.conflicts)
  const nowConflict = new Set(a.conflicts)
  const remote: RemoteChange[] = []
  for (const [key, refs] of Object.entries(a.gh)) {
    const before = b.gh[key] ?? {}
    for (const branch of new Set([...Object.keys(before), ...Object.keys(refs)])) {
      const from = before[branch] ?? null
      const to = refs[branch] ?? null
      if (from === to) continue
      remote.push({ key, branch, oid: to, action: (flags.push ?? 0) > 0 ? 'push' : (flags.clone ?? 0) > 0 ? 'fetch' : 'edit' })
    }
  }
  return {
    commits,
    received,
    head: b.head === a.head && b.headOid === a.headOid ? null : { from: b.head, to: a.head },
    moved,
    staged,
    unstaged,
    rewritten,
    conflict: a.conflicts.filter((p) => !wasConflict.has(p)),
    resolved: b.conflicts.filter((p) => !nowConflict.has(p)),
    remote,
    fetched,
    stash: a.stashes > b.stashes ? 'push' : a.stashes < b.stashes ? ((flags.stashPop ?? 0) > 0 ? 'pop' : 'drop') : null,
    dirChanged: b.cwd !== a.cwd,
    flags,
  }
}
