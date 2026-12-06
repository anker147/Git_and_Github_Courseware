import { plain } from './cmd'
import { execLine } from './exec'
import { ghCreateRepo, ghWrite } from './github'
import { GitSim, newWorld } from './sim'
import type { Line, Outcome } from './types'

export type PresetId = 'blank' | 'repo' | 'conflict' | 'team' | 'behind'

export interface Preset {
  id: PresetId
  title: string
  blurb: string
  /** 进入这个场景之后，最值得先敲的一条命令 */
  first: string
}

export const PRESETS: Preset[] = [
  { id: 'blank', title: '空白开始', blurb: '一个空文件夹，从 git init 开始亲手建起一个仓库', first: 'git init' },
  { id: 'repo', title: '已有仓库', blurb: '本地仓库已有 3 次提交和一个标签，工作区里有一处没提交的改动', first: 'git status' },
  { id: 'conflict', title: '冲突现场', blurb: '两条分支改了同一行，合并正卡在冲突上等你解决', first: 'git status' },
  { id: 'team', title: '团队协作', blurb: '从 GitHub 克隆下来的小组仓库，走一遍分支、PR、评审、合并', first: 'git log --oneline --graph --all' },
  { id: 'behind', title: '落后于远程', blurb: '你提交了一次，队友推了两次，本地和 GitHub 已经分叉', first: 'git status' },
]

/** 场景脚本里「演示给学习者看」的命令，进入场景后终端里已经带着它和它的输出。 */
export interface Seed {
  cmd: string
  out: Line[]
  err?: boolean
  zh?: string
}

export interface LoadedPreset {
  sim: GitSim
  seeds: Seed[]
}

const NOTES_V1 = '# 学习笔记\n\n## Git\n1. 工作区、暂存区、本地仓库、远程\n2. 先 add 再 commit\n'
const NOTES_V2 = '# 学习笔记\n\n## Git\n1. 工作区、暂存区、本地仓库、远程\n2. 先 add 再 commit\n\n## 分支\n1. git switch -c 新分支\n'
const NOTES_DIRTY = `${NOTES_V2}2. 合并前先切回 main\n`
const TODO = '# 待办\n\n- [ ] 预习分支\n- [ ] 注册 GitHub\n'
const READING = '# 阅读清单\n\n- Pro Git 第 1、2 章\n- GitHub Skills：Introduction to Git\n'
const TEAM_BASE = '# 团队笔记\n\n1. 周一例会 10:00\n2. 代码评审 周三\n3. 周五整理周报\n'
const TEAM_OURS = TEAM_BASE.replace('10:00', '11:00')
const TEAM_THEIRS = TEAM_BASE.replace('10:00', '10:30')
const TEAM_NOTES = '# 团队笔记\n\n## 分工\n- 李华：页面与样式\n- 陈宇：接口与数据\n'
const TEAM_DOCS = '# 接口约定\n\n- 所有接口返回 JSON\n- 出错时返回 4xx 或 5xx 状态码\n'

/** 用引擎本身把场景「演」出来：预设状态都是真命令跑出来的，输出自然和真实 Git 一致。 */
class Director {
  sim: GitSim
  private t: number
  seeds: Seed[] = []

  constructor(start: number) {
    this.sim = new GitSim(newWorld())
    this.t = start
    this.sim.now = () => this.t
  }

  write(path: string, data: string): void {
    this.sim.folder.files[path] = data
  }

  run(line: string, show = false): Outcome {
    this.t += 45
    const res = execLine(this.sim, line)
    // 只有合并冲突是预期中的失败，其余报错说明场景脚本自己写错了
    if (res.err && !/^git merge/.test(line)) throw new Error(`场景脚本执行出错：${line}\n${plain(res.out)}`)
    if (show) this.seeds.push({ cmd: line, out: res.out, err: res.err, zh: res.zh })
    return res
  }
}

const identity = (d: Director): void => {
  d.sim.w.globalConfig['user.name'] = '李华'
  d.sim.w.globalConfig['user.email'] = 'lihua@example.com'
}

/** now 默认取真实时间；测试和讲义构建可以传入固定值，得到确定的提交 ID。 */
export function loadPreset(id: PresetId, now = Math.floor(Date.now() / 1000), tz?: string): LoadedPreset {
  const d = new Director(now - 3 * 86_400)
  if (tz) d.sim.tz = tz
  const w = d.sim.w
  switch (id) {
    case 'blank':
      break
    case 'repo': {
      identity(d)
      d.write('notes.md', NOTES_V1)
      d.write('todo.md', TODO)
      d.run('git init')
      d.run('git add .')
      d.run('git commit -m "init: 第一版笔记"')
      d.write('notes.md', NOTES_V2)
      d.run('git commit -am "docs: 补充分支笔记"')
      d.run('git tag v1.0 HEAD~1')
      d.write('reading.md', READING)
      d.run('git add reading.md')
      d.run('git commit -m "feat: 添加阅读清单"')
      d.write('notes.md', NOTES_DIRTY)
      break
    }
    case 'conflict': {
      identity(d)
      d.write('notes.md', TEAM_BASE)
      d.run('git init')
      d.run('git add .')
      d.run('git commit -m "init: 第一版笔记"')
      d.run('git switch -c feature')
      d.write('notes.md', TEAM_THEIRS)
      d.run('git commit -am "feature: 例会改到 10:30"')
      d.run('git switch main')
      d.write('notes.md', TEAM_OURS)
      d.run('git commit -am "main: 例会改到 11 点"')
      d.run('git merge feature', true)
      break
    }
    case 'team': {
      identity(d)
      d.run('cd ~')
      const gh = ghCreateRepo(w, { name: 'team-notes', description: '课程项目小组共享笔记', isPrivate: false, withReadme: true }, d.sim.now(), d.sim.tz)
      gh.stars = { base: 2, me: false }
      gh.collaborators.push('chenyu')
      ghWrite(w, gh, 'main', 'docs: 任务拆分', { 'notes.md': TEAM_NOTES, 'todo.md': TODO }, 'lihua', d.sim.now() + 60, d.sim.tz)
      ghWrite(w, gh, 'main', 'docs: 补充接口约定', { 'docs.md': TEAM_DOCS }, 'chenyu', d.sim.now() + 120, d.sim.tz)
      d.run('git clone https://github.com/lihua/team-notes.git')
      d.run('cd team-notes')
      break
    }
    case 'behind': {
      identity(d)
      d.run('cd ~')
      const gh = ghCreateRepo(w, { name: 'notes', description: '我的学习笔记', isPrivate: false, withReadme: false }, d.sim.now(), d.sim.tz)
      ghWrite(w, gh, 'main', 'init: 第一版笔记', { 'notes.md': NOTES_V1, 'todo.md': TODO }, 'lihua', d.sim.now(), d.sim.tz)
      d.run('git clone https://github.com/lihua/notes.git')
      d.run('cd notes')
      d.write('todo.md', `${TODO}- [x] 把第一次提交推上 GitHub\n`)
      d.run('git commit -am "feat: 本地新增一条待办"')
      const t = d.sim.now()
      ghWrite(w, gh, 'main', 'docs: 陈宇整理了第二节的格式', { 'notes.md': NOTES_V2.replace('## 分支', '## 分支（整理中）') }, 'chenyu', t + 600, d.sim.tz)
      ghWrite(w, gh, 'main', 'fix: 修正错别字', { 'notes.md': `${NOTES_V2.replace('## 分支', '## 分支')}3. 删除分支用 git branch -d\n` }, 'chenyu', t + 900, d.sim.tz)
      d.run('git fetch', true)
      break
    }
  }
  w.preset = id
  return { sim: d.sim, seeds: d.seeds }
}
