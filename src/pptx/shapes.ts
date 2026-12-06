/**
 * 把讲义里的一个元素写成 PowerPoint 认得的 XML：文本框、自选图形、连接线。
 * 写法照抄本机 PowerPoint 自己生成的文件（见 refs/pptx-anim/），只是把它没有的功能补齐：
 * 形状里带文字、反方向画的线、按画布像素精确换算的位置和行距。
 */
import { parasOf } from '../deck/builders'
import { HEX, type Align, type LineElem, type Rich, type ShapeElem, type TextElem, type TextSpec, type Valign } from '../deck/model'
import { emu, escAttr, escText, hex, langOf } from './xml'

/** 正文字体和等宽字体。都是 Windows 自带的，换一台电脑打开也不会变样。 */
export const SANS = '微软雅黑'
export const MONO = 'Consolas'

const ALIGN: Record<Align, string> = { left: 'l', center: 'ctr', right: 'r' }
const ANCHOR: Record<Valign, string> = { top: 't', middle: 'ctr', bottom: 'b' }

/** 字体设置：拉丁字母、中日韩文字、复杂文种各写一项。等宽字体里没有汉字，汉字回落到正文字体，和网页版一致。 */
function fonts(mono: boolean | undefined): string {
  const latin = mono ? MONO : SANS
  const ea = mono ? SANS : SANS
  return `<a:latin typeface="${latin}"/><a:ea typeface="${ea}"/><a:cs typeface="${latin}"/>`
}

/** 一个片段的字符属性。带 link 时整段文字是一个超链接（「在模拟器中打开」的按钮）。 */
function runProps(spec: TextSpec, run: Rich, link?: string): string {
  const { lang, alt } = langOf(run.t)
  const color = hex(HEX[run.c ?? spec.color])
  const bold = run.b ?? spec.bold ? ' b="1"' : ''
  const linkXml = link ? `<a:hlinkClick r:id="${link}"/>` : ''
  return `<a:rPr lang="${lang}" altLang="${alt}" sz="${Math.round(spec.size * 100)}"${bold} dirty="0"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill>${fonts(spec.mono)}${linkXml}</a:rPr>`
}

/**
 * 文字主体：若干段，每段若干片段。
 * 行距用固定磅值，等于网页版的「字号 × 行高倍数」，两个版本一行占的高度完全相同。
 * 等宽文字（终端、标签）不换行：构建时已经按宽度折好行；正文正常换行。
 */
export function txBody(spec: TextSpec, o: { box?: boolean; padX?: number; link?: string } = {}): string {
  const paras = parasOf(spec.text)
  const ins = o.box ? `lIns="0" tIns="0" rIns="0" bIns="0"` : `lIns="${emu(o.padX ?? 12)}" tIns="0" rIns="${emu(o.padX ?? 12)}" bIns="0"`
  const body = `<a:bodyPr wrap="${spec.mono ? 'none' : 'square'}" ${ins} rtlCol="0" anchor="${ANCHOR[spec.valign ?? 'top']}"><a:noAutofit/></a:bodyPr>`
  const line = Math.round(spec.size * (spec.leading ?? 1.3) * 100)
  const last = paras.at(-1)?.at(-1)
  const lastLang = last ? langOf(last.t) : { lang: 'zh-CN', alt: 'en-US' }
  const paragraphs = paras
    .map((runs) => {
      const pieces = runs
        .filter((r) => r.t !== '')
        .map((r) => `<a:r>${runProps(spec, r, o.link)}<a:t>${escText(r.t)}</a:t></a:r>`)
        .join('')
      return `<a:p><a:pPr algn="${ALIGN[spec.align ?? 'left']}" marL="0" indent="0"><a:lnSpc><a:spcPts val="${line}"/></a:lnSpc><a:buNone/></a:pPr>${pieces}<a:endParaRPr lang="${lastLang.lang}" altLang="${lastLang.alt}" sz="${Math.round(spec.size * 100)}" dirty="0"/></a:p>`
    })
    .join('')
  return `<p:txBody>${body}<a:lstStyle/>${paragraphs}</p:txBody>`
}

/** 一个对象在幻灯片里的位置和身份。 */
export interface Frame {
  id: number
  name: string
  x: number
  y: number
  w: number
  h: number
}

/** 形状的位置。描边是画在边框线两侧的，网页版的边框画在盒子里面，所以把盒子向里收半个线宽，两版看起来一样大。 */
function xfrm(f: Frame, inset = 0, flipH = false, flipV = false): string {
  const attrs = `${flipH ? ' flipH="1"' : ''}${flipV ? ' flipV="1"' : ''}`
  return `<a:xfrm${attrs}><a:off x="${emu(f.x + inset)}" y="${emu(f.y + inset)}"/><a:ext cx="${emu(Math.max(0, f.w - inset * 2))}" cy="${emu(Math.max(0, f.h - inset * 2))}"/></a:xfrm>`
}

/** 对象的身份。带 link 时整个形状是一个超链接（写法照抄 PowerPoint：<a:hlinkClick> 是 <p:cNvPr> 的第一个子元素）。 */
const nv = (f: Frame, text: boolean, link?: string): string =>
  `<p:nvSpPr><p:cNvPr id="${f.id}" name="${escAttr(f.name)}">${link ? `<a:hlinkClick r:id="${link}"/>` : ''}</p:cNvPr><p:cNvSpPr${text ? ' txBox="1"' : ''}/><p:nvPr/></p:nvSpPr>`

const solid = (c: string): string => `<a:solidFill><a:srgbClr val="${hex(c)}"/></a:solidFill>`

/** 预设几何：矩形、圆角矩形、胶囊、圆、菱形。 */
function geom(e: ShapeElem, w: number, h: number): string {
  if (e.shape === 'circle') return '<a:prstGeom prst="ellipse"><a:avLst/></a:prstGeom>'
  if (e.shape === 'diamond') return '<a:prstGeom prst="diamond"><a:avLst/></a:prstGeom>'
  if (e.shape === 'rect') return '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>'
  // 圆角半径折算成短边的百分比，最大是一半
  const r = e.shape === 'pill' ? Math.min(w, h) / 2 : (e.radius ?? 12)
  const adj = Math.round((Math.min(r, Math.min(w, h) / 2) / Math.min(w, h)) * 100000)
  return `<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val ${adj}"/></a:avLst></a:prstGeom>`
}

function lineOf(e: ShapeElem, sw: number): string {
  if (!e.stroke) return '<a:ln><a:noFill/></a:ln>'
  return `<a:ln w="${emu(sw)}" cap="flat">${solid(HEX[e.stroke])}<a:prstDash val="solid"/></a:ln>`
}

/** 文本框。 */
export function textShape(id: number, name: string, e: TextElem, link?: string): string {
  const f: Frame = { id, name, x: e.x, y: e.y, w: e.w, h: e.h }
  return `<p:sp>${nv(f, true)}<p:spPr>${xfrm(f)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></p:spPr>${txBody(e, { box: true, link })}</p:sp>`
}

/** 自选图形，可以带文字（胶囊标签）。带 link 时形状本身和里面的文字都是超链接。 */
export function shapeXml(id: number, name: string, e: ShapeElem, link?: string): string {
  const f: Frame = { id, name, x: e.x, y: e.y, w: e.w, h: e.h }
  const sw = e.stroke ? e.strokeW ?? 1 : 0
  const body = e.text ? txBody(e.text, { padX: 12, link }) : '<p:txBody><a:bodyPr rtlCol="0" anchor="ctr"/><a:lstStyle/><a:p><a:endParaRPr lang="zh-CN"/></a:p></p:txBody>'
  return `<p:sp>${nv(f, false, link)}<p:spPr>${xfrm(f, sw / 2)}${geom(e, e.w, e.h)}${e.fill ? solid(HEX[e.fill]) : '<a:noFill/>'}${lineOf(e, sw)}</p:spPr>${body}</p:sp>`
}

/**
 * 连接线。线是从 (x, y) 画到 (x2, y2)：位置框取两个端点的包围盒，
 * 终点在起点左边或上边时用翻转表示。箭头用大号，和网页版 16 像素的箭头差不多大。
 */
export function connectorXml(id: number, name: string, e: LineElem): string {
  const f: Frame = { id, name, x: Math.min(e.x, e.x2), y: Math.min(e.y, e.y2), w: Math.abs(e.x2 - e.x), h: Math.abs(e.y2 - e.y) }
  const arrow = e.arrow === 'start' || e.arrow === 'both' ? '<a:headEnd type="triangle" w="lg" len="lg"/>' : '<a:headEnd type="none" w="lg" len="lg"/>'
  const tail = e.arrow === 'end' || e.arrow === 'both' ? '<a:tailEnd type="triangle" w="lg" len="lg"/>' : '<a:tailEnd type="none" w="lg" len="lg"/>'
  const dash = e.dash ? '<a:custDash><a:ds d="266667" sp="200000"/></a:custDash>' : '<a:prstDash val="solid"/>'
  const x = xfrm(f, 0, e.x2 < e.x, e.y2 < e.y)
  return `<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="${f.id}" name="${escAttr(f.name)}"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr><p:spPr>${x}<a:prstGeom prst="line"><a:avLst/></a:prstGeom><a:ln w="${emu(e.width ?? 3)}" cap="flat">${solid(HEX[e.color])}${dash}${arrow}${tail}</a:ln></p:spPr></p:cxnSp>`
}
