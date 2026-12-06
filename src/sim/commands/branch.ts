import { isAncestor, logOrder, mergeBase } from '../dag'
import { takeFlag, takeOpt } from '../args'
import { diffTrees, formatStat } from '../diff'
import { fail, identityMissing, ok, setHead, treeAt, unknownOption, type Handler } from '../cmd'
import { upstreamText } from '../format'
import { applyMerge, mergeTrees } from '../merge'
import { commitOf, firstLine, putCommit, treeOf, writeTree } from '../objects'
import { identityOf, resolveRev, short } from '../refs'
import { HEADS, REMOTES, allBranches, branchName, headOid, statusOf } from '../status'
import type { Line, Outcome, Oid } from '../types'
import { restorePaths } from './undo'
import { blockedMessage, checkoutTree } from '../worktree'

type C = Parameters<Handler>[0]

const noTracking: Line[] = [
  'There is no tracking information for the current branch.',
  'Please specify which branch you want to merge with.',
  'See git-pull(1) for details.',
  '',
  '    git pull <remote> <branch>',
  '',
  'If you wish to set tracking information for this branch you can do so with:',
  '',
  '    git branch --set-upstream-to=<remote>/<branch> <branch>',
]

/** 合并或变基做到一半时，不允许切换分支。 */
const pendingWork = (c: C): Outcome | null => {
  const r = c.repo!
  if (!r.merge && !r.rebase && !Object.keys(r.conflicts).length) return null
  return fail(['error: you need to resolve your current index first'], '还有没处理完的合并或变基：先解决冲突并提交，或用 git merge --abort / git rebase --abort 放弃')
}

export function switchTo(c: C, name: string): Outcome {
  const r = c.repo!
  const cur = branchName(r)
  if (cur === name) return ok([`Already on '${name}'`], `你就在 ${name} 上`)
  const blocked = pendingWork(c)
  if (blocked) return blocked
  const target = r.refs[`${HEADS}${name}`]
  if (!target) return fail([`fatal: invalid reference: ${name}`], `没有叫 ${name} 的分支：git branch 看看有哪些，或用 git switch -c ${name} 新建`)
  const probe = checkoutTree(r, c.folder, treeAt(r, target), false)
  if (probe) return fail(blockedMessage('checkout', probe), '切换分支会覆盖你没提交的改动：先 git commit 提交，或 git stash 先收起来')
  r.headRef = `${HEADS}${name}`
  c.sim.bump('switch')
  const out: Line[] = [{ t: `Switched to branch '${name}'`, c: 'ok' }]
  const up = upstreamText(statusOf(r, c.folder))
  if (up) out.push(...up.split('\n'))
  return ok(out, `现在站在 ${name} 上，工作区的文件换成了这个分支的最新版本`)
}

function switchCreate(c: C, name: string, start: string | undefined, force: boolean): Outcome {
  const r = c.repo!
  const cur = branchName(r)
  const exists = r.refs[`${HEADS}${name}`]
  if (exists && !(force && cur !== name)) return fail([`fatal: a branch named '${name}' already exists.`], `已经有一个叫 ${name} 的分支了：换个名字，或用 git switch ${name} 切过去`)
  if (!/^[\w./-]+$/.test(name)) return fail([`fatal: '${name}' is not a valid branch name.`], '分支名只能用字母、数字、- _ . /')
  const blocked = pendingWork(c)
  if (blocked) return blocked
  if (start) {
    const from = resolveRev(r, start)
    if (!from) return fail([`fatal: invalid reference: ${start}`], `找不到 ${start} 这个提交或分支`)
    const probe = checkoutTree(r, c.folder, treeAt(r, from), false)
    if (probe) return fail(blockedMessage('checkout', probe), '切换会覆盖你没提交的改动：先 git commit 提交，或 git stash 先收起来')
    setHead(r, from)
  }
  const base = headOid(r)
  if (base) r.refs[`${HEADS}${name}`] = base
  r.headRef = `${HEADS}${name}`
  c.sim.bump('branchCreate')
  c.sim.bump('switch')
  return ok([`Switched to a new branch '${name}'`], `从当前位置拉出一条新分支 ${name} 并站了上去。之后的提交只属于它，原分支不受影响`)
}

function detach(c: C, oid: Oid, spec: string): Outcome {
  const r = c.repo!
  const blocked = pendingWork(c)
  if (blocked) return blocked
  const probe = checkoutTree(r, c.folder, treeAt(r, oid), false)
  if (probe) return fail(blockedMessage('checkout', probe), '切换会覆盖你没提交的改动：先 git commit 提交，或 git stash 先收起来')
  r.headRef = null
  r.headOid = oid
  c.sim.bump('detach')
  return ok(
    [
      `Note: switching to '${spec}'.`,
      '',
      "You are in 'detached HEAD' state. You can look around, make experimental",
      'changes and commit them, and you can discard any commits you make in this',
      'state without impacting any branches by switching back to a branch.',
      '',
      `HEAD is now at ${short(oid)} ${firstLine(commitOf(r, oid)!.message)}`,
    ],
    `时间旅行：现在站在历史提交 ${short(oid)} 上，可以随便看。用 git switch <分支名> 回到分支`,
  )
}

export const switchBranch: Handler = (c, args) => {
  const r = c.repo!
  const create = takeOpt(args, '-c', '--create')
  const recreate = takeOpt(args, '-C', '--force-create')
  const detached = takeOpt(args, '--detach', '-d')
  const bad = unknownOption(args)
  if (bad) return bad
  const name = args[0]
  if (create ?? recreate) return switchCreate(c, (create ?? recreate)!, args[1], !create)
  if (detached) {
    const oid = resolveRev(r, detached)
    return oid ? detach(c, oid, detached) : fail([`fatal: invalid reference: ${detached}`], `找不到 ${detached}`)
  }
  if (!name) return fail(['usage: git switch [<options>] [<branch>]', '', '要切到哪个分支？例如 git switch main，或 git switch -c <新分支>'], 'git switch <分支名> 切换分支；git switch -c <新分支名> 新建并切换')
  if (r.refs[`${HEADS}${name}`]) return switchTo(c, name)
  if (resolveRev(r, name)) return fail([`fatal: a branch is expected, got '${name}'`], `${name} 是一个提交或标签，不是分支。git switch -c <新分支名> ${name} 可以从这里建一条分支`)
  return fail([`fatal: invalid reference: ${name}`], `没有叫 ${name} 的分支：git branch 查看分支列表，或 git switch -c ${name} 新建`)
}

export const checkout: Handler = (c, args) => {
  const r = c.repo!
  const create = takeOpt(args, '-b')
  const recreate = takeOpt(args, '-B')
  takeFlag(args, '-f', '--force', '-q', '--quiet')
  const dd = args.indexOf('--')
  const paths = dd === -1 ? [] : args.slice(dd + 1)
  const rest = dd === -1 ? [...args] : args.slice(0, dd)
  const bad = rest.find((a) => a.startsWith('-'))
  if (bad) return fail([`error: unknown option '${bad}'`])
  if (create ?? recreate) return switchCreate(c, (create ?? recreate)!, rest[0], !create)
  if (paths.length) return restorePaths(c, null, paths)
  if (!rest.length) return fail(['usage: git checkout [<options>] <branch>', '', 'git checkout <分支名> 切换分支（新版本 Git 推荐用 git switch）', 'git checkout -b <新分支名> 新建并切换', 'git checkout -- <文件> 丢弃这个文件的修改（推荐用 git restore）'])
  const [target, ...more] = rest
  if (more.length) return restorePaths(c, null, rest)
  if (r.refs[`${HEADS}${target}`]) return switchTo(c, target)
  const oid = resolveRev(r, target)
  if (oid) return detach(c, oid, target)
  if (target in c.folder.files || r.index[target] !== undefined) return restorePaths(c, null, rest)
  return fail([`error: pathspec '${target}' did not match any file(s) known to git`], `既没有叫 ${target} 的分支，也没有这个文件。git branch 可以查看所有分支`)
}

export const branch: Handler = (c, args) => {
  const r = c.repo!
  const del = takeFlag(args, '-d', '--delete')
  const forceDel = takeFlag(args, '-D')
  const move = takeFlag(args, '-m', '--move') || takeFlag(args, '-M')
  const all = takeFlag(args, '-a', '--all')
  const setUp = takeOpt(args, '--set-upstream-to', '-u')
  const unsetUp = takeFlag(args, '--unset-upstream')
  takeFlag(args, '-v', '--verbose', '--show-current')
  const cur = branchName(r)
  const bad = unknownOption(args)
  if (bad) return bad

  if (setUp) {
    if (!cur) return fail(['fatal: HEAD not found below refs/heads!'])
    const slash = setUp.indexOf('/')
    const remote = slash === -1 ? '.' : setUp.slice(0, slash)
    const remoteBranch = slash === -1 ? setUp : setUp.slice(slash + 1)
    if (!r.remotes[remote]) return fail([`error: the requested upstream branch '${setUp}' does not exist`], `没有叫 ${remote} 的远程仓库：先 git remote add ${remote} <地址>`)
    r.upstreams[cur] = { remote, branch: remoteBranch }
    return ok([], `分支 ${cur} 现在跟踪 ${setUp}：之后 git push / git pull 不用再写远程名和分支名`)
  }
  if (unsetUp) {
    if (!cur || !r.upstreams[cur]) return fail(['fatal: Branch does not have an upstream listed'])
    delete r.upstreams[cur]
    return ok([], `取消了 ${cur} 的上游跟踪`)
  }
  if (del || forceDel) {
    if (!args.length) return fail(['fatal: branch name required'])
    const out: Line[] = []
    let errors = 0
    for (const name of args) {
      const ref = `${HEADS}${name}`
      const oid = r.refs[ref]
      if (!oid) {
        out.push(`error: branch '${name}' not found.`)
        errors++
      } else if (name === cur) {
        out.push(`error: Cannot delete branch '${name}' checked out at '${c.cwd}/.git'`)
        errors++
      } else {
        const head = headOid(r)
        if (!forceDel && head && !isAncestor(r, oid, head)) {
          out.push(`error: the branch '${name}' is not fully merged.`, `If you are sure you want to delete it, run 'git branch -D ${name}'.`)
          errors++
          continue
        }
        delete r.refs[ref]
        delete r.upstreams[name]
        out.push({ t: `Deleted branch ${name} (was ${short(oid)}).`, c: 'ok' })
      }
    }
    if (errors) return fail(out, errors === args.length ? '分支没有删除' : '有分支没删掉')
    return ok(out, '已删除分支。它的提交都已合并进当前分支，不会丢失任何内容')
  }
  if (move) {
    const [from, to] = args.length > 1 ? args : [cur, args[0]]
    if (!from || !to) return fail(['fatal: branch name required'])
    if (!r.refs[`${HEADS}${from}`]) return fail([`error: refname ${from} not found`], `没有叫 ${from} 的分支`)
    if (r.refs[`${HEADS}${to}`]) return fail([`fatal: a branch named '${to}' already exists.`], `已经有一个叫 ${to} 的分支了`)
    r.refs[`${HEADS}${to}`] = r.refs[`${HEADS}${from}`]
    delete r.refs[`${HEADS}${from}`]
    if (r.upstreams[from]) {
      r.upstreams[to] = r.upstreams[from]
      delete r.upstreams[from]
    }
    if (cur === from) r.headRef = `${HEADS}${to}`
    return ok([], `分支 ${from} 已改名为 ${to}`)
  }
  if (args.length) {
    const [name, where] = args
    if (args.length > 2) return fail(['usage: git branch [<options>] [<branch-name> [<commit-ish>]]'])
    if (r.refs[`${HEADS}${name}`]) return fail([`fatal: a branch named '${name}' already exists.`], `已经有一个叫 ${name} 的分支了：换个名字，或用 git switch ${name} 切过去`)
    const oid = where ? resolveRev(r, where) : headOid(r)
    if (!oid) return fail([`fatal: not a valid object name: '${where ?? name}'.`], where ? `找不到 ${where}` : '当前分支还没有任何提交，先提交一次才能创建分支')
    r.refs[`${HEADS}${name}`] = oid
    c.sim.bump('branchCreate')
    return ok([], `创建了分支 ${name}，它和当前分支指向同一个提交。你还站在原地，用 git switch ${name} 切过去`)
  }
  const names = allBranches(r)
  const out: Line[] = names.map((n) => (n === cur ? [{ t: '* ', c: 'ok' }, { t: n, c: 'ok' }] : [`  ${n}`]))
  if (all) for (const ref of Object.keys(r.refs).filter((k) => k.startsWith(REMOTES)).sort()) out.push({ t: `  remotes/${ref.slice(REMOTES.length)}`, c: 'err' })
  return ok(out, cur ? `共 ${names.length} 个本地分支，带 * 的是你当前所在的 ${cur}` : undefined)
}

/** 三方合并的核心；git merge 和 git pull 都走这里。 */
export function doMerge(c: C, theirs: Oid, label: string, message: string, opts: { noFF?: boolean; ffOnly?: boolean } = {}): Outcome {
  const r = c.repo!
  const head = headOid(r)
  const theirsTree = treeAt(r, theirs)
  if (!head) {
    checkoutTree(r, c.folder, theirsTree, false)
    setHead(r, theirs)
    c.sim.bump('merge')
    return ok(['Fast-forward'], `当前分支还没有提交，直接采用 ${label} 的内容`)
  }
  const oursTree = treeAt(r, head)
  if (theirs === head || isAncestor(r, theirs, head)) return ok(['Already up to date.'], `${label} 的提交已经都在当前分支里了，没有东西可合并`)
  const probe = checkoutTree({ ...r, index: { ...r.index }, conflicts: {} }, { files: { ...c.folder.files }, repo: null }, theirsTree, false)
  if (probe) return fail(blockedMessage('merge', probe), '合并会覆盖你没提交的改动：先 git commit 提交，或 git stash 先收起来')
  if (!opts.noFF && isAncestor(r, head, theirs)) {
    checkoutTree(r, c.folder, theirsTree, false)
    setHead(r, theirs)
    c.sim.bump('merge')
    return ok(
      [{ t: `Updating ${short(head)}..${short(theirs)}`, c: 'hi' }, { t: 'Fast-forward', c: 'bold' }, ...formatStat(diffTrees(oursTree, theirsTree, r))],
      `快进合并：${label} 就在当前分支前面，直接把指针往前挪，不产生新的提交`,
    )
  }
  if (opts.ffOnly) return fail(['fatal: Not possible to fast-forward, aborting.'], '两条分支各自都有新提交，没法快进。去掉 --ff-only 才会生成合并提交')

  const labelOurs = branchName(r) ?? short(head)
  const merged = mergeTrees(r, treeAt(r, mergeBase(r, head, theirs)), oursTree, theirsTree, labelOurs, label)
  applyMerge(r, r, c.folder, oursTree, merged)
  const out: Line[] = merged.messages.map((m) => ({ t: m, c: m.startsWith('CONFLICT') ? 'err' : 'info' }))
  if (merged.conflicted) {
    r.merge = { head, theirs, label, message }
    c.sim.bump('conflict')
    out.push('Automatic merge failed; fix conflicts and then commit the result.')
    return fail(out, `合并冲突：${label} 和当前分支都改了 ${Object.keys(merged.conflicts).join('、')}。打开带 <<<<<<< 标记的文件决定保留哪边，改好后 git add <文件> 标记已解决`)
  }
  const who = identityOf(r, c.w)
  if (!who) {
    r.merge = { head, theirs, label, message }
    return identityMissing()
  }
  const tree = writeTree(r, r.index)
  const oid = putCommit(r, { tree, parents: [head, theirs], message, author: c.sim.signature(who.name, who.email) })
  setHead(r, oid)
  r.conflicts = {}
  c.sim.bump('merge')
  c.sim.bump('mergeCommit')
  out.push({ t: "Merge made by the 'ort' strategy.", c: 'bold' }, ...formatStat(diffTrees(oursTree, treeOf(r, tree), r)))
  return ok(out, `两条分支的历史接到一起，产生了一个有两个父提交的「合并提交」：${short(oid)}`)
}

export const merge: Handler = (c, args) => {
  const r = c.repo!
  if (takeFlag(args, '--abort')) {
    if (!r.merge) return fail(['fatal: There is no merge to abort (MERGE_HEAD missing).'])
    checkoutTree(r, c.folder, treeAt(r, headOid(r)), true)
    r.merge = null
    return ok([], '已放弃这次合并，工作区和暂存区回到合并前的样子')
  }
  const noFF = takeFlag(args, '--no-ff')
  const ffOnly = takeFlag(args, '--ff-only')
  const message = takeOpt(args, '-m')
  const bad = unknownOption(args)
  if (bad) return bad
  if (r.merge) return fail(['fatal: You have not concluded your merge (MERGE_HEAD exists).', 'Please, commit your changes before you merge.'], '上一次合并还没完成：解决冲突后 git commit，或 git merge --abort 放弃')
  const name = args[0]
  if (!name) return fail(['usage: git merge [<options>] [<commit>...'], '要把哪个分支合并进来？例如 git merge feature')
  const theirs = resolveRev(r, name)
  if (!theirs) return fail([`merge: ${name} - not something we can merge`], `找不到 ${name}`)
  const label = r.refs[`${HEADS}${name}`] ? name : short(theirs)
  return doMerge(c, theirs, label, message ?? `Merge branch '${name}'`, { noFF, ffOnly })
}

function rebaseStep(c: C): Outcome {
  const r = c.repo!
  const rb = r.rebase!
  while (rb.todo.length) {
    const next = rb.todo[0]
    const src = commitOf(r, next)!
    const tip = headOid(r)!
    const tipTree = treeAt(r, tip)
    const merged = mergeTrees(r, treeAt(r, src.parents[0] ?? null), tipTree, treeAt(r, next), `${short(tip)} (${rb.label})`, `${short(next)} (${firstLine(src.message)})`)
    applyMerge(r, r, c.folder, tipTree, merged)
    if (merged.conflicted) {
      rb.stopped = next
      c.sim.bump('conflict')
      const what = `${short(next)}... ${firstLine(src.message)}`
      return fail(
        [
          ...merged.messages,
          `error: could not apply ${what}`,
          'hint: Resolve all conflicts manually, mark them as resolved with',
          'hint: "git add/rm <conflicted_files>", then run "git rebase --continue".',
          'hint: You can instead skip this commit: run "git rebase --skip".',
          'hint: To abort and get back to the state before "git rebase", run "git rebase --abort".',
          `Could not apply ${what}`,
        ],
        `重放提交 ${short(next)} 时冲突了。解决冲突后 git add，再 git rebase --continue 继续；或 git rebase --abort 回到变基前`,
      )
    }
    const who = identityOf(r, c.w)
    if (!who) return identityMissing()
    setHead(r, putCommit(r, { tree: writeTree(r, r.index), parents: [tip], message: src.message, author: src.author, committer: c.sim.signature(who.name, who.email) }))
    rb.todo.shift()
  }
  r.rebase = null
  c.sim.bump('rebase')
  return ok([`Successfully rebased and updated refs/heads/${rb.branch}.`], `变基完成：你的提交被逐个搬到 ${rb.label} 的最新提交之后，历史变成一条直线`)
}

export function rebaseOnto(c: C, onto: Oid, label: string): Outcome {
  const r = c.repo!
  const branch = branchName(r) ?? 'HEAD'
  const head = headOid(r)!
  if (onto === head || isAncestor(r, onto, head)) return ok([`Current branch ${branch} is up to date.`], `${label} 的提交当前分支都已经有了，不需要变基`)
  if (isAncestor(r, head, onto)) {
    checkoutTree(r, c.folder, treeAt(r, onto), true)
    setHead(r, onto)
    c.sim.bump('rebase')
    return ok([`Successfully rebased and updated refs/heads/${branch}.`], `当前分支落后于 ${label}，直接快进到了它的最新提交`)
  }
  // 真实 Git 会先把 HEAD 切到 onto（分离头指针），再逐个重放；这里等效地让分支先指向 onto
  checkoutTree(r, c.folder, treeAt(r, onto), true)
  setHead(r, onto)
  r.rebase = { branch, origHead: head, onto, label, todo: [...logOrder(r, [head], [onto])].reverse(), stopped: null }
  return rebaseStep(c)
}

/** 变基停在冲突处时，用 git commit（或 git rebase --continue）完成这一个提交并继续。 */
export function rebaseCommit(c: C, message: string): Outcome {
  const r = c.repo!
  const rb = r.rebase
  if (!rb?.stopped) return fail(['fatal: No rebase in progress?'])
  if (Object.keys(r.conflicts).length) {
    return fail(
      ['error: Committing is not possible because you have unmerged files.', "hint: Fix them up in the work tree, and then use 'git add/rm <file>'", 'fatal: Exiting because of an unresolved conflict.'],
      '还有冲突文件没解决：改好后 git add <文件>，再 git rebase --continue',
    )
  }
  const who = identityOf(r, c.w)
  if (!who) return identityMissing()
  const src = commitOf(r, rb.stopped)!
  const oid = putCommit(r, { tree: writeTree(r, r.index), parents: [headOid(r)!], message: message || src.message, author: src.author, committer: c.sim.signature(who.name, who.email) })
  setHead(r, oid)
  r.conflicts = {}
  rb.stopped = null
  rb.todo.shift()
  const rest = rebaseStep(c)
  return ok([`[detached HEAD ${short(oid)}] ${firstLine(src.message)}`, ...rest.out], rest.zh ? `提交 ${short(oid)} 已重放完成；${rest.zh}` : `提交 ${short(oid)} 已重放完成`)
}

export const rebase: Handler = (c, args) => {
  const r = c.repo!
  if (takeFlag(args, '--abort')) {
    const rb = r.rebase
    if (!rb) return fail(['fatal: No rebase in progress?'])
    checkoutTree(r, c.folder, treeAt(r, rb.origHead), true)
    setHead(r, rb.origHead)
    r.rebase = null
    return ok([], '已放弃变基，回到变基前的状态')
  }
  if (takeFlag(args, '--skip')) {
    const rb = r.rebase
    if (!rb?.stopped) return fail(['fatal: No rebase in progress?'])
    checkoutTree(r, c.folder, treeAt(r, headOid(r)), true)
    rb.stopped = null
    rb.todo.shift()
    const rest = rebaseStep(c)
    return ok(rest.out, `跳过了那个提交。${rest.zh ?? ''}`)
  }
  const bad = unknownOption(args)
  if (bad) return bad
  if (takeFlag(args, '--continue')) return rebaseCommit(c, '')
  if (r.rebase) return fail(['error: Resolve conflicts and run "git rebase --continue"'], '变基还没结束：解决冲突后 git add，再 git rebase --continue')
  if (r.merge) return fail(['fatal: It seems that there is already a rebase-merge directory.'], '上一次合并还没完成：先 git commit 或 git merge --abort')
  const head = headOid(r)
  if (!head) return fail([`fatal: invalid upstream 'origin'`], '当前分支还没有任何提交')
  const branch = branchName(r) ?? ''
  const up = r.upstreams[branch]
  const spec = args[0] ?? (up ? `${up.remote}/${up.branch}` : undefined)
  if (!spec) return fail(noTracking, '当前分支没有设置上游：先 git push -u origin <分支名>，或直接写明 git rebase origin/main')
  const onto = resolveRev(r, spec)
  if (!onto) return fail([`fatal: invalid upstream '${spec}'`], `找不到 ${spec}`)
  const st = statusOf(r, c.folder)
  if (st.staged.length || st.unstaged.length || st.unmerged.length) return fail(['error: cannot rebase: You have unstaged changes.', 'error: Please commit or stash them.'], '变基之前工作区要干净：先提交，或用 git stash 把改动先收起来')
  if (!identityOf(r, c.w)) return identityMissing()
  return rebaseOnto(c, onto, spec)
}

export const tag: Handler = (c, args) => {
  const r = c.repo!
  const del = takeFlag(args, '-d', '--delete')
  const list = takeFlag(args, '-l', '--list')
  takeOpt(args, '-m', '--message')
  takeFlag(args, '-a', '--annotate', '-s', '--sign')
  const bad = unknownOption(args)
  if (bad) return bad
  if (del) {
    if (!args.length) return fail(['error: tag name required'])
    const out: Line[] = []
    let missing = false
    for (const name of args) {
      const oid = r.refs[`refs/tags/${name}`]
      if (!oid) {
        out.push(`error: tag '${name}' not found.`)
        missing = true
      } else {
        delete r.refs[`refs/tags/${name}`]
        out.push({ t: `Deleted tag '${name}' (was ${short(oid)})`, c: 'ok' })
      }
    }
    return missing ? fail(out) : ok(out, '已删除标签（提交本身不受影响）')
  }
  if (!args.length || list) return ok(Object.keys(r.refs).filter((k) => k.startsWith('refs/tags/')).map((k) => k.slice('refs/tags/'.length)).sort(), '已有的标签')
  const [name, where] = args
  if (!/^[\w./-]+$/.test(name)) return fail([`fatal: '${name}' is not a valid tag name.`])
  if (r.refs[`refs/tags/${name}`]) return fail([`fatal: tag '${name}' already exists`], `已经有一个叫 ${name} 的标签了`)
  const oid = where ? resolveRev(r, where) : headOid(r)
  if (!oid) return fail([`fatal: Failed to resolve '${where}' as a valid ref.`], where ? `找不到 ${where}` : '当前分支还没有任何提交')
  r.refs[`refs/tags/${name}`] = oid
  c.sim.bump('tag')
  return ok([], `给提交 ${short(oid)} 贴了一个叫 ${name} 的标签，常用来标记版本号（比如 v1.0）`)
}
