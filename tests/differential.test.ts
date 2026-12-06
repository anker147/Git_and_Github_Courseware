import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { tokenize } from '../src/sim/args'
import { logOrder } from '../src/sim/dag'
import { plain } from '../src/sim/cmd'
import { execLine } from '../src/sim/exec'
import { ghCreateRepo, ghWrite } from '../src/sim/github'
import { GitSim, newWorld } from '../src/sim/sim'
import { headOid } from '../src/sim/status'

/**
 * 差分验证：同一条命令序列分别交给真实 Git 和模拟器，比对结果。
 * 真实 Git 只在系统临时目录里运行，并通过环境变量屏蔽全局配置和系统配置，
 * 不会读写用户自己的任何 Git 设置或仓库。
 */

type Check = 'commits' | 'head' | 'status' | 'log'
type Step =
  | { git: string }
  | { write: [string, string] }
  | { check: Check }
  | { teammate: [string, string, string] }
  | { home: true }

const tmpRoots: string[] = []
afterAll(() => {
  for (const d of tmpRoots) rmSync(d, { recursive: true, force: true })
})

interface Who {
  name: string
  email: string
}

const ME: Who = { name: 'Li Hua', email: 'lihua@example.com' }
const TEAMMATE: Who = { name: '陈宇', email: 'chenyu@users.noreply.github.com' }

function real(cwd: string, args: string[], clock: number, missingConfig: string, who: Who = ME) {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    GIT_CONFIG_GLOBAL: missingConfig,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_TERMINAL_PROMPT: '0',
    GIT_EDITOR: ':',
    GIT_AUTHOR_NAME: who.name,
    GIT_AUTHOR_EMAIL: who.email,
    GIT_COMMITTER_NAME: who.name,
    GIT_COMMITTER_EMAIL: who.email,
    GIT_AUTHOR_DATE: `${clock} +0800`,
    GIT_COMMITTER_DATE: `${clock} +0800`,
  }
  const r = spawnSync('git', ['-c', 'core.autocrlf=false', '-c', 'init.defaultBranch=main', ...args], { cwd, env, encoding: 'utf8' })
  return { out: (r.stdout ?? '').replace(/\r\n/g, '\n').trimEnd(), err: (r.stderr ?? '').replace(/\r\n/g, '\n').trimEnd(), code: r.status ?? 0 }
}

/** 这些命令在真实 Git 里也可能以非零退出码结束（冲突、推送被拒），不算执行失败。 */
const MAY_FAIL = /^git (merge|rebase|push|pull)/

function run(steps: Step[]) {
  const tmp = mkdtempSync(join(tmpdir(), 'gitsim-diff-'))
  tmpRoots.push(tmp)
  const home = join(tmp, 'home')
  const realProject = join(home, 'project')
  mkdirSync(realProject, { recursive: true })
  const remoteDir = join(tmp, 'remote.git')
  const missingConfig = join(tmp, 'no-such-global-config')
  real(tmp, ['init', '--bare', '--initial-branch=main', remoteDir], 0, missingConfig)

  const sim = new GitSim(newWorld())
  sim.tz = '+0800'
  sim.w.globalConfig['user.name'] = ME.name
  sim.w.globalConfig['user.email'] = ME.email
  let clock = 1_700_000_000
  sim.now = () => clock
  const gh = ghCreateRepo(sim.w, { name: 'demo', description: '', isPrivate: false, withReadme: false }, clock, '+0800')

  let realCwd = realProject
  let last = '开始'
  const SIM_ORIGIN = 'https://github.com/lihua/demo.git'
  const toReal = (arg: string) => (arg === '@origin@' ? remoteDir : arg)
  const simRun = (line: string) => execLine(sim, line.split(' ').map((a) => (a === '@origin@' ? SIM_ORIGIN : a)).join(' '))
  const simCommits = () => {
    const repo = sim.repo!
    return logOrder(repo, [...Object.values(repo.refs), headOid(repo) ?? []].flat()).sort()
  }

  for (const step of steps) {
    if ('write' in step) {
      const [path, data] = step.write
      const target = join(realCwd, path)
      mkdirSync(dirname(target), { recursive: true })
      writeFileSync(target, data)
      sim.folder.files[path] = data
    } else if ('home' in step) {
      realCwd = home
      simRun('cd ~')
    } else if ('teammate' in step) {
      const [path, data, message] = step.teammate
      clock += 60
      // 真实 Git 这边：在另一个克隆里以队友的身份提交并推送
      const other = join(tmp, 'teammate')
      real(tmp, ['clone', remoteDir, other], clock, missingConfig, TEAMMATE)
      const target = join(other, path)
      mkdirSync(dirname(target), { recursive: true })
      writeFileSync(target, data)
      real(other, ['add', '-A'], clock, missingConfig, TEAMMATE)
      real(other, ['commit', '-m', message], clock, missingConfig, TEAMMATE)
      real(other, ['push', 'origin', 'HEAD:main'], clock, missingConfig, TEAMMATE)
      rmSync(other, { recursive: true, force: true })
      ghWrite(sim.w, gh, 'main', message, { [path]: data }, 'chenyu', clock, '+0800')
      last = `队友推送 ${message}`
    } else if ('check' in step) {
      const label = `${step.check}（${last} 之后）`
      if (step.check === 'commits') {
        const realOut = real(realCwd, ['rev-list', '--all'], clock, missingConfig).out.split('\n').filter(Boolean).sort()
        expect(simCommits(), label).toEqual(realOut)
      } else if (step.check === 'head') {
        expect(headOid(sim.repo!), label).toBe(real(realCwd, ['rev-parse', 'HEAD'], clock, missingConfig).out)
      } else if (step.check === 'status') {
        const realOut = real(realCwd, ['status'], clock, missingConfig).out
        expect(plain(execLine(sim, 'git status').out), label).toBe(realOut)
        const realShort = real(realCwd, ['status', '--porcelain'], clock, missingConfig).out
        expect(plain(execLine(sim, 'git status -s').out), `${label}，短格式`).toBe(realShort)
      } else {
        const realOut = real(realCwd, ['log', '--oneline', '--graph', '--all', '--decorate=short'], clock, missingConfig).out.replace(/, origin\/HEAD/g, '')
        expect(plain(execLine(sim, 'git log --oneline --graph --all').out), label).toBe(realOut)
      }
    } else {
      const args = tokenize(step.git).slice(1).map(toReal)
      if (/^git (commit|merge|rebase|stash)/.test(step.git)) clock += 60
      const r = real(realCwd, args, clock, missingConfig)
      if (r.code !== 0 && !MAY_FAIL.test(step.git)) throw new Error(`真实 Git 执行失败：${step.git}\n${r.out}\n${r.err}`)
      const s = simRun(step.git)
      if (s.err && r.code === 0) throw new Error(`模拟器报错但真实 Git 成功：${step.git}\n${plain(s.out)}`)
      if (/^git clone/.test(step.git)) {
        const name = args[2] ?? 'demo'
        realCwd = join(realCwd, name)
        simRun(`cd ${name}`)
      }
      last = step.git
    }
  }
}

describe('与真实 Git 的差分对比', () => {
  it('起步、分支、冲突、标签、改名', () => {
    run([
      { git: 'git init' },
      { check: 'status' },
      { write: ['notes.txt', '# 笔记\n1. 周一例会\n2. 代码评审 周三\n'] },
      { check: 'status' },
      { git: 'git add notes.txt' },
      { check: 'status' },
      { git: 'git commit -m "init: 第一版笔记"' },
      { check: 'commits' },
      { check: 'status' },
      { write: ['app.js', 'const a = 1\n'] },
      { write: ['src/render.js', 'function render() {}\n'] },
      { write: ['notes.txt', '# 笔记\n1. 周一例会 10:30\n2. 代码评审 周三\n'] },
      { check: 'status' },
      { git: 'git add .' },
      { git: 'git commit -m "feat: 渲染模块"' },
      { check: 'head' },
      { git: 'git switch -c feature' },
      { write: ['notes.txt', '# 笔记\n1. 周一例会 10:30\n2. 代码评审 周四\n'] },
      { git: 'git commit -am "feature: 评审改到周四"' },
      { git: 'git switch main' },
      { write: ['notes.txt', '# 笔记\n1. 周一例会 11:00\n2. 代码评审 周三\n'] },
      { git: 'git commit -am "main: 例会改到 11 点"' },
      { git: 'git merge feature' },
      { check: 'status' },
      { write: ['notes.txt', '# 笔记\n1. 周一例会 11:00\n2. 代码评审 周四\n'] },
      { git: 'git add notes.txt' },
      { git: 'git commit -m "merge: 定稿"' },
      { check: 'commits' },
      { check: 'log' },
      { git: 'git tag v1.0' },
      { git: 'git branch dev HEAD~1' },
      { check: 'log' },
      { git: 'git rm app.js' },
      { check: 'status' },
      { git: 'git commit -m "chore: 移除 app.js"' },
      { check: 'commits' },
      { git: 'git mv notes.txt meeting.md' },
      { git: 'git commit -m "refactor: 改名"' },
      { check: 'commits' },
    ])
  })

  it('撤销：restore、reset、checkout、stash', () => {
    run([
      { git: 'git init' },
      { write: ['a.txt', 'a1\na2\n'] },
      { write: ['b.txt', 'b1\n'] },
      { git: 'git add .' },
      { git: 'git commit -m "init"' },
      { write: ['a.txt', 'a1 changed\na2\n'] },
      { write: ['c.txt', 'c1\n'] },
      { git: 'git add a.txt' },
      { check: 'status' },
      { git: 'git restore --staged a.txt' },
      { check: 'status' },
      { git: 'git restore a.txt' },
      { check: 'status' },
      { write: ['a.txt', 'a1 changed\na2\n'] },
      { git: 'git commit -am "change a"' },
      { git: 'git reset --soft HEAD~1' },
      { check: 'status' },
      { check: 'head' },
      { git: 'git reset' },
      { check: 'status' },
      { write: ['b.txt', 'b1 changed\n'] },
      { git: 'git stash' },
      { check: 'status' },
      { git: 'git stash pop' },
      { check: 'status' },
      { git: 'git commit -am "change b"' },
      { git: 'git checkout HEAD~1' },
      { check: 'status' },
      { check: 'head' },
      { git: 'git switch main' },
      { git: 'git reset --hard HEAD~1' },
      { check: 'status' },
      { check: 'head' },
    ])
  })

  it('变基', () => {
    run([
      { git: 'git init' },
      { write: ['a.txt', 'a\n'] },
      { git: 'git add .' },
      { git: 'git commit -m "init"' },
      { git: 'git switch -c feature' },
      { write: ['f.txt', 'f1\n'] },
      { git: 'git add .' },
      { git: 'git commit -m "feature 1"' },
      { write: ['f.txt', 'f1\nf2\n'] },
      { git: 'git commit -am "feature 2"' },
      { git: 'git switch main' },
      { write: ['m.txt', 'm\n'] },
      { git: 'git add .' },
      { git: 'git commit -m "main work"' },
      { git: 'git switch feature' },
      { git: 'git rebase main' },
      { check: 'log' },
      { check: 'commits' },
      { check: 'status' },
    ])
  })

  it('远程：推送、被拒、拉取、克隆、抓取', () => {
    run([
      { git: 'git init' },
      { write: ['README.md', '# demo\n\n说明\n'] },
      { git: 'git add .' },
      { git: 'git commit -m "init"' },
      { git: 'git remote add origin @origin@' },
      { git: 'git push -u origin main' },
      { check: 'status' },
      { git: 'git switch -c feature' },
      { write: ['login.js', '// login\n'] },
      { git: 'git add .' },
      { git: 'git commit -m "feat: 登录页"' },
      { git: 'git push -u origin feature' },
      { teammate: ['docs.md', '# 文档\n', 'docs: 陈宇补充文档'] },
      { write: ['local.txt', 'local\n'] },
      { git: 'git add .' },
      { git: 'git commit -m "local work"' },
      { git: 'git switch main' },
      { git: 'git push' },
      { check: 'status' },
      { git: 'git pull' },
      { check: 'log' },
      { git: 'git push' },
      { check: 'status' },
      { home: true },
      { git: 'git clone @origin@ site' },
      { check: 'status' },
      { check: 'log' },
      { teammate: ['docs.md', '# 文档\n\n第二次更新\n', 'docs: 再次更新'] },
      { git: 'git fetch' },
      { check: 'status' },
      { git: 'git pull' },
      { check: 'status' },
    ])
  })
})
