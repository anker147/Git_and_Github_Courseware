import { commitOf } from './objects'
import { decorationString, fmtDate, short } from './refs'
import { UNMERGED_LABEL, statusOf, type Status } from './status'
import type { Ctx } from './sim'
import type { Line, Tone } from './types'

const plural = (n: number) => `${n} commit${n === 1 ? '' : 's'}`

const entry = (label: string, path: string, tone: Tone, width = 12): Line => [{ t: '\t' }, { t: label.padEnd(width), c: tone }, { t: path, c: tone }]

const CODE: Record<string, string> = { A: 'new file:', M: 'modified:', D: 'deleted:', R: 'renamed:' }

/** `Your branch is ahead of 'origin/main' by 2 commits.` 这一行，没有上游时返回 null。 */
export function upstreamText(st: Status): string | null {
  const u = st.upstream
  if (!u) return null
  const name = `${u.remote}/${u.branch}`
  if (!u.oid) return `Your branch is based on '${name}', but the upstream is gone.\n  (use "git branch --unset-upstream" to fix this)`
  if (!u.ahead && !u.behind) return `Your branch is up to date with '${name}'.`
  if (!u.behind) return `Your branch is ahead of '${name}' by ${plural(u.ahead)}.`
  if (!u.ahead) return `Your branch is behind '${name}' by ${plural(u.behind)}, and can be fast-forwarded.\n  (use "git pull" to update your local branch)`
  return `Your branch and '${name}' have diverged,\nand have ${u.ahead} and ${u.behind} different commits each, respectively.\n  (use "git pull" if you want to integrate the remote branch with yours)`
}

/** `git status` 的长格式输出，措辞与空行位置都与真实 Git 一致。 */
export function statusLines(c: Ctx): Line[] {
  const repo = c.repo as NonNullable<Ctx['repo']>
  const st = statusOf(repo, c.folder)
  const L: Line[] = []
  L.push([{ t: st.branch ? `On branch ${st.branch}` : `HEAD detached at ${short(st.detached)}`, c: 'bold' }])

  // 空行规则以真实 Git 的输出为准（由差分测试逐字比对得出）：
  // 小节之间空一行，但第一个小节紧跟在分支行后面时不空；
  // 「No commits yet」、上游信息、合并/变基提示这几块后面各带一个空行。
  const endsBlank = () => L[L.length - 1] === ''
  const sectionGap = () => {
    if (L.length > 1 && !endsBlank()) L.push('')
  }

  const rb = repo.rebase
  if (rb) {
    L.push(`rebase in progress; onto ${short(rb.onto)}`)
    L.push(`You are currently rebasing branch '${rb.branch}' on '${short(rb.onto)}'.`)
    L.push('')
    if (st.unmerged.length) L.push('  (fix conflicts and then run "git rebase --continue")')
    if (rb.stopped) L.push('  (use "git rebase --skip" to skip this patch)')
    L.push('  (use "git rebase --abort" to check out the original branch)')
    L.push('')
  } else if (repo.merge) {
    L.push(st.unmerged.length ? 'You have unmerged paths.' : 'All conflicts fixed but you are still merging.')
    L.push('  (fix conflicts and run "git commit")')
    L.push('  (use "git merge --abort" to abort the merge)')
    L.push('')
  }
  const up = upstreamText(st)
  if (up) {
    L.push(...up.split('\n'))
    L.push('')
  }
  if (st.unborn) L.push('', 'No commits yet', '')

  if (st.unmerged.length) {
    sectionGap()
    L.push([{ t: 'Unmerged paths:', c: 'bold' }], '  (use "git add <file>..." to mark resolution)')
    for (const e of st.unmerged) L.push(entry(`${UNMERGED_LABEL[e.kind ?? 'UU']}:`, e.path, 'del', 17))
  }
  if (st.staged.length) {
    sectionGap()
    L.push([{ t: 'Changes to be committed:', c: 'bold' }])
    L.push(st.unborn ? '  (use "git rm --cached <file>..." to unstage)' : '  (use "git restore --staged <file>..." to unstage)')
    for (const e of st.staged) L.push(entry(CODE[e.code], e.code === 'R' ? `${e.from} -> ${e.path}` : e.path, 'add'))
  }
  if (st.unstaged.length) {
    sectionGap()
    L.push(
      [{ t: 'Changes not staged for commit:', c: 'bold' }],
      '  (use "git add <file>..." to update what will be committed)',
      '  (use "git restore <file>..." to discard changes in working directory)',
    )
    for (const e of st.unstaged) L.push(entry(CODE[e.code], e.path, 'del'))
  }
  if (st.untracked.length) {
    sectionGap()
    L.push([{ t: 'Untracked files:', c: 'bold' }], '  (use "git add <file>..." to include in what will be committed)')
    for (const p of st.untracked) L.push([{ t: '\t' }, { t: p, c: 'del' }])
  }
  if (st.staged.length) return L
  sectionGap()
  if (st.unstaged.length || st.unmerged.length) L.push('no changes added to commit (use "git add" and/or "git commit -a")')
  else if (st.untracked.length) L.push('nothing added to commit but untracked files present (use "git add" to track)')
  else L.push(st.unborn ? 'nothing to commit (create/copy files and use "git add" to track)' : 'nothing to commit, working tree clean')
  return L
}

/** `git log` 里每个提交上方的那几行：commit、Merge、Author、Date 和提交说明。 */
export function commitHeader(repo: NonNullable<Ctx['repo']>, oid: string, indent = ''): Line[] {
  const c = commitOf(repo, oid)
  if (!c) return []
  const L: Line[] = [[{ t: `${indent}commit ` }, { t: oid, c: 'hi' }, { t: decorationString(repo, oid), c: 'warn' }]]
  if (c.parents.length > 1) L.push({ t: `${indent}Merge: ${c.parents.map((p) => short(p)).join(' ')}`, c: 'hi' })
  L.push(`${indent}Author: ${c.author.name} <${c.author.email}>`)
  L.push(`${indent}Date:   ${fmtDate(c.author)}`)
  L.push(indent)
  for (const line of c.message.replace(/\n$/, '').split('\n')) L.push(line ? `${indent}    ${line}` : indent)
  return L
}
