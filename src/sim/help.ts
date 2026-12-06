import type { Line } from './types'

export interface HelpItem {
  cmd: string
  zh: string
}

export interface HelpGroup {
  title: string
  items: HelpItem[]
}

/** 终端里的 help、界面里的速查表、讲义的速查页共用这一份。 */
export const HELP: HelpGroup[] = [
  {
    title: '起步',
    items: [
      { cmd: 'git init', zh: '把当前目录变成 Git 仓库' },
      { cmd: 'git config --global user.name "名字"', zh: '提交署名的名字，只设一次' },
      { cmd: 'git config --global user.email "邮箱"', zh: '提交署名的邮箱，只设一次' },
      { cmd: 'git clone <仓库地址>', zh: '把远程仓库完整复制到本地' },
    ],
  },
  {
    title: '记录快照',
    items: [
      { cmd: 'git status', zh: '看哪些改动已暂存、哪些还没有' },
      { cmd: 'git add <文件>', zh: '放进暂存区；git add . 表示全部' },
      { cmd: 'git commit -m "说明"', zh: '把暂存区的内容存成一个版本' },
      { cmd: 'git diff', zh: '看还没暂存的改动改了哪些行' },
      { cmd: 'git diff --staged', zh: '看暂存区和上次提交的差异' },
      { cmd: 'git log --oneline --graph', zh: '查看提交历史' },
    ],
  },
  {
    title: '撤销与找回',
    items: [
      { cmd: 'git restore <文件>', zh: '丢弃工作区里对这个文件的修改' },
      { cmd: 'git restore --staged <文件>', zh: '把文件移出暂存区' },
      { cmd: 'git reset --soft HEAD~1', zh: '撤销上次提交，改动留在暂存区' },
      { cmd: 'git reset --hard <提交>', zh: '重置到某个提交，会丢掉改动' },
      { cmd: 'git stash', zh: '把手头的改动先收起来' },
      { cmd: 'git stash pop', zh: '把收起的改动取回来' },
      { cmd: 'git checkout <提交>', zh: '回到某个历史提交看一看' },
    ],
  },
  {
    title: '分支',
    items: [
      { cmd: 'git branch', zh: '列出所有分支' },
      { cmd: 'git switch -c <分支>', zh: '新建分支并切换过去' },
      { cmd: 'git switch <分支>', zh: '切换到另一个分支' },
      { cmd: 'git merge <分支>', zh: '把别的分支合并到当前分支' },
      { cmd: 'git branch -d <分支>', zh: '删除已经合并的分支' },
      { cmd: 'git rebase <分支>', zh: '把提交挪到目标分支之后' },
      { cmd: 'git tag v1.0', zh: '给当前提交打上版本标签' },
    ],
  },
  {
    title: '远程与协作',
    items: [
      { cmd: 'git remote add origin <地址>', zh: '给远程仓库起简称 origin' },
      { cmd: 'git push -u origin <分支>', zh: '推送并建立跟踪关系' },
      { cmd: 'git push', zh: '把本地提交推送到 GitHub' },
      { cmd: 'git pull', zh: '拉下 GitHub 的新提交并合并' },
      { cmd: 'git fetch', zh: '只拉取远程的信息，不合并' },
      { cmd: 'git remote -v', zh: '查看远程仓库的地址' },
    ],
  },
]

export function helpLines(): Line[] {
  const out: Line[] = ['Git 常用命令速查', '']
  for (const g of HELP) {
    out.push({ t: g.title, c: 'bold' })
    for (const it of g.items) out.push([{ t: `  ${it.cmd.padEnd(38)}`, c: 'hi' }, { t: it.zh, c: 'dim' }])
    out.push('')
  }
  return out
}
