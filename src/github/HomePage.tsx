import { IconBook, IconFlag, IconGitCommit, IconGitMerge, IconGitPullRequest, IconLock } from '@tabler/icons-react'
import type { ReactNode } from 'react'
import { cn } from '../lib/cn'
import { useStudio } from '../lib/studio-context'
import { ghCommits } from '../sim/github'
import { commitOf, firstLine } from '../sim/objects'
import type { GithubState, GhRepo } from '../sim/types'
import { useGh } from './GithubApp'
import { loginOf } from './model'
import { Avatar, Blankslate, GhButton, gh, RelTime } from './primitives'

const HEADS = 'refs/heads/'

interface FeedItem {
  at: number
  who: string
  kind: 'repo' | 'commit' | 'pull' | 'merge' | 'issue'
  what: string
  target: string
  detail?: string
}

const KIND_ICON = { repo: IconBook, commit: IconGitCommit, pull: IconGitPullRequest, merge: IconGitMerge, issue: IconFlag } as const

/** 把仓库、提交、PR、议题的变化整理成一份时间线，从新到旧。 */
function feedOf(repos: GhRepo[], users: GithubState['users'], me: string): FeedItem[] {
  const items: FeedItem[] = []
  const seen = new Set<string>()
  for (const repo of repos) {
    const target = `${repo.owner}/${repo.name}`
    items.push({ at: repo.at, who: repo.owner, kind: 'repo', what: 'created repository', target })
    for (const [ref, tip] of Object.entries(repo.refs)) {
      if (!tip || !ref.startsWith(HEADS)) continue
      for (const oid of ghCommits(repo, ref.slice(HEADS.length))) {
        if (seen.has(oid)) continue
        seen.add(oid)
        const c = commitOf(repo, oid)
        if (!c) continue
        items.push({ at: c.committer.time, who: loginOf(users, me, c), kind: 'commit', what: `pushed to ${ref.slice(HEADS.length)} in`, target, detail: firstLine(c.message) })
      }
    }
    for (const pull of repo.pulls) {
      items.push({ at: pull.at, who: pull.author, kind: 'pull', what: `opened pull request #${pull.number} in`, target, detail: pull.title })
      if (pull.mergedAt) items.push({ at: pull.mergedAt, who: me, kind: 'merge', what: `merged pull request #${pull.number} in`, target })
    }
    for (const issue of repo.issues) items.push({ at: issue.at, who: issue.author, kind: 'issue', what: `opened issue #${issue.number} in`, target, detail: issue.title })
  }
  return items.sort((a, b) => b.at - a.at)
}

/** GitHub 首页：左边是我能看到的仓库，右边是最近动态。 */
export function HomePage({ query }: { query: string }) {
  const studio = useStudio()
  const { nav, me, now } = useGh()
  const users = studio.sim.w.github.users
  const repos = Object.values(studio.sim.w.github.repos)
    .filter((r) => r.owner === me || r.collaborators.includes(me))
    .filter((r) => !query || `${r.owner}/${r.name}`.toLowerCase().includes(query))
    .sort((a, b) => b.pushedAt - a.pushedAt || b.at - a.at)
  const feed = feedOf(repos, users, me)
  const open = (target: string): void => nav({ page: 'repo', repo: target, tab: 'code', pull: null, branch: null })

  const row = (item: FeedItem, i: number): ReactNode => {
    const Icon = KIND_ICON[item.kind]
    return (
      <li key={i}>
        <button
          type="button"
          onClick={() => open(item.target)}
          className="flex w-full cursor-pointer items-start gap-3 rounded-md border-b border-(--borderColor-default) px-2 py-3 text-left transition-colors duration-150 last:border-b-0 hover:bg-(--bgColor-muted)"
        >
          <Avatar login={item.who} users={users} size={28} />
          <span className="min-w-0 flex-1 text-sm leading-5">
            <span className="flex flex-wrap items-center gap-1.5">
              <Icon className="size-3.5 text-(--fgColor-muted)" />
              <span className="font-semibold">{users[item.who]?.name ?? item.who}</span>
              <span className="text-(--fgColor-muted)">{item.what}</span>
              <span className="font-semibold text-(--fgColor-accent)">{item.target}</span>
            </span>
            {item.detail ? <span className="mt-0.5 block truncate text-(--fgColor-muted)">{item.detail}</span> : null}
          </span>
          <RelTime now={now} at={item.at} />
        </button>
      </li>
    )
  }

  return (
    <div className="grid grid-cols-[300px_minmax(0,1fr)] gap-6">
      <aside>
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Top repositories</h2>
          <GhButton small variant="primary" onClick={() => nav({ page: 'new', repo: null })}>
            New
          </GhButton>
        </div>
        <ul className="mt-3 flex flex-col gap-0.5">
          {repos.map((repo) => (
            <li key={`${repo.owner}/${repo.name}`}>
              <button
                type="button"
                onClick={() => open(`${repo.owner}/${repo.name}`)}
                className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors duration-150 hover:bg-(--bgColor-muted)"
              >
                <Avatar login={repo.owner} users={users} size={20} />
                <span className={cn('min-w-0 flex-1 truncate font-semibold', gh.accent)}>
                  {repo.owner}/{repo.name}
                </span>
                {repo.isPrivate ? <IconLock className="size-3.5 shrink-0 text-(--fgColor-muted)" /> : null}
              </button>
            </li>
          ))}
        </ul>
        {repos.length ? null : <p className={cn('mt-3 px-2 text-sm', gh.muted)}>{query ? '没有名字匹配的仓库。' : '还没有仓库。'}</p>}
      </aside>
      <section>
        <h2 className="text-sm font-semibold">Recent activity</h2>
        <ul className="mt-3 flex flex-col">{feed.slice(0, 14).map(row)}</ul>
        {feed.length ? null : (
          <div className="mt-3">
            <Blankslate
              icon={<IconBook className="size-8" />}
              title="Welcome to GitHub"
              hint="一个仓库存放一个项目的全部历史。先在这里建一个空仓库，再把本地的提交推上来。"
              action={
                <GhButton variant="primary" onClick={() => nav({ page: 'new', repo: null })}>
                  Create your first repository
                </GhButton>
              }
            />
          </div>
        )}
      </section>
    </div>
  )
}
