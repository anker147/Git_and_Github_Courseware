import { takeFlag, takeOpt } from '../args'
import { fail, matchingFiles, ok, setHead, treeAt, unknownOption, type Handler } from '../cmd'
import { statusLines } from '../format'
import { applyMerge, mergeTrees } from '../merge'
import { blobData, commitOf, firstLine, putBlob, putCommit, treeOf, writeTree } from '../objects'
import { checkoutTree } from '../worktree'
import { identityOf, resolveRev, short } from '../refs'
import { branchName, headOid, headTree, statusOf } from '../status'
import type { Line, Outcome, Oid } from '../types'

type C = Parameters<Handler>[0]

/** 把一批文件的内容恢复成 index（source 为 null）或某个提交里的样子。 */
export function restorePaths(c: C, source: Oid | null, paths: string[]): Outcome {
  const r = c.repo!
  const from = source ? treeAt(r, source) : r.index
  if (!paths.some((p) => from[p] !== undefined)) return fail([`error: pathspec '${paths[0]}' did not match any file(s) known to git`], `找不到 ${paths[0]}`)
  let n = 0
  for (const p of paths) {
    const oid = from[p]
    if (oid === undefined) continue
    c.folder.files[p] = blobData(r, oid)
    delete r.conflicts[p]
    n++
  }
  c.sim.bump('restore')
  return ok([], `把 ${n} 个文件恢复成了${source ? `提交 ${short(source)} 中` : '暂存区（上一次 git add）'}的样子，没保存的修改被丢弃了`)
}

export const restore: Handler = (c, args) => {
  const r = c.repo!
  const staged = takeFlag(args, '-S', '--staged')
  const source = takeOpt(args, '-s', '--source')
  const bad = unknownOption(args)
  if (bad) return bad
  if (!args.length) return fail(['error: you must specify path(s) to restore'], '要恢复哪些文件？例如 git restore app.js')
  const rev = source ? resolveRev(r, source) : null
  if (source && !rev) return fail([`fatal: could not resolve ${source}`], `找不到 ${source}`)
  if (!staged) return restorePaths(c, rev, matchingFiles(c, args))
  const base = rev ? treeAt(r, rev) : headTree(r)
  const hit = matchingFiles(c, args).filter((p) => p in r.index || p in base)
  if (!hit.length) return fail([`error: pathspec '${args[0]}' did not match any file(s) known to git`], `找不到 ${args[0]}`)
  for (const p of hit) {
    if (p in base) r.index[p] = base[p]
    else delete r.index[p]
    delete r.conflicts[p]
  }
  c.sim.bump('unstage')
  return ok([], `把 ${hit.length} 个文件移出了暂存区（改动本身还在工作区，只是不会进入下一次提交）`)
}

export const reset: Handler = (c, args) => {
  const r = c.repo!
  const mode = takeFlag(args, '--hard') ? 'hard' : takeFlag(args, '--soft') ? 'soft' : 'mixed'
  takeFlag(args, '--mixed', '-q', '--quiet')
  const bad = unknownOption(args)
  if (bad) return bad
  const revs: string[] = []
  const pats: string[] = []
  for (const a of args) {
    if (!revs.length && !a.startsWith('-') && resolveRev(r, a)) revs.push(a)
    else pats.push(a)
  }
  const target = revs.length ? resolveRev(r, revs[0]) : headOid(r)
  if (pats.length) {
    if (mode === 'hard') return fail(['fatal: Cannot do hard reset with paths.'])
    const base = treeAt(r, target)
    const hit = matchingFiles(c, pats).filter((p) => p in r.index || p in base)
    if (!hit.length) return fail([`fatal: ambiguous argument '${pats[0]}': unknown revision or path not in the working tree.`], `找不到 ${pats[0]}`)
    for (const p of hit) {
      if (p in base) r.index[p] = base[p]
      else delete r.index[p]
      delete r.conflicts[p]
    }
    c.sim.bump('unstage')
    return ok([], `取消了 ${hit.length} 个文件的暂存，让它们回到提交 ${short(target)} 时的状态`)
  }
  if (!target) return fail(['fatal: Failed to resolve \'HEAD\' as a valid ref.'], '当前分支还没有任何提交')
  const before = Object.keys(r.index)
  r.conflicts = {}
  r.merge = null
  r.rebase = null
  setHead(r, target)
  const tree = treeAt(r, target)
  const out: Line[] = []
  if (mode !== 'soft') r.index = { ...tree }
  if (mode === 'hard') {
    checkoutTree(r, c.folder, tree, true)
    out.push(`HEAD is now at ${short(target)} ${firstLine(commitOf(r, target)!.message)}`)
  } else if (mode === 'mixed') {
    const st = statusOf(r, c.folder)
    const rows: Line[] = st.unstaged.map((e) => ({ t: `${e.code}\t${e.path}`, c: 'del' }))
    for (const p of st.untracked) if (before.includes(p)) rows.push({ t: `?\t${p}`, c: 'del' })
    if (rows.length) out.push('Unstaged changes after reset:', ...rows)
  }
  c.sim.bump(mode === 'hard' ? 'resetHard' : 'reset')
  const zh =
    mode === 'hard'
      ? `硬重置：当前分支、暂存区、工作区全部回到提交 ${short(target)}。之后的提交从这条分支上消失，没保存的改动也被丢弃`
      : mode === 'soft'
        ? `软重置：只把分支指针移回提交 ${short(target)}，所有改动都保留在暂存区，常用来「重新组织提交」`
        : `混合重置：分支指针移回提交 ${short(target)}，改动保留在工作区但不再处于暂存状态`
  return ok(out, zh)
}

function stashPush(c: C, message: string): Outcome {
  const r = c.repo!
  const head = headOid(r)
  if (!head) return fail(['fatal: You do not have the initial commit yet'], '还没有任何提交，没有东西可以储藏')
  if (r.merge || r.rebase || Object.keys(r.conflicts).length) return fail(['error: cannot stash: You have unmerged files.'], '先解决冲突再储藏')
  const st = statusOf(r, c.folder)
  if (!st.staged.length && !st.unstaged.length) return fail(['No local changes to save'], '没有需要储藏的改动：工作区和暂存区都是干净的')
  const who = identityOf(r, c.w)
  if (!who) return fail(['fatal: unable to auto-detect email address'], '先配置提交身份：git config --global user.name 和 user.email')
  const sig = c.sim.signature(who.name, who.email)
  const label = `${branchName(r) ?? '(no branch)'}: ${short(head)} ${firstLine(commitOf(r, head)!.message)}`
  const indexCommit = putCommit(r, { tree: writeTree(r, r.index), parents: [head], message: `index on ${label}`, author: sig })
  const work: Record<string, Oid> = {}
  for (const p of Object.keys(r.index)) {
    const w = c.folder.files[p]
    if (w !== undefined) work[p] = putBlob(r, w)
  }
  const named = message.trim()
  const oid = putCommit(r, { tree: writeTree(r, work), parents: [head, indexCommit], message: `${named ? 'On' : 'WIP on'} ${label}${named ? `: ${named}` : ''}`, author: sig })
  r.stashes.unshift(oid)
  checkoutTree(r, c.folder, treeAt(r, head), true)
  c.sim.bump('stash')
  return ok([`Saved working directory and index state ${named ? 'On' : 'WIP on'} ${label}`], '改动已收进「储藏栈」，工作区恢复干净。git stash list 查看，git stash pop 取回')
}

export const stash: Handler = (c, args) => {
  const r = c.repo!
  const sub = args.find((a) => !a.startsWith('-') && !/^stash@\{\d+\}$/.test(a)) ?? 'push'
  const bad = args.find((a) => a.startsWith('-'))
  if (bad) return fail([`error: unknown option '${bad}'`], '储藏的改动默认以「未暂存」的形式取回；模拟器不支持 --patch / -k / -u')
  if (sub === 'push' || sub === 'save') return stashPush(c, sub === 'save' ? args.slice(args.indexOf(sub) + 1).join(' ') : '')
  if (sub === 'list') return ok(r.stashes.map((oid, i) => `stash@{${i}}: ${firstLine(commitOf(r, oid)!.message)}`), r.stashes.length ? `储藏栈里共 ${r.stashes.length} 条，stash@{0} 是最近存入的` : '储藏栈是空的')
  if (!['pop', 'apply', 'drop'].includes(sub)) return fail([`error: subcommand '${sub}' is not supported`], '储藏的用法：git stash、git stash list、git stash pop、git stash apply、git stash drop')
  const m = args[args.indexOf(sub) + 1]?.match(/^stash@\{(\d+)\}$/)
  const idx = m ? Number(m[1]) : 0
  const oid = r.stashes[idx]
  if (!oid) return fail([`fatal: Log for 'stash' only has ${r.stashes.length} entries.`], `储藏栈里只有 ${r.stashes.length} 条记录`)
  const ref = `refs/stash@{${idx}}`
  if (sub === 'drop') {
    r.stashes.splice(idx, 1)
    return ok([`Dropped ${ref} (${oid})`], '已从储藏栈里删掉这条记录（改动本身也一并丢弃）')
  }
  const head = headOid(r)!
  const sc = commitOf(r, oid)!
  const oursTree = treeAt(r, head)
  const merged = mergeTrees(r, treeAt(r, sc.parents[0]), oursTree, treeOf(r, sc.tree), branchName(r) ?? short(head), 'Stashed changes')
  applyMerge(r, r, c.folder, oursTree, merged)
  const notes: Line[] = merged.messages.map((t) => ({ t, c: t.startsWith('CONFLICT') ? 'err' : 'info' }))
  if (merged.conflicted) return fail([...notes, 'The stash entry is kept in case you need it again.'], '取回储藏时和你现在的改动冲突了：解决后 git add，再提交；那条储藏记录仍然保留')
  r.index = { ...oursTree }
  c.sim.bump('stashPop')
  if (sub === 'pop') {
    r.stashes.splice(idx, 1)
    return ok([...statusLines(c), '', `Dropped ${ref} (${oid})`], '把储藏的改动取回工作区，并从储藏栈里删掉这条记录')
  }
  return ok([...statusLines(c), ''], '把储藏的改动取回工作区；储藏栈里仍然保留这条记录')
}
