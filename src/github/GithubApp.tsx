import { siGithub } from 'simple-icons'
import { IconArrowLeft, IconArrowRight, IconLock, IconPlus, IconRefresh, IconSearch, IconX } from '@tabler/icons-react'
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { cn } from '../lib/cn'
import { useStudio } from '../lib/studio-context'
import { ghKey } from '../sim/github'
import type { GhView } from '../sim/studio'
import type { GhRepo } from '../sim/types'
import { HomePage } from './HomePage'
import { IssueNewPage, IssuePage, IssuesTab } from './IssuePages'
import { Avatar, GhButton, gh } from './primitives'
import { ComparePage, PullPage, PullsTab } from './PullPages'
import { BranchesTab, CommitsTab, NewRepoPage, RepoCodeTab, RepoHeader, TagsTab } from './RepoPages'

interface GhEnv {
  /** 页面内跳转，会进入浏览器的后退和前进历史 */
  nav: (view: Partial<GhView>) => void
  me: string
  now: number
}

const GhCtx = createContext<GhEnv | null>(null)

export const useGh = (): GhEnv => {
  const env = useContext(GhCtx)
  if (!env) throw new Error('useGh 只能在模拟 GitHub 的页面里使用')
  return env
}

const signature = (view: GhView): string => JSON.stringify(view)

/** 地址栏里显示的网址，学习者可以直接选中复制。 */
function addressOf(view: GhView, repo: GhRepo | null): string {
  if (view.page === 'home') return 'https://github.com/'
  if (view.page === 'new') return 'https://github.com/new'
  if (!repo) return 'https://github.com/'
  const base = `https://github.com/${repo.owner}/${repo.name}`
  const branch = view.branch ?? repo.defaultBranch
  switch (view.page) {
    case 'pull':
      return `${base}/pull/${view.pull}`
    case 'compare':
      return `${base}/compare/${view.base}...${view.compare}`
    case 'issue-new':
      return `${base}/issues/new`
    case 'issue':
      return `${base}/issues/${view.issue}`
    default:
      break
  }
  switch (view.tab) {
    case 'commits':
      return `${base}/commits/${branch}`
    case 'branches':
      return `${base}/branches`
    case 'tags':
      return `${base}/tags`
    case 'issues':
      return `${base}/issues`
    case 'pulls':
      return `${base}/pulls`
    default:
      return `${base}/tree/${branch}`
  }
}

function NavButton({ label, disabled, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-(--fgColor-default) transition-colors duration-150 hover:bg-(--control-transparent-bgColor-hover) disabled:cursor-not-allowed disabled:opacity-40"
    >
      {children}
    </button>
  )
}

/** 模拟的 GitHub 网站：外面是一层浏览器窗口，里面按真实的页面结构渲染。 */
export function GithubApp() {
  const studio = useStudio()
  const view = studio.view
  const me = studio.sim.w.github.me
  const now = studio.sim.now()
  const repo = view.repo ? (studio.sim.w.github.repos[view.repo] ?? null) : null
  const [query, setQuery] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)

  // 浏览器风格的后退和前进：记录页面位置的变化，后退和前进本身不算新的历史
  const [hist, setHist] = useState<{ back: string[]; forward: string[] }>({ back: [], forward: [] })
  const last = useRef(signature(view))
  const jumping = useRef(false)
  useEffect(() => {
    const current = signature(view)
    if (current === last.current) return
    const previous = last.current
    last.current = current
    if (jumping.current) {
      jumping.current = false
      return
    }
    setHist((h) => ({ back: [...h.back, previous], forward: [] }))
  }, [view])

  const jump = (target: string): void => {
    jumping.current = true
    studio.go(JSON.parse(target) as GhView)
  }
  const back = (): void => {
    const previous = hist.back.at(-1)
    if (!previous) return
    setHist((h) => ({ back: h.back.slice(0, -1), forward: [last.current, ...h.forward] }))
    jump(previous)
  }
  const forward = (): void => {
    const next = hist.forward[0]
    if (!next) return
    setHist((h) => ({ back: [...h.back, last.current], forward: h.forward.slice(1) }))
    jump(next)
  }

  const nav = (next: Partial<GhView>): void => {
    setQuery('')
    studio.go(next)
  }

  // 和 GitHub 一样，按 / 直接聚焦搜索框
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      if (e.key === '/' && !typing) {
        e.preventDefault()
        searchRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const env: GhEnv = { nav, me, now }

  let page: ReactNode
  if (view.page === 'home') {
    page = <HomePage query={query.trim().toLowerCase()} />
  } else if (view.page === 'new') {
    page = <NewRepoPage />
  } else if (!repo) {
    page = (
      <div className={cn('px-6 py-10 text-center', gh.box)}>
        <h2 className="text-base font-semibold">这个仓库不存在了</h2>
        <p className={cn('mt-1 text-sm', gh.muted)}>回到首页重新选一个仓库。</p>
        <GhButton className="mt-4" onClick={() => nav({ page: 'home', repo: null })}>
          Back to GitHub
        </GhButton>
      </div>
    )
  } else {
    const key = ghKey(repo.owner, repo.name)
    const current = view.branch ?? repo.defaultBranch
    if (view.page === 'pull') page = <PullPage repo={repo} />
    else if (view.page === 'compare') page = <ComparePage repo={repo} />
    else if (view.page === 'issue-new') page = <IssueNewPage />
    else if (view.page === 'issue') page = <IssuePage repo={repo} />
    else
      page = (
        <>
          <RepoHeader repo={repo} />
          {view.tab === 'commits' ? (
            <CommitsTab repo={repo} branch={current} />
          ) : view.tab === 'branches' ? (
            <BranchesTab repo={repo} />
          ) : view.tab === 'tags' ? (
            <TagsTab repo={repo} />
          ) : view.tab === 'issues' ? (
            <IssuesTab />
          ) : view.tab === 'pulls' ? (
            <PullsTab repo={repo} />
          ) : (
            <RepoCodeTab key={`${key}:${current}`} repo={repo} branch={current} />
          )}
        </>
      )
  }

  return (
    <GhCtx.Provider value={env}>
      <div data-color-mode="dark" data-dark-theme="dark" className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-line bg-(--bgColor-default) text-(--fgColor-default)">
        <div className="flex shrink-0 items-center gap-1 border-b border-(--borderColor-default) bg-(--bgColor-muted) px-3 py-1.5">
          <NavButton label="后退" disabled={!hist.back.length} onClick={back}>
            <IconArrowLeft className="size-4" />
          </NavButton>
          <NavButton label="前进" disabled={!hist.forward.length} onClick={forward}>
            <IconArrowRight className="size-4" />
          </NavButton>
          <NavButton label="刷新" onClick={() => studio.tick()}>
            <IconRefresh className="size-4" />
          </NavButton>
          <div className="mx-2 flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md border border-(--borderColor-default) bg-(--bgColor-default) px-3">
            <IconLock className="size-3.5 shrink-0 text-(--fgColor-success)" />
            <input
              readOnly
              value={addressOf(view, repo)}
              aria-label="地址栏"
              onFocus={(e) => e.currentTarget.select()}
              className="min-w-0 flex-1 bg-transparent font-mono text-xs text-(--fgColor-default) outline-none"
              spellCheck={false}
            />
            <span className="shrink-0 rounded-full bg-(--bgColor-neutral-muted) px-2 py-0.5 text-xs text-(--fgColor-muted)">模拟站点</span>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <header className="border-b border-(--borderColor-default) px-6 py-3">
            <div className="mx-auto flex max-w-[1180px] items-center gap-4">
              <button
                type="button"
                aria-label="GitHub 首页"
                onClick={() => nav({ page: 'home', repo: null })}
                className="cursor-pointer text-(--fgColor-default) transition-colors duration-150 hover:text-(--fgColor-muted)"
              >
                <svg viewBox="0 0 24 24" className="size-8" fill="currentColor" aria-hidden="true">
                  <path d={siGithub.path} />
                </svg>
              </button>
              <div className="ml-auto flex items-center gap-3">
                <div className="flex h-8 w-60 items-center gap-2 rounded-md border border-(--borderColor-default) px-3 focus-within:border-(--fgColor-accent)">
                  <IconSearch className="size-3.5 shrink-0 text-(--fgColor-muted)" />
                  <input
                    ref={searchRef}
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value)
                      if (studio.view.page !== 'home') studio.go({ page: 'home', repo: null })
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        setQuery('')
                        e.currentTarget.blur()
                      }
                    }}
                    placeholder="Find a repository"
                    aria-label="搜索仓库"
                    spellCheck={false}
                    className="min-w-0 flex-1 bg-transparent text-sm text-(--fgColor-default) outline-none placeholder:text-(--fgColor-muted)"
                  />
                  {query ? (
                    <button type="button" aria-label="清空搜索" onClick={() => setQuery('')} className="cursor-pointer text-(--fgColor-muted) hover:text-(--fgColor-default)">
                      <IconX className="size-3.5" />
                    </button>
                  ) : null}
                </div>
                <GhButton onClick={() => nav({ page: 'new', repo: null })} title="New repository" aria-label="新建仓库" className="w-8 px-0">
                  <IconPlus className="size-4" />
                </GhButton>
                <Avatar login={me} users={studio.sim.w.github.users} size={32} />
              </div>
            </div>
          </header>
          <main className="mx-auto w-full max-w-[1180px] px-6 py-5">{page}</main>
        </div>
      </div>
    </GhCtx.Provider>
  )
}
