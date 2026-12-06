import { commitOf, treeOf } from './objects'
import { upstreamOf } from './refs'
import { REMOTES, statusOf, type Entry } from './status'
import type { Folder, Oid, Repo, Tone } from './types'

export type Area = 'work' | 'stage' | 'repo' | 'remote'

export const AREAS: readonly Area[] = ['work', 'stage', 'repo', 'remote'] as const

export const AREA_META: Record<Area, { name: string; en: string; hint: string }> = {
  work: { name: '工作区', en: 'Working Directory', hint: '你正在编辑的文件' },
  stage: { name: '暂存区', en: 'Staging Area', hint: 'git add 之后，准备进入下一次提交' },
  repo: { name: '本地仓库', en: 'Repository', hint: 'git commit 之后，已经存档' },
  remote: { name: '远程', en: 'Remote', hint: 'git push 之后，GitHub 上也有了一份' },
}

export interface FileSpot {
  path: string
  /** 这个文件的最新版本现在停在哪个区域 */
  area: Area
  /** 它已经走过的区域：旧版本留在后面，随时可以找回 */
  trail: Area[]
  tag: string
  tone: Tone
}

export interface AreaModel {
  files: FileSpot[]
  /** 每个区域里各停着几个文件 */
  counts: Record<Area, number>
  branch: string | null
  detached: Oid | null
  unborn: boolean
  /** 当前分支的本地提交数，以及相对上游领先、落后多少 */
  ahead: number
  behind: number
  /** 上游分支，形如 origin/main；没有建立跟踪关系时为 null */
  upstream: string | null
  merging: boolean
  rebasing: boolean
  conflicts: number
}

/**
 * 四区域流向图的数据：每个文件只有一张卡片，停在「最新版本所在的位置」。
 * 位置规则和 git status 一致：没暂存的在工作区，暂存的在暂存区，提交后在本地仓库，推上去后在远程。
 */
export function areaModel(repo: Repo | null, folder: Folder): AreaModel {
  const st = repo ? statusOf(repo, folder) : null
  const up = repo ? upstreamOf(repo) : null
  const remoteOid = repo && up ? (repo.refs[`${REMOTES}${up.remote}/${up.branch}`] ?? null) : null
  const remoteCommit = remoteOid ? commitOf(repo as Repo, remoteOid) : null
  // 远程跟踪分支对应的那份文件快照
  const remoteTree = repo && remoteCommit ? treeOf(repo, remoteCommit.tree) : {}
  const find = (list: Entry[], path: string) => list.find((e) => e.path === path)
  const files: FileSpot[] = []
  const paths = new Set<string>()
  if (repo) {
    if (st) for (const e of st.staged) paths.add(e.path)
    if (st) for (const e of st.unstaged) paths.add(e.path)
    if (st) for (const e of st.unmerged) paths.add(e.path)
    if (st) for (const p of st.untracked) paths.add(p)
    for (const p of Object.keys(repo.index)) paths.add(p)
  }
  for (const p of Object.keys(folder.files)) paths.add(p)

  for (const path of paths) {
    const unmerged = st && find(st.unmerged, path)
    const unstaged = st && find(st.unstaged, path)
    const staged = st && find(st.staged, path)
    const tracked = !!repo && repo.index[path] !== undefined
    if (unmerged) {
      files.push({ path, area: 'work', trail: [], tag: '冲突', tone: 'err' })
    } else if (unstaged) {
      files.push({ path, area: 'work', trail: tracked ? ['stage'] : [], tag: unstaged.code === 'D' ? '已删除' : '已修改', tone: 'del' })
    } else if (staged) {
      const label = staged.code === 'A' ? '新建' : staged.code === 'D' ? '删除' : staged.code === 'R' ? '改名' : '已暂存'
      files.push({ path, area: 'stage', trail: folder.files[path] === undefined ? [] : ['work'], tag: label, tone: 'add' })
    } else if (!tracked) {
      files.push({ path, area: 'work', trail: [], tag: '未跟踪', tone: 'del' })
    } else if (up && remoteTree[path] === repo!.index[path]) {
      files.push({ path, area: 'remote', trail: ['work', 'stage', 'repo'], tag: '已同步', tone: 'ok' })    } else {
      files.push({ path, area: 'repo', trail: ['work', 'stage'], tag: '已提交', tone: 'ok' })
    }
  }
  files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
  const counts: Record<Area, number> = { work: 0, stage: 0, repo: 0, remote: 0 }
  for (const f of files) counts[f.area]++
  return {
    files,
    counts,
    branch: st?.branch ?? null,
    detached: st?.detached ?? null,
    unborn: st?.unborn ?? false,
    ahead: st?.upstream?.ahead ?? 0,
    behind: st?.upstream?.behind ?? 0,
    upstream: up ? `${up.remote}/${up.branch}` : null,
    merging: !!repo?.merge,
    rebasing: !!repo?.rebase,
    conflicts: st?.unmerged.length ?? 0,
  }
}
