/**
 * 把一页的元素整理成 PowerPoint 里的「对象」，再排出每一步点击要做的动画。
 *
 * 网页版里同一个 move 组的几个元素是同一个会移动的对象；这里把这样的组合成一个真正的对象，
 * 之后每一次换位置用一段动作路径来表现，和网页版一样是滑过去，而不是一个消失、另一个出现。
 * 跨页靠对象名接上：两页里名字相同的对象，平滑切换会让它从原位置移到新位置。
 */
import { maxBuild, type Color, type Elem, type Enter, type ShapeElem, type Slide } from '../deck/model'

/** 「在模拟器中打开」按钮的 id，和网页版放映界面右下角那个按钮一样 */
export const DEMO_ID = 'demo-btn'

/** 一次移动：从 from 的位置移到 to 的位置。 */
export interface Move {
  build: number
  from: Elem
  to: Elem
  /** 移过去的同时描边换成这个颜色（文件卡片进了别的区域，边框颜色跟着变） */
  stroke?: Color
}

/** PowerPoint 里的一个对象。 */
export interface Obj {
  /** 讲义里的 id；move 组用组里最早出现的那个元素的 id */
  id: string
  /** 选择窗格里的名字。!! 开头的名字平滑切换按名字配对，后面的 ~数字 用来断开不该配对的两页 */
  name: string
  /** 画面取自这个元素 */
  elem: Elem
  /** 在讲义里的先后次序，决定同一次点击里谁先入场 */
  order: number
  /** 进页时就在画面上 */
  shown: boolean
  /** 第几步入场 */
  enterAt: number
  anim: Enter
  moves: Move[]
  /** 从这一步起消失 */
  exitAt: number | null
  /** 上一页也有它，而且这一页进页时它就在：靠平滑切换接上，不再单独入场 */
  shared: boolean
  /** 点击后打开的文件（模拟器启动页） */
  link?: string
}

/** 一条动画。 */
export interface Effect {
  obj: Obj
  /** 比这一步的开始晚多少毫秒 */
  delay: number
  kind: 'enter' | 'exit' | 'move'
  move?: Move
}

/** 一次点击（或者进页时自动播放的那一组）里的动画。 */
export interface Group {
  /** 进页后自动播放 */
  start: boolean
  effects: Effect[]
}

const objOf = (e: Elem, order: number, link?: string): Obj => ({
  id: e.id,
  name: '',
  elem: e,
  order,
  shown: e.build === 0,
  enterAt: e.build,
  anim: e.anim ?? 'fade',
  moves: [],
  exitAt: e.until ?? null,
  shared: false,
  link,
})

/** 几个元素的外观是否完全一样（大小、形状、文字），只允许描边和填充的颜色不同。 */
const lookOf = (e: Elem): string | null => (e.kind === 'shape' ? JSON.stringify([e.shape, Math.round(e.w), Math.round(e.h), e.radius ?? null, e.dash ?? null, e.text ?? null]) : null)

/** move 组能不能合并成一个对象：几个元素得是同样大小、同样文字的形状，出现的步骤一个比一个晚，中间没有断档。 */
function solid(members: Elem[]): boolean {
  if (members.length < 2) return false
  const want = lookOf(members[0]!)
  if (want === null) return false
  const sorted = [...members].sort((a, b) => a.build - b.build)
  return sorted.every((m, i) => {
    if (lookOf(m) !== want) return false
    // 网页版里始终显示步骤最靠后的那一个，所以前一个写没写 until 都一样；只有它明确要求在中途消失才算断档
    const next: Elem | undefined = sorted[i + 1]
    return !next || (next.build > m.build && (m.until === undefined || m.until >= next.build))
  })
}

/** 把一个 move 组合成一个对象：画面取最早出现的那个元素，之后的每次换位置记成一段移动。 */
function groupObj(members: Elem[], order: number): Obj {
  const sorted = [...members].sort((a, b) => a.build - b.build)
  const first = sorted[0] as ShapeElem
  const moves: Move[] = []
  for (let k = 1; k < sorted.length; k++) {
    const from = sorted[k - 1] as ShapeElem
    const to = sorted[k] as ShapeElem
    // 新位置上有描边才换色；动画没法把描边去掉
    moves.push({ build: to.build, from, to, stroke: to.stroke && from.stroke !== to.stroke ? to.stroke : undefined })
  }
  return {
    // 沿用最早出现的那个元素的 id。跨页时按它配对：上一页最后停在哪个位置，平滑切换就从哪里接过来
    id: first.id,
    name: '',
    elem: first,
    order,
    shown: first.build === 0,
    enterAt: first.build,
    anim: first.anim ?? 'pop',
    moves,
    exitAt: sorted.at(-1)!.until ?? null,
    shared: false,
  }
}

/** 一页里的对象，按叠放次序：不会移动的在前，会移动的压在上面（网页版里它们带 z-index）。 */
export function objectsOf(slide: Slide): Obj[] {
  const link = slide.demo ? `demo-${slide.demo}.html` : undefined
  const groups = new Map<string, Elem[]>()
  for (const e of slide.elems) {
    if (!e.move) continue
    const g = groups.get(e.move)
    if (g) g.push(e)
    else groups.set(e.move, [e])
  }
  const merged = new Map<string, Elem[]>()
  for (const [key, members] of groups) if (solid(members)) merged.set(key, members)

  const still: Obj[] = []
  const moving: Obj[] = []
  const done = new Set<string>()
  slide.elems.forEach((e, i) => {
    if (!e.move) {
      // 第 24 页的「在模拟器中打开」（橙色的胶囊和上面那行字）和自己补的按钮带超链接
      still.push(objOf(e, i, e.id === 'open-sim' || e.id === 'open-sim-t' || e.id === DEMO_ID ? link : undefined))
      return
    }
    const members = merged.get(e.move)
    if (!members) {
      moving.push(objOf(e, i))
      return
    }
    // 组对象只建一次，放在组里第一个元素的位置上
    if (done.has(e.move)) return
    done.add(e.move)
    moving.push(groupObj(members, i))
  })
  return [...still, ...moving]
}

/**
 * 全部页面的对象。逐页决定对象名和哪些对象靠平滑切换接上。
 *
 * 名字里的 ~数字：一个对象在上一页进页时就在、在这一页却要等到某一步才出现时，
 * 两页不能配对（否则平滑切换会把它提前带出来），所以从那一页起给它换一个名字。
 * 等它再次两页都在时，用的是同一个新名字，照样能接上。
 */
export function planDeck(slides: Slide[]): Obj[][] {
  const version = new Map<string, number>()
  let prev = new Set<string>()
  return slides.map((slide) => {
    const objs = objectsOf(slide)
    for (const o of objs) {
      const had = prev.has(o.id)
      if (!had) version.set(o.id, 0)
      else if (!o.shown) version.set(o.id, (version.get(o.id) ?? 0) + 1)
      const v = version.get(o.id) ?? 0
      o.name = `!!${o.id}${v ? `~${v}` : ''}`
      o.shared = had && o.shown
    }
    prev = new Set(objs.map((o) => o.id))
    return objs
  })
}

/**
 * 一页的动画分组：进页时自动播放的一组（新出现、又没法靠平滑切换接上的对象），
 * 之后每点一次一组。同一次点击里，先消失的立刻淡出，移动的立刻出发，新出现的按讲义里的次序依次入场。
 */
export function groupsOf(objs: Obj[], max: number): Group[] {
  const byOrder = [...objs].sort((a, b) => a.order - b.order)
  const entering = (n: number): Effect[] => {
    const fresh = byOrder.filter((o) => !o.shared && o.enterAt === n)
    // 一次出现很多元素时让它们在 0.7 秒里均匀地陆续出现，否则每个晚 45 毫秒（和网页版相同）
    return fresh.map((o, i) => ({ obj: o, delay: fresh.length > 16 ? Math.round((i / fresh.length) * 700) : i * 45, kind: 'enter' }))
  }
  const out: Group[] = []
  const opening = entering(0)
  if (opening.length) out.push({ start: true, effects: opening })
  for (let n = 1; n <= max; n++) {
    const effects: Effect[] = []
    for (const o of byOrder) if (o.exitAt === n) effects.push({ obj: o, delay: 0, kind: 'exit' })
    for (const o of byOrder) for (const move of o.moves) if (move.build === n) effects.push({ obj: o, delay: 0, kind: 'move', move })
    effects.push(...entering(n))
    if (effects.length) out.push({ start: false, effects })
  }
  return out
}

/** 这一页要点几次：取各页里最大的分步数。 */
export const clicksOf = (slide: Slide): number => maxBuild(slide)
