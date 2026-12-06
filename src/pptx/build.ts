/**
 * 组装 .pptx：用 PptxGenJS 建文件包（母版、图片、备注、各种清单），再把每一页的画面换成按讲义模型生成的对象，
 * 最后给每一页写上平滑切换和动画时间线，并留下一份清单供 verify-pptx.ps1 对照。
 */
import JSZip from 'jszip'
import pptxgen from 'pptxgenjs'
import { textWidth } from '../deck/builders'
import { CANVAS, maxBuild, type Elem, type ShapeElem, type Slide, type ViewName } from '../deck/model'
import { DECK_TITLE, SPEAKER } from '../config'
import { morphXml } from './morph'
import { DEMO_ID, groupsOf, planDeck, type Obj } from './plan'
import { connectorXml, shapeXml, textShape } from './shapes'
import { timingXml, type Target } from './timing'
import { escAttr, inch, xmlProblem } from './xml'

export { DEMO_ID }

/** 每一种画面的说明文字，写进图片的替换文字里。 */
const VIEW_LABEL: Record<ViewName, string> = {
  'github-home': 'GitHub 首页',
  'github-new': 'GitHub 新建仓库页面',
  'github-repo': 'GitHub 仓库页面',
  'github-pr': 'Pull Request 页面',
  'github-pr-merged': '合并之后的 Pull Request 页面',
  'github-compare': 'GitHub 上比较两个分支的页面',
}

/** 一张图片的键：同一个画面在不同页上大小不同，各截一张。 */
export const imageKey = (e: Extract<Elem, { kind: 'view' }>): string => `${e.view}@${e.w}x${e.h}`

/**
 * 网页版右下角有一个常驻的「在模拟器中打开」按钮；.pptx 里没有放映界面，所以在带场景的页上画一个同样的按钮，
 * 文字上是超链接，点了打开对应的启动页。第 24 页已经有自己的按钮（open-sim），不再重复。
 */
export function demoButton(): ShapeElem {
  const label = '在模拟器中打开'
  const h = 36
  return {
    kind: 'shape',
    id: DEMO_ID,
    build: 0,
    x: CANVAS.w - 96 - Math.ceil(textWidth(label, 14, false) + 44),
    y: CANVAS.h - h - 10,
    w: Math.ceil(textWidth(label, 14, false) + 44),
    h,
    shape: 'round',
    radius: 8,
    fill: 'accent',
    anim: 'rise',
    text: { text: label, size: 14, color: 'white', bold: true, align: 'center', valign: 'middle', leading: 1 },
  }
}

/** 给带场景的页面补上按钮（不改讲义本身）。 */
export function withDemoButtons(slides: Slide[]): Slide[] {
  return slides.map((slide) => {
    if (!slide.demo || slide.elems.some((e) => e.id === 'open-sim')) return slide
    return { ...slide, elems: [...slide.elems, demoButton()] }
  })
}

/** 留给 verify-pptx.ps1 的清单：每一页应该有哪些对象、多少条动画、要点几次。 */
export interface Manifest {
  slides: { title: string; objects: string[]; effects: number; clicks: number; morph: boolean }[]
}

export interface BuildResult {
  pptx: Buffer
  manifest: Manifest
  /** 每页的对象数和动画条数，构建时打印用 */
  summary: string[]
}

/** PptxGenJS 写出来的图片节点 */
const PIC = /<p:pic>[\s\S]*?<\/p:pic>/g

/** 读出文件包里的一个文本文件；没有就说明结构和预想的不一样。 */
async function readText(zip: JSZip, path: string): Promise<string> {
  const file = zip.file(path)
  if (!file) throw new Error(`文件包里没有 ${path}`)
  return file.async('string')
}

/** 主题字体换成讲义用的字体：之后在这一页上新加的文字，默认也是微软雅黑。 */
function retheme(xml: string): string {
  return xml
    .replace(/<a:latin typeface="Calibri Light"[^>]*\/>/, '<a:latin typeface="微软雅黑"/>')
    .replace(/<a:latin typeface="Calibri"[^>]*\/>/, '<a:latin typeface="微软雅黑"/>')
    .replace(/<a:ea typeface=""\/>/g, '<a:ea typeface="微软雅黑"/>')
    .replace(/<a:font script="Hans" typeface="[^"]*"\/>/g, '<a:font script="Hans" typeface="微软雅黑"/>')
}

export async function buildPptx(slides: Slide[], images: Map<string, Buffer>): Promise<BuildResult> {
  const plans = planDeck(slides)
  const pres = new pptxgen()
  pres.layout = 'LAYOUT_WIDE'
  pres.title = DECK_TITLE
  pres.subject = 'Git 与 GitHub 入门'
  pres.author = SPEAKER.name
  pres.company = ''
  pres.defineSlideMaster({ title: 'DARK', background: { color: '0D1117' } })

  // 图片交给 PptxGenJS 放进文件包：它负责编号、媒体文件和关系
  slides.forEach((slide, i) => {
    const page = pres.addSlide({ masterName: 'DARK' })
    for (const o of plans[i]!) {
      const e = o.elem
      if (e.kind !== 'view') continue
      const png = images.get(imageKey(e))
      if (!png) throw new Error(`缺少图片 ${imageKey(e)}（第 ${i + 1} 页的 ${e.id}）`)
      page.addImage({ data: `image/png;base64,${png.toString('base64')}`, x: inch(e.x), y: inch(e.y), w: inch(e.w), h: inch(e.h), objectName: o.name })
    }
    page.addNotes(slide.notes)
  })
  const raw = await pres.write({ outputType: 'nodebuffer' })

  const zip = await JSZip.loadAsync(raw)
  const manifest: Manifest = { slides: [] }
  const summary: string[] = []

  for (const [i, slide] of slides.entries()) {
    const objs = plans[i]!
    // 对象编号从 2 起（1 是形状树自己），按叠放次序排
    const targets = new Map<Obj, Target>()
    let spid = 1
    const parts: string[] = []
    let pic = 0
    const pics = [...(await readText(zip, `ppt/slides/slide${i + 1}.xml`)).matchAll(PIC)].map((m) => m[0])
    const links = new Map<string, string>()
    for (const o of objs) {
      spid++
      const e = o.elem
      const kind = e.kind === 'line' ? 'cxn' : e.kind === 'view' ? 'pic' : 'sp'
      targets.set(o, { spid, kind })
      let link: string | undefined
      if (o.link) {
        if (!links.has(o.link)) links.set(o.link, `rIdLink${links.size + 1}`)
        link = links.get(o.link)
      }
      if (e.kind === 'text') parts.push(textShape(spid, o.name, e, link))
      else if (e.kind === 'shape') parts.push(shapeXml(spid, o.name, e, link))
      else if (e.kind === 'line') parts.push(connectorXml(spid, o.name, e))
      else {
        // 图片节点是 PptxGenJS 写的：换成自己的编号和名字，补上说明文字
        const node = pics[pic++]
        if (!node) throw new Error(`第 ${i + 1} 页的图片 ${o.id} 没有生成`)
        const tag = `<p:cNvPr id="${spid}" name="${escAttr(o.name)}" descr="${escAttr(VIEW_LABEL[e.view])}"/>`
        const fixed = node.replace(/<p:cNvPr [^>]*?(?:\/>|>\s*<\/p:cNvPr>)/, tag)
        if (fixed === node) throw new Error(`第 ${i + 1} 页的图片节点和预想的不一样`)
        parts.push(fixed)
      }
    }

    const groups = groupsOf(objs, maxBuild(slide))
    const timing = timingXml(groups, (o) => targets.get(o)!)
    const path = `ppt/slides/slide${i + 1}.xml`
    let xml = await readText(zip, path)
    const headEnd = xml.indexOf('</p:grpSpPr>')
    const tailStart = xml.indexOf('</p:spTree>')
    if (headEnd < 0 || tailStart < 0) throw new Error(`${path} 的结构和预想的不一样`)
    xml = `${xml.slice(0, headEnd + '</p:grpSpPr>'.length)}${parts.join('')}${xml.slice(tailStart)}`
    // 第一页前面没有别的页，不需要切换
    xml = xml.replace('</p:clrMapOvr>', `</p:clrMapOvr>${i > 0 ? morphXml() : ''}${timing}`)
    xml = xml.replace(/<p:cSld name="[^"]*">/, `<p:cSld name="${escAttr(slide.title)}">`)

    // 自己先检查一遍：标签配对、名字不重复、对象都在画布附近
    const bad = xmlProblem(xml)
    if (bad) throw new Error(`${path} 的 XML 有问题：${bad}`)
    const names = objs.map((o) => o.name)
    if (new Set(names).size !== names.length) throw new Error(`第 ${i + 1} 页的对象名重复`)
    zip.file(path, xml)

    // 超链接的关系：文字上的链接指向同文件夹里的启动页
    if (links.size) {
      const relPath = `ppt/slides/_rels/slide${i + 1}.xml.rels`
      const rels = await readText(zip, relPath)
      const extra = [...links].map(([target, id]) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${escAttr(target)}" TargetMode="External"/>`).join('')
      zip.file(relPath, rels.replace('</Relationships>', `${extra}</Relationships>`))
    }

    const clicks = groups.filter((g) => !g.start).length
    const effects = groups.reduce((n, g) => n + g.effects.length, 0)
    // 一条移动如果还换颜色，PowerPoint 里是两条动画
    const extra = objs.reduce((n, o) => n + o.moves.filter((m) => m.stroke).length, 0)
    manifest.slides.push({ title: slide.title, objects: names, effects: effects + extra, clicks, morph: i > 0 })
    summary.push(`第 ${String(i + 1).padStart(2)} 页 ${slide.title}：${objs.length} 个对象，${effects + extra} 条动画，${clicks} 次点击`)
  }

  zip.file('ppt/theme/theme1.xml', retheme(await readText(zip, 'ppt/theme/theme1.xml')))
  const pptx = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 9 } })
  return { pptx, manifest, summary }
}
