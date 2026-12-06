import { diffLines, splitLines } from './diff'
import { blobData, putBlob } from './objects'
import type { ConflictEntry, ObjectStore, Oid } from './types'

interface Hunk {
  /** base 中被替换的区间 [s, e) */
  s: number
  e: number
  /** 对应 other 中的区间 [ns, ne) */
  ns: number
  ne: number
}

function changeHunks(base: string[], other: string[]): Hunk[] {
  const out: Hunk[] = []
  let cur: Hunk | null = null
  for (const op of diffLines(base, other)) {
    if (op.type === ' ') {
      cur = null
      continue
    }
    if (!cur) {
      cur = { s: op.a, e: op.a, ns: op.b, ne: op.b }
      out.push(cur)
    }
    if (op.type === '-') cur.e = op.a + 1
    else cur.ne = op.b + 1
  }
  return out
}

// 与真实 Git 相同：两处改动只要首尾相接（中间没有共同的行）就算撞在一起，会触发冲突；
// 纯插入的 hunk 长度为 0，同样按「位置相同或紧邻」判断
const overlaps = (a: { s: number; e: number }, b: { s: number; e: number }): boolean => a.s <= b.e && b.s <= a.e

interface Region {
  s: number
  e: number
  o: Hunk[]
  t: Hunk[]
}

function regions(ho: Hunk[], ht: Hunk[]): Region[] {
  const out: Region[] = []
  let i = 0
  let j = 0
  while (i < ho.length || j < ht.length) {
    const pickO = j >= ht.length || (i < ho.length && ho[i].s <= ht[j].s)
    const first = pickO ? ho[i++] : ht[j++]
    const r: Region = { s: first.s, e: first.e, o: [], t: [] }
    const add = (h: Hunk, which: 'o' | 't') => {
      r[which].push(h)
      r.s = Math.min(r.s, h.s)
      r.e = Math.max(r.e, h.e)
    }
    add(first, pickO ? 'o' : 't')
    for (let grew = true; grew; ) {
      grew = false
      if (i < ho.length && overlaps(r, ho[i])) {
        add(ho[i++], 'o')
        grew = true
      }
      if (j < ht.length && overlaps(r, ht[j])) {
        add(ht[j++], 't')
        grew = true
      }
    }
    out.push(r)
  }
  return out
}

const sameLines = (a: string[], b: string[]) => a.length === b.length && a.every((l, i) => l === b[i])

/** 三方合并单个文件；两边改了同一处时用 Git 的冲突标记标出来。 */
export function mergeText(baseText: string | null, ours: string, theirs: string, labelTheirs: string): { text: string; conflict: boolean } {
  const base = baseText === null ? [] : splitLines(baseText)
  const o = splitLines(ours)
  const t = splitLines(theirs)
  const regs = regions(changeHunks(base, o), changeHunks(base, t))
  const out: string[] = []
  let conflict = false
  let bp = 0
  let op = 0
  let tp = 0
  for (const r of regs) {
    for (let k = bp; k < r.s; k++) out.push(base[k])
    op += r.s - bp
    tp += r.s - bp
    const range = (hs: Hunk[], pos: number): [number, number] => {
      if (!hs.length) return [pos, pos + (r.e - r.s)]
      const f = hs[0]
      const l = hs[hs.length - 1]
      return [f.ns + (r.s - f.s), l.ne - (l.e - r.e)]
    }
    const [oS, oE] = range(r.o, op)
    const [tS, tE] = range(r.t, tp)
    const oLines = o.slice(oS, oE)
    const tLines = t.slice(tS, tE)
    if (!r.t.length) out.push(...oLines)
    else if (!r.o.length) out.push(...tLines)
    else if (sameLines(oLines, tLines)) out.push(...oLines)
    else {
      conflict = true
      out.push('<<<<<<< HEAD', ...oLines, '=======', ...tLines, `>>>>>>> ${labelTheirs}`)
    }
    bp = r.e
    op = oE
    tp = tE
  }
  for (let k = bp; k < base.length; k++) out.push(base[k])
  return { text: out.length ? out.join('\n') + '\n' : '', conflict }
}

export interface TreeMerge {
  files: Record<string, Oid>
  conflicts: Record<string, ConflictEntry>
  messages: string[]
  conflicted: boolean
}

/** 三方合并整棵 tree；合并结果里的新 blob 会写进 store。 */
export function mergeTrees(store: ObjectStore, base: Record<string, Oid>, ours: Record<string, Oid>, theirs: Record<string, Oid>, labelOurs: string, labelTheirs: string): TreeMerge {
  const files: Record<string, Oid> = {}
  const conflicts: Record<string, ConflictEntry> = {}
  const messages: string[] = []
  const paths = new Set([...Object.keys(base), ...Object.keys(ours), ...Object.keys(theirs)])
  for (const path of paths) {
    const b = base[path]
    const o = ours[path]
    const t = theirs[path]
    if (o === t) {
      if (o !== undefined) files[path] = o
      continue
    }
    if (b === o) {
      if (t !== undefined) files[path] = t
      continue
    }
    if (b === t) {
      files[path] = o as Oid
      continue
    }
    // 两边都改了，且改得不一样
    if (o !== undefined && t !== undefined) {
      const merged = mergeText(b === undefined ? null : blobData(store, b), blobData(store, o), blobData(store, t), labelTheirs)
      files[path] = putBlob(store, merged.text)
      messages.push(`Auto-merging ${path}`)
      if (merged.conflict) messages.push(`CONFLICT (content): Merge conflict in ${path}`)
      if (merged.conflict) conflicts[path] = { base: b ?? null, ours: o, theirs: t }
      continue
    }
    if (o === undefined) {
      files[path] = t as Oid
      conflicts[path] = { base: b ?? null, ours: null, theirs: t as Oid }
      messages.push(`CONFLICT (modify/delete): ${path} deleted in ${labelOurs} and modified in ${labelTheirs}.  Version ${labelTheirs} of ${path} left in tree.`)
      continue
    }
    files[path] = o
    conflicts[path] = { base: b ?? null, ours: o, theirs: null }
    messages.push(`CONFLICT (modify/delete): ${path} deleted in ${labelTheirs} and modified in ${labelOurs}.  Version ${labelOurs} of ${path} left in tree.`)
  }
  return { files, conflicts, messages, conflicted: Object.keys(conflicts).length > 0 }
}

/** 把合并结果落到 index 和工作区：改动的文件写入新内容。 */
export function applyMerge(store: ObjectStore, repo: { index: Record<string, Oid>; conflicts: Record<string, ConflictEntry> }, folder: { files: Record<string, string> }, ours: Record<string, Oid>, merge: TreeMerge): void {
  repo.index = { ...merge.files }
  repo.conflicts = merge.conflicts
  for (const [path, oid] of Object.entries(merge.files)) {
    if (ours[path] !== oid) folder.files[path] = blobData(store, oid)
  }
  for (const path of Object.keys(ours)) if (!(path in merge.files)) delete folder.files[path]
}
