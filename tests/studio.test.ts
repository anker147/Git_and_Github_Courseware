import { describe, expect, it } from 'vitest'
import { areaModel } from '../src/sim/areas'
import { complete } from '../src/sim/complete'
import { diffSnapshots, takeSnapshot } from '../src/sim/events'
import { evaluateMission, MISSIONS, missionById, newProgress } from '../src/sim/missions'
import { loadPreset, PRESETS } from '../src/sim/scenarios'
import { Studio } from '../src/sim/studio'
import { teammateOptions } from '../src/sim/teammate'

const NOW = 1_760_000_000
const text = (lines: unknown[]): string[] =>
  lines.map((l) => (typeof l === 'string' ? l : Array.isArray(l) ? l.map((s) => (typeof s === 'string' ? s : (s as { t: string }).t)).join('') : (l as { t: string }).t))

describe('场景预设', () => {
  for (const p of PRESETS) {
    it(`${p.title}：能加载，预设里的命令都成功`, () => {
      const { sim } = loadPreset(p.id, NOW, '+0800')
      expect(sim.w.preset).toBe(p.id)
      expect(sim.w.folders[sim.w.cwd]).toBeTruthy()
      if (p.id !== 'blank') expect(sim.repo).not.toBeNull()
    })
  }

  it('已有仓库：3 次提交、一个标签、一处未暂存改动', () => {
    const { sim } = loadPreset('repo', NOW, '+0800')
    expect(sim.w.cwd).toBe('~/project')
    expect(Object.keys(sim.repo!.refs)).toEqual(['refs/heads/main', 'refs/tags/v1.0'])
    expect(Object.values(sim.repo!.objects).filter((o) => o.type === 'commit')).toHaveLength(3)
    const m = areaModel(sim.repo, sim.folder)
    expect(m.files.map((f) => [f.path, f.area, f.tag])).toEqual([
      ['notes.md', 'work', '已修改'],
      ['reading.md', 'repo', '已提交'],
      ['todo.md', 'repo', '已提交'],
    ])
    expect(m.counts).toEqual({ work: 1, stage: 0, repo: 2, remote: 0 })
  })

  it('冲突现场：合并进行中，文件里有冲突标记', () => {
    const { sim, seeds } = loadPreset('conflict', NOW, '+0800')
    expect(sim.repo!.merge).not.toBeNull()
    expect(sim.folder.files['notes.md']).toContain('<<<<<<< HEAD')
    expect(seeds).toHaveLength(1)
    expect(seeds[0]!.cmd).toBe('git merge feature')
    expect(text(seeds[0]!.out)).toContain('CONFLICT (content): Merge conflict in notes.md')
    expect(areaModel(sim.repo, sim.folder).files.map((f) => f.tag)).toEqual(['冲突'])
  })

  it('团队协作：克隆下来的仓库，远程有陈宇的提交', () => {
    const { sim } = loadPreset('team', NOW, '+0800')
    expect(sim.w.cwd).toBe('~/team-notes')
    expect(sim.repo!.remotes.origin.url).toBe('https://github.com/lihua/team-notes.git')
    const gh = sim.w.github.repos['lihua/team-notes']!
    expect(gh.collaborators).toEqual(['lihua', 'chenyu'])
    const authors = Object.values(gh.objects)
      .filter((o) => o.type === 'commit')
      .map((o) => (o.type === 'commit' ? o.author.name : ''))
      .sort()
    expect(authors).toEqual(['李华', '李华', '陈宇'])
    const m = areaModel(sim.repo, sim.folder)
    expect(m.files.every((f) => f.area === 'remote')).toBe(true)
  })

  it('落后于远程：本地领先 1 个、落后 2 个提交', () => {
    const s = new Studio('behind')
    const before = areaModel(s.sim.repo, s.sim.folder)
    expect([before.ahead, before.behind]).toEqual([1, 2])
    // 陈宇改了 notes.md、你改了 todo.md：两个文件的最新版本都还只在本地
    expect(before.files.map((f) => f.area)).toEqual(['repo', 'repo'])
    s.exec('git pull')
    const pulled = areaModel(s.sim.repo, s.sim.folder)
    // 合并之后：你的提交和合并提交领先远程 2 个，陈宇的提交已经进了本地历史
    expect([pulled.ahead, pulled.behind]).toEqual([2, 0])
    s.exec('git push')
    const pushed = areaModel(s.sim.repo, s.sim.folder)
    expect([pushed.ahead, pushed.behind]).toEqual([0, 0])
    expect(pushed.files.every((f) => f.area === 'remote')).toBe(true)
  })
})

describe('状态快照与事件', () => {
  it('add、commit、push 各自产生对应的事件', () => {
    const s = new Studio('blank')
    for (const line of ['git init', 'git config --global user.name "李华"', 'git config --global user.email "lihua@example.com"', 'echo "hello" > a.txt']) s.exec(line)
    const before = takeSnapshot(s.sim.w)
    s.exec('git add .')
    expect(diffSnapshots(s.sim.w, before, takeSnapshot(s.sim.w)).staged).toEqual(['a.txt'])
    const mid = takeSnapshot(s.sim.w)
    s.exec('git commit -m "first"')
    const committed = diffSnapshots(s.sim.w, mid, takeSnapshot(s.sim.w))
    expect(committed.commits).toHaveLength(1)
    expect(committed.head?.to).toBe('main')
    s.exec('git remote add origin https://github.com/lihua/x.git')
    s.ghCreate({ name: 'x', description: '', isPrivate: false, withReadme: false })
    const pushedBefore = takeSnapshot(s.sim.w)
    s.exec('git push -u origin main')
    const pushed = diffSnapshots(s.sim.w, pushedBefore, takeSnapshot(s.sim.w))
    expect(pushed.remote.map((r) => r.action)).toEqual(['push'])
    expect(s.lastAction).toBe('push')
  })

  it('clone 之后收到的是远程提交，而不是自己提交的', () => {
    const s = new Studio('team')
    s.exec('cd ~')
    s.exec('git clone https://github.com/lihua/team-notes.git again')
    const e = s.lastEvents!
    expect(e.received).toHaveLength(3)
    expect(e.commits).toHaveLength(0)
    expect(e.dirChanged).toBe(false)
  })

  it('队友在 GitHub 上的改动记为 edit', () => {
    const s = new Studio('team')
    s.teammate('push-main')
    expect(s.lastEvents!.remote.map((r) => r.action)).toEqual(['edit'])
    s.exec('git pull')
    expect(s.lastEvents!.received).toHaveLength(1)
  })
})

describe('四区域文件位置', () => {
  it('文件卡片跟着命令在四个区域间移动', () => {
    const s = new Studio('blank')
    for (const line of ['git init', 'git config --global user.name "李华"', 'git config --global user.email "lihua@example.com"', 'echo "hello" > a.txt']) s.exec(line)
    const at = () => areaModel(s.sim.repo, s.sim.folder).files[0]!.area
    expect(at()).toBe('work')
    s.exec('git add .')
    expect(at()).toBe('stage')
    s.exec('git commit -m "first"')
    expect(at()).toBe('repo')
    s.exec('echo "more" >> a.txt')
    expect(at()).toBe('work')
    s.exec('git commit -am "second"')
    expect(at()).toBe('repo')
    // git rm --cached：删除被暂存，工作区里那份成了一个未跟踪的新文件，卡片停在暂存区
    s.exec('git rm --cached a.txt')
    expect(at()).toBe('stage')
    expect(areaModel(s.sim.repo, s.sim.folder).files[0]!.tag).toBe('删除')
  })
})

describe('关卡', () => {
  type Move = string | { edit: [string, string] }
  const walkthrough: Record<string, Move[]> = {
    basics: ['git init', 'git config --global user.name "李华"', 'git config --global user.email "lihua@example.com"', 'echo "# 我的笔记" > notes.md', 'git add .', 'git commit -m "我的第一次提交"'],
    branch: ['git switch -c feature', 'git commit -am "feature: 我的新想法"', 'git switch main', 'git merge feature'],
    conflict: [{ edit: ['notes.md', '# 团队笔记\n\n1. 周一例会 10:45\n2. 代码评审 周三\n3. 周五整理周报\n'] }, 'git add notes.md', 'git commit -m "merge: 例会时间定稿"'],
    github: ['git remote add origin https://github.com/lihua/notes.git', 'git push -u origin main'],
    undo: [
      'git restore notes.md',
      'git checkout v1.0',
      'git switch main',
      { edit: ['notes.md', '# 学习笔记\n\n改动了\n'] },
      'git add .',
      'git restore --staged notes.md',
      'git stash',
      'git stash pop',
      'git commit -am "随便什么"',
      'git reset --soft HEAD~1',
    ],
    pr: ['git switch -c update-docs', 'git commit -am "docs: 更新说明" --allow-empty'],
  }

  const play = (s: Studio, moves: Move[]): void => {
    for (const m of moves) {
      if (typeof m === 'string') s.exec(m)
      else s.editFile(m.edit[0], m.edit[1])
    }
  }

  for (const id of ['basics', 'branch', 'conflict', 'github', 'undo']) {
    it(`${missionById(id)!.title}：按提示走一遍能通关`, () => {
      const s = new Studio('repo')
      s.startMission(id)
      const moves = [...walkthrough[id]!]
      if (id === 'github') {
        play(s, [moves[0]!])
        s.ghCreate({ name: 'notes', description: '', isPrivate: false, withReadme: false })
        play(s, moves.slice(1))
      } else play(s, moves)
      expect(s.mission?.done).toBe(true)
      expect(s.done).toContain(id)
      expect(s.feed.at(-1)?.text).toContain('关卡完成')
      // 再执行别的命令也不会重复记功
      s.exec('git status')
      expect(s.done.filter((x) => x === id)).toHaveLength(1)
    })
  }

  it('开始关卡时，基线取的是新载入的场景，而不是上一个场景里做过的操作', () => {
    const s = new Studio('repo')
    expect(s.sim.w.flags.add).toBeGreaterThan(0)
    s.startMission('basics')
    expect(s.mission?.baseFlags).toEqual({})
    expect(s.mission?.baseCounts.files).toBe(0)
  })

  it('团队协作：分支、推送、PR、评审、合并、拉取', () => {
    const s = new Studio('team')
    s.startMission('pr')
    const step = () => s.mission!.step
    s.exec('git switch -c update-docs')
    expect(step()).toBe(0)
    s.exec('git commit -am "docs: 更新说明" --allow-empty')
    expect(step()).toBe(1)
    s.exec('git push -u origin update-docs')
    expect(step()).toBe(2)
    s.ghStartCompare()
    expect(s.view.page).toBe('compare')
    expect(s.view.compare).toBe('update-docs')
    s.ghCreatePull('更新说明', '补充了一点内容。')
    expect(step()).toBe(3)
    // 自动检查还没跑完时不能合并
    expect(() => s.ghMerge('merge')).toThrow()
    s.teammate('approve')
    expect(step()).toBe(4)
    s.ghMerge('merge')
    expect(step()).toBe(5)
    s.exec('git switch main')
    expect(step()).toBe(5)
    s.exec('git pull')
    expect(s.mission!.done).toBe(true)
  })

  it('做错了就不通过', () => {
    const s = new Studio('repo')
    s.startMission('branch')
    s.exec('git switch main')
    s.exec('git commit -am "x"')
    expect(s.mission!.step).toBe(0)
    // 关卡进行中换场景，进度从头开始
    s.startMission('branch')
    expect(s.mission!.step).toBe(0)
    s.load('blank')
    expect(s.mission).toBeNull()
  })

  it('每个关卡都有场景、有提示，没开始时不会推进', () => {
    for (const m of MISSIONS) {
      expect(m.steps.length).toBeGreaterThanOrEqual(3)
      for (const st of m.steps) {
        expect(st.do.length).toBeGreaterThan(3)
        expect(st.hint.length).toBeGreaterThan(10)
      }
      expect(PRESETS.some((p) => p.id === m.preset)).toBe(true)
    }
    const sim = loadPreset('repo', NOW, '+0800').sim
    expect(evaluateMission(sim, newProgress('branch', sim)).progress?.step).toBe(0)
    expect(evaluateMission(sim, null).progress).toBeNull()
  })
})

describe('队友', () => {
  it('没有远程时帮不上忙，有 PR 时可以评审', () => {
    const s = new Studio('repo')
    expect(teammateOptions(s.sim).every((o) => o.disabled)).toBe(true)
    const t = new Studio('team')
    expect(teammateOptions(t.sim).map((o) => o.disabled)).toEqual([false, false, true, true, true])
    t.exec('git switch -c update-docs')
    t.exec('git commit -am "x" --allow-empty')
    t.exec('git push -u origin update-docs')
    t.ghStartCompare()
    t.ghCreatePull('更新', '')
    expect(teammateOptions(t.sim).every((o) => !o.disabled)).toBe(true)
    const before = takeSnapshot(t.sim.w)
    t.teammate('push-main')
    expect(t.feed.at(-1)?.from).toBe('teammate')
    expect(diffSnapshots(t.sim.w, before, takeSnapshot(t.sim.w)).remote).toHaveLength(1)
    expect(t.sim.repo!.refs['refs/heads/main']).not.toBe(t.sim.w.github.repos['lihua/team-notes']!.refs['refs/heads/main'])
  })
})

describe('Tab 补全', () => {
  it('补全命令、子命令和文件名', () => {
    const sim = loadPreset('repo', NOW, '+0800').sim
    expect(complete(sim, 'git com')!.list).toEqual(['commit'])
    expect(complete(sim, 'git ')!.list).toContain('commit')
    expect(complete(sim, 'git add re')!.list).toEqual(['reading.md'])
    expect(complete(sim, 'git switch m')!.list).toEqual(['main'])
    expect(complete(sim, 'ls no')!.list).toEqual(['notes.md'])
    expect(complete(sim, 'ls zz')).toBeNull()
  })
})

describe('会话保存与恢复', () => {
  it('恢复之后世界、终端和关卡进度都在', () => {
    const s = new Studio('repo')
    s.exec('git status')
    s.startMission('undo')
    s.exec('git restore notes.md')
    const restored = Studio.fromSaved(JSON.parse(JSON.stringify(s.toSaved())))
    expect(restored).not.toBeNull()
    expect(restored!.sim.w.preset).toBe('repo')
    expect(restored!.entries.length).toBe(s.entries.length)
    expect(restored!.mission!.step).toBe(1)
    restored!.exec('git checkout v1.0')
    restored!.exec('git switch main')
    expect(restored!.mission!.step).toBe(2)
    expect(Studio.fromSaved({ v: 0 })).toBeNull()
    expect(Studio.fromSaved(null)).toBeNull()
  })
})
