import { isAncestor } from './dag'
import { ghFind, ghTip } from './github'
import { upstreamOf } from './refs'
import type { PresetId } from './scenarios'
import { GitSim } from './sim'
import { headOid, statusOf, type Status } from './status'
import type { Repo, World } from './types'

/** 关卡可能关心的几个累计数量。每一步开始时记一份，用来判断「这一步里有没有多出一个」。 */
export interface Counts {
  files: number
  myRepos: number
  myMergedPulls: number
}

export interface StepView {
  sim: GitSim
  w: World
  repo: Repo | null
  st: Status | null
  /** 当前这一步开始以来，各个动作各做过几次 */
  flags: Record<string, number>
  base: Counts
  now: Counts
}

export interface MissionStep {
  /** 这一步要做的事 */
  do: string
  /** 可以直接填进终端的命令 */
  cmd?: string
  hint: string
  check: (v: StepView) => boolean
}

export interface Mission {
  id: string
  title: string
  intro: string
  preset: PresetId
  steps: MissionStep[]
  outro: string
}

export const countOf = (w: World): Counts => {
  const me = w.github.me
  return {
    files: Object.keys(w.folders[w.cwd].files).length,
    myRepos: Object.values(w.github.repos).filter((r) => r.owner === me).length,
    myMergedPulls: Object.values(w.github.repos).flatMap((r) => r.pulls).filter((p) => p.author === me && p.state === 'merged').length,
  }
}

export interface MissionProgress {
  id: string
  /** 当前是第几步，从 0 开始 */
  step: number
  baseFlags: Record<string, number>
  baseCounts: Counts
  done: boolean
}

export const newProgress = (id: string, sim: GitSim): MissionProgress => ({ id, step: 0, baseFlags: { ...sim.w.flags }, baseCounts: countOf(sim.w), done: false })

const clean = (st: Status | null): boolean => !!st && !st.staged.length && !st.unstaged.length && !st.untracked.length && !st.unmerged.length

/** 当前分支的最新提交已经在它的上游分支上了。 */
const pushedUpstream = (v: StepView): boolean => {
  const r = v.repo as Repo
  const up = upstreamOf(r)
  if (!up) return false
  const rem = r.remotes[up.remote]
  const gh = rem ? ghFind(v.w, rem.url) : null
  return !!gh && ghTip(gh, up.branch) === headOid(r)
}

/** 上游分支的最新提交已经包含在当前分支的历史里。 */
const caughtUp = (v: StepView): boolean => {
  const r = v.repo as Repo
  const up = upstreamOf(r)
  if (!up) return false
  const rem = r.remotes[up.remote]
  const gh = rem ? ghFind(v.w, rem.url) : null
  const tip = gh ? ghTip(gh, up.branch) : null
  return !!tip && isAncestor(r, tip, headOid(r) as string)
}

const onBranch = (v: StepView, name: string): boolean => v.st?.branch === name

export const MISSIONS: Mission[] = [
  {
    id: 'basics',
    title: '初始化与首次提交',
    intro: '从空文件夹开始，建仓库、配置身份、完成你的第一次提交。',
    preset: 'blank',
    steps: [
      {
        do: '把这个文件夹变成 Git 仓库',
        cmd: 'git init',
        hint: 'git init 每个仓库只需做一次。它会在当前目录建一个 .git 文件夹，今后的历史记录都存在里面。',
        check: (v) => !!v.repo,
      },
      {
        do: '告诉 Git 你是谁',
        cmd: 'git config --global user.name "李华"',
        hint: '每一条提交都要署名。设置完名字，再执行一次 git config --global user.email "lihua@example.com"，两条都设置过才算完成。',
        check: (v) => (v.flags.setName ?? 0) > 0 && (v.flags.setEmail ?? 0) > 0,
      },
      {
        do: '新建一个文件',
        hint: '在左侧「文件」面板点「新建文件」，也可以直接在终端里输入 echo "# 我的笔记" > notes.md。',
        check: (v) => v.now.files > v.base.files,
      },
      {
        do: '把文件放进暂存区',
        cmd: 'git add .',
        hint: 'git status 里能看到红色的未跟踪文件。git add <文件名> 只添加那一个文件，git add . 添加全部改动。',
        check: (v) => (v.flags.add ?? 0) > 0,
      },
      {
        do: '存成第一个版本',
        cmd: 'git commit -m "我的第一次提交"',
        hint: '-m 后面引号里是提交说明，写清楚这次改了什么。提交之后 git status 会告诉你 nothing to commit。',
        check: (v) => (v.flags.commit ?? 0) > 0 && clean(v.st),
      },
    ],
    outro: '你已经走完了 add 和 commit 这条最重要的路径。之后的每一次存档都是同样的两步。',
  },
  {
    id: 'branch',
    title: '分支与合并',
    intro: '拉出一条分支做新改动，再把它并回 main。',
    preset: 'repo',
    steps: [
      {
        do: '从 main 拉出一条新分支并切过去',
        cmd: 'git switch -c feature',
        hint: '分支名可以自己起。git switch -c 是「新建并切换」，原来的 main 不受任何影响。',
        check: (v) => (v.flags.branchCreate ?? 0) > 0 && !!v.st?.branch && v.st.branch !== 'main',
      },
      {
        do: '在分支上改点东西并提交',
        cmd: 'git commit -am "feature: 我的新想法"',
        hint: '工作区里已经有一处没提交的改动（notes.md），也可以再改点别的。-a 表示把所有已跟踪文件的改动一起提交。',
        check: (v) => (v.flags.commitOnBranch ?? 0) > 0,
      },
      {
        do: '切回 main',
        cmd: 'git switch main',
        hint: '回到主干，准备把分支上的成果并进来。git log --oneline --graph 能看到分支是从哪个提交分出来的。',
        check: (v) => onBranch(v, 'main'),
      },
      {
        do: '把分支合并进 main',
        cmd: 'git merge feature',
        hint: '换成你的分支名。合并之后 git log --graph 里会多出一个有两个父提交的合并提交。',
        check: (v) => (v.flags.merge ?? 0) > 0 && !v.repo?.merge && clean(v.st),
      },
    ],
    outro: '分支让你放心试错：改坏了直接删掉分支，main 始终完好。',
  },
  {
    id: 'conflict',
    title: '解决冲突',
    intro: '两个人改了同一行。冲突不可怕，它只是 Git 在请你拿主意。',
    preset: 'conflict',
    steps: [
      {
        do: '打开 notes.md，把冲突改成一份定稿',
        hint: '点左侧的 notes.md。<<<<<<< HEAD 到 ======= 之间是 main 的写法，======= 到 >>>>>>> feature 之间是 feature 的写法。删掉不要的那一半和这三行标记，例会时间你来定。',
        check: (v) => !(v.sim.folder.files['notes.md'] ?? '').includes('<<<<<<<'),
      },
      {
        do: '标记为已解决',
        cmd: 'git add notes.md',
        hint: 'git add 在这里的含义是「这个文件我处理好了」。git status 里它会从 Unmerged paths 挪到 Changes to be committed。',
        check: (v) => (v.flags.conflictResolved ?? 0) > 0,
      },
      {
        do: '完成这次合并',
        cmd: 'git commit -m "merge: 例会时间定稿"',
        hint: '合并进行中时直接 git commit 就行，Git 会自动生成合并提交的说明。',
        check: (v) => (v.flags.mergeCommit ?? 0) > 0 && !v.repo?.merge && clean(v.st),
      },
    ],
    outro: '解决冲突的三步：改文件、git add、git commit。rebase 遇到冲突时也是这三步，只是最后换成 git rebase --continue。',
  },
  {
    id: 'github',
    title: '连接 GitHub',
    intro: '在 GitHub 上建一个仓库，把本地的提交推上去。',
    preset: 'repo',
    steps: [
      {
        do: '在 GitHub 上新建一个空仓库',
        hint: '切到「GitHub」页签，点 New repository。填一个仓库名，先不要勾选 Add a README（本地已经有提交了），然后点 Create repository。',
        check: (v) => v.now.myRepos > v.base.myRepos,
      },
      {
        do: '把本地仓库和它关联起来',
        cmd: 'git remote add origin https://github.com/lihua/notes.git',
        hint: '地址在 GitHub 仓库页绿色的 Code 按钮里，点一下就复制，把下面的命令换成你的地址。origin 是远程仓库的简称，以后都用它。',
        check: (v) =>
          !!v.repo && Object.values(v.repo.remotes).some((rem) => !!ghFind(v.w, rem.url)),
      },
      {
        do: '推送 main 分支并建立跟踪关系',
        cmd: 'git push -u origin main',
        hint: '-u 是 --set-upstream 的简写：记下「本地的 main 对应 GitHub 的 main」，以后在这条分支上直接 git push 就行。',
        check: (v) => (v.flags.push ?? 0) > 0 && pushedUpstream(v),
      },
    ],
    outro: '现在你的提交在云端有了一份备份。换一台电脑，git clone 同一个地址就能把它完整取回来。',
  },
  {
    id: 'pr',
    title: '团队协作',
    intro: '走一遍团队里最常见的流程：分支、推送、Pull Request、评审、合并。',
    preset: 'team',
    steps: [
      {
        do: '新建分支，改一个文件并提交',
        cmd: 'git switch -c update-docs',
        hint: '团队里的规矩：main 随时可用，新改动都在分支上做。改 docs.md 或 notes.md 都可以，然后 git commit -am "写清楚改了什么"。',
        check: (v) => (v.flags.branchCreate ?? 0) > 0 && (v.flags.commitOnBranch ?? 0) > 0,
      },
      {
        do: '把分支推到 GitHub',
        cmd: 'git push -u origin update-docs',
        hint: '换成你的分支名。推送之后 GitHub 仓库页会提示你可以发起 Pull Request。',
        check: (v) => (v.flags.push ?? 0) > 0 && v.st?.branch !== 'main' && pushedUpstream(v),
      },
      {
        do: '发起 Pull Request',
        hint: 'GitHub 仓库页会出现「Compare & pull request」按钮，也可以进 Pull requests 页签点 New pull request。选好分支，写上标题，点 Create pull request。',
        check: (v) => v.w.github.repos['lihua/team-notes']?.pulls.some((p) => p.author === v.w.github.me && p.state === 'open') ?? false,
      },
      {
        do: '请队友评审',
        hint: '在右侧「队友」面板点「请陈宇看一眼」。他会等自动检查跑完，然后批准你的 PR。',
        check: (v) => {
          const pull = v.w.github.repos['lihua/team-notes']?.pulls.find((p) => p.author === v.w.github.me && p.state === 'open')
          return !!pull && pull.reviews.some((r) => r.author !== v.w.github.me && r.state === 'APPROVED')
        },
      },
      {
        do: '合并这个 PR',
        hint: '回到 PR 页面，等检查通过后点 Merge pull request。三种合并方式里，Merge commit 会保留分支上的每一次提交。',
        check: (v) => v.now.myMergedPulls > v.base.myMergedPulls,
      },
      {
        do: '把合并结果取回本地',
        cmd: 'git switch main',
        hint: '切回 main 之后再 git pull。GitHub 上多出来的合并提交会被下载下来，本地的 main 就跟上了远程。',
        check: (v) => (v.flags.pull ?? 0) > 0 && onBranch(v, 'main') && caughtUp(v),
      },
    ],
    outro: '这就是全世界开发者在 GitHub 上每天的日常：分支、推送、PR、评审、合并、拉取。',
  },
  {
    id: 'undo',
    title: '撤销与回滚',
    intro: 'Git 最给人安全感的地方：几乎所有操作都能收回。',
    preset: 'repo',
    steps: [
      {
        do: '改乱 notes.md，再用 Git 找回来',
        cmd: 'git restore notes.md',
        hint: '在文件面板里随便改 notes.md。git restore <文件> 会用最近一次 add 或 commit 的版本覆盖工作区，改动会丢，所以要想清楚。',
        check: (v) => (v.flags.restore ?? 0) > 0,
      },
      {
        do: '穿越到 v1.0 看一眼，再回到 main',
        cmd: 'git checkout v1.0',
        hint: '工作区干净的时候才能切换。git checkout <标签或提交> 会进入分离头指针状态，只能看；正式改动之前要用 git switch main 回到分支上。',
        check: (v) => (v.flags.detach ?? 0) > 0 && onBranch(v, 'main'),
      },
      {
        do: '暂存之后反悔，把它移出暂存区',
        cmd: 'git restore --staged notes.md',
        hint: '先在文件面板里改一下 notes.md，再 git add . 把它放进暂存区，然后执行这条命令。文件本身不会被改，只是不再等着被提交。',
        check: (v) => (v.flags.unstage ?? 0) > 0,
      },
      {
        do: '把手头的改动先收起来，再取回来',
        cmd: 'git stash',
        hint: '上一步留下的改动还在工作区里。git stash 把没提交的改动存进一个抽屉，工作区变干净；之后 git stash pop 把它取回来。',
        check: (v) => (v.flags.stash ?? 0) > 0 && (v.flags.stashPop ?? 0) > 0,
      },
      {
        do: '提交一次，再撤销这次提交',
        cmd: 'git reset --soft HEAD~1',
        hint: '先 git commit -am "随便什么"。--soft 只是把分支指针退回上一个提交，改动原样留在暂存区；--hard 会连改动一起丢掉。',
        check: (v) => (v.flags.reset ?? 0) > 0,
      },
    ],
    outro: 'restore 管文件，reset 管提交，checkout 管时间。分清这三样，就不会怕点错。',
  },
]

export const missionById = (id: string): Mission | undefined => MISSIONS.find((m) => m.id === id)

/** 当前这一步开始以来各动作的次数。 */
export function stepFlags(sim: GitSim, p: MissionProgress): Record<string, number> {
  const out: Record<string, number> = {}
  for (const k of new Set([...Object.keys(sim.w.flags), ...Object.keys(p.baseFlags)])) {
    const d = (sim.w.flags[k] ?? 0) - (p.baseFlags[k] ?? 0)
    if (d) out[k] = d
  }
  return out
}

export const stepView = (sim: GitSim, p: MissionProgress): StepView => ({
  sim,
  w: sim.w,
  repo: sim.repo,
  st: sim.repo ? statusOf(sim.repo, sim.folder) : null,
  flags: stepFlags(sim, p),
  base: p.baseCounts,
  now: countOf(sim.w),
})

/** 每次状态变化之后调用：满足条件的步骤自动通过，返回新的进度和刚刚通过的步骤编号。 */
export function evaluateMission(sim: GitSim, p: MissionProgress | null): { progress: MissionProgress | null; completed: number[] } {
  const m = p ? missionById(p.id) : undefined
  if (!p || !m || p.done) return { progress: p, completed: [] }
  let cur = p
  const completed: number[] = []
  while (cur.step < m.steps.length) {
    let passed = false
    try {
      passed = m.steps[cur.step].check(stepView(sim, cur))
    } catch {
      passed = false
    }
    if (!passed) break
    completed.push(cur.step)
    cur = { ...cur, step: cur.step + 1, baseFlags: { ...sim.w.flags }, baseCounts: countOf(sim.w) }
  }
  if (cur.step >= m.steps.length) cur = { ...cur, done: true }
  return { progress: cur, completed }
}
