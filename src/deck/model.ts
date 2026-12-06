import type { PresetId } from '../sim/scenarios'

/**
 * 讲义的数据模型：每一页是一组放在 1600×900 画布上的元素。
 * Web 和 .pptx 两个渲染器都只认这份模型，所以文案、版式、出现顺序完全一致。
 * 坐标和尺寸的单位是画布像素；字号的单位是磅（1pt = 5/3px）。
 */

export const CANVAS = { w: 1600, h: 900 } as const
export const PT = 5 / 3

/** 讲义用到的颜色。绿和红只表达新增和删除，橙色是唯一的强调色。 */
export type Color = 'ink' | 'muted' | 'accent' | 'added' | 'deleted' | 'changed' | 'info' | 'teammate' | 'canvas' | 'panel' | 'inset' | 'overlay' | 'line' | 'line-strong' | 'white'

export const HEX: Record<Color, string> = {
  ink: '#e6edf3',
  muted: '#8d96a0',
  accent: '#f05133',
  added: '#3fb950',
  deleted: '#f85149',
  changed: '#d29922',
  info: '#58a6ff',
  teammate: '#1f6feb',
  canvas: '#0d1117',
  panel: '#161b22',
  inset: '#010409',
  overlay: '#212830',
  line: '#30363d',
  'line-strong': '#484f58',
  white: '#ffffff',
}

export type Align = 'left' | 'center' | 'right'
export type Valign = 'top' | 'middle' | 'bottom'

/** 入场方式：淡入、上浮、弹出、画线、擦除 */
export type Enter = 'fade' | 'rise' | 'pop' | 'draw' | 'wipe'

export interface Box {
  x: number
  y: number
  w: number
  h: number
}

interface Base {
  /** 跨页相同的 id 表示同一个对象：翻页时它从原位置平滑移到新位置 */
  id: string
  /** 第几次点击出现，0 表示进页时就在 */
  build: number
  /** 从这一步起消失（不含）；不填表示留到本页结束 */
  until?: number
  /** 同一个 move 组里的元素在 Web 版被当成一个会移动的对象 */
  move?: string
  anim?: Enter
}

/** 富文本里的一段：可以有自己的颜色或粗体，终端输出靠它还原 Git 的配色。 */
export interface Rich {
  t: string
  c?: Color
  b?: boolean
}

/** 一段文字：纯字符串，或带样式的片段 */
export type Para = string | Rich[]

export interface TextSpec {
  /** 一段或多段文字 */
  text: Para | Para[]
  /** 磅 */
  size: number
  color: Color
  bold?: boolean
  mono?: boolean
  align?: Align
  valign?: Valign
  /** 行高倍数 */
  leading?: number
}

export interface TextElem extends Base, Box, TextSpec {
  kind: 'text'
}

export interface ShapeElem extends Base, Box {
  kind: 'shape'
  shape: 'rect' | 'round' | 'pill' | 'circle' | 'diamond'
  fill?: Color
  stroke?: Color
  strokeW?: number
  dash?: boolean
  /** round 形状的圆角半径 */
  radius?: number
  text?: TextSpec
}

export interface LineElem extends Base {
  kind: 'line'
  x: number
  y: number
  x2: number
  y2: number
  color: Color
  width?: number
  dash?: boolean
  arrow?: 'end' | 'start' | 'both'
}

/** 由网页组件渲染的复杂画面。Web 版直接渲染组件，.pptx 版把它截成图片插入。 */
export const VIEW_NAMES = ['github-home', 'github-new', 'github-repo', 'github-pr', 'github-pr-merged', 'github-compare'] as const
export type ViewName = (typeof VIEW_NAMES)[number]

export interface ViewElem extends Base, Box {
  kind: 'view'
  view: ViewName
}

export type Elem = TextElem | ShapeElem | LineElem | ViewElem

export interface Slide {
  /** 0 起的序号由数组位置决定；这里只放内容 */
  title: string
  section: string
  /** 讲者备注 */
  notes: string
  elems: Elem[]
  /** 这一页对应的模拟器场景 */
  demo?: PresetId
}

export const maxBuild = (slide: Slide): number => slide.elems.reduce((m, e) => Math.max(m, e.build), 0)

/** 某一步时这个元素是否在画面上。 */
export const isActive = (e: Elem, step: number): boolean => e.build <= step && (e.until === undefined || step < e.until)

/** 一次点击里新出现的元素，按 id 排序后依次入场。 */
export const entering = (slide: Slide, step: number): Elem[] => slide.elems.filter((e) => e.build === step)
