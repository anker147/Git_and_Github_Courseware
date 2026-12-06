import { commitOf } from '../sim/objects'
import { Studio } from '../sim/studio'
import type { Commit, Repo } from '../sim/types'
import type { ScriptStep } from './builders'
import type { ViewName } from './model'

/** 讲义里所有演示共用的固定时间：每次构建得到的提交 ID 都相同，跨页平滑切换才能认出同一个节点。 */
export const T0 = 1_761_000_000

const IDENTITY = ['git config --global user.name "李华"', 'git config --global user.email "lihua@example.com"']

const play = (s: Studio, script: ScriptStep[]): Studio => {
  for (const step of script) {
    if (typeof step === 'string') s.preview(step)
    else step(s)
  }
  return s
}

export const repoOf = (s: Studio): Repo => s.sim.repo as Repo
/** 某个提交的第一个父提交。讲义的图谱用它认出「主线上的上一个提交」。 */
export const parentOf = (r: Repo, oid: string): string => (commitOf(r, oid) as Commit).parents[0] as string

/** 一个空文件夹的会话，身份已经配置好。 */
export const fresh = (): Studio => play(new Studio('blank', T0), IDENTITY)

/** 已有仓库：main 上有 3 次提交和一个标签。 */
export const repo = (): Studio => new Studio('repo', T0)

/** 团队协作：本地是从 GitHub 克隆下来的小组仓库。 */
export const team = (): Studio => new Studio('team', T0)

const NOTES_V1 = '# 学习笔记\n\n## Git\n1. 工作区、暂存区、本地仓库、远程\n2. 先 add 再 commit\n'
const NOTES = `${NOTES_V1}\n## 分支\n1. git switch -c 新分支\n2. 合并前先切回 main\n`
/** 后面两页里，分支和主线改的都是这一行，所以合并时会冲突。 */
const LINE = '2. 合并前先切回 main'
const READING = '# 阅读清单\n\n- Pro Git 第 1、2 章\n- GitHub Skills：Introduction to Git\n'
const GLOSSARY = '# 术语表\n\n- 仓库 repository\n- 提交 commit\n- 暂存区 staging area\n'

/** 封面和结尾页背景里的图谱：主线两次提交，一条分支，一次合并。 */
export function coverRepo(): Studio {
  return play(fresh(), [
    'echo "# 学习笔记" > notes.md',
    'git init',
    'git add .',
    'git commit -m "init: 第一版笔记"',
    'echo "# 待办" > todo.md',
    'git add .',
    'git commit -m "docs: 添加待办"',
    'git switch -c feature',
    'git commit -am "feature: 我的新想法" --allow-empty',
    'git commit -am "feature: 再进一步" --allow-empty',
    'git switch main',
    'git merge feature',
  ])
}

/** 主线上的三次提交，第一次带着标签 v1.0。 */
function backbone(s: Studio): void {
  s.editFile('notes.md', NOTES_V1)
  play(s, ['git init', 'git add .', 'git commit -m "init: 第一版笔记"', 'git tag v1.0'])
  s.editFile('notes.md', NOTES)
  play(s, ['git commit -am "docs: 补充分支笔记"'])
  s.editFile('reading.md', READING)
  play(s, ['git add reading.md', 'git commit -m "feat: 添加阅读清单"'])
}

/** 在分支上改了 notes.md 的一行，提交两次，再切回主线。第 11 页的终端原样演示这几步。 */
export const FEATURE_SCRIPT: ScriptStep[] = [
  'git switch -c feature',
  (s) => s.editFile('notes.md', NOTES.replace(LINE, `${LINE}，分支上的活要先提交`)),
  'git commit -am "feature: 新功能第一步"',
  (s) => s.editFile('reading.md', `${READING}- GitHub Skills：Pull Request\n`),
  'git commit -am "feature: 新功能第二步"',
  'git switch main',
]

/** 做分支的这段时间里，主线也改了同一行。 */
export const MAIN_SCRIPT: ScriptStep[] = [
  (s) => s.editFile('notes.md', NOTES.replace(LINE, `${LINE}，并确认工作区是干净的`)),
  'git commit -am "main: 补充注意事项"',
]

/** 合并分支：遇到冲突，改好文件，再完成提交。第 12 页的终端原样演示这几步。 */
export const MERGE_SCRIPT: ScriptStep[] = [
  'git merge feature',
  'git status',
  (s) => s.editFile('notes.md', NOTES.replace(LINE, `${LINE}，并确认工作区是干净的；分支上的活要先提交`)),
  'git add notes.md',
  'git commit -m "merge: 合并新功能"',
]

/**
 * 「时光机、分支、合并」三页共用的同一段历史。
 * 每一步都是在同一段命令后面接着往下走，所以前面几次提交的 ID 在三页里完全相同。
 * 0：只有主线；1：多了一条分支，人已切回主线；2：主线也往前走了一步；3：分支合并进来。
 */
export function timeline(stage: 0 | 1 | 2 | 3): Studio {
  const s = fresh()
  backbone(s)
  if (stage === 0) return s
  play(s, FEATURE_SCRIPT)
  if (stage === 1) return s
  play(s, MAIN_SCRIPT)
  if (stage === 2) return s
  return play(s, MERGE_SCRIPT)
}

/** 第 19 页：在「已有仓库」的场景里建分支、加一个文件、合并回主线。这是一次快进合并。 */
export const BRANCH_SCRIPT: ScriptStep[] = [
  'git switch -c reading',
  (s) => s.editFile('glossary.md', GLOSSARY),
  'git add glossary.md',
  'git commit -m "docs: 添加术语表"',
  'git switch main',
  'git merge reading',
]

/** 第 20 页：已经在 GitHub 上建好了空仓库，等本地推送。 */
export function publish(): Studio {
  const s = repo()
  s.ghCreate({ name: 'notes', description: '我的学习笔记', isPrivate: false, withReadme: false })
  return s
}

/** 讲义里的 GitHub 页面各自对应的会话状态。 */
export function exportStudio(name: ViewName): Studio {
  const s = team()
  const key = 'lihua/team-notes'
  if (name === 'github-home') return s
  if (name === 'github-new') {
    s.go({ page: 'new', repo: null })
    return s
  }
  const docs = '# 接口约定\n\n- 所有接口返回 JSON\n- 出错时返回 4xx 或 5xx 状态码\n- 新增接口先在 PR 里写清楚入参和返回值\n'
  const branch: ScriptStep[] = ['git switch -c update-docs', (x) => x.editFile('docs.md', docs), 'git commit -am "docs: 补充新增接口的约定"', 'git push -u origin update-docs']
  if (name === 'github-repo') {
    play(s, branch)
    s.go({ page: 'repo', repo: key, tab: 'code' })
    return s
  }
  play(s, branch)
  if (name === 'github-compare') {
    s.go({ page: 'compare', repo: key, base: 'main', compare: 'update-docs' })
    return s
  }
  s.ghStartCompare()
  s.ghCreatePull('补充新增接口的约定', '新接口要先在 PR 里写清楚入参和返回值，方便评审。')
  s.teammate('comment')
  if (name === 'github-pr') {
    s.go({ page: 'pull', repo: key, pull: 1 })
    return s
  }
  s.teammate('approve')
  s.ghMerge('merge')
  s.go({ page: 'pull', repo: key, pull: 1 })
  return s
}
