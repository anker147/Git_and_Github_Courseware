import { IconArrowLeft, IconCheck, IconCircleCheck, IconCircleDot, IconGitBranch, IconGitCommit, IconGitMerge, IconGitPullRequest, IconPlus, IconX } from '@tabler/icons-react'
import { useState, type ReactNode } from 'react'
import { Button, Modal } from '../components/ui'
import { cn } from '../lib/cn'
import { useStudio } from '../lib/studio-context'
import { DiffList } from '../views/DiffView'
import { GhError, ghBranches, ghPrCommits, ghPrFiles, ghPrMergeable, ghTip, type MergeStrategy } from '../sim/github'
import { commitOf, firstLine } from '../sim/objects'
import type { Commit, GhComment, GhPull, GhRepo, GhReviewState } from '../sim/types'
import { useGh } from './GithubApp'
import { CommentBox, CommentForm, ListToolbar } from './IssuePages'
import { loginOf, prCandidates } from './model'
import { Avatar, Blankslate, Byline, GhButton, GhLink, GhMarkdown, GhSelect, ItemRow, RelTime, StateLabel, TabNav, gh } from './primitives'

const STRATEGY_LABEL: Record<MergeStrategy, string> = {
  merge: 'Merge pull request',
  squash: 'Squash and merge',
  rebase: 'Rebase and merge',
}

/** 一个只在试算时存在的 PR：比较页面还没有真正的 PR，却要算出它会有哪些提交和文件。 */
function probe(key: string, me: string, base: string, head: string): GhPull {
  return { number: 0, title: '', body: '', author: me, headRepo: key, headRef: head, baseRepo: key, baseRef: base, state: 'open', at: 0, comments: [], reviews: [], checks: 'pending' }
}

function ReviewBadge({ state }: { state: GhReviewState }) {
  const approved = state === 'APPROVED'
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap"
      style={approved ? { background: 'var(--bgColor-open-muted)', borderColor: 'var(--borderColor-open-muted)', color: 'var(--fgColor-open)' } : { background: 'var(--bgColor-closed-muted)', borderColor: 'var(--borderColor-closed-muted)', color: 'var(--fgColor-closed)' }}
    >
      {approved ? <IconCheck className="size-3" /> : <IconX className="size-3" />}
      {approved ? 'Approved' : 'Changes requested'}
    </span>
  )
}

function BranchLabel({ branch }: { branch: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-(--borderColor-default) px-2 py-0.5 text-xs font-medium">
      <IconGitBranch className="size-3" />
      {branch}
    </span>
  )
}

export function PullsTab({ repo }: { repo: GhRepo }) {
  const studio = useStudio()
  const { nav, now } = useGh()
  const pulls = repo.pulls
  const open = pulls.filter((p) => p.state === 'open').length
  const shown = pulls.filter((p) => (studio.view.pulls === 'open' ? p.state === 'open' : p.state !== 'open'))
  const candidate = prCandidates(repo)[0]
  return (
    <>
      <ListToolbar
        value={studio.view.pulls}
        onChange={(pulls) => nav({ pulls })}
        open={open}
        closed={pulls.length - open}
        action={
          <GhLink onClick={() => nav({ page: 'compare', base: repo.defaultBranch, compare: candidate ?? '' })}>
            <IconPlus className="size-3.5" />
            New pull request
          </GhLink>
        }
      />
      <div className={cn(gh.panel, gh.text)}>
        {shown.length ? (
          <ul>
            {shown.map((pull) => (
              <ItemRow
                key={pull.number}
                kind="pull"
                state={pull.state}
                number={pull.number}
                title={pull.title}
                meta={<Byline now={now} verb="opened" at={pull.at} who={pull.author} />}
                onClick={() => nav({ page: 'pull', pull: pull.number, tab: 'code' })}
              />
            ))}
          </ul>
        ) : (
          <p className={cn('px-4 py-8 text-center text-sm', gh.muted)}>
            {pulls.length ? '这一组里没有 PR。' : '还没有 Pull Request。把一条分支 push 上来，再点 New pull request 把它并进主干。'}
          </p>
        )}
      </div>
    </>
  )
}

/** 比较两个分支：列出会进入 PR 的提交和文件，确认后发起 PR。 */
export function ComparePage({ repo }: { repo: GhRepo }) {
  const studio = useStudio()
  const { nav, me, now } = useGh()
  const w = studio.sim.w
  const key = `${repo.owner}/${repo.name}`
  const users = w.github.users
  const branches = ghBranches(repo)
  const base = branches.includes(studio.view.base) ? studio.view.base : repo.defaultBranch
  const compare = branches.includes(studio.view.compare) ? studio.view.compare : (branches.find((b) => b !== base) ?? base)
  const comparable = compare !== base && !!ghTip(repo, compare) && !!ghTip(repo, base)
  const draft = comparable ? ghPrCommits(w, probe(key, me, base, compare)) : []
  const files = comparable ? ghPrFiles(w, probe(key, me, base, compare)) : []
  const totals = files.reduce((acc, f) => ({ add: acc.add + f.add, del: acc.del + f.del }), { add: 0, del: 0 })
  const [form, setForm] = useState(false)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [error, setError] = useState<string | null>(null)

  const openForm = (): void => {
    setTitle(firstLine((commitOf(repo, draft[0] as string) as Commit).message))
    setError(null)
    setForm(true)
  }
  const create = (): void => {
    try {
      studio.ghCreatePull(title, body)
    } catch (err) {
      setError(err instanceof GhError ? err.message : '没有创建成功，请再试一次')
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold">Comparing changes</h1>
        <p className={cn('mt-1 text-sm', gh.muted)}>Choose two branches to see what's changed, then open a pull request.</p>
      </div>
      <div className={cn('flex flex-wrap items-center gap-3 text-sm', gh.text)}>
        <label className="flex items-center gap-2">
          <span className={gh.muted}>base</span>
          <GhSelect value={base} onChange={(value) => nav({ base: value })} items={branches.map((b) => ({ value: b, label: b }))} label="base branch" />
        </label>
        <IconArrowLeft className="size-4 text-(--fgColor-muted)" />
        <label className="flex items-center gap-2">
          <span className={gh.muted}>compare</span>
          <GhSelect value={compare} onChange={(value) => nav({ compare: value })} items={branches.map((b) => ({ value: b, label: b }))} label="compare branch" />
        </label>
        <GhButton variant="primary" className="ml-auto" disabled={!draft.length} onClick={openForm}>
          Create pull request
        </GhButton>
      </div>

      {form ? (
        <div className={cn('flex flex-col gap-3 p-4', gh.box)}>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Title</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              spellCheck={false}
              className="h-8 rounded-md border border-(--borderColor-default) bg-(--bgColor-default) px-3 text-sm text-(--fgColor-default) outline-none focus:border-(--fgColor-accent)"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Description</span>
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={4}
              placeholder="说明这次改动解决了什么问题，方便别人评审"
              className="rounded-md border border-(--borderColor-default) bg-(--bgColor-default) px-3 py-2 text-sm text-(--fgColor-default) outline-none placeholder:text-(--fgColor-muted) focus:border-(--fgColor-accent)"
            />
          </label>
          {error ? (
            <p role="alert" className="text-xs text-(--fgColor-danger)">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2 border-t border-(--borderColor-default) pt-3">
            <GhButton onClick={() => setForm(false)}>Cancel</GhButton>
            <GhButton variant="primary" onClick={create} disabled={!title.trim()}>
              Create pull request
            </GhButton>
          </div>
        </div>
      ) : null}

      {draft.length ? (
        <>
          <p className={cn('flex flex-wrap items-center gap-4 border-b border-(--borderColor-default) pb-3 text-sm', gh.muted)}>
            <span>
              <b className="text-(--fgColor-default)">{draft.length}</b> {draft.length === 1 ? 'commit' : 'commits'}
            </span>
            <span>
              <b className="text-(--fgColor-default)">{files.length}</b> files changed
            </span>
            <span className="text-(--fgColor-success) tabular-nums">+{totals.add}</span>
            <span className="text-(--fgColor-danger) tabular-nums">-{totals.del}</span>
          </p>
          <section>
            <h2 className="text-sm font-semibold">{draft.length} Commits</h2>
            <div className={cn('mt-2 rounded-md border border-(--borderColor-default)', gh.text)}>
              {draft.map((oid) => {
                const c = commitOf(repo, oid) as Commit
                const who = loginOf(users, me, c)
                return (
                  <div key={oid} className="flex items-center gap-3 border-b border-(--borderColor-default) px-4 py-2.5 text-sm last:border-b-0">
                    <Avatar login={who} users={users} size={24} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{firstLine(c.message)}</span>
                      <span className="text-xs text-(--fgColor-muted)">
                        <span className="font-mono text-(--fgColor-accent)">{oid.slice(0, 7)}</span> authored <RelTime now={now} at={c.author.time} />
                      </span>
                    </span>
                    <IconCircleCheck className="size-3.5 shrink-0 text-(--fgColor-success)" />
                  </div>
                )
              })}
            </div>
          </section>
          <section>
            <h2 className="text-sm font-semibold">{files.length} Files changed</h2>
            <div className="mt-2">
              <DiffList fds={files} />
            </div>
          </section>
        </>
      ) : (
        <Blankslate
          icon={<IconGitMerge className="size-8" />}
          title="There isn't anything to compare."
          hint={branches.length < 2 ? `${repo.owner}/${repo.name} 现在只有 ${base} 一条分支。先在终端里建分支、提交并 git push -u origin <分支名>。` : `${base} 已经包含了 ${compare} 的全部提交。换一个 compare 分支试试。`}
        />
      )}
    </div>
  )
}

/** PR 详情：对话、提交、改动的文件，以及评审和合并。 */
export function PullPage({ repo }: { repo: GhRepo }) {
  const studio = useStudio()
  const { nav, me, now } = useGh()
  const w = studio.sim.w
  const users = w.github.users
  const [strategy, setStrategy] = useState<MergeStrategy>('merge')
  const [confirm, setConfirm] = useState<'merge' | 'close' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [doomed, setDoomed] = useState(false)
  const pull = repo.pulls.find((p) => p.number === studio.view.pull)
  if (!pull) {
    return (
      <div className={cn('px-6 py-10 text-center', gh.box)}>
        <h2 className="text-base font-semibold">这个 PR 不存在</h2>
        <GhButton className="mt-4" onClick={() => nav({ page: 'repo', tab: 'pulls' })}>
          Back to pull requests
        </GhButton>
      </div>
    )
  }

  const commits = ghPrCommits(w, pull)
  const files = ghPrFiles(w, pull)
  const mergeable = ghPrMergeable(w, pull)
  const canMerge = pull.state === 'open' && mergeable && pull.checks === 'pass'
  const branchExists = !!ghTip(repo, pull.headRef)
  const tab = studio.view.tab === 'commits' || studio.view.tab === 'files' ? studio.view.tab : 'code'

  const run = (action: () => void): void => {
    try {
      action()
      setConfirm(null)
    } catch (err) {
      setError(err instanceof GhError ? err.message : '操作没有成功，请再试一次')
      setConfirm(null)
    }
  }
  const badgeFor = (c: GhComment): ReactNode => {
    const review = pull.reviews.find((r) => r.author === c.author && r.body === c.body)
    return review && review.state !== 'COMMENTED' ? <ReviewBadge state={review.state} /> : undefined
  }

  const conversation = (
    <div className="mt-4 flex flex-col gap-5">
      <CommentBox who={pull.author} at={pull.at}>
        {pull.body ? <GhMarkdown text={pull.body} /> : <p className={gh.muted}>No description provided.</p>}
      </CommentBox>
      <div className={cn('rounded-md border px-4 py-3 text-sm', pull.checks === 'pass' ? 'border-(--borderColor-success-muted)' : 'border-(--borderColor-default)', gh.text)}>
        <span className="flex items-center gap-2">
          {pull.checks === 'pass' ? (
            <IconCircleCheck className="size-4 text-(--fgColor-success)" />
          ) : (
            <IconCircleDot className="size-4 text-(--fgColor-attention)" />
          )}
          <span>
            {pull.checks === 'pass' ? 'All checks have passed' : pull.checks === 'fail' ? 'Some checks were not successful' : 'Waiting for checks to finish'}
          </span>
          <span className={gh.muted}>build (pull_request)</span>
        </span>
      </div>
      {pull.comments.map((c) => (
        <CommentBox key={c.id} who={c.author} at={c.at} badge={badgeFor(c)}>
          <GhMarkdown text={c.body} />
        </CommentBox>
      ))}
      {pull.state === 'open' ? <CommentForm onSubmit={(body) => studio.ghComment('pull', pull.number, body)} /> : null}

      {pull.state === 'open' ? (
        <div className={cn('rounded-md border border-(--borderColor-default)', gh.text)}>
          <div className={cn('flex items-center gap-2 border-b border-(--borderColor-default) px-4 py-3 text-sm', gh.muted)}>
            <IconGitMerge className="size-4 shrink-0" />
            <span className={mergeable ? 'text-(--fgColor-success)' : 'text-(--fgColor-danger)'}>
              {mergeable ? 'This branch has no conflicts with the base branch.' : 'This branch has conflicts with the base branch.'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 px-4 py-3">
            <GhSelect
              value={strategy}
              onChange={setStrategy}
              label="合并方式"
              items={[
                { value: 'merge', label: 'Create a merge commit', hint: '保留分支上的每一次提交，另加一个合并提交' },
                { value: 'squash', label: 'Squash and merge', hint: '把分支上的提交压成一个' },
                { value: 'rebase', label: 'Rebase and merge', hint: '提交依次接在主干后面，不产生合并提交' },
              ]}
            />
            <GhButton variant="primary" disabled={!canMerge} onClick={() => (confirm === 'merge' ? run(() => studio.ghMerge(strategy)) : setConfirm('merge'))}>
              {confirm === 'merge' ? 'Confirm merge' : STRATEGY_LABEL[strategy]}
            </GhButton>
            <GhButton variant="danger" onClick={() => (confirm === 'close' ? run(() => studio.ghClosePull()) : setConfirm('close'))}>
              {confirm === 'close' ? 'Confirm close' : 'Close pull request'}
            </GhButton>
            {confirm ? (
              <GhButton onClick={() => setConfirm(null)}>Cancel</GhButton>
            ) : null}
            {error ? (
              <span role="alert" className="text-xs text-(--fgColor-danger)">
                {error}
              </span>
            ) : null}
          </div>
          {!canMerge ? (
            <p className={cn('px-4 pb-3 text-xs', gh.muted)}>自动检查通过（PR 建好几秒后）并且没有冲突时才能合并。</p>
          ) : null}
        </div>
      ) : null}

      {pull.state === 'merged' ? (
        <div className="rounded-md border border-(--borderColor-done-muted) bg-(--bgColor-done-muted) px-4 py-3 text-sm">
          <p className="flex items-center gap-2 font-semibold text-(--fgColor-done)">
            <IconGitMerge className="size-4" />
            Pull request successfully merged and closed
          </p>
          <p className="mt-1 text-(--fgColor-muted)">
            {pull.headRef} 的提交已经进入 {pull.baseRef}。回到终端执行 git switch {pull.baseRef} 和 git pull，结果就会出现在本地。
          </p>
          {branchExists ? (
            <GhButton className="mt-3" onClick={() => setDoomed(true)}>
              Delete branch
            </GhButton>
          ) : null}
        </div>
      ) : null}
      {pull.state === 'closed' ? <p className={cn('text-sm', gh.muted)}>这个 PR 已经关闭，分支上的提交没有并入 {pull.baseRef}。</p> : null}
    </div>
  )

  const commitList = (
    <div className={cn(gh.panel, gh.text)}>
      {commits.length ? (
        commits.map((oid) => {
          const c = commitOf(repo, oid) as Commit
          const who = loginOf(users, me, c)
          return (
            <div key={oid} className="flex items-center gap-3 border-b border-(--borderColor-default) px-4 py-3 last:border-b-0">
              <Avatar login={who} users={users} size={28} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{firstLine(c.message)}</span>
                <span className="text-xs text-(--fgColor-muted)">
                  <span className="font-mono text-(--fgColor-accent)">{oid.slice(0, 7)}</span> {users[who]?.name ?? who} committed <RelTime now={now} at={c.committer.time} />
                </span>
              </span>
              <IconCircleCheck className="size-3.5 shrink-0 text-(--fgColor-success)" />
            </div>
          )
        })
      ) : (
        <p className={cn('px-4 py-8 text-center text-sm', gh.muted)}>没有提交。</p>
      )}
    </div>
  )

  const fileList = files.length ? (
    <div className="mt-4">
      <DiffList fds={files} />
    </div>
  ) : (
    <p className={cn('mt-4 text-sm', gh.muted)}>这个 PR 没有改动任何文件。</p>
  )

  return (
    <div>
      <div className={cn('flex items-center gap-1 font-mono text-sm', gh.muted)}>
        <GhLink onClick={() => nav({ page: 'repo', tab: 'code', pull: null })}>
          {repo.owner}/{repo.name}
        </GhLink>
        <IconGitPullRequest className="mx-1 size-3.5" />
        <span>{pull.number}</span>
      </div>
      <h1 className="mt-2 flex flex-wrap items-center gap-3 text-2xl font-semibold">
        <StateLabel state={pull.state} />
        <span className="break-words">{pull.title}</span>
        <span className={cn('font-normal', gh.muted)}>#{pull.number}</span>
      </h1>
      <div className={cn('mt-3 flex flex-wrap items-center gap-3 text-sm', gh.muted)}>
        <span className="flex items-center gap-2">
          <Avatar login={pull.author} users={users} size={24} />
          <span>
            <b className="text-(--fgColor-default)">{pull.author}</b> wants to merge {commits.length} {commits.length === 1 ? 'commit' : 'commits'} into <b className="text-(--fgColor-default)">{pull.baseRef}</b> from{' '}
            <b className="text-(--fgColor-default)">{pull.headRef}</b>
          </span>
        </span>
        <span className="ml-auto flex items-center gap-1.5">
          <BranchLabel branch={pull.baseRef} />
          <IconArrowLeft className="size-3.5" />
          <BranchLabel branch={pull.headRef} />
        </span>
      </div>

      <TabNav
        value={tab}
        onChange={(value) => nav({ tab: value })}
        items={[
          { value: 'code', label: 'Conversation', icon: <IconGitCommit className="size-3.5" /> },
          { value: 'commits', label: 'Commits', count: commits.length },
          { value: 'files', label: 'Files changed', count: files.length },
        ]}
      />
      {tab === 'code' ? conversation : tab === 'commits' ? commitList : fileList}

      <Modal
        danger
        open={doomed}
        onOpenChange={(open) => !open && setDoomed(false)}
        title={`删除远程分支 ${pull.headRef}？`}
        description="分支已经合并进主干，删掉它不会丢失任何提交。本地的同名分支不受影响。"
        footer={
          <>
            <Button onClick={() => setDoomed(false)}>取消</Button>
            <Button
              variant="primary"
              onClick={() => {
                studio.ghDeleteBranch(pull.headRef)
                setDoomed(false)
              }}
            >
              删除
            </Button>
          </>
        }
      />
    </div>
  )
}
