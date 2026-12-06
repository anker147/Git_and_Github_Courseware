import { blobData } from './objects'
import type { ObjectStore, Oid } from './types'

export type OpType = ' ' | '+' | '-'

export interface LineOp {
  type: OpType
  text: string
  a: number
  b: number
}

export function splitLines(s: string): string[] {
  if (s === '') return []
  const parts = s.split('\n')
  if (parts[parts.length - 1] === '') parts.pop()
  return parts
}

/** 行级 LCS 差异。文件很大时退化为「整段删除 + 整段新增」。 */
export function diffLines(a: string[], b: string[]): LineOp[] {
  const n = a.length
  const m = b.length
  if (n * m > 4_000_000) {
    const ops: LineOp[] = []
    for (let i = 0; i < n; i++) ops.push({ type: '-', text: a[i], a: i, b: 0 })
    for (let j = 0; j < m; j++) ops.push({ type: '+', text: b[j], a: n, b: j })
    return ops
  }
  const width = m + 1
  const lcs = new Int32Array((n + 1) * width)
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i * width + j] = a[i] === b[j] ? lcs[(i + 1) * width + j + 1] + 1 : Math.max(lcs[(i + 1) * width + j], lcs[i * width + j + 1])
    }
  }
  const ops: LineOp[] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      ops.push({ type: ' ', text: a[i], a: i, b: j })
      i++
      j++
    } else if (lcs[(i + 1) * width + j] >= lcs[i * width + j + 1]) {
      ops.push({ type: '-', text: a[i], a: i, b: j })
      i++
    } else {
      ops.push({ type: '+', text: b[j], a: i, b: j })
      j++
    }
  }
  while (i < n) {
    ops.push({ type: '-', text: a[i], a: i, b: j })
    i++
  }
  while (j < m) {
    ops.push({ type: '+', text: b[j], a: i, b: j })
    j++
  }
  return ops
}

export interface FileDiff {
  path: string
  /** 重命名时：旧路径 → 新路径 */
  from?: string
  a?: string
  b?: string
  aOid?: Oid
  bOid?: Oid
  ops: LineOp[]
  add: number
  del: number
}

export function fileDiff(path: string, a: string | undefined, b: string | undefined, aOid?: Oid, bOid?: Oid): FileDiff {
  const ops = a === b ? [] : diffLines(splitLines(a ?? ''), splitLines(b ?? ''))
  return { path, a, b, aOid, bOid, ops, add: count(ops, '+'), del: count(ops, '-') }
}

const count = (ops: LineOp[], type: OpType): number => {
  let n = 0
  for (const o of ops) if (o.type === type) n++
  return n
}

const short = (oid?: Oid) => (oid ? oid.slice(0, 7) : '0000000')

/** 两棵 tree 的差异；oid 相同的路径会被跳过，内容相同的重命名会被识别。 */
export function diffTrees(a: Record<string, Oid>, b: Record<string, Oid>, store: ObjectStore): FileDiff[] {
  const out: FileDiff[] = []
  const gone: [string, Oid][] = []
  const fresh: [string, Oid][] = []
  const paths = new Set([...Object.keys(a), ...Object.keys(b)])
  for (const path of paths) {
    if (a[path] === b[path]) continue
    if (!(path in b)) gone.push([path, a[path]])
    else if (!(path in a)) fresh.push([path, b[path]])
    else out.push(fileDiff(path, blobData(store, a[path]), blobData(store, b[path]), a[path], b[path]))
  }
  for (const [oldPath, oid] of gone) {
    const hit = fresh.find(([, o]) => o === oid)
    if (!hit) {
      out.push(fileDiff(oldPath, blobData(store, oid), undefined, oid, undefined))
      continue
    }
    fresh.splice(fresh.indexOf(hit), 1)
    const fd = fileDiff(`${oldPath} => ${hit[0]}`, undefined, undefined, oid, oid)
    fd.from = oldPath
    fd.path = hit[0]
    out.push(fd)
  }
  for (const [path, oid] of fresh) out.push(fileDiff(path, undefined, blobData(store, oid), undefined, oid))
  return out
}

export function isRename(fd: FileDiff): boolean {
  return fd.from !== undefined
}

const range = (start: number, len: number) => (len === 1 ? `${start}` : `${start},${len}`)

export function formatUnified(fd: FileDiff): string[] {
  if (isRename(fd)) return [`diff --git a/${fd.from} b/${fd.path}`, `similarity index 100%`, `rename from ${fd.from}`, `rename to ${fd.path}`]
  const lines: string[] = [`diff --git a/${fd.path} b/${fd.path}`]
  if (fd.a === undefined) lines.push('new file mode 100644', `index 0000000..${short(fd.bOid)}`)
  else if (fd.b === undefined) lines.push('deleted file mode 100644', `index ${short(fd.aOid)}..0000000`)
  else lines.push(`index ${short(fd.aOid)}..${short(fd.bOid)} 100644`)
  lines.push(`--- ${fd.a === undefined ? '/dev/null' : `a/${fd.path}`}`, `+++ ${fd.b === undefined ? '/dev/null' : `b/${fd.path}`}`)
  const groups: [number, number][] = []
  fd.ops.forEach((op, i) => {
    if (op.type === ' ') return
    const g = groups[groups.length - 1]
    if (g && i - g[1] <= 6) g[1] = i
    else groups.push([i, i])
  })
  for (const [f, l] of groups) {
    const chunk = fd.ops.slice(Math.max(0, f - 3), Math.min(fd.ops.length, l + 4))
    const aLen = count(chunk, ' ') + count(chunk, '-')
    const bLen = count(chunk, ' ') + count(chunk, '+')
    const first = chunk[0]
    // 范围长度为 0 时，起点是插入位置的前一行
    lines.push(`@@ -${range(aLen === 0 ? first.a : first.a + 1, aLen)} +${range(bLen === 0 ? first.b : first.b + 1, bLen)} @@`)
    for (const op of chunk) lines.push(op.type + op.text)
  }
  return lines
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** `--stat` 输出；summaryOnly 时只给 `git commit` 用的那一行汇总。 */
export function formatStat(fds: FileDiff[], summaryOnly = false): string[] {
  if (!fds.length) return []
  const add = fds.reduce((s, f) => s + f.add, 0)
  const del = fds.reduce((s, f) => s + f.del, 0)
  const lines: string[] = []
  if (!summaryOnly) {
    const shown = fds.map((f) => ({ p: f.from ? `${f.from} => ${f.path}` : f.path, n: f.add + f.del, a: f.add, d: f.del }))
    const nameW = Math.max(...shown.map((f) => f.p.length))
    const countW = Math.max(...shown.map((f) => String(f.n).length))
    const room = Math.max(4, Math.min(30, 72 - nameW - countW))
    const scale = Math.max(1, Math.ceil(Math.max(...shown.map((f) => f.n), 1) / room))
    for (const f of shown) {
      const plus = f.a ? Math.max(1, Math.round(f.a / scale)) : 0
      const minus = f.d ? Math.max(1, Math.round(f.d / scale)) : 0
      lines.push(` ${f.p.padEnd(nameW)} | ${String(f.n).padStart(countW)} ${'+'.repeat(plus)}${'-'.repeat(minus)}`)
    }
  }
  const parts: string[] = []
  if (add) parts.push(`${plural(add, 'insertion')}(+)`)
  if (del) parts.push(`${plural(del, 'deletion')}(-)`)
  lines.push(` ${plural(fds.length, 'file')} changed${parts.length ? `, ${parts.join(', ')}` : ''}`)
  return lines
}
