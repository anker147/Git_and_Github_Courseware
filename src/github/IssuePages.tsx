import { IconPlus } from '@tabler/icons-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { cn } from '../lib/cn'
import { useStudio } from '../lib/studio-context'
import type { GhComment, GhRepo } from '../sim/types'
import { useGh } from './GithubApp'
import { Avatar, Byline, GhButton, GhLink, GhMarkdown, ItemRow, RelTime, StateLabel, TabNav, gh } from './primitives'

/** 「Open / Closed」两组计数页签，右侧是新建入口。 */
export function ListToolbar({ value, onChange, open, closed, action }: { value: 'open' | 'closed'; onChange: (value: 'open' | 'closed') => void; open: number; closed: number; action: ReactNode }) {
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3">
      <TabNav
        value={value}
        onChange={onChange}
        items={[
          { value: 'open', label: 'Open', count: open },
          { value: 'closed', label: 'Closed', count: closed },
        ]}
      />
      <span className="ml-auto">{action}</span>
    </div>
  )
}

const count = (items: Array<{ state: string }>, state: string): number => items.filter((i) => i.state === state).length

/** 一条评论或一段说明外面那层带头像的框。 */
export function CommentBox({ who, at, badge, children }: { who: string; at: number; badge?: ReactNode; children: ReactNode }) {
  const studio = useStudio()
  const { now } = useGh()
  const users = studio.sim.w.github.users
  return (
    <div className="flex gap-3">
      <Avatar login={who} users={users} size={36} />
      <div className={cn('min-w-0 flex-1 rounded-md border border-(--borderColor-default)', gh.text)}>
        <div className={cn('flex flex-wrap items-center gap-2 rounded-t-md border-b border-(--borderColor-default) bg-(--bgColor-muted) px-3 py-2 text-sm', gh.muted)}>
          <span className="font-semibold text-(--fgColor-default)">{users[who]?.name ?? who}</span>
          <span>commented</span>
          <RelTime now={now} at={at} />
          {badge}
        </div>
        <div className="px-3 py-3 text-sm">{children}</div>
      </div>
    </div>
  )
}

/** 评论输入框：按钮紧挨着输入框，没有内容时不能提交。 */
export function CommentForm({ onSubmit, label = 'Comment' }: { onSubmit: (body: string) => void; label?: string }) {
  const [body, setBody] = useState('')
  const submit = (): void => {
    if (!body.trim()) return
    onSubmit(body)
    setBody('')
  }
  return (
    <div className="flex flex-col items-start gap-2">
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        rows={3}
        aria-label="评论内容"
        placeholder="写下你的意见"
        className="w-full rounded-md border border-(--borderColor-default) bg-(--bgColor-default) px-3 py-2 text-sm text-(--fgColor-default) outline-none placeholder:text-(--fgColor-muted) focus:border-(--fgColor-accent)"
      />
      <GhButton variant="primary" small onClick={submit} disabled={!body.trim()}>
        {label}
      </GhButton>
    </div>
  )
}

export function IssuesTab() {
  const studio = useStudio()
  const { nav, now } = useGh()
  const issues = studio.currentRepo().issues
  const shown = issues.filter((i) => i.state === studio.view.issues)
  return (
    <>
      <ListToolbar
        value={studio.view.issues}
        onChange={(issues) => nav({ issues })}
        open={count(issues, 'open')}
        closed={count(issues, 'closed')}
        action={
          <GhLink onClick={() => nav({ page: 'issue-new' })}>
            <IconPlus className="size-3.5" />
            New issue
          </GhLink>
        }
      />
      <div className={cn(gh.panel, gh.text)}>
        {shown.length ? (
          <ul>
            {shown.map((issue) => (
              <ItemRow
                key={issue.number}
                kind="issue"
                state={issue.state}
                number={issue.number}
                title={issue.title}
                meta={<Byline now={now} verb="opened" at={issue.at} who={issue.author} />}
                onClick={() => nav({ page: 'issue', issue: issue.number })}
              />
            ))}
          </ul>
        ) : (
          <p className={cn('px-4 py-8 text-center text-sm', gh.muted)}>
            {issues.length ? '这一组里没有议题。' : '还没有议题。议题用来记录一个待办或者一个问题，点右上角的 New issue 新建。'}
          </p>
        )}
      </div>
    </>
  )
}

export function IssueNewPage() {
  const studio = useStudio()
  const { nav } = useGh()
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const submit = (e: FormEvent): void => {
    e.preventDefault()
    if (!title.trim()) return
    studio.ghNewIssue(title, body)
  }
  return (
    <form onSubmit={submit} className="mx-auto flex max-w-[760px] flex-col gap-4">
      <h1 className="text-2xl font-semibold">New issue</h1>
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Title</span>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="用一句话说清楚要解决什么"
          spellCheck={false}
          className="h-8 rounded-md border border-(--borderColor-default) bg-(--bgColor-default) px-3 text-sm text-(--fgColor-default) outline-none placeholder:text-(--fgColor-muted) focus:border-(--fgColor-accent)"
        />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Description</span>
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={6}
          placeholder="Leave a comment"
          className="rounded-md border border-(--borderColor-default) bg-(--bgColor-default) px-3 py-2 text-sm text-(--fgColor-default) outline-none placeholder:text-(--fgColor-muted) focus:border-(--fgColor-accent)"
        />
      </label>
      <div className="flex justify-end gap-2 border-t border-(--borderColor-default) pt-4">
        <GhButton onClick={() => nav({ page: 'repo', tab: 'issues' })}>Cancel</GhButton>
        <GhButton type="submit" variant="primary" disabled={!title.trim()}>
          Create issue
        </GhButton>
      </div>
    </form>
  )
}

/** 议题详情：说明、评论、关闭和重新打开。 */
export function IssuePage({ repo }: { repo: GhRepo }) {
  const studio = useStudio()
  const { nav, now } = useGh()
  const issue = repo.issues.find((i) => i.number === studio.view.issue)
  if (!issue) {
    return (
      <div className={cn('px-6 py-10 text-center', gh.box)}>
        <h2 className="text-base font-semibold">这个议题不存在</h2>
        <GhButton className="mt-4" onClick={() => nav({ page: 'repo', tab: 'issues' })}>
          Back to issues
        </GhButton>
      </div>
    )
  }
  return (
    <div className="flex max-w-[860px] flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold break-words">
          {issue.title} <span className={cn('font-normal', gh.muted)}>#{issue.number}</span>
        </h1>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <StateLabel state={issue.state} />
          <span className={cn('flex items-center gap-1.5', gh.muted)}>
            <Avatar login={issue.author} users={studio.sim.w.github.users} size={18} />
            <b className="text-(--fgColor-default)">{issue.author}</b> opened this issue <RelTime now={now} at={issue.at} />
          </span>
        </div>
      </div>
      <CommentBox who={issue.author} at={issue.at}>
        {issue.body ? <GhMarkdown text={issue.body} /> : <p className={gh.muted}>No description provided.</p>}
      </CommentBox>
      {issue.comments.map((c: GhComment) => (
        <CommentBox key={c.id} who={c.author} at={c.at}>
          <GhMarkdown text={c.body} />
        </CommentBox>
      ))}
      <CommentForm onSubmit={(body) => studio.ghComment('issue', issue.number, body)} />
      <div className="flex justify-end border-t border-(--borderColor-default) pt-4">
        <GhButton variant={issue.state === 'open' ? 'danger' : 'default'} onClick={() => studio.ghToggleIssue(issue.number)}>
          {issue.state === 'open' ? 'Close issue' : 'Reopen issue'}
        </GhButton>
      </div>
    </div>
  )
}
