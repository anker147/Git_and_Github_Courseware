import { AREAS, AREA_META, type Area } from '../sim/areas'
import { branchName } from '../sim/status'
import type { Studio } from '../sim/studio'
import type { Line, Repo, Tone } from '../sim/types'
import { buildGraph, type Pill } from '../views/CommitGraph'
import { CANVAS, PT, type Color, type Elem, type Enter, type LineElem, type Rich, type ShapeElem, type TextElem, type TextSpec, type ViewElem, type ViewName } from './model'

/** 页边距和正文区的宽度 */
export const M = 96
export const W = CANVAS.w - 2 * M

/** 标题和一两行引导语占到的高度。带引导语的页面，内容从这里开始才不会顶到引导语。 */
export const BELOW_LEAD = 236

let seq = 0
/** 没有跨页延续需求的元素用自动编号的 id，保证同一页里不重名。 */
export const uid = (prefix = 'e'): string => `${prefix}${(seq += 1)}`

export interface At {
  id?: string
  build?: number
  until?: number
  move?: string
  anim?: Enter
}

/** 放到页面上的元素：id 和出现步骤一定有值。 */
interface Placed {
  id: string
  build: number
  until?: number
  move?: string
  anim?: Enter
}

const at = (a: At, prefix: string): Placed => ({ id: a.id ?? uid(prefix), build: a.build ?? 0, until: a.until, move: a.move, anim: a.anim })

/** 中日韩字符按一个字宽算，其余字符窄一些。 */
const isWide = (c: number): boolean => c >= 0x2e80

/** 一个字符折合多少个字宽：等宽字体里窄字符占 0.6，中文字占 1；正文的拉丁字母平均 0.58。 */
const emOf = (c: number, mono: boolean): number => (isWide(c) ? 1 : mono ? 0.6 : 0.58)

/** 估算一段文字的宽度（画布像素）。 */
export const textWidth = (s: string, size: number, mono = false): number => {
  let em = 0
  for (const ch of s) em += emOf(ch.codePointAt(0) ?? 0, mono)
  return em * size * PT
}

/** 一行文字折合多少个窄字符，终端按它判断放不放得下。 */
const units = (s: string): number => {
  let n = 0
  for (const ch of s) n += emOf(ch.codePointAt(0) ?? 0, true) / 0.6
  return n
}

export const plain = (p: Rich[]): string => p.map((r) => r.t).join('')

/** 把文本统一成「若干段，每一段若干片段」。字符串是一段纯文本；片段数组是一段带样式的文字；字符串数组是多段。 */
export function parasOf(t: TextSpec['text']): Rich[][] {
  if (typeof t === 'string') return [[{ t }]]
  const first = t[0]
  if (first && typeof first === 'object') return [t as Rich[]]
  return (t as string[]).map((s) => [{ t: s }])
}

// 实际排版和估算总有一点出入，所以按比盒子窄 3% 来算行数，宁可多留一行
const lineCount = (s: string, w: number, size: number, mono: boolean): number =>
  s.split('\n').reduce((n, part) => n + Math.max(1, Math.ceil(textWidth(part, size, mono) / (w * 0.97))), 0)

/** 文本框。不传高度时按估算的行数算出来。 */
export function text(x: number, y: number, w: number, spec: TextSpec, h?: number, a: At = {}): TextElem {
  const lines = parasOf(spec.text).reduce((n, p) => n + lineCount(plain(p), w, spec.size, !!spec.mono), 0)
  return { kind: 'text', x, y, w, h: h ?? Math.ceil(lines * spec.size * PT * (spec.leading ?? 1.3)), ...spec, ...at(a, 't') }
}

interface Look {
  fill?: Color
  stroke?: Color
  strokeW?: number
  dash?: boolean
  radius?: number
  text?: TextSpec
}

export function shape(x: number, y: number, w: number, h: number, kind: ShapeElem['shape'], look: Look = {}, a: At = {}): ShapeElem {
  return { kind: 'shape', x, y, w, h, shape: kind, ...look, ...at(a, 's') }
}

/** 带圆角和细边框的面板。 */
export const panel = (x: number, y: number, w: number, h: number, a: At = {}, look: Look = {}): ShapeElem =>
  shape(x, y, w, h, 'round', { fill: 'panel', stroke: 'line', radius: 16, ...look }, a)

export function line(x: number, y: number, x2: number, y2: number, color: Color, a: At = {}, extra: Partial<Pick<LineElem, 'width' | 'dash' | 'arrow'>> = {}): LineElem {
  return { kind: 'line', id: a.id ?? uid('l'), build: a.build ?? 0, until: a.until, move: a.move, anim: a.anim, x, y, x2, y2, color, ...extra }
}

/** 每页的标题。所有页共用 id，翻页时位置不变、只换文字。 */
export const title = (t: string, a: At = {}): TextElem =>
  text(M, 52, W - 80, { text: t, size: 40, color: 'ink', bold: true, leading: 1.2 }, 96, { id: 'title', anim: 'rise', ...a })

/** 标题下面一两行的引导语。 */
export const lead = (t: string, build = 0, y = 152, w = 1240): TextElem =>
  text(M, y, w, { text: t, size: 24, color: 'muted', leading: 1.45 }, undefined, { build, anim: 'rise' })

interface BulletOpts {
  size?: number
  gap?: number
  start?: number
  step?: number
  color?: Color
  marker?: Color
}

/** 要点列表：每条是一个圆点加一段文字，默认逐条出现。 */
export function bullets(items: string[], x: number, y: number, w: number, o: BulletOpts = {}): Elem[] {
  const size = o.size ?? 24
  const lh = 1.35
  const out: Elem[] = []
  let cy = y
  items.forEach((item, i) => {
    const h = Math.ceil(lineCount(item, w - 40, size, false) * size * PT * lh)
    const build = (o.start ?? 0) + i * (o.step ?? 1)
    out.push(shape(x, cy + size * PT * 0.5 - 5, 10, 10, 'pill', { fill: o.marker ?? 'accent' }, { build, anim: 'pop' }))
    out.push(text(x + 34, cy, w - 34, { text: item, size, color: o.color ?? 'ink', leading: lh }, h, { build, anim: 'rise' }))
    cy += h + (o.gap ?? 22)
  })
  return out
}

interface CardOpts {
  accent?: Color
  size?: number
  headingSize?: number
}

/** 面板卡片：一个色点、一个标题、一段说明。标题折成两行时说明自动往下让；不传高度时按说明的行数自己算。 */
export function card(heading: string, body: string, x: number, y: number, w: number, h?: number, a: At = {}, o: CardOpts = {}): Elem[] {
  const build = a.build ?? 0
  const size = o.size ?? 18
  const headingSize = o.headingSize ?? 24
  const bodyTop = 20 + Math.ceil(lineCount(heading, w - 84, headingSize, false) * headingSize * PT * 1.2) + 12
  const bodyH = h !== undefined ? h - bodyTop - 22 : Math.ceil(lineCount(body, w - 56, size, false) * size * PT * 1.55)
  return [
    panel(x, y, w, h ?? bodyTop + bodyH + 22, { ...a, anim: 'rise' }),
    shape(x + 28, y + 33, 14, 14, 'pill', { fill: o.accent ?? 'accent' }, { build, anim: 'pop' }),
    text(x + 56, y + 20, w - 84, { text: heading, size: headingSize, color: 'ink', bold: true, leading: 1.2 }, undefined, { build, anim: 'rise' }),
    text(x + 28, y + bodyTop, w - 56, { text: body, size, color: 'muted', leading: 1.55 }, bodyH, { build, anim: 'rise' }),
  ]
}

interface PillOpts {
  size?: number
  color?: Color
  fill?: Color
  stroke?: Color
  mono?: boolean
}

/** 胶囊标签，宽度按文字长度算。 */
export function pill(label: string, x: number, y: number, o: PillOpts = {}, a: At = {}): ShapeElem {
  const size = o.size ?? 16
  const h = Math.round(size * PT * 1.9)
  const w = Math.ceil(textWidth(label, size, o.mono ?? true) + 30)
  return shape(x, y, w, h, 'pill', {
    fill: o.fill,
    stroke: o.stroke,
    radius: h / 2,
    text: { text: label, size, color: o.color ?? 'ink', mono: o.mono ?? true, align: 'center', valign: 'middle', leading: 1 },
  }, { anim: 'pop', ...a })
}

const TONE: Record<Tone, Color> = {
  p: 'ink',
  add: 'added',
  del: 'deleted',
  chg: 'changed',
  ok: 'added',
  err: 'deleted',
  dim: 'muted',
  hi: 'accent',
  bold: 'ink',
  warn: 'changed',
  info: 'info',
}

const run = (s: string | { t: string; c?: Tone }): Rich => (typeof s === 'string' ? { t: s } : { t: s.t, c: TONE[s.c ?? 'p'], b: s.c === 'bold' })

/** 终端脚本里的一条：字符串是一条命令；函数在两条命令之间改文件等，不占一行。 */
export type ScriptStep = string | ((studio: Studio) => void)

interface TermOpts {
  /** 第一条命令在第几次点击出现 */
  start?: number
  size?: number
  /** 每条命令下面附一句中文解读 */
  zh?: boolean
  name?: string
  /** 每条命令最多显示多少行输出 */
  limit?: number
  /** 输出超过 limit 行时留下哪些：开头的、结尾的，或者首尾各一行 */
  keep?: 'first' | 'last' | 'ends'
  /** 完整的提示符像 Git Bash；简短的只有 $，给比较窄的窗口用 */
  prompt?: 'full' | 'short'
}

/** 终端窗口：窗口先出现，之后每点一次执行一条命令，命令和它的输出一起出现。输出来自迷你 Git 引擎。 */
export function terminal(id: string, x: number, y: number, w: number, studio: Studio, script: ScriptStep[], o: TermOpts = {}): Elem[] {
  const size = o.size ?? 15
  const row = Math.round(size * PT * 1.6)
  const zhRow = 34
  const pad = 26
  const head = 50
  const maxChars = Math.floor((w - pad * 2) / (size * PT * 0.6))
  interface Row {
    rich: Rich[]
    build: number
    h: number
    size: number
  }
  const rows: Row[] = []
  /** 一行放不下时折行：命令行末尾加反斜杠，输出行缩进续写。折出来的几行不再带颜色。 */
  const fold = (full: string, isCmd: boolean): Rich[][] => {
    const out: Rich[][] = []
    let rest = full
    while (units(rest) > maxChars) {
      // 找到刚好放得下的最后一个字符，尽量在它前面的空格处断开
      const room = isCmd ? maxChars - 2 : maxChars
      let used = 0
      let cut = 0
      for (const ch of rest) {
        used += emOf(ch.codePointAt(0) ?? 0, true) / 0.6
        if (used > room) break
        cut += ch.length
      }
      let split = rest.length > cut && rest[cut] !== ' ' ? rest.lastIndexOf(' ', cut) : cut
      if (split < Math.max(1, cut * 0.5)) split = Math.max(1, cut)
      out.push([{ t: `${rest.slice(0, split)}${isCmd ? ' \\' : ''}` }])
      rest = `    ${rest.slice(split).trimStart()}`
      isCmd = false
    }
    out.push([{ t: rest }])
    return out
  }
  const limit = o.limit ?? 14
  let n = 0
  script.forEach((step) => {
    if (typeof step !== 'string') {
      step(studio)
      return
    }
    const build = (o.start ?? 0) + n++
    const branch = studio.sim.repo ? branchName(studio.sim.repo) : null
    // 完整的提示符像 Git Bash；简短的只有 $，给比较窄的窗口用（$ 本身统一在后面加上）
    const prompt: Rich[] =
      o.prompt === 'short'
        ? []
        : [{ t: 'lihua@pc ', c: 'added' }, { t: 'MINGW64 ', c: 'muted' }, { t: `${studio.sim.w.cwd} `, c: 'changed' }]
    if (o.prompt !== 'short' && branch) prompt.push({ t: `(${branch}) `, c: 'info' })
    const cmdLine: Rich[] = [...prompt, { t: '$ ', c: 'ink' }, { t: step, c: 'ink' }]
    const full = cmdLine.map((p) => p.t).join('')
    for (const seg of units(full) <= maxChars ? [cmdLine] : fold(full, true)) rows.push({ rich: seg, build, h: row, size })
    const res = studio.preview(step)
    let lines: Line[] = res.out
    if (lines.length > limit) {
      lines = o.keep === 'last' ? lines.slice(-limit) : o.keep === 'ends' ? [lines[0], { t: '…', c: 'dim' }, lines[lines.length - 1]] : lines.slice(0, limit)
    }
    for (const l of lines) {
      const parts = (Array.isArray(l) ? l : [l]).map(run)
      const text = parts.map((p) => p.t).join('')
      for (const seg of units(text) <= maxChars ? [parts] : fold(text, false)) rows.push({ rich: seg, build, h: row, size })
    }
    if (o.zh && res.zh) rows.push({ rich: [{ t: `↳ ${res.zh}` }], build, h: zhRow, size: 13 })
  })
  const h = head + 14 + rows.reduce((s, r) => s + r.h, 0) + 22
  const out: Elem[] = [panel(x, y, w, h, { id, anim: 'rise' }, { fill: 'inset', radius: 14 })]
  for (let i = 0; i < 3; i++) out.push(shape(x + 22 + i * 24, y + 18, 14, 14, 'circle', { fill: 'line-strong' }, { id: `${id}-d${i}` }))
  out.push(text(x + 104, y + 10, w - 130, { text: o.name ?? 'Git Bash', size: 13, color: 'muted', mono: true, leading: 1, valign: 'middle' }, 30, { id: `${id}-name` }))
  let cy = y + head + 14
  rows.forEach((r, i) => {
    out.push(
      text(x + pad, cy, w - pad * 2, { text: r.rich, size: r.size, color: 'ink', mono: true, leading: 1, valign: 'middle' }, r.h, {
        id: `${id}-l${String(i).padStart(3, '0')}`,
        build: r.build,
        anim: 'fade',
      }),
    )
    cy += r.h
  })
  return out
}

const PILL_LOOK: Record<'head' | 'branch' | 'remote' | 'tag', PillOpts> = {
  head: { fill: 'ink', color: 'canvas' },
  branch: { fill: 'overlay', stroke: 'accent' },
  remote: { fill: 'canvas', stroke: 'info', color: 'info' },
  tag: { stroke: 'changed', color: 'changed' },
}

/** 额外的分支标签：同一个标签在不同步骤落在不同提交上，配合 move 就能在页内平滑移动。 */
export interface GraphPill {
  oid: string
  label: string
  kind: Pill['kind']
  /** 元素 id 的一部分，同一页里不能重复 */
  key: string
  /** 占哪个标签位；同一个位置上的几个标签共用它 */
  slot?: string
  build?: number
  until?: number
  move?: string
}

interface GraphOpts {
  lane?: number
  row?: number
  build?: (oid: string) => number
  msgW?: number
  limit?: number
  /** 不显示提交说明，只留节点和标签 */
  messages?: boolean
  /** 改写自动生成的标签出现的时机；返回 null 表示不显示这个标签 */
  pill?: (oid: string, pill: Pill) => At | null | undefined
  pills?: GraphPill[]
}

/** 提交图谱：连线和节点、分支标签、提交说明都是独立元素，所以能单独出现，也能跨页平滑移动。 */
export function graph(id: string, x: number, y: number, repo: Repo, o: GraphOpts = {}): Elem[] {
  const lane = o.lane ?? 96
  const rowH = o.row ?? 84
  const r = 13
  const data = buildGraph(repo, '李华', o.limit ?? 24)
  const bx = (col: number): number => x + 28 + col * lane
  const by = (row: number): number => y + 28 + row * rowH
  const buildOf = (oid: string): number => o.build?.(oid) ?? 0
  const out: Elem[] = []
  for (const e of data.edges) {
    const [from, to] = e.key.split(':') as [string, string]
    const b = Math.max(buildOf(from), buildOf(to))
    const x1 = bx(e.fromCol)
    const y1 = by(e.fromRow)
    const x2 = bx(e.toCol)
    const y2 = by(e.toRow)
    const look = { width: 3 }
    if (e.fromCol === e.toCol) {
      out.push(line(x1, y1, x1, y2, 'line-strong', { id: `${id}-e-${e.key}`, build: b, anim: 'draw' }, look))
      continue
    }
    // 跨车道：先竖直向下，横着挪过去，再竖直接到父提交
    const my = Math.round((y1 + y2) / 2)
    out.push(line(x1, y1, x1, my, 'line-strong', { id: `${id}-e-${e.key}-a`, build: b, anim: 'draw' }, look))
    out.push(line(x1, my, x2, my, 'line-strong', { id: `${id}-e-${e.key}-b`, build: b, anim: 'wipe' }, look))
    out.push(line(x2, my, x2, y2, 'line-strong', { id: `${id}-e-${e.key}-c`, build: b, anim: 'draw' }, look))
  }
  const labelX = x + 28 + data.cols * lane + 26
  const extra = (oid: string): GraphPill[] => (o.pills ?? []).filter((p) => p.oid === oid)
  for (const n of data.nodes) {
    const b = buildOf(n.oid)
    const cx = bx(n.col)
    const cy = by(n.row)
    const extras = extra(n.oid)
    out.push(shape(cx - r, cy - r, r * 2, r * 2, 'circle', { fill: n.mine ? 'accent' : 'teammate', stroke: 'canvas', strokeW: 4 }, { id: `${id}-n-${n.oid}`, build: b, anim: 'pop' }))
    if (n.head) out.push(shape(cx - r - 6, cy - r - 6, (r + 6) * 2, (r + 6) * 2, 'circle', { stroke: 'accent', strokeW: 2 }, { id: `${id}-h-${n.oid}`, build: b, anim: 'fade' }))
    // 标签从左往右排，HEAD 永远在第一位。同一个位置（slot）只占一次宽度，
    // 所以同一个标签先后落在两个提交上时，说明文字不会左右跳动。
    const slots = new Map<string, number>()
    let px = labelX
    const take = (slot: string, w: number): number => {
      const at = slots.get(slot)
      if (at !== undefined) return at
      slots.set(slot, px)
      px += w + 8
      return px - w - 8
    }
    const tags: ShapeElem[] = []
    const looks = (kind: Pill['kind']): PillOpts => ({ ...PILL_LOOK[kind], size: 14 })
    const tag = (p: GraphPill): void => {
      const el = pill(p.label, 0, cy - 16, looks(p.kind), { id: `${id}-p-${p.key}`, build: p.build ?? b, until: p.until, move: p.move })
      tags.push({ ...el, x: take(p.slot ?? p.key, el.w) })
    }
    for (const p of extras) if (p.kind === 'head') tag(p)
    for (const p of n.pills) {
      const over = o.pill?.(n.oid, p)
      if (over === null) continue
      const el = pill(p.label, 0, cy - 16, looks(p.kind), { id: `${id}-p-${p.id}`, build: b, ...over })
      tags.push({ ...el, x: take(p.id, el.w) })
    }
    for (const p of extras) if (p.kind !== 'head') tag(p)
    out.push(...tags)
    if (o.messages !== false) {
      out.push(text(px + 2, cy - 18, o.msgW ?? 560, { text: n.message, size: 17, color: n.head ? 'ink' : 'muted', leading: 1, valign: 'middle' }, 36, { id: `${id}-m-${n.oid}`, build: b, anim: 'fade' }))
    }
  }
  return out
}

export interface Chip {
  name: string
  build?: number
  until?: number
  move?: string
}

const FWD = ['add', 'commit', 'push']
const BACK = ['restore', 'reset', 'pull']
const AREA_STROKE: Record<Area, Color> = { work: 'deleted', stage: 'added', repo: 'line-strong', remote: 'info' }

interface AreaOpts {
  w?: number
  h?: number
  /** 四个区域从这一步开始逐个出现 */
  start?: number
  /** 箭头出现的步骤；不给的话每个箭头比它左边的区域晚一步 */
  arrows?: number
  chips?: Partial<Record<Area, Chip[]>>
  /** 用强调色描边的区域 */
  active?: Area[]
}

/** 四区域图：工作区、暂存区、本地仓库、远程，中间是正向和反向的箭头。箭头上下各写一个动词。 */
export function areas(id: string, x: number, y: number, o: AreaOpts = {}): Elem[] {
  const w = o.w ?? W
  const h = o.h ?? 250
  // 区域之间留得够宽，箭头上的动词才不会被两边挡住
  const gap = 150
  const bw = (w - gap * 3) / 4
  const out: Elem[] = []
  AREAS.forEach((area, i) => {
    const bx = x + i * (bw + gap)
    const b = (o.start ?? 0) + i
    const hot = o.active?.includes(area)
    out.push(panel(bx, y, bw, h, { id: `${id}-${area}`, build: b, anim: 'rise' }, { fill: 'canvas', stroke: hot ? 'accent' : 'line-strong', strokeW: hot ? 3 : 1 }))
    out.push(text(bx + 10, y + 20, bw - 20, { text: AREA_META[area].name, size: 22, color: 'ink', bold: true, align: 'center', leading: 1.2 }, undefined, { id: `${id}-${area}-t`, build: b, anim: 'rise' }))
    out.push(text(bx + 8, y + 62, bw - 16, { text: AREA_HINT[area], size: 14, color: 'muted', align: 'center', leading: 1.35 }, undefined, { id: `${id}-${area}-s`, build: b, anim: 'fade' }))
    for (const [k, chip] of (o.chips?.[area] ?? []).entries()) {
      out.push(pill(chip.name, bx + 20, y + 116 + k * 46, { size: 14, stroke: AREA_STROKE[area], fill: 'panel' }, { id: `${id}-${area}-c${k}`, build: chip.build ?? b, until: chip.until, move: chip.move }))
    }
    if (i === 3) return
    const ax = bx + bw + 14
    const ax2 = bx + bw + gap - 14
    const eb = o.arrows ?? b + 1
    const labelBox: Omit<TextSpec, 'text'> = { size: 15, color: 'muted', mono: true, align: 'center', leading: 1.25 }
    out.push(text(bx + bw, y + 102, gap, { ...labelBox, text: FWD[i] as string }, undefined, { id: `${id}-a${i}-ft`, build: eb, anim: 'fade' }))
    out.push(line(ax, y + 142, ax2, y + 142, 'muted', { id: `${id}-a${i}-f`, build: eb, anim: 'wipe' }, { arrow: 'end', width: 3 }))
    out.push(line(ax2, y + 190, ax, y + 190, 'muted', { id: `${id}-a${i}-b`, build: eb, anim: 'wipe' }, { arrow: 'end', width: 3 }))
    out.push(text(bx + bw, y + 198, gap, { ...labelBox, text: BACK[i] as string }, undefined, { id: `${id}-a${i}-bt`, build: eb, anim: 'fade' }))
  })
  return out
}

const AREA_HINT: Record<Area, string> = {
  work: '你正在编辑的文件',
  stage: '下一次提交的内容',
  repo: '已经存档的历史',
  remote: 'GitHub 上的备份',
}

interface ChainOpts {
  w?: number
  h?: number
  start?: number
  /** 每个方框比前一个晚几步出现；0 表示一起出现 */
  step?: number
  /** 箭头出现的步骤；不给的话每个箭头比左边的方框晚一步 */
  arrows?: number
  size?: number
}

/** 横向流程：几个方框用带箭头的线连起来，默认逐个出现。 */
export function chain(id: string, items: string[], x: number, y: number, o: ChainOpts = {}): Elem[] {
  const gap = 60
  const h = o.h ?? 96
  const bw = ((o.w ?? W) - gap * (items.length - 1)) / items.length
  const out: Elem[] = []
  items.forEach((label, i) => {
    const b = (o.start ?? 0) + i * (o.step ?? 1)
    const bx = x + i * (bw + gap)
    out.push(panel(bx, y, bw, h, { id: `${id}-${i}`, build: b, anim: 'rise' }, { radius: 14 }))
    out.push(text(bx + 12, y, bw - 24, { text: label, size: o.size ?? 20, color: 'ink', bold: true, align: 'center', valign: 'middle', leading: 1.2 }, h, { id: `${id}-${i}-t`, build: b, anim: 'fade' }))
    if (i === items.length - 1) return
    out.push(line(bx + bw + 10, y + h / 2, bx + bw + gap - 10, y + h / 2, 'accent', { id: `${id}-a${i}`, build: o.arrows ?? b + 1, anim: 'wipe' }, { arrow: 'end', width: 3 }))
  })
  return out
}

/** 由网页组件渲染的画面：GitHub 页面的截图在 .pptx 里使用，Web 版直接渲染组件本身。 */
export const view = (name: ViewName, x: number, y: number, w: number, h: number, a: At = {}): ViewElem => ({ kind: 'view', view: name, x, y, w, h, ...at(a, 'v') })

/** 速查表的一行：命令用等宽字体和蓝色，说明用灰色。 */
export function cheatRow(cmd: string, zh: string, x: number, y: number, w: number, size: number, a: At = {}): TextElem {
  const runs: Rich[] = [{ t: cmd, c: 'info' }, { t: '  ' }, { t: zh, c: 'muted' }]
  return text(x, y, w, { text: runs, size, color: 'ink', mono: true, leading: 1.2 }, Math.round(size * PT * 1.5), a)
}
