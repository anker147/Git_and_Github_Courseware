import { Studio } from '../../sim/studio'
import { BELOW_LEAD, bullets, card, graph, lead, M, panel, pill, text, title, terminal, view, W } from '../builders'
import { BRANCH_SCRIPT, T0, fresh, publish, repo, repoOf } from '../fixtures'
import type { Elem, Slide } from '../model'

const t16 = new Studio('blank', T0)
const term16 = terminal('t16', M, 200, 840, t16, ['git --version', 'git config --global user.name "李华"', 'git config --global user.email "lihua@example.com"', 'git config --global --list'], {
  size: 14,
  prompt: 'short',
  limit: 3,
})

const t17 = fresh()
const term17 = terminal('t17', M, 196, 900, t17, ['git init', 'git status', 'echo "# 我的笔记" > notes.md', 'git add .', 'git commit -m "我的第一次提交"', 'git log --oneline'], { size: 13, limit: 3 })

const STEPS17: [string, string, number][] = [
  ['git init', '把这个文件夹变成 Git 仓库', 0],
  ['git status', '看看现在是什么状态', 0],
  ['git add .', '把新文件放进暂存区', 2],
  ['git commit -m "说明"', '存成第一个版本', 3],
  ['git log --oneline', '回头看一眼历史', 4],
]

const WISHES: [string, string[]][] = [
  ['我想看看现在改了什么', ['git status', 'git diff']],
  ['我想把改动存一个版本', ['git add .', 'git commit -m "说明"']],
  ['我后悔了，想撤回', ['git restore <文件>', 'git reset --soft HEAD~1']],
  ['我想回头看历史', ['git log --oneline --graph']],
]

const t19 = repo()
const branchBase = repoOf(t19).refs['refs/heads/main']
const term19 = terminal('t19', 600, BELOW_LEAD, 904, t19, BRANCH_SCRIPT, { size: 14, prompt: 'short', limit: 4 })
const added = repoOf(t19).refs['refs/heads/main']

const t20 = publish()
const term20 = terminal('t20', 836, 196, 668, t20, ['git remote add origin https://github.com/lihua/notes.git', 'git push -u origin main'], {
  size: 13,
  prompt: 'short',
  keep: 'last',
  limit: 3,
})

const STEPS21: [string, number][] = [
  ['建分支、提交，然后 git push -u origin 分支名', 0],
  ['在 GitHub 上点 Compare & pull request', 0],
  ['写好标题和说明，点 Create pull request', 1],
  ['队友评审：留言，或者批准', 2],
  ['点 Merge pull request，把改动合进 main', 3],
  ['回到终端：git switch main，再 git pull', 4],
]

const slides: Slide[] = [
  {
    title: '安装与初次配置',
    section: '实操',
    notes: '在自己的电脑上，去 git-scm.com 下载安装包，一路下一步。装好之后只需要告诉 Git 你是谁，因为每一条提交都要署名，而且建议用真名。今天课堂电脑上不用装，后面所有演示都在讲义自带的虚拟操作台里完成。',
    elems: [
      title('安装与初次配置'),
      lead('在自己的电脑上装好 Git 之后，只需要告诉它你是谁'),
      ...term16,
      ...card('下载安装', 'git-scm.com/downloads，一路「下一步」即可。', 980, 200, 524, 196, {}, { headingSize: 22 }),
      ...card('告诉 Git 你是谁', '每条提交都要署名。这个名字会留在历史记录里。', 980, 420, 524, 196, { build: 2 }, { headingSize: 22 }),
      ...card('今天不用装', '课堂电脑不需要安装。所有演示都在虚拟操作台里完成。', 980, 640, 524, 196, { build: 4 }, { headingSize: 22, accent: 'changed' }),
    ],
  },
  {
    title: '上手第一步：四条命令',
    section: '实操',
    demo: 'blank',
    notes: '在一个空文件夹里，从零做出第一次提交。init 只需要做一次；status 随时可以敲，告诉你现在是什么情况；add 加 commit 把文件存成一个版本；log 回头看一眼。建议在这里停下来，让所有人打开模拟器跟着做。',
    elems: [
      title('上手第一步：四条命令'),
      lead('在一个空文件夹里，从零做出第一次提交'),
      ...term17,
      ...STEPS17.flatMap(([cmd, zh, b], i) => stepCard(cmd, zh, 1036, 196 + i * 124, 468, b)),
    ],
  },
  {
    title: '学会这四件事，日常就够了',
    section: '实操',
    demo: 'repo',
    notes: '命令不用背。日常遇到的情况其实就是这四种「我想……」，每种对应一两条命令。讲的时候让大家看右边的胶囊标签，念一遍命令就行。',
    elems: [
      title('学会这四件事，日常就够了'),
      lead('「我想……」，后面跟着的命令其实很少'),
      ...WISHES.flatMap(([wish, cmds], i) => {
        const y = 214 + i * 158
        let px = M + 660
        const out: Elem[] = [panel(M, y, W, 126, { build: i + 1 })]
        out.push(text(M + 36, y, 600, { text: wish, size: 26, color: 'ink', bold: true, leading: 1.2, valign: 'middle' }, 126, { build: i + 1, anim: 'rise' }))
        for (const c of cmds) {
          const el = pill(c, px, y + 38, { size: 16, fill: 'overlay', stroke: 'line-strong', color: 'info' }, { build: i + 1 })
          out.push(el)
          px += el.w + 16
        }
        return out
      }),
    ],
  },
  {
    title: '实操：建分支、提交、合并',
    section: '实操',
    demo: 'conflict',
    notes: '一次完整的流程：建分支、加一个文件、提交、切回 main、合并。这次两边没有改同一个地方，所以是快进合并，main 直接走到新的提交上，历史是一条直线。冲突的情况前面讲过，模拟器里也有专门的关卡。',
    elems: [
      title('实操：建分支、提交、合并'),
      lead('一次完整的流程，没有冲突的时候，合并只需要一条命令'),
      ...graph('g19', M, BELOW_LEAD, repoOf(t19), {
        lane: 80,
        row: 84,
        messages: false,
        build: (oid) => (oid === added ? 2 : 0),
        pill: (_oid, p) =>
          p.id === 'HEAD'
            ? { build: 4, move: 'g19-head' }
            : p.id === 'refs/heads/main'
              ? { build: 4, move: 'g19-main' }
              : p.id === 'refs/heads/reading'
                ? { build: 2, move: 'g19-reading' }
                : undefined,
        // 三个标签都跟着人走：新建分支时到了起点，提交后到了新提交，切回 main 后 HEAD 回到起点，合并后 HEAD 和 main 一起到新提交
        pills: [
          { oid: branchBase, label: 'HEAD', kind: 'head', key: 'HEAD-a', slot: 'HEAD', until: 2, move: 'g19-head' },
          { oid: added, label: 'HEAD', kind: 'head', key: 'HEAD-b', slot: 'HEAD', build: 2, until: 3, move: 'g19-head' },
          { oid: branchBase, label: 'HEAD', kind: 'head', key: 'HEAD-c', slot: 'HEAD', build: 3, until: 4, move: 'g19-head' },
          { oid: branchBase, label: 'reading', kind: 'branch', key: 'reading-a', slot: 'refs/heads/reading', until: 2, move: 'g19-reading' },
          { oid: branchBase, label: 'main', kind: 'branch', key: 'main-a', slot: 'refs/heads/main', until: 4, move: 'g19-main' },
        ],
      }),
      ...term19,
      ...bullets(['合并前先切回 main', '这次是快进合并：main 直接走到新的提交', '历史是一条直线，没有多余的合并提交'], M, 600, 480, { size: 17, start: 5, step: 0 }),
    ],
  },
  {
    title: '把自己的仓库放到 GitHub 上',
    section: '实操',
    notes: '在 GitHub 上新建一个空仓库，页面上会直接给出这两条命令。remote add 是给远程仓库起一个简称 origin，以后不用每次输网址；push 加上 -u，第一次推送的同时建立好对应关系，以后直接 git push 就行。',
    elems: [
      title('把自己的仓库放到 GitHub 上'),
      lead('在 GitHub 上建一个空仓库，再用两条命令把本地仓库和它连起来'),
      view('github-new', M, 196, 700, 620, { anim: 'rise' }),
      ...term20,
      ...card('地址从哪里来', '新建完仓库，页面上会给出这两条命令，复制过来就能用。origin 是给远程仓库起的简称。', 836, 522, 668, 192, { build: 1 }, { headingSize: 22, size: 17 }),
      text(836, 746, 668, { text: '换一台电脑：git clone 加上同一个地址，整个仓库就能取下来。', size: 16, color: 'muted', leading: 1.5 }, undefined, { build: 2, anim: 'rise' }),
    ],
  },
  {
    title: 'Pull Request：从提出到合并',
    section: '实操',
    demo: 'team',
    notes: '把前面的流程完整走一遍。左边是一个真实的 PR 页面：从打开到合并，只需要在网页上点几下。最后一步别忘了回到终端 git pull，把合并后的 main 取到本地。这一页对应的关卡在模拟器里可以完整做一次。',
    elems: [
      title('Pull Request：从提出到合并'),
      lead('评审通过后合并，再把结果取回本地'),
      view('github-pr', M, 226, 900, 600, { until: 3, move: 'pr' }),
      view('github-pr-merged', M, 226, 900, 600, { build: 3, move: 'pr' }),
      ...STEPS21.flatMap(([s, b], i) => {
        const y = 226 + i * 100
        return [
          panel(1036, y, 468, 88, { build: b }),
          text(1066, y, 410, { text: s, size: 17, color: 'ink', leading: 1.4, valign: 'middle' }, 88, { build: b, anim: 'rise' }),
        ]
      }),
    ],
  },
]

/** 紧凑的步骤卡：上面一条命令，下面一句说明。 */
function stepCard(cmd: string, zh: string, x: number, y: number, w: number, build: number) {
  return [
    panel(x, y, w, 108, { build }),
    text(x + 28, y + 14, w - 56, { text: cmd, size: 17, color: 'info', mono: true, leading: 1.3 }, undefined, { build, anim: 'fade' }),
    text(x + 28, y + 58, w - 56, { text: zh, size: 15, color: 'muted', leading: 1.3 }, undefined, { build, anim: 'rise' }),
  ]
}

export default slides
