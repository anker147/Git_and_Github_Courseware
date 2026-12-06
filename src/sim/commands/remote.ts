import { takeFlag } from '../args'
import { fail, ok, type Handler } from '../cmd'
import { isAncestor } from '../dag'
import { blobData, commitOf, treeOf } from '../objects'
import { branchRef, ghBranches, ghCanPush, ghCopyReachable, ghFind, ghTip, ghUrl, objectBytes } from '../github'
import { resolveRev, upstreamOf } from '../refs'
import { HEADS, REMOTES, branchName, headOid, statusOf } from '../status'
import { newRepo } from '../sim'
import type { Folder, GhRepo, GitObject, Line, Oid, Outcome } from '../types'
import { doMerge, rebaseOnto } from './branch'

type C = Parameters<Handler>[0]

const NO_TRACKING: Line[] = [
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

const notFound = (url: string): Outcome =>
  fail(['remote: Repository not found.', `fatal: Repository '${url.replace(/\/+$/, '')}/' not found`], `GitHub 上没有这个仓库：检查地址有没有写错，或者先在「GitHub」页签里点 New repository 新建`)

const denied = (c: C, gh: GhRepo): Outcome =>
  fail(
    [`remote: Permission to ${gh.owner}/${gh.name}.git denied to ${c.w.github.me}.`, `fatal: unable to access '${ghUrl(gh)}/': The requested URL returned error: 403`],
    `这是别人的仓库，你没有直接推送的权限。正规做法：先点 Fork 复制一份到自己名下，改动后发起 Pull Request`,
  )

const fmtBytes = (n: number): string => (n < 1024 ? `${n} bytes` : n < 1024 * 1024 ? `${(n / 1024).toFixed(2)} KiB` : `${(n / 1024 / 1024).toFixed(2)} MiB`)
const fmtRate = (n: number): string => (n < 1024 ? `${n}.00 bytes` : n < 1024 * 1024 ? `${(n / 1024).toFixed(2)} KiB` : `${(n / 1024 / 1024).toFixed(2)} MiB`)

function defaultRemote(c: C): string | null {
  const r = c.repo!
  const up = upstreamOf(r)
  if (up) return up.remote
  if (r.remotes.origin) return 'origin'
  return Object.keys(r.remotes)[0] ?? null
}

/** 把远程的新提交信息同步到本地的 origin/* 跟踪分支；不改工作区。 */
export function doFetch(c: C, remoteName: string, opts: { prune?: boolean; quiet?: boolean } = {}): Outcome {
  const r = c.repo!
  const rem = r.remotes[remoteName]
  if (!rem) return fail([`fatal: '${remoteName}' does not appear to be a git repository`, 'fatal: Could not read from remote repository.', '', 'fatal: Please make sure you have the correct access rights', 'fatal: and the repository exists.'], `没有叫 ${remoteName} 的远程仓库：先 git remote add ${remoteName} <地址>`)
  const gh = ghFind(c.w, rem.url)
  if (!gh) return notFound(rem.url)
  const changes: Line[] = []
  let copied = 0
  for (const b of ghBranches(gh)) {
    const ref = `${REMOTES}${remoteName}/${b}`
    const old = r.refs[ref]
    const tip = ghTip(gh, b)
    if (!tip || old === tip) continue
    copied += ghCopyReachable(gh, r, [tip])
    r.refs[ref] = tip
    const fresh = old === undefined
    const summary = fresh ? '[new branch]' : `${old.slice(0, 7)}..${tip.slice(0, 7)}`
    changes.push([{ t: ` ${fresh ? '*' : ' '} `, c: 'add' }, { t: summary.padEnd(17), c: fresh ? 'add' : 'hi' }, ` ${b.padEnd(10)} -> ${remoteName}/${b}`])
  }
  if (opts.prune) {
    for (const ref of Object.keys(r.refs)) {
      const base = `${REMOTES}${remoteName}/`
      if (!ref.startsWith(base)) continue
      const b = ref.slice(base.length)
      if (ghTip(gh, b)) continue
      delete r.refs[ref]
      changes.push([{ t: ' - ', c: 'del' }, { t: '[deleted]'.padEnd(17), c: 'del' }, ` ${b.padEnd(10)} -> ${remoteName}/${b}`])
    }
  }
  if (!changes.length) return ok([], `远程没有新提交，本地记录的 ${remoteName}/* 已经是最新的`)
  c.sim.bump('fetch')
  if (opts.quiet) return ok([], `从 ${remoteName} 取回了最新的分支信息`)
  return ok([{ t: `From ${rem.url}`, c: 'info' }, ...changes], `从 ${remoteName} 取回了新提交（${copied} 个对象），只更新了 ${remoteName}/* 这些跟踪分支，你的工作区没有变`)
}

export const fetch: Handler = (c, args) => {
  const prune = takeFlag(args, '-p', '--prune')
  const all = takeFlag(args, '--all')
  const bad = args.find((a) => a.startsWith('-'))
  if (bad) return fail([`error: unknown option '${bad}'`])
  if (all) {
    const names = Object.keys(c.repo!.remotes)
    const results = names.map((n) => doFetch(c, n, { prune }))
    return ok(results.flatMap((x) => x.out), '更新了所有远程仓库的跟踪分支')
  }
  const name = args[0] ?? defaultRemote(c)
  if (!name) return fail(['fatal: No remote repository specified.  Please, specify either a URL or a', "remote name from which new revisions should be fetched."], '还没有远程仓库：先 git remote add origin <地址>')
  return doFetch(c, name, { prune })
}

export const remote: Handler = (c, args) => {
  const r = c.repo!
  const verbose = takeFlag(args, '-v', '--verbose')
  const [sub, name, url] = args
  if (args.length > 3) return fail(['usage: git remote [-v | --verbose]'], '参数太多了。用法：git remote add <简称> <地址>')
  if ((sub === 'add' || sub === 'set-url') && (!name || !url)) return fail([`usage: git remote ${sub} <name> <URL>`], '用法：git remote add <简称> <仓库地址>，简称习惯上叫 origin')
  switch (sub) {
    case 'add': {
      if (r.remotes[name!]) return fail([`error: remote ${name} already exists.`], `${name} 这个简称已经被占用了：git remote -v 看看它指向哪里，或换个名字`)
      r.remotes[name!] = { url: url! }
      return ok([], `记住了：${url} 这个仓库的简称是 ${name}。之后 push / pull 只要写 ${name} 就行`)
    }
    case 'set-url': {
      if (!r.remotes[name!]) return fail([`error: No such remote '${name}'`], `没有叫 ${name} 的远程仓库`)
      r.remotes[name!].url = url!
      return ok([], `${name} 的地址已改为 ${url}`)
    }
    case 'remove':
    case 'rm': {
      if (!name || !r.remotes[name]) return fail([`error: No such remote: '${name}'`], `没有叫 ${name} 的远程仓库`)
      delete r.remotes[name]
      for (const ref of Object.keys(r.refs)) if (ref.startsWith(`${REMOTES}${name}/`)) delete r.refs[ref]
      for (const [b, up] of Object.entries(r.upstreams)) if (up.remote === name) delete r.upstreams[b]
      return ok([], `已移除远程仓库 ${name}，它对应的 ${name}/* 跟踪分支也一并清掉了`)
    }
    case 'rename': {
      if (!name || !r.remotes[name] || !url) return fail(['usage: git remote rename <old> <new>'])
      r.remotes[url] = r.remotes[name]
      delete r.remotes[name]
      return ok([], `远程仓库 ${name} 已改名为 ${url}`)
    }
    default: {
      const names = Object.keys(r.remotes).sort()
      if (sub && !verbose) return fail([`error: unknown subcommand: \`${sub}'`], 'git remote 的用法：git remote、git remote -v、git remote add <简称> <地址>、git remote remove <简称>')
      const out: Line[] = verbose ? names.flatMap((n) => [`${n}\t${r.remotes[n].url} (fetch)`, `${n}\t${r.remotes[n].url} (push)`]) : names
      return ok(out, names.length ? `共 ${names.length} 个远程仓库${verbose ? '；(fetch) 是拉取地址，(push) 是推送地址' : '，用 git remote -v 查看地址'}` : '还没有远程仓库。在 GitHub 上新建仓库后，用 git remote add origin <地址> 关联起来')
    }
  }
}

export const push: Handler = (c, args) => {
  const r = c.repo!
  const setUpstream = takeFlag(args, '-u', '--set-upstream')
  const force = takeFlag(args, '-f', '--force', '--force-with-lease')
  const all = takeFlag(args, '--all')
  const bad = args.find((a) => a.startsWith('-'))
  if (bad) return fail([`error: unknown option '${bad}'`], '模拟器只支持最常用的选项')
  const words = args.filter((a) => !a.startsWith('-'))
  const remoteName = words[0] !== undefined && r.remotes[words[0]] ? words.shift() : defaultRemote(c)
  if (!remoteName) {
    return fail(
      ['fatal: No configured push destination.', 'Please specify either a URL or a remote name from which new revisions should be pushed.', '', '    git push origin <branch>'],
      'Git 不知道要推到哪里：先在 GitHub 上建仓库，再 git remote add origin <地址>',
    )
  }
  const rem = r.remotes[remoteName]
  const gh = ghFind(c.w, rem.url)
  if (!gh) return notFound(rem.url)
  if (!ghCanPush(c.w, gh)) return denied(c, gh)

  const branch = branchName(r)
  const specs: Array<[string, string, Oid]> = []
  if (all) {
    for (const [ref, oid] of Object.entries(r.refs)) {
      if (ref.startsWith(HEADS)) specs.push([ref.slice(HEADS.length), ref.slice(HEADS.length), oid])
    }
  } else {
    const spec = words[0]
    if (!spec && !branch) return fail(['fatal: You are not currently on a branch.', '', 'To push the history leading to the current (detached HEAD) state now, use', '', '    git push origin HEAD:<name-of-remote-branch>'], '你现在处于分离头指针状态，不在任何分支上。先 git switch <分支名> 回到分支')
    let localName = branch ?? 'HEAD'
    let remoteBranch = localName
    if (spec) {
      const [l, rr] = spec.split(':')
      localName = l || 'HEAD'
      remoteBranch = rr ?? l
    }
    const localOid = localName === 'HEAD' ? headOid(r) : resolveRev(r, localName)
    if (!localOid) return fail([`error: src refspec ${spec} does not match any`], `找不到要推送的分支 ${spec}`)
    specs.push([localName, remoteBranch, localOid])
  }

  for (const [localName, remoteBranch, localOid] of specs) {
    const old = gh.refs[branchRef(remoteBranch)]
    if (force || !old || old === localOid || isAncestor(r, old, localOid)) continue
    const known = r.refs[`${REMOTES}${remoteName}/${remoteBranch}`]
    const reason = !known || known !== old ? 'fetch first' : 'non-fast-forward'
    return fail(
      [
        { t: `To ${rem.url}`, c: 'info' },
        { t: ` ! [rejected]        ${localName} -> ${remoteBranch} (${reason})`, c: 'err' },
        `error: failed to push some refs to '${rem.url}'`,
        'hint: Updates were rejected because the remote contains work that you do not',
        'hint: have locally. This is usually caused by another repository pushing to',
        "hint: the same ref. If you want to integrate the remote changes, use",
        "hint: 'git pull' before pushing again.",
      ],
      '推送被拒绝：别人（或你在另一台电脑上）往远程推了新提交。先 git pull 把远程的改动合进来，再 git push',
    )
  }

  const results: Line[] = []
  const hints: Line[] = []
  const fresh = new Set<Oid>()
  const now = c.sim.now()
  for (const [localName, remoteBranch, localOid] of specs) {
    const old = gh.refs[branchRef(remoteBranch)]
    if (old === localOid) continue
    const before = new Set(Object.keys(gh.objects))
    ghCopyReachable(r, gh, [localOid])
    for (const k of Object.keys(gh.objects)) if (!before.has(k)) fresh.add(k)
    const forced = old !== undefined && !isAncestor(r, old, localOid)
    gh.refs[branchRef(remoteBranch)] = localOid
    gh.pushedAt = now
    r.refs[`${REMOTES}${remoteName}/${remoteBranch}`] = localOid
    if (old === undefined) {
      results.push([{ t: ' * ', c: 'add' }, { t: '[new branch]'.padEnd(17), c: 'add' }, ` ${localName.padEnd(10)} -> ${remoteBranch}`])
      hints.push('remote: ', `remote: Create a pull request for '${remoteBranch}' on GitHub by visiting:`, `remote:      https://github.com/${gh.owner}/${gh.name}/pull/new/${remoteBranch}`, 'remote: ')
    } else {
      results.push({ t: `${forced ? ' + ' : '   '}${old.slice(0, 7)}${forced ? '...' : '..'}${localOid.slice(0, 7)}  ${localName.padEnd(10)} -> ${remoteBranch}${forced ? ' (forced update)' : ''}`, c: forced ? 'warn' : 'add' })
    }
    if ((setUpstream || all) && localName === branch) r.upstreams[localName] = { remote: remoteName, branch: remoteBranch }
  }
  if (!results.length) return ok(['Everything up-to-date'], '远程已经有这些提交了，不需要推送')
  c.sim.bump('push')
  const bytes = [...fresh].reduce((s, k) => s + objectBytes(gh.objects[k] as GitObject), 0)
  const out: Line[] = [
    `Enumerating objects: ${fresh.size}, done.`,
    `Counting objects: 100% (${fresh.size}/${fresh.size}), done.`,
    `Writing objects: 100% (${fresh.size}/${fresh.size}), ${fmtBytes(bytes)} | ${fmtRate(bytes)}/s, done.`,
    `Total ${fresh.size} (delta 0), reused 0 (delta 0), pack-reused 0 (from 0)`,
    ...hints,
    { t: `To ${rem.url}`, c: 'info' },
    ...results,
  ]
  if (setUpstream && branch) out.push({ t: `branch '${branch}' set up to track '${remoteName}/${specs[0]?.[1] ?? branch}'.`, c: 'ok' })
  return ok(out, setUpstream ? `推送完成，并且建立了跟踪关系：以后在这条分支上直接 git push / git pull 就行` : `本地提交已上传到 GitHub，刷新仓库页面就能看到`)
}

export const pull: Handler = (c, args) => {
  const r = c.repo!
  const rebase = takeFlag(args, '-r', '--rebase')
  const bad = args.find((a) => a.startsWith('-'))
  if (bad) return fail([`error: unknown option '${bad}'`], 'git pull 默认用「合并」的方式整合远程改动；git pull --rebase 改用「变基」')
  const words = args.filter((a) => !a.startsWith('-'))
  const up = words.length >= 2 ? { remote: words[0], branch: words[1] } : upstreamOf(r)
  if (!up) return fail(NO_TRACKING, '当前分支没有设置上游：第一次推送时用 git push -u origin <分支名> 建立跟踪关系，或手动指定 git pull origin main')
  const fetched = doFetch(c, up.remote, { quiet: true })
  if (fetched.err) return fetched
  const theirs = r.refs[`${REMOTES}${up.remote}/${up.branch}`]
  if (!theirs) return fail(['There are no candidates for merging among the refs that you just fetched.', 'Generally this means that you provided a wildcard refspec which didn\'t match any refs.'], `远程 ${up.remote} 上没有 ${up.branch} 这个分支`)
  c.sim.bump('pull')
  if (rebase) {
    const st = statusOf(r, c.folder)
    if (st.staged.length || st.unstaged.length || st.unmerged.length) return fail(['error: cannot pull with rebase: You have unstaged changes.', 'error: Please commit or stash them.'], '用变基方式拉取之前，工作区要干净：先提交或 git stash')
    const res = rebaseOnto(c, theirs, `${up.remote}/${up.branch}`)
    return { ...res, out: [...fetched.out, ...res.out] }
  }
  const url = r.remotes[up.remote].url
  const res = doMerge(c, theirs, `${up.branch} of ${url}`, `Merge branch '${up.branch}' of ${url}`, {})
  return { ...res, out: [...fetched.out, ...res.out] }
}

export const clone: Handler = (c, args) => {
  const url = args[0]
  const bad = args.find((a) => a.startsWith('-'))
  if (bad) return fail([`error: unknown option '${bad}'`])
  if (!url) return fail(['fatal: You must specify a repository to clone.'], '要克隆哪个仓库？地址可以在 GitHub 仓库页的绿色 Code 按钮里复制')
  const gh = ghFind(c.w, url)
  if (!gh) return notFound(url)
  const dir = args[1] ?? gh.name
  if (!/^[\w.-]+$/.test(dir)) return fail([`fatal: invalid repository directory name '${dir}'`])
  const path = c.cwd === '~' ? `~/${dir}` : `${c.cwd}/${dir}`
  if (c.w.folders[path]) return fail([`fatal: destination path '${dir}' already exists and is not an empty directory.`], `${dir} 这个目录已经存在了：换个名字，或先 ls 看看里面有什么`)
  const branches = ghBranches(gh)
  const tips = branches.map((b) => ghTip(gh, b)).filter((o): o is Oid => !!o)
  const repo = newRepo()
  repo.remotes.origin = { url: ghUrl(gh) }
  const folder: Folder = { files: {}, repo }
  c.w.folders[path] = folder
  const count = ghCopyReachable(gh, repo, tips)
  for (const b of branches) {
    const tip = ghTip(gh, b)
    if (tip) repo.refs[`${REMOTES}origin/${b}`] = tip
  }
  const main = branches.includes(gh.defaultBranch) ? gh.defaultBranch : branches[0]
  if (main) {
    const tip = ghTip(gh, main) as Oid
    repo.refs[`${HEADS}${main}`] = tip
    repo.headRef = `${HEADS}${main}`
    repo.upstreams[main] = { remote: 'origin', branch: main }
    const tree = treeOf(repo, commitOf(repo, tip)!.tree)
    repo.index = { ...tree }
    for (const [p, oid] of Object.entries(tree)) folder.files[p] = blobData(repo, oid)
  }
  c.sim.bump('clone')
  const bytes = Object.values(repo.objects).reduce((s, o) => s + objectBytes(o), 0)
  const out: Line[] = [`Cloning into '${dir}'...`]
  if (count) {
    out.push(
      `remote: Enumerating objects: ${count}, done.`,
      `remote: Counting objects: 100% (${count}/${count}), done.`,
      `Receiving objects: 100% (${count}/${count}), ${fmtBytes(bytes)} | ${fmtRate(bytes)}/s, done.`,
      `Resolving deltas: 100% (${Math.max(0, count - 1)}/${Math.max(0, count - 1)}), done.`,
    )
  } else out.push('warning: You appear to have cloned an empty repository.')
  return ok(out, `远程仓库被完整复制到了 ${dir}/ 目录，并自动关联了远程 origin。用 cd ${dir} 进去开始工作`)
}
