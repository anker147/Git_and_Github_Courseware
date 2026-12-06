import { HELP } from '../../sim/help'
import { MISSIONS } from '../../sim/missions'
import { bullets, graph, lead, M, panel, pill, shape, text, title, W } from '../builders'
import { coverRepo, repoOf } from '../fixtures'
import type { Elem, Slide } from '../model'

const cover = coverRepo()

/** 速查页只放日常会反复用到的四组。第一次配置身份的那几条在第 16、17 页已经讲过。 */
const GROUPS = HELP.filter((g) => g.title !== '起步')

const TAKEAWAYS = [
  '工作区、暂存区、本地仓库、远程：文件一步步往前走',
  '一次提交就是一张快照，随时回得去',
  '分支让你放心试错，合并之前 main 一直是好的',
  'Pull Request 让每一次合并都有据可查',
]

const IGNORED = ['node_modules/', '*.log', '.env', 'dist/']

/** 四列的起点和宽度。「撤销」和「远程」两组里有比较长的命令，各多给一点。 */
const COLS: [number, number][] = [
  [96, 328],
  [437, 356],
  [806, 328],
  [1147, 356],
]

const slides: Slide[] = [
  {
    title: '常用命令速查表',
    section: '收尾',
    notes: '这一页适合截图。四列分别是记录、撤销、分支、远程。不用背，用到的时候回来查。模拟器里输入 help 或者点右上角的速查表，看到的也是这一份。',
    elems: [title('常用命令速查表'), lead('这一页适合截图，按使用场景分成四组'), ...cheatSheet()],
  },
  {
    title: '几个让你少走弯路的习惯',
    section: '收尾',
    notes: '会用命令之外，团队里还有几条约定。提交说明写清楚改了什么，三个月后的自己会感谢你。三个坑都见过有人踩：密码被提交、直接改 main、不看状态就提交。.gitignore 提前写好。',
    elems: [
      title('几个让你少走弯路的习惯'),
      lead('会用命令之外，团队里的这几条约定同样重要'),
      text(M, 226, 760, { text: '提交说明：说清楚改了什么', size: 22, color: 'ink', bold: true, leading: 1.2 }, undefined, { anim: 'rise' }),
      panel(M, 280, 760, 180, { build: 1 }, { stroke: 'deleted' }),
      text(M + 36, 302, 688, { text: 'git commit -m "更新"', size: 20, color: 'deleted', mono: true, leading: 1.3 }, undefined, { build: 1, anim: 'fade' }),
      text(M + 36, 370, 688, { text: '只说了「更新」。三个月后，没人记得更新了什么。', size: 17, color: 'muted', leading: 1.5 }, undefined, { build: 1, anim: 'rise' }),
      panel(M, 484, 760, 180, { build: 2 }, { stroke: 'added' }),
      text(M + 36, 506, 688, { text: 'git commit -m "docs: 例会改到周四"', size: 17, color: 'added', mono: true, leading: 1.3 }, undefined, { build: 2, anim: 'fade' }),
      text(M + 36, 574, 688, { text: '类型加内容。翻历史的人一眼就懂。', size: 17, color: 'muted', leading: 1.5 }, undefined, { build: 2, anim: 'rise' }),
      text(888, 226, 616, { text: '三个常见的坑', size: 22, color: 'ink', bold: true, leading: 1.2 }, undefined, { anim: 'rise' }),
      ...bullets(['密码、编译产物被提交上去：用 .gitignore 排除', '直接在 main 上改：先建分支', '提交前不看状态：先 git status 确认'], 888, 286, 616, { size: 19, start: 3 }),
      panel(M, 694, W, 130, { build: 6 }),
      text(M + 36, 710, 300, { text: '.gitignore', size: 16, color: 'info', mono: true, leading: 1.3 }, undefined, { build: 6, anim: 'fade' }),
      ...IGNORED.map((item, i) => text(M + 36 + i * 244, 750, 236, { text: item, size: 18, color: 'ink', mono: true, leading: 1.3 }, undefined, { build: 6, anim: 'fade' })),
      text(1140, 710, 364, { text: '写在这个文件里的路径，不会被提交。', size: 16, color: 'muted', leading: 1.5 }, undefined, { build: 6, anim: 'fade' }),
    ],
  },
  {
    title: '记住这四句话',
    section: '收尾',
    demo: 'repo',
    notes: '用四句话收尾，念一遍就行。课后练习是打开虚拟操作台，把六个关卡走完，每一关都会按实际操作自动判定，做完就等于把今天的内容完整练了一次。',
    elems: [
      title('记住这四句话'),
      lead('如果今天只能带走四样东西'),
      ...bullets(TAKEAWAYS, M, 226, 780, { size: 23, start: 1 }),
      panel(940, 196, 564, 500, { build: 5 }),
      text(976, 222, 492, { text: '课后练习', size: 26, color: 'ink', bold: true, leading: 1.2 }, undefined, { build: 5, anim: 'rise' }),
      text(976, 284, 492, { text: '打开虚拟操作台，六个关卡都会按你的实际操作自动判定。', size: 17, color: 'muted', leading: 1.5 }, undefined, { build: 5, anim: 'rise' }),
      ...MISSIONS.map((m, i) => pill(m.title, 976 + (i % 2) * 252, 372 + Math.floor(i / 2) * 58, { size: 14, fill: 'canvas', stroke: 'line-strong' }, { build: 5 })),
      shape(976, 584, 300, 60, 'pill', { fill: 'accent' }, { id: 'open-sim', build: 5, anim: 'pop' }),
      text(976, 584, 300, { text: '在模拟器中打开', size: 18, color: 'white', bold: true, align: 'center', valign: 'middle', leading: 1 }, 60, { id: 'open-sim-t', build: 5, anim: 'fade' }),
    ],
  },
  {
    title: '谢谢',
    section: '收尾',
    notes: '留三到五分钟提问。课后想继续深入，两份材料够用很久：Pro Git 中文版讲原理，GitHub 官方的入门教程带你在网页上动手。',
    elems: [
      text(120, 226, 860, { text: '谢谢', size: 68, color: 'ink', bold: true, leading: 1.15 }, 130, { id: 'title', anim: 'rise' }),
      text(120, 396, 760, { text: '提问时间', size: 32, color: 'muted', leading: 1.3 }, undefined, { anim: 'rise' }),
      text(120, 520, 760, { text: '想继续深入', size: 20, color: 'ink', leading: 1.4 }, undefined, { anim: 'rise' }),
      text(120, 568, 760, { text: 'Pro Git 中文版', size: 16, color: 'muted', leading: 1.3 }, undefined, { anim: 'fade' }),
      text(120, 602, 760, { text: 'git-scm.com/book/zh/v2', size: 18, color: 'info', mono: true, leading: 1.3 }, undefined, { anim: 'fade' }),
      text(120, 664, 760, { text: 'GitHub 入门教程', size: 16, color: 'muted', leading: 1.3 }, undefined, { anim: 'fade' }),
      text(120, 698, 760, { text: 'github.com/skills', size: 18, color: 'info', mono: true, leading: 1.3 }, undefined, { anim: 'fade' }),
      ...graph('cover', 1000, 246, repoOf(cover), { lane: 96, row: 104, messages: false }),
    ],
  },
]

/** 四列速查：每条命令一行蓝色等宽字，下面跟一行灰色说明。行高按实际折出来的行数累加。 */
function cheatSheet(): Elem[] {
  const out: Elem[] = []
  GROUPS.forEach((g, c) => {
    const [x, w] = COLS[c] as [number, number]
    out.push(text(x, 206, w, { text: g.title, size: 18, color: 'ink', bold: true, leading: 1.2 }, undefined, { anim: 'rise' }))
    let y = 250
    for (const it of g.items) {
      const cmd = text(x, y, w, { text: it.cmd, size: 13, color: 'info', mono: true, leading: 1.3 }, undefined, { anim: 'fade' })
      y += cmd.h + 2
      const zh = text(x, y, w, { text: it.zh, size: 13, color: 'muted', leading: 1.3 }, undefined, { anim: 'fade' })
      y += zh.h + 14
      out.push(cmd, zh)
    }
  })
  return out
}

export default slides
