import type { Folder, GithubState, Repo, Signature, World } from './types'

export interface Ctx {
  sim: GitSim
  w: World
  cwd: string
  folder: Folder
  repo: Repo | null
}

export const GIT_VERSION = '2.52.0.windows.1'

export function newRepo(): Repo {
  return {
    objects: {},
    refs: {},
    headRef: null,
    headOid: null,
    index: {},
    conflicts: {},
    merge: null,
    rebase: null,
    stashes: [],
    remotes: {},
    upstreams: {},
    config: {},
  }
}

export function newGithub(me = 'lihua'): GithubState {
  return {
    me,
    users: {
      lihua: { login: 'lihua', name: '李华', color: '#f05133', bio: '计算机科学与技术专业，正在学习 Git' },
      chenyu: { login: 'chenyu', name: '陈宇', color: '#1f6feb', bio: '队友，一起做课程项目' },
    },
    repos: {},
    nextComment: 1,
  }
}

export function newWorld(): World {
  return {
    cwd: '~/project',
    folders: {
      '~': { files: {}, repo: null },
      '~/project': { files: {}, repo: null },
    },
    globalConfig: {},
    github: newGithub(),
    flags: {},
    preset: 'blank',
    banner: [],
  }
}

export function localTz(): string {
  const offset = -new Date().getTimezoneOffset()
  const abs = Math.abs(offset)
  return `${offset >= 0 ? '+' : '-'}${String(Math.floor(abs / 60)).padStart(2, '0')}${String(abs % 60).padStart(2, '0')}`
}

/** 模拟器里的「这台电脑」：若干文件夹、全局配置、模拟 GitHub，以及一个可注入的时钟。 */
export class GitSim {
  w: World
  now: () => number
  tz: string

  constructor(w: World, now?: () => number) {
    this.w = w
    this.now = now ?? (() => Math.floor(Date.now() / 1000))
    this.tz = localTz()
  }

  get folder(): Folder {
    return this.w.folders[this.w.cwd]
  }

  get repo(): Repo | null {
    return this.folder.repo
  }

  /** 成就计数：关卡任务靠它判断「有没有做过某件事」。 */
  bump(flag: string): void {
    this.w.flags[flag] = (this.w.flags[flag] ?? 0) + 1
  }

  did(flag: string): boolean {
    return (this.w.flags[flag] ?? 0) > 0
  }

  signature(name: string, email: string): Signature {
    return { name, email, time: this.now(), tz: this.tz }
  }
}

export const makeCtx = (sim: GitSim): Ctx => ({ sim, w: sim.w, cwd: sim.w.cwd, folder: sim.folder, repo: sim.repo })

export const deepCopy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T
