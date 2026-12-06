import { execLine } from './exec'
import { diffSnapshots, takeSnapshot, type SimEvents, type Snapshot } from './events'
import { GhError, ghClosePull, ghComment, ghCreateIssue, ghCreatePull, ghCreateRepo, ghDeleteBranch, ghFind, ghKey, ghMergePull, ghReview, ghSetIssueState, type MergeStrategy } from './github'
import { evaluateMission, missionById, newProgress, type MissionProgress } from './missions'
import { loadPreset, PRESETS, type LoadedPreset, type PresetId, type Seed } from './scenarios'
import { GitSim } from './sim'
import { branchName } from './status'
import { teammateAct, type TeammateAction } from './teammate'
import type { GhRepo, GhReviewState, Line, Outcome, World } from './types'

export interface TermEntry {
  id: number
  kind: 'cmd' | 'out' | 'zh'
  /** cmd：学习者输入的原文 */
  text?: string
  /** 输入这条命令时所在的目录和分支，提示符按它还原 */
  at?: { cwd: string; branch: string | null }
  /** 按 Ctrl+C 中断出来的空命令行 */
  intr?: boolean
  /** out：命令的输出 */
  lines?: Line[]
  /** zh：一句中文解读 */
  zh?: string
  err?: boolean
}

export interface FeedLine {
  id: number
  from: 'teammate' | 'note'
  text: string
  at: number
}

export type GhPage = 'home' | 'new' | 'repo' | 'compare' | 'pull' | 'issue-new' | 'issue'
/** 仓库页的页签；PR 页复用 code（对话）、commits、files 这三个值 */
export type GhTab = 'code' | 'commits' | 'branches' | 'tags' | 'issues' | 'pulls' | 'files'

/** 模拟 GitHub 当前停在哪一页。 */
export interface GhView {
  page: GhPage
  /** owner/name */
  repo: string | null
  tab: GhTab
  pull: number | null
  issue: number | null
  branch: string | null
  base: string
  compare: string
  issues: 'open' | 'closed'
  pulls: 'open' | 'closed'
}

export interface Settings {
  /** 每条命令下面附一句中文解读 */
  zh: boolean
  /** 界面基础字号（像素） */
  font: number
}

/** 自动保存到 localStorage 的内容。 */
export interface SavedSession {
  v: 1
  world: World
  entries: TermEntry[]
  history: string[]
  feed: FeedLine[]
  mission: MissionProgress | null
  done: string[]
  openFile: string | null
  view: GhView
  settings: Settings
}

export type FlowAction = 'add' | 'rm' | 'commit' | 'push' | 'pull' | 'restore' | 'unstage' | 'reset' | 'reset-hard' | 'switch' | 'merge' | 'rebase' | 'stash' | 'edit'

const FLOWS: [RegExp, FlowAction][] = [
  [/^git\s+add\b/, 'add'],
  [/^git\s+rm\b/, 'rm'],
  [/^git\s+commit\b/, 'commit'],
  [/^git\s+push\b/, 'push'],
  [/^git\s+(pull|fetch|clone)\b/, 'pull'],
  [/^git\s+restore\s+--staged\b/, 'unstage'],
  [/^git\s+restore\b/, 'restore'],
  [/^git\s+reset\b.*--hard/, 'reset-hard'],
  [/^git\s+reset\b/, 'reset'],
  [/^git\s+(switch|checkout)\b/, 'switch'],
  [/^git\s+merge\b/, 'merge'],
  [/^git\s+rebase\b/, 'rebase'],
  [/^git\s+stash\b/, 'stash'],
]

const flowOf = (line: string): FlowAction | null => FLOWS.find(([re]) => re.test(line))?.[1] ?? null

const HOME: GhView = { page: 'home', repo: null, tab: 'code', pull: null, issue: null, branch: null, base: 'main', compare: '', issues: 'open', pulls: 'open' }

const where = (sim: GitSim): { cwd: string; branch: string | null } => ({ cwd: sim.w.cwd, branch: sim.repo ? branchName(sim.repo) : null })

const seedEntries = (seeds: Seed[], at: { cwd: string; branch: string | null }, next: () => number): TermEntry[] =>
  seeds.flatMap((s) => {
    const out: TermEntry[] = [{ id: next(), kind: 'cmd', text: s.cmd, at }]
    if (s.out.length) out.push({ id: next(), kind: 'out', lines: s.out, err: s.err })
    if (s.zh) out.push({ id: next(), kind: 'zh', zh: s.zh, err: s.err })
    return out
  })

/**
 * 一次练习会话：迷你 Git 引擎、终端内容、关卡进度、队友对话、GitHub 页面位置都在这里。
 * 它不依赖浏览器，界面只负责把它画出来；每次状态变化后 version 加一，订阅者据此重新渲染。
 */
export class Studio {
  // 由 install 赋值，构造函数一定会调用它
  sim!: GitSim
  entries: TermEntry[] = []
  history: string[] = []
  feed: FeedLine[] = []
  mission: MissionProgress | null = null
  /** 已经完成的关卡 id */
  done: string[] = []
  openFile: string | null = null
  view: GhView = { ...HOME }
  settings: Settings = { zh: true, font: 16 }
  /** 最近一次操作引发了哪些变化，四区域图和提交图谱据此做动画 */
  lastEvents: SimEvents | null = null
  lastAction: FlowAction | null = null
  /** 每次操作加一，让同一个动作连做两次也能重新触发动画 */
  seq = 0
  /** 每换一次场景加一：可视化据此清空「已经见过哪些提交」的记录 */
  generation = 0
  version = 0

  private clock = Math.floor(Date.now() / 1000)
  /** 固定起点的时钟：讲义构建时用它，保证每次生成的提交 ID 和输出都一样 */
  private frozen = false
  private nextId = 1
  private listeners = new Set<() => void>()

  /** startAt 给定时，时钟从它出发、每条命令只走一秒；不给则用真实时间。 */
  constructor(preset: PresetId = 'repo', startAt?: number) {
    if (startAt !== undefined) {
      this.frozen = true
      this.clock = startAt
    }
    this.install(this.loadPreset(preset))
  }

  private loadPreset(id: PresetId): LoadedPreset {
    return loadPreset(id, this.clock, this.frozen ? '+0800' : undefined)
  }

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn)
    return () => {
      this.listeners.delete(fn)
    }
  }

  getVersion = (): number => this.version

  private changed(): void {
    this.version++
    for (const fn of this.listeners) fn()
  }

  private push(entry: Omit<TermEntry, 'id'>): void {
    this.entries.push({ ...entry, id: this.nextId++ })
    if (this.entries.length > 3000) this.entries.splice(0, this.entries.length - 3000)
  }

  private note(text: string): void {
    this.feed.push({ id: this.nextId++, from: 'note', text, at: this.clock })
    if (this.feed.length > 200) this.feed.splice(0, this.feed.length - 200)
  }

  /** 换一个场景：整个世界（本地、GitHub、时钟）都换成预设里演好的那一个。 */
  private install(loaded: LoadedPreset): void {
    this.sim = loaded.sim
    this.sim.now = () => this.clock
    const title = PRESETS.find((p) => p.id === loaded.sim.w.preset)?.title ?? '场景'
    this.entries = [
      { id: this.nextId++, kind: 'zh', zh: `已进入场景「${title}」。按 Tab 可以补全命令，按 ↑ ↓ 翻看历史，输入 help 查看速查表。` },
      ...seedEntries(loaded.seeds, where(this.sim), () => this.nextId++),
    ]
    this.openFile = Object.keys(this.sim.folder.files)[0] ?? null
    this.view = { ...HOME }
    this.lastEvents = null
    this.lastAction = null
    this.seq++
    this.generation++
  }

  private presetOf(id: PresetId, mission: MissionProgress | null, feed: FeedLine[]): void {
    this.install(this.loadPreset(id))
    this.mission = mission
    this.feed = feed
    this.changed()
  }

  /** 一条命令（或一次界面操作）之后：对比前后快照，推进关卡，通知界面。 */
  private after(before: Snapshot, action: FlowAction | null): void {
    this.lastEvents = diffSnapshots(this.sim.w, before, takeSnapshot(this.sim.w))
    this.lastAction = action
    this.seq++
    this.tick(true)
    this.evaluate()
    if (this.openFile !== null && !(this.openFile in this.sim.folder.files)) this.openFile = null
    this.changed()
  }

  private evaluate(): void {
    const res = evaluateMission(this.sim, this.mission)
    if (res.completed.length) {
      const m = missionById(res.progress?.id ?? '')
      if (m) for (const i of res.completed) this.note(`第 ${i + 1} 步完成：${m.steps[i].do}`)
      if (res.progress?.done && m && !this.done.includes(m.id)) {
        this.done.push(m.id)
        this.note(`关卡完成：${m.title}。${m.outro}`)
      }
    }
    this.mission = res.progress
  }

  /** 自动检查：PR 建好几秒后变绿，模拟一次持续集成。静默模式下只改状态，不单独发通知。 */
  tick(quiet = false): void {
    let changed = false
    for (const repo of Object.values(this.sim.w.github.repos)) {
      for (const p of repo.pulls) {
        if (p.state === 'open' && p.checks === 'pending' && this.clock - p.at >= 4) {
          p.checks = 'pass'
          changed = true
        }
      }
    }
    if (changed && !quiet) this.changed()
  }

  exec(raw: string): void {
    const line = raw.trim()
    if (!line) return
    this.clock = this.frozen ? this.clock + 1 : Math.max(Math.floor(Date.now() / 1000), this.clock + 1)
    this.history.push(line)
    if (line !== 'clear') this.push({ kind: 'cmd', text: line, at: where(this.sim) })
    const before = takeSnapshot(this.sim.w)
    const res = execLine(this.sim, line)
    if (res.clear) this.entries = []
    else {
      if (res.out.length) this.push({ kind: 'out', lines: res.out, err: res.err })
      if (res.zh) this.push({ kind: 'zh', zh: res.zh, err: res.err })
    }
    this.after(before, flowOf(line))
  }

  /** 只执行、不记录：讲义构建时用它拿到命令的输出。 */
  preview(raw: string): Outcome {
    this.clock = this.frozen ? this.clock + 1 : Math.max(Math.floor(Date.now() / 1000), this.clock + 1)
    return execLine(this.sim, raw.trim())
  }

  /** 按 Ctrl+C：真实终端会另起一行提示符，这里也补一行。 */
  interrupt(): void {
    this.push({ kind: 'cmd', text: '', intr: true, at: where(this.sim) })
    this.changed()
  }

  /** 在文件面板里改了文件：工作区变化，等同于一处未暂存的改动。 */
  editFile(path: string, content: string): void {
    const before = takeSnapshot(this.sim.w)
    this.sim.folder.files[path] = content
    this.after(before, 'edit')
  }

  createFile(path: string): void {
    const before = takeSnapshot(this.sim.w)
    if (!(path in this.sim.folder.files)) this.sim.folder.files[path] = ''
    this.openFile = path
    this.after(before, 'edit')
  }

  deleteFile(path: string): void {
    const before = takeSnapshot(this.sim.w)
    delete this.sim.folder.files[path]
    if (this.openFile === path) this.openFile = null
    this.after(before, 'edit')
  }

  open(path: string | null): void {
    this.openFile = path
    this.changed()
  }

  load(id: PresetId): void {
    this.presetOf(id, null, [])
  }

  reset(): void {
    this.load((this.sim.w.preset as PresetId) || 'repo')
  }

  /** 开始一个关卡：载入它的场景，进度从新场景的状态起算。 */
  startMission(id: string): void {
    const m = missionById(id)
    if (!m) return
    this.install(this.loadPreset(m.preset))
    // 基线要等新场景载入之后再取。先取再载入，会把上一个场景里做过的操作也算进来，这一步就得多做几遍才判定通过
    this.mission = newProgress(id, this.sim)
    this.feed = [{ id: this.nextId++, from: 'note', text: `开始关卡「${m.title}」：${m.intro}`, at: this.clock }]
    this.changed()
  }

  quitMission(): void {
    this.mission = null
    this.changed()
  }

  teammate(action: TeammateAction): void {
    const before = takeSnapshot(this.sim.w)
    const text = teammateAct(this.sim, action)
    this.feed.push({ id: this.nextId++, from: 'teammate', text, at: this.clock })
    this.after(before, null)
  }

  patchSettings(patch: Partial<Settings>): void {
    this.settings = { ...this.settings, ...patch }
    this.changed()
  }

  go(view: Partial<GhView>): void {
    this.view = { ...this.view, ...view }
    this.changed()
  }

  /** 模拟 GitHub 当前正在看的仓库：没打开过仓库页时，退回到本地仓库关联的那个。 */
  currentRepo(): GhRepo {
    const linked = this.linkedRepo()
    const repo = this.view.repo ? this.sim.w.github.repos[this.view.repo] : linked
    if (!repo) throw new GhError('这个仓库不存在了')
    if (!this.view.repo) this.view.repo = ghKey(repo.owner, repo.name)
    return repo
  }

  /** GitHub 上的写操作都走这里：拍快照、执行、刷新页面、通知关卡。 */
  private onGithub(action: FlowAction | null, fn: () => Partial<GhView> | void): void {
    const before = takeSnapshot(this.sim.w)
    const view = fn()
    this.view = { ...this.view, ...view }
    this.after(before, action)
  }

  ghCreate(input: { name: string; description: string; isPrivate: boolean; withReadme: boolean }): void {
    this.onGithub(null, () => {
      const repo = ghCreateRepo(this.sim.w, input, this.clock, this.sim.tz)
      return { page: 'repo', repo: ghKey(repo.owner, repo.name), tab: 'code', pull: null, branch: repo.defaultBranch }
    })
  }

  ghStartCompare(): void {
    const repo = this.currentRepo()
    const mine = Object.keys(repo.refs)
      .filter((r) => r.startsWith('refs/heads/') && r !== `refs/heads/${repo.defaultBranch}`)
      .map((r) => r.slice('refs/heads/'.length))
      .sort()
    this.go({ page: 'compare', base: repo.defaultBranch, compare: mine[0] ?? '' })
  }

  ghCreatePull(title: string, body: string): void {
    const key = this.view.repo as string
    const base = this.view.base
    const head = this.view.compare
    this.onGithub(null, () => {
      const pull = ghCreatePull(this.sim.w, { title, body, author: this.sim.w.github.me, headRepo: key, headRef: head, baseRepo: key, baseRef: base }, this.clock)
      return { page: 'pull', repo: key, pull: pull.number }
    })
  }

  ghComment(kind: 'pull' | 'issue', number: number, body: string): void {
    this.onGithub(null, () => {
      const repo = this.currentRepo()
      const target = kind === 'pull' ? repo.pulls.find((p) => p.number === number) : repo.issues.find((i) => i.number === number)
      if (!target) throw new GhError('这条讨论不存在了')
      ghComment(this.sim.w, target, body, this.sim.w.github.me, this.clock)
    })
  }

  ghReview(state: GhReviewState, body: string): void {
    this.onGithub(null, () => {
      ghReview(this.sim.w, this.currentRepo(), this.view.pull as number, state, body, this.sim.w.github.me, this.clock)
    })
  }

  ghMerge(strategy: MergeStrategy): void {
    const key = this.view.repo as string
    const number = this.view.pull as number
    this.onGithub(null, () => {
      ghMergePull(this.sim.w, key, number, strategy, this.clock, this.sim.tz)
    })
  }

  ghClosePull(): void {
    this.onGithub(null, () => {
      ghClosePull(this.currentRepo(), this.view.pull as number)
    })
  }

  ghDeleteBranch(branch: string): void {
    this.onGithub(null, () => {
      ghDeleteBranch(this.currentRepo(), branch)
      if (this.view.branch === branch) return { branch: this.currentRepo().defaultBranch }
    })
  }

  ghToggleStar(): void {
    const before = takeSnapshot(this.sim.w)
    const repo = this.currentRepo()
    repo.stars.me = !repo.stars.me
    this.after(before, null)
  }

  ghNewIssue(title: string, body: string): void {
    this.onGithub(null, () => {
      ghCreateIssue(this.sim.w, this.currentRepo(), title, body, this.clock)
      return { page: 'repo', tab: 'issues', issues: 'open' }
    })
  }

  ghToggleIssue(number: number): void {
    this.onGithub(null, () => {
      const repo = this.currentRepo()
      const issue = repo.issues.find((i) => i.number === number)
      if (issue) ghSetIssueState(repo, number, issue.state === 'open' ? 'closed' : 'open')
    })
  }

  /** 当前本地仓库关联的 GitHub 仓库，没有时返回 null。 */
  linkedRepo(): GhRepo | null {
    const rem = this.sim.repo?.remotes.origin
    return rem ? ghFind(this.sim.w, rem.url) : null
  }

  toSaved(): SavedSession {
    return {
      v: 1,
      world: JSON.parse(JSON.stringify(this.sim.w)) as World,
      entries: this.entries,
      history: this.history.slice(-200),
      feed: this.feed,
      mission: this.mission,
      done: this.done,
      openFile: this.openFile,
      view: this.view,
      settings: this.settings,
    }
  }

  static fromSaved(raw: unknown): Studio | null {
    if (!raw || typeof raw !== 'object') return null
    const s = raw as Partial<SavedSession>
    if (s.v !== 1 || !s.world || !Array.isArray(s.entries)) return null
    const studio = new Studio('blank')
    try {
      studio.sim = new GitSim(s.world)
      studio.sim.now = () => studio.clock
      studio.entries = s.entries
      studio.history = s.history ?? []
      studio.feed = s.feed ?? []
      studio.mission = s.mission && missionById(s.mission.id) ? s.mission : null
      studio.done = s.done ?? []
      studio.openFile = s.openFile ?? null
      studio.view = { ...HOME, ...s.view }
      studio.settings = { ...studio.settings, ...s.settings }
    } catch {
      return null
    }
    studio.nextId = Math.max(0, ...studio.entries.map((e) => e.id), ...studio.feed.map((f) => f.id)) + 1
    return studio
  }
}
