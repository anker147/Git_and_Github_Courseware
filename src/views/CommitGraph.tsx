import { motion } from 'motion/react'
import { useEffect, useMemo, useRef } from 'react'
import { cn } from '../lib/cn'
import { agoZh } from '../lib/time'
import { topoOrder } from '../sim/dag'
import { layoutGraph } from '../sim/graph'
import { commitOf, firstLine } from '../sim/objects'
import { short } from '../sim/refs'
import { HEADS, REMOTES, TAGS, branchName, headOid } from '../sim/status'
import type { Commit, Repo } from '../sim/types'

const LANE = 16
const ROW = 40
const R = 5.5

export interface Pill {
  id: string
  label: string
  kind: 'head' | 'branch' | 'remote' | 'tag'
}

export interface GraphNode {
  oid: string
  col: number
  row: number
  message: string
  time: number
  mine: boolean
  head: boolean
  pills: Pill[]
}

export interface GraphEdge {
  key: string
  /** 子提交（线的起点）所在的列和行 */
  fromCol: number
  fromRow: number
  /** 父提交（线的终点）所在的列和行；超出显示范围时行号为总行数 */
  toCol: number
  toRow: number
}

export interface GraphData {
  nodes: GraphNode[]
  edges: GraphEdge[]
  cols: number
  /** 左侧车道区的宽度 */
  width: number
}

const x = (col: number): number => 8 + col * LANE
const y = (row: number): number => ROW / 2 + row * ROW

/** 把仓库整理成画图要用的点和线；顺序与 `git log --graph` 的拓扑顺序一致。讲义的图谱也用它。 */
export function buildGraph(repo: Repo, myName: string, limit: number): GraphData {
  const starts = [...new Set([...Object.values(repo.refs), headOid(repo) ?? ''])].filter((oid) => !!oid && !!commitOf(repo, oid))
  const order = topoOrder(repo, starts).slice(0, limit)
  const layout = layoutGraph(order, (oid) => commitOf(repo, oid)?.parents ?? [])
  const current = branchName(repo)
  const head = headOid(repo)
  const nodes: GraphNode[] = layout.nodes.map((n) => {
    const c = commitOf(repo, n.oid) as Commit
    const pills: Pill[] = []
    if (head === n.oid) pills.push({ id: 'HEAD', label: 'HEAD', kind: 'head' })
    if (current && repo.refs[`${HEADS}${current}`] === n.oid) pills.push({ id: `${HEADS}${current}`, label: current, kind: 'branch' })
    for (const [ref, oid] of Object.entries(repo.refs).sort(([a], [b]) => (a < b ? -1 : 1))) {
      if (oid !== n.oid || ref === `${HEADS}${current}`) continue
      if (ref.startsWith(HEADS)) pills.push({ id: ref, label: ref.slice(HEADS.length), kind: 'branch' })
      else if (ref.startsWith(REMOTES)) pills.push({ id: ref, label: ref.slice(REMOTES.length), kind: 'remote' })
      else if (ref.startsWith(TAGS)) pills.push({ id: ref, label: ref.slice(TAGS.length), kind: 'tag' })
    }
    return {
      oid: n.oid,
      col: n.col,
      row: n.row,
      message: firstLine(c.message),
      time: c.committer.time,
      // 队友和网页端的提交都用 GitHub 的 noreply 邮箱，其余都是学习者自己的
      mine: !c.author.email.endsWith('@users.noreply.github.com') || c.author.name === myName,
      head: head === n.oid,
      pills,
    }
  })
  const edges: GraphEdge[] = layout.edges.map((e) => {
    const toRow = e.toRow >= 0 ? e.toRow : nodes.length
    const toCol = e.toCol >= 0 ? e.toCol : e.fromCol
    return { key: `${e.from}:${e.to}`, fromCol: e.fromCol, fromRow: e.fromRow, toCol, toRow }
  })
  return { nodes, edges, cols: layout.cols, width: 16 + layout.cols * LANE }
}

const PILL: Record<Pill['kind'], string> = {
  head: 'bg-ink text-canvas font-semibold',
  branch: 'border border-accent/70 bg-accent/15 text-ink',
  remote: 'border border-info/50 bg-info/10 text-info',
  tag: 'border border-changed/60 text-changed',
}

interface CommitGraphProps {
  repo: Repo | null
  /** 学习者在 GitHub 上的显示名，用来区分自己和队友的提交 */
  myName: string
  /** 换场景时加一：清空「已经见过哪些提交」的记录，新场景的图直接呈现 */
  generation: number
  /** 每次操作后加一：仓库对象是原地修改的，靠它触发重算 */
  version: number
  now: number
  limit?: number
  className?: string
}

/** SVG 提交图谱：新节点弹出，新连线生长，分支标签跟着提交移动。 */
export function CommitGraph({ repo, myName, generation, version, now, limit = 60, className }: CommitGraphProps) {
  // 仓库对象是原地修改的，所以把每次操作后的版本号也作为依赖
  const data = useMemo(() => (repo ? buildGraph(repo, myName, limit) : null), [repo, myName, limit, generation, version])
  const seen = useRef(new Set<string>())
  const lastGen = useRef(generation)
  if (lastGen.current !== generation) {
    lastGen.current = generation
    seen.current = new Set()
  }
  const keys = data ? [...data.nodes.map((n) => n.oid), ...data.edges.map((e) => e.key)] : []
  useEffect(() => {
    for (const k of keys) seen.current.add(k)
  })

  if (!data) {
    return <p className={cn('px-4 py-6 text-center text-sm text-muted', className)}>当前目录还不是 Git 仓库，执行 git init 之后这里会出现提交图谱。</p>
  }
  if (!data.nodes.length) {
    return <p className={cn('px-4 py-6 text-center text-sm text-muted', className)}>还没有提交。完成第一次 git commit 之后，这里会出现第一个节点。</p>
  }

  const total = data.nodes.length
  return (
    <div className={cn('relative', className)}>
      <svg className="pointer-events-none absolute top-0 left-0" width={data.width} height={total * ROW + ROW} aria-hidden="true">
        {data.edges.map((edge) => {
          // 始终用同一种三次贝塞尔写法，位置变化时 Motion 才能在两条路径之间平滑过渡
          const mid = (y(edge.fromRow) + y(edge.toRow)) / 2
          const d = `M ${x(edge.fromCol)} ${y(edge.fromRow)} C ${x(edge.fromCol)} ${mid}, ${x(edge.toCol)} ${mid}, ${x(edge.toCol)} ${y(edge.toRow)}`
          return (
            <motion.path
              key={`${generation}:${edge.key}`}
              d={d}
              fill="none"
              stroke="var(--color-line-strong)"
              strokeWidth={2}
              initial={seen.current.has(edge.key) ? false : { pathLength: 0, opacity: 0 }}
              animate={{ d, pathLength: 1, opacity: 1 }}
              transition={{ duration: 0.6, ease: 'easeOut' }}
            />
          )
        })}
        {data.nodes.map((node) => (
          <motion.g
            key={`${generation}:${node.oid}`}
            initial={seen.current.has(node.oid) ? false : { scale: 0, opacity: 0 }}
            animate={{ x: x(node.col), y: y(node.row), scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 380, damping: 30 }}
          >
            <circle r={R} fill={node.mine ? 'var(--color-accent)' : 'var(--color-teammate)'} stroke="var(--color-canvas)" strokeWidth={3} />
            {node.head ? <circle r={9.5} fill="none" stroke="var(--color-accent)" strokeWidth={1.5} /> : null}
          </motion.g>
        ))}
      </svg>
      {data.nodes.map((node) => (
        <motion.div
          key={`${generation}:${node.oid}`}
          layout
          transition={{ duration: 0.5, ease: 'easeOut' }}
          className="flex h-10 items-center gap-1.5 pr-3"
          style={{ paddingLeft: data.width + 6 }}
          title={`${agoZh(now, node.time)}，${node.oid}`}
        >
          {node.pills.map((pill) => (
            <motion.span
              key={`${generation}:${pill.id}`}
              layoutId={`${generation}:${pill.id}`}
              transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              className={cn('shrink-0 rounded-full px-2 text-xs leading-[18px] font-medium whitespace-nowrap', PILL[pill.kind])}
            >
              {pill.label}
            </motion.span>
          ))}
          <span className={cn('min-w-0 truncate text-sm', node.head ? 'font-semibold text-ink' : 'text-muted')}>{node.message}</span>
          <span className="ml-auto shrink-0 pl-2 font-mono text-xs text-faint tabular-nums">{short(node.oid)}</span>
        </motion.div>
      ))}
    </div>
  )
}
