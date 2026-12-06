import { commitOf } from './objects'
import type { ObjectStore, Oid } from './types'

const timeOf = (store: ObjectStore, oid: Oid): number => commitOf(store, oid)?.committer.time ?? 0

/** start 里所有提交及其全部祖先（含自身）。 */
export function ancestors(store: ObjectStore, start: Oid[]): Set<Oid> {
  const seen = new Set<Oid>()
  const stack = [...start]
  while (stack.length) {
    const oid = stack.pop() as Oid
    if (seen.has(oid)) continue
    const c = commitOf(store, oid)
    if (!c) continue
    seen.add(oid)
    for (const p of c.parents) if (!seen.has(p)) stack.push(p)
  }
  return seen
}

/** a 是否是 b 的祖先（或就是 b）。 */
export function isAncestor(store: ObjectStore, a: Oid, b: Oid): boolean {
  if (a === b) return true
  return ancestors(store, [b]).has(a)
}

/** a、b 的最近公共祖先；没有公共历史时返回 null。 */
export function mergeBase(store: ObjectStore, a: Oid, b: Oid): Oid | null {
  if (a === b) return a
  const A = ancestors(store, [a])
  const B = ancestors(store, [b])
  const common = [...A].filter((o) => B.has(o))
  if (!common.length) return null
  const best = common.filter((c) => !common.some((d) => d !== c && isAncestor(store, c, d)))
  best.sort((x, y) => timeOf(store, y) - timeOf(store, x))
  return best[0] ?? null
}

const validParents = (store: ObjectStore, oid: Oid, hidden: Set<Oid> | null): Oid[] => {
  const c = commitOf(store, oid)
  if (!c) return []
  const out: Oid[] = []
  for (const p of c.parents) {
    if (hidden?.has(p) || !commitOf(store, p) || out.includes(p)) continue
    out.push(p)
  }
  return out
}

/**
 * 普通 `git log` 的顺序，做法与真实 Git 相同：
 * 起点按给定顺序排在队列里，每次取出队首，再把它的父提交按提交时间插入队列（新的在前）。
 * exclude 中的提交及其祖先不会出现，用于 `main..feature` 这类区间。
 */
export function logOrder(store: ObjectStore, starts: Oid[], exclude: Oid[] = []): Oid[] {
  const hidden = exclude.length ? ancestors(store, exclude) : null
  const seen = new Set<Oid>()
  const queue: { oid: Oid; time: number }[] = []
  for (const s of starts) {
    if (seen.has(s) || hidden?.has(s) || !commitOf(store, s)) continue
    seen.add(s)
    queue.push({ oid: s, time: timeOf(store, s) })
  }
  const out: Oid[] = []
  while (queue.length) {
    const item = queue.shift() as { oid: Oid; time: number }
    out.push(item.oid)
    for (const p of validParents(store, item.oid, hidden)) {
      if (seen.has(p)) continue
      seen.add(p)
      const time = timeOf(store, p)
      let i = 0
      while (i < queue.length && queue[i].time >= time) i++
      queue.splice(i, 0, { oid: p, time })
    }
  }
  return out
}

/**
 * `git log --graph` 的顺序。--graph 隐含拓扑排序，真实 Git 的做法是：
 * 没有「尚未输出的子提交」的提交先入栈（起点保持给定顺序），然后不断弹出栈顶，
 * 父提交在它的最后一个子提交被输出后入栈。效果是先沿第二条父分支走到底，再回到第一条。
 */
export function topoOrder(store: ObjectStore, starts: Oid[], exclude: Oid[] = []): Oid[] {
  const hidden = exclude.length ? ancestors(store, exclude) : null
  const children = new Map<Oid, number>()
  const inList = new Set<Oid>()
  const work: Oid[] = []
  for (const s of starts) {
    if (inList.has(s) || hidden?.has(s) || !commitOf(store, s)) continue
    inList.add(s)
    work.push(s)
  }
  const walked = new Set<Oid>()
  while (work.length) {
    const oid = work.pop() as Oid
    if (walked.has(oid)) continue
    walked.add(oid)
    for (const p of validParents(store, oid, hidden)) {
      children.set(p, (children.get(p) ?? 0) + 1)
      if (!inList.has(p)) {
        inList.add(p)
        work.push(p)
      }
    }
  }
  const left = new Map(children)
  const stack = starts.filter((s) => inList.has(s) && !children.has(s)).reverse()
  const out: Oid[] = []
  while (stack.length) {
    const oid = stack.pop() as Oid
    out.push(oid)
    for (const p of validParents(store, oid, hidden)) {
      const n = (left.get(p) ?? 0) - 1
      left.set(p, n)
      if (n === 0) stack.push(p)
    }
  }
  return out
}
