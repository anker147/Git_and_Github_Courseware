import { SPEAKER } from '../../config'
import { areas, BELOW_LEAD, bullets, card, graph, lead, line, M, panel, pill, shape, text, title, terminal, W } from '../builders'
import { coverRepo, fresh, repoOf } from '../fixtures'
import type { Slide } from '../model'

const cover = coverRepo()

const FILES = ['论文_v1.docx', '论文_v2.docx', '论文_v2_最终版.docx', '论文_v2_最终版_修改版.docx', '论文_终稿_打死不改.docx']

const VERSIONS: [string, string][] = [
  ['v0.1', '初稿'],
  ['v0.2', '补上了实验'],
  ['v0.3', '按导师意见修改'],
  ['v0.4', '定稿'],
]

const WANTS: [string, string][] = [
  ['回到任何一个版本', '交错了也不怕，一条命令切回去'],
  ['对比任意两个版本', '文件里哪些行变了，一眼看清'],
  ['多人同时改同一个项目', '各改各的，最后再合到一起'],
]

const KEYWORDS: [string, string][] = [
  ['分布式', '每个人的电脑上都有一份完整的历史，不依赖任何服务器'],
  ['记录快照', '每次提交保存的是项目的完整状态，而不是零散的改动'],
  ['命令行工具', 'git 加一个动词就是一条命令：add、commit、push'],
]

/** 三个箭头各自的含义，摆在相邻两个区域之间的下方。 */
const FLOW = ['挑出要存档的改动', '存成一个版本', '和 GitHub 之间上传、取回']

const slides: Slide[] = [
  {
    title: 'Git 与 GitHub',
    section: '开场',
    notes: '开场先说清楚今天的目标：听完这半小时，你知道 Git 和 GitHub 各是什么、为什么需要它们，并且亲手走过一遍最基本的流程。右边的这张图是一份真实的提交历史，最后会教大家看懂它。',
    elems: [
      text(120, 226, 860, { text: 'Git 与 GitHub', size: 68, color: 'ink', bold: true, leading: 1.15 }, 130, { id: 'title', anim: 'rise' }),
      text(120, 396, 760, { text: '从一次提交，到一次协作', size: 32, color: 'muted', leading: 1.3 }, undefined, { anim: 'rise' }),
      text(120, 520, 600, { text: `主讲：${SPEAKER.name}`, size: 22, color: 'ink', leading: 1.4 }, undefined, { anim: 'rise' }),
      text(120, 566, 600, { text: '课堂讲义，约 30 分钟', size: 18, color: 'muted', leading: 1.4 }, undefined, { anim: 'fade' }),
      ...graph('cover', 1000, 246, repoOf(cover), { lane: 96, row: 104, messages: false }),
    ],
  },
  {
    title: '一个熟悉的场景',
    section: '开场',
    notes: '先问问在座的同学，谁的文件夹里有过「最终版」「打死不改」。这不是笑话，是每个人都会遇到的事。停两秒让大家笑一下，再往下讲。',
    elems: [
      title('一个熟悉的场景'),
      lead('论文、代码、设计稿，改到最后谁也说不清哪个才是最新版'),
      ...FILES.flatMap((name, i) => {
        const last = i === FILES.length - 1
        const x = 240 + i * 56
        const y = 250 + i * 62
        return [
          panel(x, y, 600, 78, { build: i + 1 }, { stroke: last ? 'deleted' : 'line', strokeW: last ? 2 : 1, radius: 12 }),
          text(x + 32, y, 540, { text: name, size: 20, color: last ? 'deleted' : 'ink', mono: true, leading: 1, valign: 'middle' }, 78, { build: i + 1, anim: 'fade' }),
        ]
      }),
      text(1120, 262, 384, { text: '哪一个才是要交的？', size: 28, color: 'ink', bold: true, leading: 1.3 }, undefined, { build: 6, anim: 'rise' }),
      ...bullets(['名字越长，越容易点错', '副本越攒越多', '谁的意见合进去了，没人记得'], 1120, 402, 384, { size: 18, start: 6, step: 0 }),
      text(M, 700, W, { text: '问题的根源：文件只有「现在这一版」，之前的每一版都丢了。', size: 26, color: 'ink', leading: 1.4 }, undefined, { build: 7, anim: 'rise' }),
    ],
  },
  {
    title: '没有版本控制的三类事故',
    section: '开场',
    notes: '三类事故各讲一个自己见过的例子。第三类最容易被忽略：文件名一样、大小差不多，光看文件根本不知道哪里改过。',
    elems: [
      title('没有版本控制的三类事故'),
      lead('没有版本控制的时候，最常见的三类事故'),
      ...card('改坏了，回不去', '删掉的那一段、覆盖掉的那一版找不回来，只能凭记忆重写。', M, 250, 432, 300, { build: 1 }),
      ...card('多人改，互相覆盖', '小组作业靠聊天软件传文件，后发的版本盖掉先发的，丢了什么没人知道。', 584, 250, 432, 300, { build: 2 }),
      ...card('改了什么没人知道', '文件名一样、大小差不多。哪里改过、为什么改，全靠口头解释。', 1072, 250, 432, 300, { build: 3 }),
      text(M, 640, W, { text: '三类事故指向同一个需求：把每一次变化都记住。', size: 26, color: 'ink', leading: 1.4 }, undefined, { build: 4, anim: 'rise' }),
    ],
  },
  {
    title: '什么是版本控制',
    section: '概念',
    notes: '版本控制就是给每一次改动存档，并且记住是谁、什么时候、为什么改的。时间线上的四个点可以类比游戏存档：随时读档，也能看出两个存档之间发生了什么。',
    elems: [
      title('什么是版本控制'),
      lead('为每一次改动存一个档，并记下是谁、何时、为什么改的'),
      line(150, 436, 1450, 436, 'line-strong', { build: 1, anim: 'wipe' }, { width: 4 }),
      ...VERSIONS.flatMap(([v, note], i) => {
        const cx = 250 + i * 366
        const b = i + 2
        return [
          shape(cx - 14, 422, 28, 28, 'circle', { fill: 'accent', stroke: 'canvas', strokeW: 4 }, { build: b, anim: 'pop' }),
          pill(v, cx - 51, 336, { size: 18, stroke: 'accent', fill: 'panel' }, { build: b }),
          text(cx - 160, 476, 320, { text: note, size: 18, color: 'muted', align: 'center', leading: 1.3 }, undefined, { build: b, anim: 'fade' }),
        ]
      }),
      panel(M, 580, W, 220, { build: 6 }),
      ...WANTS.flatMap(([h, note], i) => {
        const x = M + 40 + i * 460
        return [
          text(x, 606, 400, { text: h, size: 22, color: 'ink', bold: true, leading: 1.2 }, undefined, { build: 6, anim: 'rise' }),
          text(x, 656, 400, { text: note, size: 16, color: 'muted', leading: 1.45 }, undefined, { build: 6, anim: 'fade' }),
        ]
      }),
    ],
  },
  {
    title: 'Git 是什么',
    section: '概念',
    notes: '三个关键词：分布式、记录快照、命令行工具。重点讲「分布式」：每个人电脑上都有一份完整的历史，服务器坏了也不丢。右边的终端让大家看一眼 Git 长什么样，就是在黑框里敲命令。',
    elems: [
      title('Git 是什么'),
      lead('一个分布式版本控制系统。2005 年，Linus Torvalds 为了开发 Linux 内核而写'),
      ...KEYWORDS.flatMap(([k, note], i) => {
        const x = M + i * 472
        return [
          text(x, BELOW_LEAD + 60, 440, { text: k, size: 36, color: 'accent', bold: true, leading: 1.15 }, undefined, { build: i + 1, anim: 'rise' }),
          text(x, BELOW_LEAD + 152, 440, { text: note, size: 18, color: 'muted', leading: 1.5 }, undefined, { build: i + 1, anim: 'rise' }),
        ]
      }),
      ...terminal('t5', M, BELOW_LEAD + 280, W, fresh(), ['git --version', 'git init', 'git status'], { size: 13, limit: 2 }),
    ],
  },
  {
    title: '三个区域，加一个远程',
    section: '概念',
    notes: '这是全场最重要的一页，讲慢一点。工作区是你正在编辑的文件夹；暂存区是「下一次提交要带上的东西」；本地仓库是已经存档的历史；远程是 GitHub 上的那一份。箭头上的命令就是文件在区域之间移动的方式。后面几页会一直用到这张图。',
    elems: [
      title('三个区域，加一个远程'),
      lead('Git 把你的文件放在几个不同的地方。弄清楚它们，Git 就懂了一半'),
      ...areas('areas', M, 300, {
        h: 280,
        chips: { work: [{ name: 'notes.md' }], stage: [{ name: 'notes.md' }], repo: [{ name: 'notes.md' }], remote: [{ name: 'notes.md' }] },
      }),
      // 三个说明分别摆在三组箭头的正下方
      ...FLOW.map((t, i) => text(M + (i + 1) * 389.5 - 75 - 180, 600, 360, { text: t, size: 16, color: 'muted', align: 'center', leading: 1.4 }, undefined, { build: 1, anim: 'fade' })),
      text(M, 700, W, { text: '文件每往前走一步，都是一条你主动敲的命令。', size: 26, color: 'ink', leading: 1.4 }, undefined, { build: 2, anim: 'rise' }),
    ],
  },
  {
    title: '提交：给文件拍一张快照',
    section: '概念',
    demo: 'blank',
    notes: '回到刚才那张图。新建的 notes.md 先出现在工作区；git add 把它挪到暂存区；git commit 把它存进本地仓库，得到一个提交 ID。点「在模拟器中打开」，可以请一位同学上来亲手敲一遍这三条命令。',
    elems: [
      title('提交：给文件拍一张快照'),
      ...areas('areas', M, 176, {
        h: 230,
        arrows: 0,
        chips: {
          work: [{ name: 'notes.md', move: 'chip' }],
          stage: [{ name: 'notes.md', build: 1, until: 2, move: 'chip' }],
          repo: [{ name: 'notes.md', build: 2, move: 'chip' }],
        },
      }),
      ...terminal('t7', M, 452, 760, fresh(), ['git init', (s) => s.editFile('notes.md', '# 我的笔记\n'), 'git add notes.md', 'git commit -m "添加笔记"'], { size: 14, prompt: 'short', limit: 2 }),
      ...card('git add', '挑出要存档的改动，放进暂存区', 900, 452, 604, undefined, { build: 1 }),
      ...card('git commit', '存成一个版本，得到一个提交 ID', 900, 620, 604, undefined, { build: 2 }),
    ],
  },
]

export default slides
