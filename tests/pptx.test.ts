import { describe, expect, it } from 'vitest'
import JSZip from 'jszip'
import { CANVAS, maxBuild, type Elem, type LineElem, type Slide } from '../src/deck/model'
import { SLIDES } from '../src/deck/slides'
import { buildPptx, DEMO_ID, demoButton, imageKey, withDemoButtons } from '../src/pptx/build'
import { groupsOf, planDeck, type Obj } from '../src/pptx/plan'
import { connectorXml, shapeXml, textShape } from '../src/pptx/shapes'
import { timingXml, type Target } from '../src/pptx/timing'
import { emu, escAttr, escText, inch, xmlProblem } from '../src/pptx/xml'

/** 一张 1×1 的透明 PNG，测试里用它顶替截出来的画面 */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')

const deck = withDemoButtons(SLIDES)
const plans = planDeck(deck)

/** 给一页的对象编上号，然后写出它的时间线 */
function timingOf(objs: Obj[]): string {
  const targets = new Map<Obj, Target>()
  objs.forEach((o, i) => targets.set(o, { spid: i + 2, kind: o.elem.kind === 'line' ? 'cxn' : o.elem.kind === 'view' ? 'pic' : 'sp' }))
  return timingXml(groupsOf(objs, 12), (o) => targets.get(o)!)
}

const count = (xml: string, part: string): number => xml.split(part).length - 1

describe('对象规划', () => {
  it('每一页的对象名不重复，都以 !! 开头，能靠平滑切换配对', () => {
    for (const [i, objs] of plans.entries()) {
      const names = objs.map((o) => o.name)
      expect(new Set(names).size, `第 ${i + 1} 页`).toBe(names.length)
      for (const n of names) expect(n.startsWith('!!')).toBe(true)
    }
  })

  it('跨页接得上的对象，两页的名字一样；要等到某一步才出现的，换一个名字免得被提前带出来', () => {
    for (let i = 1; i < plans.length; i++) {
      const prev = new Map(plans[i - 1]!.map((o) => [o.id, o.name]))
      for (const o of plans[i]!) {
        const before = prev.get(o.id)
        if (!before) continue
        if (o.shown) expect(o.name, `第 ${i + 1} 页 ${o.id}`).toBe(before)
        else expect(o.name, `第 ${i + 1} 页 ${o.id}`).not.toBe(before)
        expect(o.shared).toBe(o.shown)
      }
    }
  })

  it('第一页没有可以接上的对象', () => {
    expect(plans[0]!.some((o) => o.shared)).toBe(false)
  })

  it('标题每页都在，翻页时靠平滑切换接上', () => {
    for (const [i, objs] of plans.entries()) {
      const title = objs.find((o) => o.id === 'title')!
      expect(title.shown, `第 ${i + 1} 页`).toBe(true)
      expect(title.shared).toBe(i > 0)
      expect(title.name).toBe('!!title')
    }
  })

  it('第 7 页的文件卡片是一个会移动的对象：从工作区到暂存区再到本地仓库，边框颜色跟着换', () => {
    const chip = plans[6]!.find((o) => o.id === 'areas-work-c0')!
    expect(chip.moves).toHaveLength(2)
    expect(chip.moves.map((m) => [m.build, m.stroke])).toEqual([[1, 'added'], [2, 'line-strong']])
    expect(chip.exitAt).toBeNull()
    expect(chip.link).toBeUndefined()
  })

  it('HEAD 和分支标签合并成一个对象', () => {
    const head = (n: number): Obj => plans[n - 1]!.find((o) => o.moves.length > 0 && o.elem.kind === 'shape')!
    expect(head(11).moves).toHaveLength(3)
    expect(head(12).moves).toHaveLength(1)
    expect(plans[18]!.filter((o) => o.moves.length > 0).map((o) => [o.id, o.moves.length])).toEqual([
      ['g19-p-HEAD-a', 3],
      ['g19-p-main-a', 1],
      ['g19-p-reading-a', 1],
    ])
  })

  it('画面内容不同的两个元素不合并：第 21 页的 PR 页面前后是两张图', () => {
    const views = plans[20]!.filter((o) => o.elem.kind === 'view')
    expect(views.map((o) => [o.id, o.exitAt, o.enterAt, o.moves.length])).toEqual([
      ['v222', 3, 0, 0],
      ['v223', null, 3, 0],
    ])
  })

  it('不会移动的画在下面，会移动的画在上面', () => {
    for (const objs of plans) {
      const firstMoving = objs.findIndex((o) => o.elem.move)
      if (firstMoving < 0) continue
      expect(objs.slice(firstMoving).every((o) => o.elem.move)).toBe(true)
    }
  })
})

describe('动画分组', () => {
  it('每次点击都有事发生，点击的次数等于分步数', () => {
    for (const [i, objs] of plans.entries()) {
      const groups = groupsOf(objs, maxBuild(deck[i] as Slide))
      expect(groups.filter((g) => !g.start)).toHaveLength(maxBuild(deck[i] as Slide))
      expect(groups[0]?.start).toBe(true)
      for (const g of groups) expect(g.effects.length, `第 ${i + 1} 页`).toBeGreaterThan(0)
    }
  })

  it('进页就接上的对象不再单独入场', () => {
    for (const objs of plans) {
      const groups = groupsOf(objs, 12)
      for (const g of groups) for (const e of g.effects) expect(e.obj.shared && e.kind === 'enter').toBe(false)
    }
  })

  it('同一次点击里新出现的元素依次错开 45 毫秒，一次出现很多时在 0.7 秒内均匀出现', () => {
    const many = groupsOf(plans[21]!, 0)[0]!.effects.map((e) => e.delay)
    expect(many).toHaveLength(57)
    expect(many.at(-1)).toBeLessThanOrEqual(700)
    expect(many.at(-1)!).toBeGreaterThan(650)
    const few = groupsOf(plans[1]!, 7).find((g) => !g.start)!.effects.filter((e) => e.kind === 'enter').map((e) => e.delay)
    expect(few).toEqual(few.map((_, i) => i * 45))
  })

  it('第 7 页：三次点击的边界正确，两次移动各带一条换颜色', () => {
    const xml = timingOf(plans[6]!)
    expect(count(xml, 'nodeType="clickEffect"')).toBe(3)
    expect(count(xml, 'nodeType="afterEffect"')).toBe(1)
    expect(count(xml, 'presetID="63"')).toBe(2)
    expect(count(xml, 'presetID="7" presetClass="emph"')).toBe(2)
    // 33 条动画，加上根节点和 4 组各 2 个组节点
    expect(count(xml, '<p:par><p:cTn id')).toBe(33 + 9)
    // 最后一次点击的三条：远程区域、它的标题、它的说明
    const last = xml.slice(xml.lastIndexOf('<p:par><p:cTn', xml.lastIndexOf('nodeType="clickEffect"')))
    expect(count(last, 'presetID=')).toBe(3)
  })

  it('时间线里的编号都不重复，动画指向的对象都在这一页上', () => {
    for (const objs of plans) {
      const targets = new Map<Obj, Target>()
      objs.forEach((o, i) => targets.set(o, { spid: i + 2, kind: 'sp' }))
      const xml = timingXml(groupsOf(objs, maxBuild(deck[plans.indexOf(objs)] as Slide)), (o) => targets.get(o)!)
      const ids = [...xml.matchAll(/<p:cTn id="(\d+)"/g)].map((m) => Number(m[1]))
      expect(new Set(ids).size).toBe(ids.length)
      for (const m of xml.matchAll(/<p:spTgt spid="(\d+)"/g)) expect(Number(m[1])).toBeGreaterThanOrEqual(2)
      expect(Number(Math.max(...[...xml.matchAll(/<p:spTgt spid="(\d+)"/g)].map((m) => Number(m[1]))))).toBeLessThanOrEqual(objs.length + 1)
      expect(xmlProblem(xml)).toBeNull()
    }
  })

  it('上浮是从下方 16 像素处升上来，缩放是从零放大，擦除按线的方向', () => {
    const line = (x: number, y: number, x2: number, y2: number): LineElem => ({ kind: 'line', id: `l${x}${y}${x2}${y2}`, build: 0, x, y, x2, y2, color: 'muted', anim: 'draw' })
    const wipes: [LineElem, string][] = [
      [line(0, 0, 100, 0), 'wipe(left)'],
      [line(100, 0, 0, 0), 'wipe(right)'],
      [line(0, 0, 0, 100), 'wipe(up)'],
      [line(0, 100, 0, 0), 'wipe(down)'],
    ]
    for (const [e, filter] of wipes) {
      const obj: Obj = { id: e.id, name: '!!' + e.id, elem: e, order: 0, shown: false, enterAt: 0, anim: 'draw', moves: [], exitAt: null, shared: false }
      const xml = timingOf([obj])
      expect(xml).toContain(`filter="${filter}"`)
    }
    const rise = plans[0]!.find((o) => o.anim === 'rise')!
    expect(timingOf([rise])).toContain('val="#ppt_y-0.018"')
    const pop = plans[0]!.find((o) => o.anim === 'pop')!
    expect(timingOf([pop])).toContain('<p:fltVal val="0"/>')
  })

  it('没有动画就没有时间线', () => {
    expect(timingXml([], () => ({ spid: 2, kind: 'sp' }))).toBe('')
  })
})

describe('换算', () => {
  it('画布正好铺满 13.333×7.5 英寸的幻灯片：1600 像素 = 12192000 EMU，1 像素 = 0.6 磅', () => {
    expect(emu(CANVAS.w)).toBe(12192000)
    expect(emu(CANVAS.h)).toBe(6858000)
    expect(inch(CANVAS.w)).toBeCloseTo(13.3333, 3)
    expect(inch(CANVAS.h)).toBeCloseTo(7.5, 6)
    // 40 磅的标题在画布上占 66.7 像素高，换算回去还是 40 磅
    expect((40 * (5 / 3) * 0.6)).toBeCloseTo(40, 6)
  })
})

describe('对象 XML', () => {
  const box: Extract<Elem, { kind: 'text' }> = { kind: 'text', id: 'title', build: 0, x: 96, y: 52, w: 1328, h: 96, text: 'Git 与 GitHub', size: 40, color: 'ink', bold: true, leading: 1.2 }

  it('文字框：语言按内容标，行距是固定的磅值', () => {
    const xml = textShape(2, '!!title', box)
    expect(xml).toContain('name="!!title"')
    expect(xml).toContain('<p:cNvSpPr txBox="1"/>')
    expect(xml).toContain('lang="zh-CN" altLang="en-US"')
    expect(xml).toContain('<a:latin typeface="微软雅黑"/><a:ea typeface="微软雅黑"/>')
    expect(xml).toContain('<a:spcPts val="4800"/>')
    expect(xmlProblem(`<p:sld>${xml}</p:sld>`)).toBeNull()
  })

  it('反方向的线用翻转表示，不写负数尺寸；箭头在线的终点', () => {
    const back: LineElem = { kind: 'line', id: 'a', build: 0, x: 300, y: 20, x2: 40, y2: 20, color: 'muted', arrow: 'end', width: 3 }
    const xml = connectorXml(5, '!!a', back)
    expect(xml).toContain('<a:off x="304800" y="152400"/><a:ext cx="1981200" cy="0"/>')
    expect(xml).toContain('flipH="1"')
    expect(xml).not.toContain('flipV')
    expect(xml).toContain('<a:tailEnd type="triangle" w="lg" len="lg"/>')
    expect(xml).not.toMatch(/cx="-|cy="-/)
    expect(xmlProblem(xml)).toBeNull()
  })

  it('胶囊标签：文字居中，左右各留 12 像素', () => {
    const pill = plans[6]!.find((o) => o.id === 'areas-work-c0')!
    const xml = shapeXml(9, pill.name, pill.elem as Extract<Elem, { kind: 'shape' }>)
    expect(xml).toContain('prst="roundRect"')
    expect(xml).toContain('<a:gd name="adj" fmla="val 50000"/>')
    expect(xml).toContain('lIns="91440" tIns="0" rIns="91440" bIns="0" rtlCol="0" anchor="ctr"')
    expect(xml).toContain('wrap="none"')
    expect(xml).not.toContain('hlinkClick')
  })

  it('超链接加在按钮的文字上；形状带超链接时整个形状都能点', () => {
    const xml = textShape(2, '!!b', { ...box, text: '在模拟器中打开' }, 'rIdLink1')
    expect(count(xml, '<a:hlinkClick r:id="rIdLink1"/>')).toBe(1)
    const pill = shapeXml(3, '!!open', { kind: 'shape', id: 'open', build: 0, x: 976, y: 584, w: 300, h: 60, shape: 'pill', fill: 'accent' }, 'rIdLink2')
    expect(pill).toContain('<p:cNvPr id="3" name="!!open"><a:hlinkClick r:id="rIdLink2"/></p:cNvPr>')
    expect(xmlProblem(pill)).toBeNull()
  })

  it('特殊字符会被转义', () => {
    expect(escText('a < b && "c"')).toBe('a &lt; b &amp;&amp; "c"')
    expect(escAttr('说"明"')).toBe('说&quot;明&quot;')
    expect(xmlProblem('<a><b x="1">&lt;</b></a>')).toBeNull()
    expect(xmlProblem('<a><b></a>')).toMatch(/不配对/)
    expect(xmlProblem('<a><b x=1/></a>')).toMatch(/引号/)
    expect(xmlProblem('<a>&amp;</a>')).toBeNull()
    expect(xmlProblem('<a>&</a>')).toMatch(/&/)
  })
})

describe('组装 .pptx', () => {
  const images = new Map<string, Buffer>()
  for (const s of SLIDES) for (const e of s.elems) if (e.kind === 'view') images.set(imageKey(e), PNG)

  it('带场景的页面补上按钮，第 24 页用它自己的按钮', () => {
    expect(deck).toHaveLength(SLIDES.length)
    for (const [i, s] of deck.entries()) {
      const has = s.elems.some((e) => e.id === DEMO_ID)
      expect(has, `第 ${i + 1} 页`).toBe(!!s.demo && !s.elems.some((e) => e.id === 'open-sim'))
      const button = s.elems.find((e) => e.id === DEMO_ID)
      if (button && button.kind === 'shape') {
        expect(button.x + button.w).toBeLessThanOrEqual(CANVAS.w)
        expect(button.y + button.h).toBeLessThanOrEqual(CANVAS.h)
        expect(button.y).toBeGreaterThanOrEqual(850)
      }
    }
    expect(plans[23]!.find((o) => o.id === 'open-sim')!.link).toBe('demo-repo.html')
    expect(plans[23]!.find((o) => o.id === 'open-sim-t')!.link).toBe('demo-repo.html')
    expect(plans[6]!.find((o) => o.id === DEMO_ID)!.link).toBe('demo-blank.html')
  })

  it('按钮在画布里，字号不小于 14 磅', () => {
    const b = demoButton()
    expect(b.text!.size).toBeGreaterThanOrEqual(14)
    expect(b.x).toBeGreaterThan(1000)
    expect(b.h).toBe(36)
  })

  it('写出的文件包结构完整：25 页，每页的 XML 配对正确，动画条数和清单一致', async () => {
    const { pptx, manifest } = await buildPptx(deck, images)
    const zip = await JSZip.loadAsync(pptx)
    const names = Object.keys(zip.files).filter((n) => !zip.files[n].dir)
    expect(manifest.slides).toHaveLength(25)
    expect(names.filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))).toHaveLength(25)
    expect(names.filter((n) => /^ppt\/notesSlides\/notesSlide\d+\.xml$/.test(n))).toHaveLength(25)
    const theme = await zip.file('ppt/theme/theme1.xml')!.async('string')
    expect(theme).not.toContain('Calibri')
    expect(count(theme, '微软雅黑')).toBeGreaterThan(4)

    for (const [i, m] of manifest.slides.entries()) {
      const xml = await zip.file(`ppt/slides/slide${i + 1}.xml`)!.async('string')
      expect(xmlProblem(xml), `第 ${i + 1} 页`).toBeNull()
      expect(count(xml, 'presetID="'), `第 ${i + 1} 页动画条数`).toBe(m.effects)
      expect(count(xml, 'nodeType="clickEffect"')).toBe(m.clicks)
      expect(count(xml, 'nodeType="afterEffect"')).toBeLessThanOrEqual(1)
      expect(xml.includes('<p159:morph'), `第 ${i + 1} 页平滑切换`).toBe(m.morph)
      for (const name of m.objects) expect(xml, `第 ${i + 1} 页 ${name}`).toContain(`name="${escAttr(name)}"`)
      // 形状树自己占 1 号，对象编号从 2 起连续排列，图片也一样
      const ids = [...xml.matchAll(/<p:cNvPr id="(\d+)"/g)].map((x) => Number(x[1]))
      expect(ids, `第 ${i + 1} 页`).toEqual(ids.map((_, k) => k + 1))
      expect(ids).toHaveLength(m.objects.length + 1)
      expect(xml).not.toMatch(/(cx|cy)="-/)
      // 讲者备注都在
      const notes = await zip.file(`ppt/notesSlides/notesSlide${i + 1}.xml`)!.async('string')
      expect(notes).toContain(escText(deck[i]!.notes.slice(0, 12)))
    }
  })

  it('带场景的页面有指向启动页的超链接，其它页面没有', async () => {
    const { pptx } = await buildPptx(deck, images)
    const zip = await JSZip.loadAsync(pptx)
    for (const [i, s] of deck.entries()) {
      const rels = await zip.file(`ppt/slides/_rels/slide${i + 1}.xml.rels`)!.async('string')
      const xml = await zip.file(`ppt/slides/slide${i + 1}.xml`)!.async('string')
      const links = [...rels.matchAll(/Target="(demo-[\w-]+\.html)"/g)].map((m) => m[1])
      if (s.demo) {
        expect(links, `第 ${i + 1} 页`).toEqual([`demo-${s.demo}.html`])
        // 一个在形状上（整个按钮都能点），一个在文字上
        expect(count(xml, '<a:hlinkClick'), `第 ${i + 1} 页`).toBe(2)
      } else {
        expect(links).toEqual([])
        expect(xml).not.toContain('hlinkClick')
      }
    }
  })

  it('第一页不需要切换，其余每页都有平滑切换，老版本退回到淡入淡出', async () => {
    const { pptx } = await buildPptx(deck, images)
    const zip = await JSZip.loadAsync(pptx)
    expect(await zip.file('ppt/slides/slide1.xml')!.async('string')).not.toContain('<p:transition')
    const xml = await zip.file('ppt/slides/slide12.xml')!.async('string')
    expect(xml.indexOf('p159:morph')).toBeLessThan(xml.indexOf('<p:timing>'))
    expect(xml.indexOf('p159:morph')).toBeGreaterThan(xml.indexOf('</p:clrMapOvr>'))
    expect(xml).toContain('<mc:Fallback><p:transition spd="med"><p:fade/></p:transition></mc:Fallback>')
  })

  it('图片带说明文字，位置按画布像素换算', async () => {
    const { pptx } = await buildPptx(deck, images)
    const zip = await JSZip.loadAsync(pptx)
    const xml = await zip.file('ppt/slides/slide8.xml')!.async('string')
    const pic = xml.slice(xml.indexOf('<p:pic>'), xml.indexOf('</p:pic>'))
    expect(pic).toContain('descr="GitHub 首页"')
    // 700, 250, 804×560 画布像素，每像素 11430 EMU
    expect(pic).toContain('<a:off x="5334000" y="1905000"/>')
    expect(pic).toContain('<a:ext cx="6126480" cy="4267200"/>')
    expect(Object.keys(zip.files).filter((n) => n.startsWith('ppt/media/') && !zip.files[n]!.dir)).toHaveLength(5)
  })
})
