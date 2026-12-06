import { matchPathspec, takeFlag, takeOpt } from '../args'
import { fail, identityMissing, ok, setHead, treeAt, unknownOption, type Handler } from '../cmd'
import { diffTrees, formatStat } from '../diff'
import { statusLines } from '../format'
import { IgnoreRules } from '../ignore'
import { commitOf, firstLine, putBlob, putCommit, treeOf, writeTree } from '../objects'
import { identityOf, short } from '../refs'
import { HEADS, branchName, headOid, isDirty, statusOf } from '../status'
import { newRepo } from '../sim'
import { rebaseCommit } from './branch'
import type { Line, Oid } from '../types'

const defaultBranchOf = (global: Record<string, string>, repo: { config: Record<string, string> }): string =>
  repo.config['init.defaultbranch'] ?? global['init.defaultbranch'] ?? 'main'

export const init: Handler = (c, args) => {
  takeFlag(args, '-q', '--quiet')
  const bad = unknownOption(args)
  if (bad) return bad
  const name = c.cwd.split('/').pop()
  if (c.folder.repo) return ok([`Reinitialized existing Git repository in ${c.cwd}/.git/`], '这个目录已经是 Git 仓库了，什么都没有变')
  const branch = c.w.globalConfig['init.defaultbranch'] ?? 'main'
  const repo = newRepo()
  repo.headRef = `${HEADS}${branch}`
  c.folder.repo = repo
  c.sim.bump('init')
  return ok(
    [`Initialized empty Git repository in ${c.cwd}/.git/`],
    `已经在 ${name}/ 里建好仓库，默认分支叫 ${branch}。真实 Git 没有配置时默认叫 master，可以用 git config --global init.defaultBranch main 改成 main`,
  )
}

export const config: Handler = (c, args) => {
  const global = takeFlag(args, '--global')
  const list = takeFlag(args, '-l', '--list')
  const unset = takeFlag(args, '--unset')
  const target = global ? c.w.globalConfig : c.repo?.config
  if (!target) return fail(['fatal: not in a git directory'], '不带 --global 时要在仓库里执行；设置全局身份请加上 --global')
  const key = args[0]?.toLowerCase()
  if (list) return ok(Object.entries(target).map(([k, v]) => `${k}=${v}`), '当前的 Git 配置')
  if (!key) return fail(['usage: git config [<options>]', '', '常见用法：', '    git config --global user.name "你的名字"', '    git config --global user.email "you@example.com"'])
  if (!/^[a-z0-9-]+\.[a-z0-9.-]+$/.test(key)) return fail([`error: invalid key: ${key}`], '配置项要写成「小节.名字」，例如 user.name')
  if (unset) {
    delete target[key]
    return ok([], `已删除配置 ${key}`)
  }
  if (args.length === 1) {
    const v = target[key]
    return v === undefined ? fail([], `还没有设置 ${key}`) : ok([v], `${key} 当前的值`)
  }
  target[key] = args.slice(1).join(' ')
  if (key === 'user.name') c.sim.bump('setName')
  if (key === 'user.email') c.sim.bump('setEmail')
  return ok([], `已设置 ${key}${global ? '（全局，对所有仓库生效）' : '（仅当前仓库）'}`)
}

export const status: Handler = (c, args) => {
  const brief = takeFlag(args, '-s', '--short')
  const bad = unknownOption(args)
  if (bad) return bad
  if (brief) return ok(shortStatus(c), '?? 未跟踪，M 已修改，A 新增，D 已删除；左列是暂存区，右列是工作区')
  const st = statusOf(c.repo!, c.folder)
  const busy = st.staged.length + st.unstaged.length + st.untracked.length + st.unmerged.length
  return ok(
    statusLines(c),
    busy ? '绿色 = 已放进暂存区（会进入下一次提交），红色 = 还没暂存，?? = Git 还没开始跟踪的新文件' : '工作区很干净：所有改动都已提交',
  )
}

function shortStatus(c: Parameters<Handler>[0]): Line[] {
  const st = statusOf(c.repo!, c.folder)
  const out: Line[] = []
  const map = new Map<string, { x: string; y: string; tone: 'add' | 'del' | 'chg'; from?: string }>()
  for (const e of st.staged) map.set(e.path, { x: e.code, y: ' ', tone: 'add', from: e.from })
  for (const e of st.unstaged) {
    const cur = map.get(e.path) ?? { x: ' ', y: ' ', tone: 'del' }
    cur.y = e.code
    cur.tone = cur.x === ' ' ? 'del' : 'chg'
    map.set(e.path, cur)
  }
  for (const e of st.unmerged) map.set(e.path, { x: 'U', y: 'U', tone: 'del' })
  const rows = [...map.entries()].sort(([a], [b]) => (a < b ? -1 : 1))
  // 与 git status --porcelain 一致：重命名写成「新路径 -> 旧路径」
  for (const [path, v] of rows) out.push([{ t: `${v.x}${v.y} `, c: v.tone }, { t: v.from ? `${path} -> ${v.from}` : path, c: v.tone }])
  for (const p of st.untracked) out.push([{ t: '?? ', c: 'del' }, { t: p, c: 'del' }])
  return out
}

export const add: Handler = (c, args) => {
  const r = c.repo!
  const all = takeFlag(args, '-A', '--all', '--no-ignore-removal')
  const update = takeFlag(args, '-u', '--update')
  const force = takeFlag(args, '-f', '--force')
  const dry = takeFlag(args, '-n', '--dry-run')
  const bad = unknownOption(args)
  if (bad) return bad
  const pats = [...args]
  if (!pats.length && !all && !update) return fail(['Nothing specified, nothing added.', 'hint: Maybe you wanted to say \'git add .\'?'], '要添加哪些文件？git add <文件>，或 git add . 表示全部')
  if (all && !pats.length) pats.push('.')
  const whole = pats.some((p) => p === '.' || p === '*')
  const ignore = new IgnoreRules(c.folder.files)
  const touched: string[] = []
  const skipped: string[] = []
  const candidates = update ? Object.keys(r.index) : [...new Set([...Object.keys(r.index), ...Object.keys(c.folder.files)])]
  let resolved = 0
  for (const path of candidates) {
    if (!whole && !pats.some((p) => matchPathspec(path, p))) continue
    const w = c.folder.files[path]
    if (w === undefined) {
      if (path in r.index) touched.push(path)
      continue
    }
    if (r.index[path] === undefined && !force && ignore.ignored(path)) {
      skipped.push(path)
      continue
    }
    const oid = putBlob(r, w)
    if (r.index[path] !== oid) touched.push(path)
    if (r.conflicts[path]) resolved++
  }
  if (!touched.length && !resolved) {
    if (skipped.length) return fail(['The following paths are ignored by one of your .gitignore files:', ...skipped, 'hint: Use -f if you really want to add them.', 'hint: Disable this message with "git config set advice.addIgnoredFile false"'], '这些文件被 .gitignore 排除了，不会被 Git 跟踪')
    if (whole || update) return ok([], '没有需要添加的改动')
    return fail([`fatal: pathspec '${pats[0]}' did not match any files`], `找不到 ${pats[0]}：检查文件名有没有写错，或用 git add . 添加全部改动`)
  }
  if (!dry) {
    for (const path of touched) {
      const w = c.folder.files[path]
      if (w === undefined) delete r.index[path]
      else r.index[path] = putBlob(r, w)
      delete r.conflicts[path]
    }
    c.sim.bump('add')
    if (resolved) c.sim.bump('conflictResolved')
  }
  if (resolved) return ok([], `已把 ${touched.filter((p) => c.folder.files[p] !== undefined).join('、')} 标记为「冲突已解决」。全部解决后用 git commit 完成合并`)
  return ok([], `把 ${touched.length} 个文件的改动放进了暂存区${dry ? '（演练模式，没有真的添加）' : '，它们会被包含在下一次提交里'}`)
}

function reportCommit(c: Parameters<Handler>[0], oid: Oid, base: Record<string, Oid> | null, treeOid: Oid, root: boolean): Line[] {
  const r = c.repo!
  const where = branchName(r) ?? 'detached HEAD'
  const head: Line = [{ t: `[${where}${root ? ' (root-commit)' : ''} ${short(oid)}] `, c: 'bold' }, { t: firstLine(commitOf(r, oid)!.message), c: 'bold' }]
  if (!base) return [head]
  const fds = diffTrees(base, treeOf(r, treeOid), r)
  const out: Line[] = [head, ...formatStat(fds, true)]
  for (const fd of fds) {
    if (fd.from) out.push(` rename ${fd.from} => ${fd.path} (100%)`)
    else if (fd.a === undefined) out.push(` create mode 100644 ${fd.path}`)
    else if (fd.b === undefined) out.push(` delete mode 100644 ${fd.path}`)
  }
  return out
}

export const commit: Handler = (c, args) => {
  const r = c.repo!
  const all = takeFlag(args, '-a', '--all')
  const amend = takeFlag(args, '--amend')
  const allowEmpty = takeFlag(args, '--allow-empty')
  const messages: string[] = []
  for (let m = takeOpt(args, '-m', '--message'); m !== undefined; m = takeOpt(args, '-m', '--message')) messages.push(m)
  const bad = unknownOption(args)
  if (bad) return bad
  if (r.rebase) return rebaseCommit(c, messages.join('\n\n'))

  const st = statusOf(r, c.folder)
  if (st.unmerged.length) {
    return fail(
      ['error: Committing is not possible because you have unmerged files.', "hint: Fix them up in the work tree, and then use 'git add/rm <file>'", 'hint: as appropriate to mark resolution and make a commit.', 'fatal: Exiting because of an unresolved conflict.'],
      '还有冲突文件没解决：打开带 <<<<<<< 标记的文件改好并保存，再 git add <文件> 标记为已解决',
    )
  }
  const who = identityOf(r, c.w)
  if (!who) return identityMissing()
  if (all) {
    for (const e of st.unstaged) {
      const w = c.folder.files[e.path]
      if (w === undefined) delete r.index[e.path]
      else r.index[e.path] = putBlob(r, w)
    }
  }
  const head = headOid(r)
  const headCommit = head ? commitOf(r, head) : null
  const tree = writeTree(r, r.index)
  const merging = r.merge
  if (!merging && !amend && !allowEmpty && headCommit && tree === headCommit.tree) return fail(statusLines(c), '没有可提交的内容：先用 git add 把改动放进暂存区')

  let message = messages.join('\n\n')
  if (amend && !message && headCommit) message = headCommit.message
  if (merging && !message) message = merging.message
  if (!message.trim()) return fail(['Aborting commit due to empty commit message.'], '真实 Git 会打开编辑器让你写提交说明；在这里请用 -m "说明" 直接给出')

  const sig = c.sim.signature(who.name, who.email)
  const parents = amend ? (headCommit?.parents ?? []) : merging ? [merging.head, merging.theirs] : headCommit && head ? [head] : []
  const oid = putCommit(r, { tree, parents, message, author: amend && headCommit ? headCommit.author : sig, committer: sig })
  setHead(r, oid)
  if (merging) {
    r.merge = null
    r.conflicts = {}
    c.sim.bump('mergeCommit')
  }
  if (amend) c.sim.bump('amend')
  const branch = branchName(r)
  if (branch && !merging) {
    c.sim.bump('commit')
    if (branch !== defaultBranchOf(c.w.globalConfig, r)) c.sim.bump('commitOnBranch')
  }
  const root = !headCommit && !merging
  const base = amend && headCommit ? treeAt(r, headCommit.parents[0] ?? null) : headCommit && !merging ? treeAt(r, head) : null
  const zh = merging
    ? `合并提交完成：${short(oid)} 有两个父提交，两条分支的历史在这里汇合`
    : amend
      ? `用新提交 ${short(oid)} 替换了上一次提交（提交 ID 变了，因为它是一个全新的存档）`
      : root
        ? `第一个提交诞生了：${short(oid)}。它是整条历史的起点`
        : `已存档：${short(oid)}。之后随时可以回到这个版本`
  return ok(reportCommit(c, oid, base, tree, root), zh)
}

export const rm: Handler = (c, args) => {
  const r = c.repo!
  const cached = takeFlag(args, '--cached')
  const force = takeFlag(args, '-f', '--force')
  const bad = unknownOption(args)
  if (bad) return bad
  if (!args.length) return fail(['fatal: No pathspec was given. Which files should I remove?'], '要移除哪些文件？')
  const paths = [...new Set([...Object.keys(r.index), ...Object.keys(c.folder.files)])].filter((p) => args.some((x) => matchPathspec(p, x)))
  if (!paths.length) return fail([`fatal: pathspec '${args[0]}' did not match any files`], `找不到 ${args[0]}`)
  const base = treeAt(r, headOid(r))
  const out: Line[] = []
  for (const p of paths) {
    if (!(p in r.index)) {
      out.push(`fatal: pathspec '${p}' did not match any files`)
      continue
    }
    if (!force && !cached && (isDirty(r, c.folder, p) || r.index[p] !== base[p])) {
      out.push(`error: the following file has local modifications:`, `    ${p}`, '(use --cached to keep the file, or -f to force removal)')
      continue
    }
    delete r.index[p]
    delete r.conflicts[p]
    if (!cached) delete c.folder.files[p]
    out.push({ t: `rm '${p}'`, c: 'del' })
  }
  const failed = out.some((l) => typeof l === 'string' && /^(fatal|error):/.test(l))
  if (failed) return fail(out, '这个文件有未提交的改动，Git 不让你直接删：确实要删就用 git rm -f，或用 git rm --cached 只取消跟踪')
  return ok(out, cached ? `已让 Git 不再跟踪 ${paths.join('、')}，文件本身还留在磁盘上` : `已删除 ${paths.join('、')}，这次删除被放进了暂存区`)
}

export const mv: Handler = (c, args) => {
  const bad = unknownOption(args)
  if (bad) return bad
  const [src, dst] = args
  if (!src || !dst) return fail(['usage: git mv <source>... <destination>'], '用法：git mv 旧文件名 新文件名')
  if (args.length !== 2) return fail(['error: 模拟器一次只支持改名一个文件'])
  if (!(src in c.folder.files)) return fail([`fatal: bad source, source=${src}, destination=${dst}`], `找不到 ${src}`)
  if (dst in c.folder.files) return fail([`fatal: destination exists, source=${src}, destination=${dst}`], `${dst} 已经存在了`)
  const r = c.repo!
  if (src in r.index) {
    r.index[dst] = r.index[src]
    delete r.index[src]
  }
  c.folder.files[dst] = c.folder.files[src]
  delete c.folder.files[src]
  return ok([], `已把 ${src} 改名为 ${dst}，Git 会把它记录成一次重命名`)
}
