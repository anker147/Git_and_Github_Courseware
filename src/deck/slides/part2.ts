import { areas, BELOW_LEAD, bullets, card, chain, graph, lead, M, panel, text, title, terminal, view, W } from '../builders'
import { FEATURE_SCRIPT, MERGE_SCRIPT, parentOf, repoOf, timeline } from '../fixtures'
import type { Slide } from '../model'

// 第 10 到 12 页共用同一段历史。终端先执行，图谱后生成，所以每一页的图谱都画的是这一页最后一步的状态。
const t10 = timeline(0)
const term10 = terminal('t10', 864, BELOW_LEAD, 640, t10, ['git log --oneline', 'git checkout v1.0', 'git switch main'], { size: 14, prompt: 'short', limit: 3, keep: 'ends' })

const t11 = timeline(0)
const term11 = terminal('t11', 864, BELOW_LEAD, 640, t11, FEATURE_SCRIPT, { size: 14, prompt: 'short', limit: 3 })
const r11 = repoOf(t11)
const feature2 = r11.refs['refs/heads/feature']
const feature1 = parentOf(r11, feature2)
const lineTip = r11.refs['refs/heads/main']

const t12 = timeline(2)
const r12 = repoOf(t12)
const mainTip = r12.refs['refs/heads/main']
const term12 = terminal('t12', 864, BELOW_LEAD, 640, t12, MERGE_SCRIPT, { size: 14, prompt: 'short', limit: 3, start: 2 })
const merge = r12.refs['refs/heads/main']

// 这段历史合并后一共 7 行，行距 64 才能在下面留出两行说明；右边的说明文字不能伸到终端底下
const GRAPH = { lane: 96, row: 64, msgW: 320 }

const slides: Slide[] = [
  {
    title: 'GitHub 是什么',
    section: '概念',
    notes: 'GitHub 是把 Git 仓库放到云端的网站，也是目前最大的开源社区。三个数字讲完就翻页：2008 年上线，2018 年被微软收购，2023 年开发者破一亿。右边是它的首页。',
    elems: [
      title('GitHub 是什么'),
      lead('把 Git 仓库放到云端的在线平台。任何人都能浏览代码、提出意见、参与开发'),
      ...bullets(['2008 年上线，是最早的 Git 托管服务之一', '2018 年被微软收购', '2023 年，上面的开发者突破 1 亿', 'Linux、VS Code、React 这些开源项目都在这里'], M, 280, 540, { size: 22, start: 1 }),
      view('github-home', 700, 250, 804, 560, { anim: 'rise' }),
    ],
  },
  {
    title: 'Git 和 GitHub，不是一回事',
    section: '概念',
    notes: '很多人把两个名字混着用。记住一句话就够了：Git 是工具，GitHub 是用这个工具的网站之一。同类的网站还有 GitLab、Gitee，用法几乎一样。',
    elems: [
      title('Git 和 GitHub，不是一回事'),
      lead('Git 是工具，GitHub 是用这个工具的网站之一'),
      ...side('Git', M, ['装在你自己电脑上的命令行工具', '负责记录历史：add、commit、branch、merge', '2005 年，Linus Torvalds 为了 Linux 内核而写', '不联网也能用'], 0),
      ...side('GitHub', 834, ['运行在浏览器里的网站', '负责存放和协作：远程仓库、Pull Request、Issue', '2008 年上线，2018 年起属于微软', '同类的还有 GitLab、Gitee'], 1),
      panel(M, 690, W, 124, { build: 2 }),
      text(M + 40, 690, W - 80, { text: 'Git 像相机，负责拍照；GitHub 像云相册，负责存放和分享。', size: 22, color: 'ink', leading: 1.4, valign: 'middle' }, 124, { build: 2, anim: 'rise' }),
    ],
  },
  {
    title: '作用一：它是一台时光机',
    section: '作用',
    demo: 'repo',
    notes: '每一次提交都有一个唯一的 ID，只要 ID 还在，那个版本就还在。git log 列出所有存档，git checkout 加 ID 或标签就能回到那一刻，git switch main 再回来。中间什么都不会丢。',
    elems: [
      title('作用一：它是一台时光机'),
      lead('每一次提交都有一个唯一的 ID。只要 ID 还在，那个版本就还在'),
      ...graph('tl', M, BELOW_LEAD, repoOf(t10), GRAPH),
      ...term10,
      text(M, 462, 740, { text: '想回到哪一次提交，就把分支或文件指向它。看完再切回来，什么都不会丢。', size: 19, color: 'muted', leading: 1.5 }, undefined, { build: 3, anim: 'rise' }),
    ],
  },
  {
    title: '作用二：分支让你放心试错',
    section: '作用',
    notes: '分支只是一张会移动的书签，建一个分支几乎不花时间。新功能在分支上做，main 始终保持能用。看右边的图：每点一次，图谱就长出一段。',
    elems: [
      title('作用二：分支让你放心试错'),
      lead('分支只是一张会移动的书签。新功能在分支上做，main 始终保持可用'),
      ...graph('tl', M, BELOW_LEAD, r11, {
        ...GRAPH,
        build: (oid) => (oid === feature1 ? 1 : oid === feature2 ? 2 : 0),
        pill: (_oid, p) => (p.id === 'HEAD' ? null : undefined),
        // HEAD 跟着人走：先到分支上，做完两次提交，再回到 main
        pills: [
          { oid: lineTip, label: 'HEAD', kind: 'head', key: 'HEAD', slot: 'HEAD', until: 1, move: 'tl-head' },
          { oid: feature1, label: 'HEAD', kind: 'head', key: 'HEAD-1', slot: 'HEAD', build: 1, until: 2, move: 'tl-head' },
          { oid: feature2, label: 'HEAD', kind: 'head', key: 'HEAD-2', slot: 'HEAD', build: 2, until: 3, move: 'tl-head' },
          { oid: lineTip, label: 'HEAD', kind: 'head', key: 'HEAD-3', slot: 'HEAD', build: 3, move: 'tl-head' },
        ],
      }),
      ...term11,
      text(M, 590, 740, { text: 'main 上始终是能用的版本。分支做坏了，删掉就行，主线不受影响。', size: 19, color: 'muted', leading: 1.5 }, undefined, { build: 4, anim: 'rise' }),
    ],
  },
  {
    title: '作用三：合并，以及遇到冲突',
    section: '作用',
    demo: 'conflict',
    notes: '把分支并回主线叫合并。如果两边改了同一个地方，Git 会停下来，把两种写法都放进文件，让你自己拿主意。解决冲突只有三步：打开文件、改成想要的样子、git add 再 git commit。这一页可以进模拟器亲手做一遍。',
    elems: [
      title('作用三：合并，以及遇到冲突'),
      lead('把分支并回主线。两边改了同一处时，Git 会停下来，请你拿主意'),
      ...graph('tl', M, BELOW_LEAD, r12, {
        ...GRAPH,
        build: (oid) => (oid === merge ? 5 : oid === mainTip ? 1 : 0),
        pill: (_oid, p) => (p.id === 'HEAD' ? { build: 5, move: 'tl-head' } : p.id === 'refs/heads/main' ? { build: 5, move: 'tl-main' } : undefined),
        pills: [
          { oid: mainTip, label: 'HEAD', kind: 'head', key: 'HEAD-3', slot: 'HEAD', until: 5, move: 'tl-head' },
          { oid: mainTip, label: 'main', kind: 'branch', key: 'main-before', slot: 'refs/heads/main', until: 5, move: 'tl-main' },
        ],
      }),
      ...term12,
      text(M, 704, 740, { text: '你做分支的这段时间里，主线也多了一次提交。', size: 18, color: 'muted', leading: 1.5 }, undefined, { build: 1, anim: 'rise' }),
      text(M, 756, 740, { text: '两边改的是同一行。Git 不替你猜：打开 notes.md，自己决定留哪边。', size: 18, color: 'ink', leading: 1.5 }, undefined, { build: 3, anim: 'rise' }),
    ],
  },
  {
    title: '作用四：本地和远程保持同步',
    section: '作用',
    demo: 'behind',
    notes: '你的电脑上有一份仓库，GitHub 上也有一份。clone 是加入一个项目的第一步；fetch 只取回信息；pull 取回并合并；push 把你的提交传上去。最右边一格高亮，因为这四个命令都是围绕它转的。',
    elems: [
      title('作用四：本地和远程保持同步'),
      lead('你的电脑上有一份仓库，GitHub 上也有一份。四个命令负责让它们对齐'),
      ...areas('areas', M, BELOW_LEAD, { h: 230, arrows: 0, active: ['remote'] }),
      ...card('git clone', '把远程仓库完整复制到本地，加入一个项目的第一步', M, 500, 328, 236, { build: 1 }, { headingSize: 22, size: 17 }),
      ...card('git fetch', '只把远程的新提交取回来，不动你的文件', 448, 500, 328, 236, { build: 2 }, { headingSize: 22, size: 17 }),
      ...card('git pull', '取回来并合并进当前分支，等于 fetch 加 merge', 800, 500, 328, 236, { build: 3 }, { headingSize: 22, size: 17 }),
      ...card('git push', '把你的提交上传到 GitHub', 1152, 500, 328, 236, { build: 4 }, { headingSize: 22, size: 17 }),
    ],
  },
  {
    title: '作用五：Pull Request',
    section: '作用',
    demo: 'team',
    notes: 'Pull Request 的意思是「我改了一些东西，请看一看」。它把一次合并变成一次有记录的讨论：谁提的、改了什么、谁同意的，全都留在网页上。工作中绝大多数合并都是这样进主干的。',
    elems: [
      title('作用五：Pull Request'),
      lead('「我改了一些东西，请看一看。同意了，再合进主干」'),
      ...chain('pr', ['建分支并推送', '发起 PR', '队友评审', '合并进 main'], M, 228, { h: 88, size: 20, step: 0, arrows: 0 }),
      view('github-pr', M, 344, 1020, 500, { build: 1, anim: 'rise' }),
      ...card('评审', '队友在 PR 里留言、要求修改，或者批准', 1156, 344, 344, 196, { build: 2 }),
      ...card('合并', '检查通过后点 Merge，提交进入 main', 1156, 560, 344, 284, { build: 3 }),
    ],
  },
  {
    title: '为什么值得学',
    section: '作用',
    notes: '它不只是程序员的工具。课程项目、毕业设计、实验室合写论文，只要很多人一起改同一份东西，就用得上。另外两条对大家很实际：参与开源，以及把 GitHub 主页当作品集。',
    elems: [
      title('为什么值得学'),
      lead('不只是程序员的工具：只要很多人一起改同一份东西，就用得上'),
      ...card('团队协作', '课程项目、毕业设计、实验室的论文。谁改了哪一段、什么时候改的，一目了然。', M, 236, 680, 300, { build: 1 }, { size: 20 }),
      ...card('参与开源', 'Linux、Python、React 的源码都在 GitHub 上，提一个 PR 就能参与。', 808, 236, 696, 196, { build: 2 }),
      ...card('作品集', '你的 GitHub 主页就是一份作品清单，找工作时直接给链接。', 808, 452, 696, 196, { build: 3 }),
      ...card('自动化', '代码一推送，自动测试、自动部署、自动发版。', M, 676, W, 150, { build: 4 }),
    ],
  },
]

/** 左右对照的一栏：面板、名称、四条要点一起出现。 */
function side(name: string, x: number, items: string[], build: number) {
  return [
    panel(x, 240, 670, 420, { build }),
    text(x + 40, 262, 590, { text: name, size: 36, color: 'accent', bold: true, leading: 1.2 }, undefined, { build, anim: 'rise' }),
    ...bullets(items, x + 40, 346, 590, { size: 18, start: build, step: 0, gap: 18 }),
  ]
}

export default slides
