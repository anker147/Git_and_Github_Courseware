import { takeFlag, takeOpt } from '../args'
import { logOrder, topoOrder } from '../dag'
import { fail, ok, treeAt, type Handler } from '../cmd'
import { diffTrees, formatStat, formatUnified } from '../diff'
import { commitHeader } from '../format'
import { asciiGraph } from '../graph'
import { commitOf, firstLine, putBlob } from '../objects'
import { decorationString, resolveRev, short } from '../refs'
import { branchName, headOid, headTree } from '../status'
import type { Line, Oid } from '../types'

type C = Parameters<Handler>[0]

const noCommits = (c: C) => {
  const name = branchName(c.repo!) ?? 'main'
  return fail([`fatal: your current branch '${name}' does not have any commits yet`], '这个分支还没有任何提交：先 git add，再 git commit')
}

/** 一个提交相对它第一个父提交的补丁。 */
const patchOf = (c: C, oid: Oid, stat: boolean): Line[] => {
  const r = c.repo!
  const cm = commitOf(r, oid)!
  const fds = diffTrees(treeAt(r, cm.parents[0] ?? null), treeAt(r, oid), r)
  return stat ? formatStat(fds) : fds.flatMap((fd) => formatUnified(fd))
}

// 空行也要带上前缀（真实 Git 的空行是「| 」这样带尾随空格的），差分测试按原样比对
const withPrefix = (l: Line, prefix: string): Line => {
  if (!prefix) return l
  if (typeof l === 'string') return prefix + l
  return Array.isArray(l) ? [{ t: prefix }, ...l] : [{ t: prefix }, l]
}

export const log: Handler = (c, args) => {
  const r = c.repo!
  const oneline = takeFlag(args, '--oneline')
  const graph = takeFlag(args, '--graph')
  const all = takeFlag(args, '--all')
  const patch = takeFlag(args, '-p', '--patch')
  const stat = takeFlag(args, '--stat')
  const numeric = args.map((a, i) => ({ a, i })).find(({ a }) => /^-\d+$/.test(a))
  if (numeric) args.splice(numeric.i, 1)
  const limit = Number(takeOpt(args, '-n', '--max-count') ?? numeric?.a.slice(1) ?? 0) || 0
  const bad = args.find((a) => a.startsWith('-'))
  if (bad) return fail([`error: unknown option '${bad}'`], '模拟器只支持最常用的选项')

  const starts: Oid[] = []
  if (args.length) {
    for (const spec of args) {
      const oid = resolveRev(r, spec)
      if (!oid) return fail([`fatal: ambiguous argument '${spec}': unknown revision or path not in the working tree.`], `找不到叫 ${spec} 的分支或提交`)
      starts.push(oid)
    }
  } else if (all) {
    // 与真实 Git 相同：先按引用名排序列出所有引用，最后是 HEAD
    const seen = new Set<Oid>()
    for (const ref of Object.keys(r.refs).sort()) {
      const oid = r.refs[ref]
      if (r.objects[oid]?.type !== 'commit' || seen.has(oid)) continue
      seen.add(oid)
      starts.push(oid)
    }
    const h = headOid(r)
    if (h && !seen.has(h)) starts.push(h)
  } else {
    const h = headOid(r)
    if (!h) return noCommits(c)
    starts.push(h)
  }
  let order = graph ? topoOrder(r, starts) : logOrder(r, starts)
  if (limit > 0) order = order.slice(0, limit)
  if (!order.length) return noCommits(c)

  const out: Line[] = []
  const rows = graph ? asciiGraph(order, (oid) => commitOf(r, oid)?.parents ?? []) : null
  const tail = `提交历史（新到旧），共 ${order.length} 条`
  if (oneline) {
    const line = (oid: Oid, prefix: string): Line => [{ t: `${prefix}${short(oid)}`, c: 'hi' }, { t: decorationString(r, oid), c: 'warn' }, ` ${firstLine(commitOf(r, oid)!.message)}`]
    if (rows) {
      for (const row of rows) out.push(row.oid ? line(row.oid, row.text) : row.text)
    } else for (const oid of order) out.push(line(oid, ''))
    return ok(out, graph ? `${tail}；竖线是分支，斜线是分叉与合并` : tail)
  }

  // first 是 commit 那一行用的字符画（带 *），其余行沿用后面车道的前缀
  const emit = (oid: Oid, prefix: string, first = prefix) => {
    const cm = commitOf(r, oid)!
    commitHeader(r, oid).forEach((l, i) => out.push(withPrefix(l, i === 0 ? first : prefix)))
    if (cm.parents.length < 2 && (patch || stat)) for (const l of patchOf(c, oid, stat)) out.push(withPrefix(l, prefix))
  }
  if (rows) {
    rows.forEach((row, i) => {
      if (!row.oid) {
        out.push(row.text)
        return
      }
      emit(row.oid, row.cont ?? '', row.text)
      if (i < rows.length - 1) out.push(row.cont ?? '')
    })
    return ok(out, `${tail}；竖线是分支，斜线是分叉与合并`)
  }
  order.forEach((oid, i) => {
    emit(oid, '')
    if (i < order.length - 1) out.push('')
  })
  return ok(out, `${tail}。每条记录都有唯一的提交 ID、作者、时间和说明`)
}

/** 工作区的「虚拟快照」：已跟踪文件按磁盘上的实际内容取 blob id，被删的文件不出现。 */
function worktreeTree(c: C): Record<string, Oid> {
  const out: Record<string, Oid> = {}
  for (const path of Object.keys(c.repo!.index)) {
    const w = c.folder.files[path]
    if (w !== undefined) out[path] = putBlob(c.repo!, w)
  }
  return out
}

export const diff: Handler = (c, args) => {
  const r = c.repo!
  const staged = takeFlag(args, '--staged', '--cached')
  const stat = takeFlag(args, '--stat')
  const names = takeFlag(args, '--name-only')
  const pats: string[] = []
  const revs: string[] = []
  for (const a of args) {
    if (a.startsWith('-')) return fail([`error: unknown option '${a}'`], '模拟器只支持最常用的选项')
    if (revs.length < 2 && resolveRev(r, a)) revs.push(a)
    else pats.push(a.replace(/^\.\//, '').replace(/\/$/, ''))
  }
  let a: Record<string, Oid>
  let b: Record<string, Oid>
  if (staged) {
    a = headTree(r)
    b = { ...r.index }
  } else if (!revs.length) {
    a = { ...r.index }
    b = worktreeTree(c)
  } else if (revs.length === 1) {
    a = treeAt(r, resolveRev(r, revs[0]))
    b = worktreeTree(c)
  } else {
    a = treeAt(r, resolveRev(r, revs[0]))
    b = treeAt(r, resolveRev(r, revs[1]))
  }
  let fds = diffTrees(a, b, r)
  if (pats.length) fds = fds.filter((f) => pats.some((p) => f.path === p || f.path.startsWith(p + '/')))
  if (!fds.length) return ok([], '没有差异：两边的内容完全一样')
  if (names) return ok(fds.map((f) => f.path), `有 ${fds.length} 个文件不一样`)
  const out = stat ? formatStat(fds) : fds.flatMap((fd) => formatUnified(fd))
  return ok(out, staged ? '暂存区和上次提交之间的差异，这就是下一次提交会记录的内容' : '逐行差异：- 是删掉的行，+ 是新增的行')
}

export const show: Handler = (c, args) => {
  const r = c.repo!
  const stat = takeFlag(args, '--stat')
  const noPatch = takeFlag(args, '--no-patch', '-s')
  const spec = args.find((a) => !a.startsWith('-')) ?? 'HEAD'
  const bad = args.find((a) => a.startsWith('-'))
  if (bad) return fail([`error: unknown option '${bad}'`])
  const oid = resolveRev(r, spec)
  if (!oid) return fail([`fatal: ambiguous argument '${spec}': unknown revision or path not in the working tree.`], `找不到叫 ${spec} 的提交`)
  const out = commitHeader(r, oid)
  if (!noPatch && commitOf(r, oid)!.parents.length < 2) out.push('', ...patchOf(c, oid, stat))
  return ok(out, `提交 ${short(oid)} 的「存档卡」：谁、什么时候、为什么、改了哪些行`)
}
