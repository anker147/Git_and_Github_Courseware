import { ghComment, ghFind, ghFinishChecks, ghReview, ghTip, ghWrite } from './github'
import { blobData, commitOf, treeOf } from './objects'
import type { GitSim } from './sim'
import { statusOf } from './status'
import type { GhPull, GhRepo } from './types'

export type TeammateAction = 'push-main' | 'touch-file' | 'comment' | 'approve' | 'changes'

export interface TeammateOption {
  id: TeammateAction
  label: string
  detail: string
  disabled: boolean
}

export const TEAMMATE = 'chenyu'

/** 当前仓库的 origin 对应的 GitHub 仓库。 */
export function originRepo(sim: GitSim): GhRepo | null {
  const rem = sim.repo?.remotes.origin
  return rem ? ghFind(sim.w, rem.url) : null
}

/** 我在这个仓库里还没关掉的 PR。 */
export function myOpenPull(sim: GitSim, gh: GhRepo | null): GhPull | null {
  if (!gh) return null
  return gh.pulls.find((p) => p.author === sim.w.github.me && p.state === 'open') ?? null
}

/** 队友此刻能做的事：没有远程仓库时帮不上忙，有 PR 时才多出评审相关的选项。 */
export function teammateOptions(sim: GitSim): TeammateOption[] {
  const gh = originRepo(sim)
  const pull = myOpenPull(sim, gh)
  const remoteReady = !!gh && !!ghTip(gh, gh.defaultBranch)
  return [
    { id: 'push-main', label: '往 main 推一个提交', detail: '陈宇整理了文档，推到主干上了', disabled: !remoteReady },
    { id: 'touch-file', label: '改你正在改的文件', detail: '制造一次别人和你改了同一处的情况', disabled: !remoteReady },
    { id: 'comment', label: '在我的 PR 下评论', detail: '留下一条具体的修改意见', disabled: !pull },
    { id: 'approve', label: '批准我的 PR', detail: '陈宇看过了，同意合并', disabled: !pull },
    { id: 'changes', label: '要求我再改改', detail: '打回，要求补充提交说明', disabled: !pull },
  ]
}

/** 远程分支上的文件快照（路径到内容）。 */
const remoteFiles = (gh: GhRepo, branch: string): Record<string, string> => {
  const tip = ghTip(gh, branch)
  const c = tip ? commitOf(gh, tip) : null
  if (!c) return {}
  return Object.fromEntries(Object.entries(treeOf(gh, c.tree)).map(([path, oid]) => [path, blobData(gh, oid)]))
}

/** 让队友做一个动作，返回他说的话。 */
export function teammateAct(sim: GitSim, action: TeammateAction): string {
  const w = sim.w
  const now = sim.now()
  const tz = sim.tz
  const gh = originRepo(sim)
  const pull = myOpenPull(sim, gh)
  switch (action) {
    case 'push-main': {
      if (!gh) return '你还没有关联 GitHub 仓库，我先帮不上忙。'
      const branch = gh.defaultBranch
      const tree = remoteFiles(gh, branch)
      const path = ['docs.md', 'notes.md', 'README.md'].find((p) => p in tree) ?? Object.keys(tree)[0]
      if (!path) return 'main 上现在一个文件都没有，我先不推了。'
      ghWrite(w, gh, branch, `docs: 陈宇补充了 ${path}`, { [path]: `${tree[path]}> 陈宇：这一点我再补充两句。\n` }, TEAMMATE, now, tz)
      return `我把 ${path} 补充了两句，已经推到 ${branch} 上了。你那边 git pull 一下就能看到。`
    }
    case 'touch-file': {
      if (!gh) return '你还没有关联 GitHub 仓库，我先帮不上忙。'
      const st = sim.repo ? statusOf(sim.repo, sim.folder) : null
      const mine = [...(st?.unstaged ?? []), ...(st?.staged ?? [])].map((e) => e.path)
      const branch = gh.defaultBranch
      const tree = remoteFiles(gh, branch)
      const path = mine[0] ?? 'notes.md'
      if (!(path in tree)) return `main 上还没有 ${path}，等你先提交一个我们再一起改。`
      const lines = tree[path].split('\n')
      lines.splice(lines.length > 3 ? 1 : 0, 0, '> 陈宇：这一行是我加的。')
      ghWrite(w, gh, branch, `docs: 陈宇调整了 ${path}`, { [path]: lines.join('\n') }, TEAMMATE, now, tz)
      return `我顺手改了 ${path} 的开头，推到 ${branch} 了。你合并 main 的时候留意一下冲突。`
    }
    case 'comment': {
      if (!gh || !pull) return '你还没有打开的 PR，我没地方评论。'
      const body = '整体没问题。第 3 行那条待办记得改成完成状态，改完就可以合并了。'
      ghComment(w, pull, body, TEAMMATE, now)
      return body
    }
    case 'approve': {
      if (!gh || !pull) return '你还没有打开的 PR，我没法批准。'
      ghFinishChecks(gh, pull.number)
      const body = '看过了，思路很清楚，可以合并。'
      ghReview(w, gh, pull.number, 'APPROVED', body, TEAMMATE, now)
      return `${body}回到 PR 页面点 Merge pull request 就行。`
    }
    case 'changes': {
      if (!gh || !pull) return '你还没有打开的 PR，我没法打回。'
      const body = '提交说明里能不能写清楚为什么要改这一行？补一下再叫我。'
      ghReview(w, gh, pull.number, 'CHANGES_REQUESTED', body, TEAMMATE, now)
      return body
    }
  }
}
