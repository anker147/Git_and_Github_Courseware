import type { Oid } from './types'

export interface GraphNode {
  oid: Oid
  col: number
  row: number
}

export interface GraphEdge {
  from: Oid
  to: Oid
  fromCol: number
  toCol: number
  fromRow: number
  toRow: number
}

export interface GraphLayout {
  nodes: GraphNode[]
  edges: GraphEdge[]
  cols: number
}

const uniq = (xs: Oid[]) => [...new Set(xs)]

/** 车道分配：第 1 个父提交接住当前列，其余父提交各占一条新车道。 */
function takeLane(lanes: (Oid | null)[], oid: Oid, after: number): number {
  for (let i = after; i < lanes.length; i++) {
    if (lanes[i] === null) {
      lanes[i] = oid
      return i
    }
  }
  lanes.push(oid)
  return lanes.length - 1
}

/** 给展示顺序里的每个提交分配列（车道）和行，供 SVG 绘图使用。 */
export function layoutGraph(order: Oid[], parentsOf: (oid: Oid) => Oid[]): GraphLayout {
  const lanes: (Oid | null)[] = []
  const nodes: GraphNode[] = []
  const byOid = new Map<Oid, GraphNode>()
  const edges: GraphEdge[] = []
  let cols = 0
  for (const oid of order) {
    let col = lanes.indexOf(oid)
    if (col === -1) col = takeLane(lanes, oid, 0)
    const node: GraphNode = { oid, col, row: nodes.length }
    nodes.push(node)
    byOid.set(oid, node)
    cols = Math.max(cols, lanes.length)
    const ps = uniq(parentsOf(oid))
    if (!ps.length) lanes[col] = null
    else lanes[col] = ps[0]
    for (let k = 1; k < ps.length; k++) takeLane(lanes, ps[k], col + 1)
    for (const p of ps) {
      const target = byOid.get(p)
      edges.push({ from: oid, to: p, fromCol: col, fromRow: node.row, toCol: target?.col ?? -1, toRow: target?.row ?? -1 })
    }
    for (let j = lanes.length - 1; j > col; j--) if (lanes[j] === oid) lanes[j] = null
    while (lanes.length && lanes[lanes.length - 1] === null) lanes.pop()
  }
  for (const e of edges) {
    const t = byOid.get(e.to)
    if (t) {
      e.toCol = t.col
      e.toRow = t.row
    }
  }
  return { nodes, edges, cols }
}

export interface AsciiRow {
  /** 有值表示这是一个提交行 */
  oid?: Oid
  col: number
  /** 这一行的字符画部分，含尾部补齐的空格，与真实 Git 的输出逐字一致 */
  text: string
  /** 非单行模式下，提交信息各行的前缀 */
  cont?: string
}

type Lanes = (Oid | null)[]

const trim = (lanes: Lanes) => {
  while (lanes.length && lanes[lanes.length - 1] === null) lanes.pop()
}

/** 连接行：每列一个字符，再补空格到「每列两个字符」的宽度。 */
const linkRow = (lanes: Lanes, marks: Record<number, string>): string =>
  lanes
    .map((l, k) => marks[k] ?? (l ? '|' : ' '))
    .join('')
    .padEnd(lanes.length * 2)

/** 提交行：每列两个字符（字符加一个空格）。 */
const commitRow = (lanes: Lanes, col: number, extraCols: number): string =>
  lanes
    .map((l, k) => (k === col ? '*' : l ? '|' : ' '))
    .join(' ')
    .padEnd(2 * (lanes.length + extraCols))

/** 非单行模式下提交信息各行共用的前缀宽度：至少两个字符，即空车道时的两个空格。 */
const minWidth = (lanes: Lanes) => 2 * Math.max(lanes.length, 1)

/**
 * `git log --graph` 的字符画，排版规则取自真实 Git 的输出：
 * 提交行每列两个字符；合并处用 |\ 引出新车道、用 |/ 收回车道，连接行补空格到同样宽度。
 */
export function asciiGraph(order: Oid[], parentsOf: (oid: Oid) => Oid[]): AsciiRow[] {
  const lanes: Lanes = []
  const rows: AsciiRow[] = []
  for (const oid of order) {
    let col = lanes.indexOf(oid)
    if (col === -1) {
      // 这个提交还不在任何车道里：先把「和左边车道指向同一个提交」的重复车道收掉，给它腾位置
      for (let j = lanes.length - 1; j >= 0; j--) {
        const at = lanes[j] === null ? -1 : lanes.indexOf(lanes[j] as Oid)
        if (at < 0 || at >= j) continue
        for (let r = 0; r < j - at; r++) rows.push({ col: -1, text: linkRow(lanes, { [at]: '|', [j - r]: '/' }) })
        lanes[j] = null
      }
      col = takeLane(lanes, oid, 0)
    }
    // 同一个提交也出现在右边车道：用 / 把右边车道收回来
    for (let j = lanes.length - 1; j > col; j--) {
      if (lanes[j] !== oid) continue
      for (let r = 0; r < j - col; r++) rows.push({ col: -1, text: linkRow(lanes, { [col]: '|', [j - r]: '/' }) })
      lanes[j] = null
    }
    trim(lanes)
    const ps = uniq(parentsOf(oid))
    const cur: AsciiRow = { oid, col, text: commitRow(lanes, col, ps.length > 1 ? ps.length - 1 : 0) }
    rows.push(cur)
    if (!ps.length) {
      lanes[col] = null
    } else {
      lanes[col] = ps[0]
      let last = col
      for (let k = 1; k < ps.length; k++) last = takeLane(lanes, ps[k], col + 1)
      // 新车道用 \ 逐行引出去
      for (let r = 1; r <= last - col; r++) rows.push({ col: -1, text: linkRow(lanes, { [col]: '|', [col + r]: '\\' }) })
    }
    trim(lanes)
    cur.cont = lanes.map((l) => (l ? '|' : ' ')).join(' ').padEnd(minWidth(lanes))
  }
  return rows
}
