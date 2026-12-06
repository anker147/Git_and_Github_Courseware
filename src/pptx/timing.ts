/**
 * 一页的动画时间线（<p:timing>）。
 * 每一种动画的 XML 都照抄本机 PowerPoint 自己写出来的样子（见 refs/pptx-anim/ 里的参考文件和 make-reference.ps1）：
 * 淡入 10、上浮 47、缩放 23、擦除 22、动作路径 63、更改线条颜色 7。只改参数，不改结构。
 */
import { CANVAS, HEX, type Color, type Elem } from '../deck/model'
import type { Group, Obj } from './plan'
import { hex } from './xml'

/** 对象在幻灯片里的编号和种类：编号是 <p:cNvPr id>，动画靠它指明对象。 */
export interface Target {
  spid: number
  kind: 'sp' | 'cxn' | 'pic'
}

/** 各段动画的时长（毫秒），照着网页版的观感定的 */
const DUR = { fade: 450, rise: 600, pop: 500, wipe: 600, exit: 220, move: 600, color: 600 } as const

/** 擦除的方向。滤镜名说的是从哪一边开始出现：wipe(up) 从上往下铺开，wipe(left) 从左往右铺开。放映实测确认过。 */
const WIPE = {
  left: { filter: 'wipe(left)', subtype: 8 },
  right: { filter: 'wipe(right)', subtype: 2 },
  top: { filter: 'wipe(up)', subtype: 1 },
  bottom: { filter: 'wipe(down)', subtype: 4 },
} as const

type Side = keyof typeof WIPE

interface Preset {
  id: number
  cls: 'entr' | 'exit' | 'path' | 'emph'
  subtype?: number
  /** 加在动画节点上的其它属性，比如先加速后减速 */
  extra?: string
}

/** 一条动画要做的事。 */
type Action =
  | { do: 'fade-in' }
  | { do: 'rise' }
  | { do: 'pop' }
  | { do: 'wipe'; side: Side }
  | { do: 'fade-out' }
  | { do: 'path'; dx0: number; dy0: number; dx1: number; dy1: number }
  | { do: 'stroke'; color: Color }

/** 一条动画：对哪个对象、什么时候、做什么。 */
interface Piece {
  target: Target
  action: Action
  /** 比这一步的开始晚多少毫秒 */
  delay: number
}

/** 线从哪一头画起：终点在右边就是从左往右画，依此类推。 */
function sideOf(e: Elem): Side {
  if (e.kind !== 'line') return 'left'
  return Math.abs(e.x2 - e.x) >= Math.abs(e.y2 - e.y) ? (e.x2 >= e.x ? 'left' : 'right') : e.y2 >= e.y ? 'top' : 'bottom'
}

/** 入场动画：线的 draw 和 wipe 都是「从起点画过去」；其余按 anim 来，没写的当淡入。 */
function enterAction(o: Obj): Action {
  if (o.elem.kind === 'line' && (o.anim === 'draw' || o.anim === 'wipe')) return { do: 'wipe', side: sideOf(o.elem) }
  if (o.anim === 'rise') return { do: 'rise' }
  if (o.anim === 'pop') return { do: 'pop' }
  return { do: 'fade-in' }
}

const PRESET: Record<Action['do'], Preset> = {
  'fade-in': { id: 10, cls: 'entr', subtype: 0 },
  rise: { id: 47, cls: 'entr', subtype: 0 },
  pop: { id: 23, cls: 'entr', subtype: 16 },
  wipe: { id: 22, cls: 'entr' },
  'fade-out': { id: 10, cls: 'exit', subtype: 0 },
  // 63 是预设的「向右」路径；accel 和 decel 让它先慢起、再稳稳停住
  path: { id: 63, cls: 'path', subtype: 0, extra: ' accel="15000" decel="65000"' },
  stroke: { id: 7, cls: 'emph', subtype: 2 },
}

/**
 * 把一页的分组展开成一条条动画。
 * 外层每一项对应 plan 里的一条动画；一次移动还带着换颜色时，它在 PowerPoint 里是两条，所以是两项。
 */
export function piecesOf(groups: Group[], targetOf: (o: Obj) => Target): Piece[][] {
  const out: Piece[][] = []
  for (const g of groups) {
    for (const eff of g.effects) {
      const target = targetOf(eff.obj)
      if (eff.kind === 'enter') out.push([{ target, action: enterAction(eff.obj), delay: eff.delay }])
      else if (eff.kind === 'exit') out.push([{ target, action: { do: 'fade-out' }, delay: eff.delay }])
      else if (eff.move) {
        // 动作路径的坐标是相对对象最初的位置、按整页宽高的比例写的
        const m = eff.move
        const list: Piece[] = [{ target, action: { do: 'path', dx0: m.from.x - eff.obj.elem.x, dy0: m.from.y - eff.obj.elem.y, dx1: m.to.x - eff.obj.elem.x, dy1: m.to.y - eff.obj.elem.y }, delay: eff.delay }]
        if (m.stroke) list.push({ target, action: { do: 'stroke', color: m.stroke }, delay: eff.delay })
        out.push(list)
      }
    }
  }
  return out
}

/**
 * 写出这一页的 <p:timing>。没有动画时返回空串。
 * 结构是：时间线根 → 主序列 → 每组一个节点 → 组里每条动画一个节点。
 * （PowerPoint 自己写主序列这一层时少一个 </p:cTn>，这里写成配对完整的，两种写法它都认。）
 */
export function timingXml(groups: Group[], targetOf: (o: Obj) => Target): string {
  const pieces = piecesOf(groups, targetOf)
  if (!pieces.length) return ''
  // 每个编号在整页里只能出现一次。1 是时间线的根，2 是主序列
  let seq = 2
  const next = (): number => ++seq
  const tgt = (t: Target): string => `<p:tgtEl><p:spTgt spid="${t.spid}"/></p:tgtEl>`
  const names = (list: string[]): string => `<p:attrNameLst>${list.map((a) => `<p:attrName>${a}</p:attrName>`).join('')}</p:attrNameLst>`
  const setVis = (t: Target, delay: number, to: 'visible' | 'hidden'): string =>
    `<p:set><p:cBhvr><p:cTn id="${next()}" dur="1" fill="hold"><p:stCondLst><p:cond delay="${delay}"/></p:stCondLst></p:cTn>${tgt(t)}${names(['style.visibility'])}</p:cBhvr><p:to><p:strVal val="${to}"/></p:to></p:set>`
  const effect = (t: Target, dur: number, dir: 'in' | 'out', filter: string): string =>
    `<p:animEffect transition="${dir}" filter="${filter}"><p:cBhvr><p:cTn id="${next()}" dur="${dur}"/>${tgt(t)}</p:cBhvr></p:animEffect>`
  /** 位置或大小从 from 变到 to。#ppt_x、#ppt_y 这类是 PowerPoint 的公式，指对象原本的位置和大小 */
  const tween = (t: Target, dur: number, attr: string, from: string, to: string): string =>
    `<p:anim calcmode="lin" valueType="num"><p:cBhvr><p:cTn id="${next()}" dur="${dur}" fill="hold"/>${tgt(t)}${names([attr])}</p:cBhvr><p:tavLst><p:tav tm="0"><p:val>${from}</p:val></p:tav><p:tav tm="100000"><p:val>${to}</p:val></p:tav></p:tavLst></p:anim>`
  const str = (v: string): string => `<p:strVal val="${v}"/>`
  const flt = (v: number): string => `<p:fltVal val="${v}"/>`
  const color = (t: Target, dur: number, attr: string, to: Color): string =>
    `<p:animClr clrSpc="rgb" dir="cw"><p:cBhvr><p:cTn id="${next()}" dur="${dur}" fill="hold"/>${tgt(t)}${names([attr])}</p:cBhvr><p:to><a:srgbClr val="${hex(HEX[to])}"/></p:to></p:animClr>`
  const setProp = (t: Target, dur: number, attr: string, to: string): string =>
    `<p:set><p:cBhvr><p:cTn id="${next()}" dur="${dur}" fill="hold"/>${tgt(t)}${names([attr])}</p:cBhvr><p:to><p:strVal val="${to}"/></p:to></p:set>`

  /** 一条动画里面的动作。调用时现取编号，所以编号是按出现的先后排的 */
  const bodyOf = (t: Target, a: Action): string => {
    switch (a.do) {
      case 'fade-in':
        return setVis(t, 0, 'visible') + effect(t, DUR.fade, 'in', 'fade')
      case 'rise':
        // 淡入的同时从下方 16 像素处升上来（画布 900 像素高，16 像素约是 1.8%）
        return setVis(t, 0, 'visible') + effect(t, DUR.rise, 'in', 'fade') + tween(t, DUR.rise, 'ppt_x', str('#ppt_x'), str('#ppt_x')) + tween(t, DUR.rise, 'ppt_y', str('#ppt_y-0.018'), str('#ppt_y'))
      case 'pop':
        return setVis(t, 0, 'visible') + tween(t, DUR.pop, 'ppt_w', flt(0), str('#ppt_w')) + tween(t, DUR.pop, 'ppt_h', flt(0), str('#ppt_h'))
      case 'wipe':
        return setVis(t, 0, 'visible') + effect(t, DUR.wipe, 'in', WIPE[a.side].filter)
      case 'fade-out':
        return effect(t, DUR.exit, 'out', 'fade') + setVis(t, DUR.exit - 1, 'hidden')
      case 'path': {
        // 每一段都从上一段结束的地方起算（M 后面那一项），所以接起来不会跳回原处
        const f = (dx: number, dy: number): string => `${(dx / CANVAS.w).toFixed(5)} ${(dy / CANVAS.h).toFixed(5)}`
        const path = `M ${f(a.dx0, a.dy0)} L ${f(a.dx1, a.dy1)} E`
        return `<p:animMotion origin="layout" path="${path}" pathEditMode="relative" ptsTypes=""><p:cBhvr><p:cTn id="${next()}" dur="${DUR.move}" fill="hold"/>${tgt(t)}${names(['ppt_x', 'ppt_y'])}</p:cBhvr></p:animMotion>`
      }
      case 'stroke':
        return color(t, DUR.color, 'stroke.color', a.color) + setProp(t, DUR.color, 'stroke.on', 'true')
    }
  }

  /** 同一个对象上每多一条动画，grpId 加一；bldLst 里逐条登记 */
  const counted = new Map<number, number>()
  const builds: { spid: number; grpId: number }[] = []
  let cursor = 0
  const groupXml = groups
    .map((g) => {
      const outer = next()
      const inner = next()
      const start = g.start
      const effects = g.effects
        .map((_, i) => {
          // 组里的第一条决定这一组怎么开始（自动接着播，或者等一次点击）；它带的其它几条都是同时进行
          const node = i === 0 ? (start ? 'afterEffect' : 'clickEffect') : 'withEffect'
          return (pieces[cursor++] ?? [])
            .map((p, j) => {
              const preset = PRESET[p.action.do]
              const own = next()
              const body = bodyOf(p.target, p.action)
              let grp = ''
              // 强调类动画（换颜色）没有 grpId，也不登记；连接线和图片同样不登记
              if (p.target.kind === 'sp' && preset.cls !== 'emph') {
                const grpId = counted.get(p.target.spid) ?? 0
                counted.set(p.target.spid, grpId + 1)
                builds.push({ spid: p.target.spid, grpId })
                grp = ` grpId="${grpId}"`
              }
              const subtype = p.action.do === 'wipe' ? WIPE[p.action.side].subtype : preset.subtype
              const sub = subtype !== undefined ? ` presetSubtype="${subtype}"` : ''
              return `<p:par><p:cTn id="${own}" presetID="${preset.id}" presetClass="${preset.cls}"${sub}${preset.extra ?? ''} fill="hold"${grp} nodeType="${j === 0 ? node : 'withEffect'}"><p:stCondLst><p:cond delay="${p.delay}"/></p:stCondLst><p:childTnLst>${body}</p:childTnLst></p:cTn></p:par>`
            })
            .join('')
        })
        .join('')
      // 进页后自动播放的那一组在幻灯片开始时启动；其余的每组等一次点击
      const cond = start ? '<p:cond delay="indefinite"/><p:cond evt="onBegin" delay="0"><p:tn val="2"/></p:cond>' : '<p:cond delay="indefinite"/>'
      return `<p:par><p:cTn id="${outer}" fill="hold"><p:stCondLst>${cond}</p:stCondLst><p:childTnLst><p:par><p:cTn id="${inner}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>${effects}</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>`
    })
    .join('')

  const bld = builds.length ? `<p:bldLst>${builds.map((b) => `<p:bldP spid="${b.spid}" grpId="${b.grpId}" animBg="1"/>`).join('')}</p:bldLst>` : ''
  return `<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst><p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>${groupXml}</p:childTnLst></p:cTn><p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst><p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst>${bld}</p:timing>`
}
