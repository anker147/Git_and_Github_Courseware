import { expandShort, takeFlag, tokenize } from './args'
import * as basic from './commands/basic'
import * as branch from './commands/branch'
import * as inspect from './commands/inspect'
import * as remote from './commands/remote'
import * as undo from './commands/undo'
import { fail, ok, type Handler } from './cmd'
import { helpLines } from './help'
import { GIT_VERSION, GitSim, makeCtx, type Ctx } from './sim'
import type { Line, Outcome } from './types'

type C = Ctx

const GIT: Record<string, Handler> = {
  init: basic.init,
  config: basic.config,
  status: basic.status,
  add: basic.add,
  commit: basic.commit,
  rm: basic.rm,
  mv: basic.mv,
  log: inspect.log,
  diff: inspect.diff,
  show: inspect.show,
  restore: undo.restore,
  reset: undo.reset,
  stash: undo.stash,
  checkout: branch.checkout,
  switch: branch.switchBranch,
  branch: branch.branch,
  merge: branch.merge,
  rebase: branch.rebase,
  tag: branch.tag,
  remote: remote.remote,
  fetch: remote.fetch,
  pull: remote.pull,
  push: remote.push,
  clone: remote.clone,
}

const USAGE: Line[] = [
  'usage: git [-v | --version] [-h | --help] [-C <path>] [-c <name>=<value>]',
  '           [--exec-path[=<path>]] [--html-path] [--man-path] [--info-path]',
  '           [-p | --paginate | -P | --no-pager] [--no-replace-objects] [--bare]',
  '           [--git-dir=<path>] [--work-tree=<path>] [--namespace=<name>]',
  '           [--config-env=<name>=<envvar>] <command> [<args>]',
]

/** 编辑距离：用来在命令拼错时推荐最接近的命令。 */
const editDistance = (a: string, b: string): number => {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]
    row[0] = i
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j]
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1))
      prev = tmp
    }
  }
  return row[b.length]
}

function unknownCommand(name: string): Outcome {
  const best = Object.keys(GIT).map((k) => ({ k, d: editDistance(name, k) })).sort((x, y) => x.d - y.d)[0]
  const out: Line[] = [`git: '${name}' is not a git command. See 'git --help'.`]
  if (!best || best.d > 3) return fail(out, `Git 没有 ${name} 这个命令。输入 help 查看常用命令`)
  out.push('', 'The most similar command is', `\t${best.k}`)
  return fail(out, `命令好像拼错了，你是不是想输入 git ${best.k}`)
}

export function runGit(c: C, args: string[]): Outcome {
  const sub = args[0]
  if (!sub) return fail(USAGE, '这是 Git 命令行。输入 git help 查看常用命令，或 help 查看中文速查表')
  if (sub === '--version' || sub === 'version') return ok([`git version ${GIT_VERSION}`], `Git 已就绪。模拟器模仿的是 Git ${GIT_VERSION.split('.').slice(0, 3).join('.')} 的输出`)
  if (sub === '--help' || sub === '-h' || sub === 'help') return ok(helpLines(), '常用命令都在上面，讲义最后的速查页有同样的内容')
  const handler = GIT[sub]
  if (!handler) return unknownCommand(sub)
  const rest = args.slice(1)
  if (!c.repo && !['init', 'clone', 'config'].includes(sub)) {
    return fail(['fatal: not a git repository (or any of the parent directories): .git'], '当前目录还不是 Git 仓库：先执行 git init')
  }
  if (sub === 'merge' && rest.includes('--continue')) {
    if (!c.repo?.merge) return fail(['There is no merge in progress (MERGE_HEAD missing).'])
    return basic.commit(c, [])
  }
  return handler(c, rest)
}

function ls(c: C, args: string[]): Outcome {
  const all = takeFlag(args, '-a', '--all')
  const dirs = new Set<string>()
  const files: string[] = []
  const prefix = c.cwd === '~' ? '~/' : `${c.cwd}/`
  for (const key of Object.keys(c.w.folders)) if (key.startsWith(prefix)) dirs.add(key.slice(prefix.length).split('/')[0])
  for (const p of Object.keys(c.folder.files)) {
    const i = p.indexOf('/')
    if (i === -1) files.push(p)
    else dirs.add(p.slice(0, i))
  }
  const names = [...[...dirs].sort().map((d) => `${d}/`), ...files.sort()]
  if (all && c.repo) names.unshift('.git/')
  if (!names.length) return ok([], '这个目录是空的')
  const out: Line[] = names.map((n) => ({ t: n, c: n === '.git/' ? 'dim' : n.endsWith('/') ? 'info' : 'p' }))
  return ok(out, `当前目录 ${c.cwd} 里有 ${names.length} 项${all && c.repo ? '。.git/ 是 Git 的数据库，不要动它' : ''}`)
}

function cd(c: C, args: string[]): Outcome {
  const arg = args[0] ?? '~'
  if (arg === '.') return ok([], `现在在 ${c.cwd}`)
  if (arg === '..') {
    if (c.cwd === '~') return ok([], '已经在最上层的 home 目录了')
    c.w.cwd = c.cwd.slice(0, c.cwd.lastIndexOf('/'))
    return ok([], `回到了上一级目录 ${c.w.cwd}`)
  }
  if (arg !== '~' && arg !== '') {
    const next = c.cwd === '~' ? `~/${arg}` : `${c.cwd}/${arg}`
    if (!c.w.folders[next]) return fail([`bash: cd: ${arg}: No such file or directory`], `没有叫 ${arg} 的目录。用 ls 看看当前目录里有什么`)
    c.w.cwd = next
  } else c.w.cwd = '~'
  return ok([], `现在在 ${c.w.cwd}${c.w.folders[c.w.cwd].repo ? '，这是一个 Git 仓库' : ''}`)
}

function cat(c: C, args: string[]): Outcome {
  const f = args[0]
  if (!f) return fail(['usage: cat <file>'], '要查看哪个文件？cat <文件名>')
  const data = c.folder.files[f]
  if (data === undefined) return fail([`cat: ${f}: No such file or directory`], `当前目录里没有 ${f} 这个文件`)
  return ok(data === '' ? [] : data.replace(/\n$/, '').split('\n'), `${f} 的内容`)
}

function echo(c: C, args: string[]): Outcome {
  const append = args.indexOf('>>')
  const at = append !== -1 ? append : args.indexOf('>')
  if (at === -1) return ok([args.join(' ')], 'echo 把文字原样输出')
  const file = args[at + 1]
  if (!file) return fail(['bash: syntax error near unexpected token `newline\''], '重定向符号后面要跟文件名：echo "内容" > 文件名')
  if (file.startsWith('/') || file.startsWith('..')) return fail([`bash: ${file}: No such file or directory`])
  c.folder.files[file] = (append !== -1 ? (c.folder.files[file] ?? '') : '') + args.slice(0, at).join(' ') + '\n'
  return ok([], `${append !== -1 ? '追加' : '写入'}了一行到 ${file}${c.repo && !c.repo.index[file] ? '。它是新文件，git status 里会显示为未跟踪' : ''}`)
}

function touch(c: C, args: string[]): Outcome {
  if (!args.length) return fail(['usage: touch <file>...'], '要创建哪个文件？touch 文件名')
  for (const f of args) if (!(f in c.folder.files)) c.folder.files[f] = ''
  return ok([], `已创建 ${args.join('、')}（空文件）`)
}

export function runShell(c: C, cmd: string, args: string[]): Outcome {
  switch (cmd) {
    case 'ls':
      return ls(c, args)
    case 'cd':
      return cd(c, args)
    case 'cat':
      return cat(c, args)
    case 'echo':
      return echo(c, args)
    case 'touch':
      return touch(c, args)
    case 'pwd':
      return ok([c.cwd], `你现在在 ${c.cwd} 目录`)
    case 'clear':
      return { out: [], clear: true }
    case 'help':
      return ok(helpLines(), '所有 Git 命令都以 git 开头。右上角的「速查表」随时能看这张表')
    default:
      return fail([`bash: ${cmd}: command not found`], '模拟器只认识 ls、cd、cat、echo、touch、pwd、clear、help 和 git 命令')
  }
}

/** 虚拟终端的入口：解析并执行一行命令，返回要显示的输出和一句中文解读。 */
export function execLine(sim: GitSim, raw: string): Outcome {
  const line = raw.trim()
  if (!line) return { out: [] }
  const [cmd, ...args] = expandShort(tokenize(line))
  return cmd === 'git' ? runGit(makeCtx(sim), args) : runShell(makeCtx(sim), cmd, args)
}
