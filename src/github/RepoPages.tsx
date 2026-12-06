import { Menu, Popover } from '@base-ui/react'
import { IconBook, IconCheck, IconChevronDown, IconChevronRight, IconCircleDot, IconCode, IconFile, IconFolder, IconGitBranch, IconGitFork, IconGitPullRequest, IconHistory, IconStar, IconTag, IconTrash } from '@tabler/icons-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { Button, Modal } from '../components/ui'
import { cn } from '../lib/cn'
import { useStudio } from '../lib/studio-context'
import { GhError, ghBranches, ghCommits, ghTip, ghUrl } from '../sim/github'
import { commitOf, firstLine } from '../sim/objects'
import type { Commit, GhRepo } from '../sim/types'
import { useGh } from './GithubApp'
import { blobAt, entriesAt, lastCommits, loginOf, prCandidates } from './model'
import { Avatar, CopyBox, CopyButton, Count, GhButton, GhLink, GhMarkdown, RelTime, TabNav, gh, ghButtonClass } from './primitives'

const TAGS = 'refs/tags/'

/** 新建仓库表单。校验信息直接显示在出错的输入框下面。 */
export function NewRepoPage() {
  const studio = useStudio()
  const { me } = useGh()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [visibility, setVisibility] = useState<'public' | 'private'>('public')
  const [readme, setReadme] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const taken = !!studio.sim.w.github.repos[`${me}/${name.trim()}`]

  const submit = (e: FormEvent): void => {
    e.preventDefault()
    try {
      studio.ghCreate({ name, description, isPrivate: visibility === 'private', withReadme: readme })
    } catch (err) {
      setError(err instanceof GhError ? err.message : '没有创建成功，请再试一次')
    }
  }

  const radio = 'mt-1 size-4 shrink-0 cursor-pointer accent-(--fgColor-accent)'
  return (
    <div className="mx-auto max-w-[760px]">
      <h1 className="text-2xl font-semibold">Create a new repository</h1>
      <p className={cn('mt-1 text-sm', gh.muted)}>A repository contains all your project files, including revision history.</p>
      <form onSubmit={submit} noValidate className="mt-5 flex flex-col gap-5">
        <div className={cn('flex flex-wrap items-center gap-2 p-4', gh.box)}>
          <Avatar login={me} users={studio.sim.w.github.users} size={28} />
          <span className="text-sm font-semibold">{me}</span>
          <span className={gh.muted}>/</span>
          <input
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              setError(null)
            }}
            placeholder="repository-name"
            aria-label="Repository name"
            spellCheck={false}
            className="h-8 w-64 rounded-md border border-(--borderColor-default) bg-(--bgColor-default) px-3 text-sm text-(--fgColor-default) outline-none placeholder:text-(--fgColor-muted) focus:border-(--fgColor-accent)"
          />
          {taken ? <span className="w-full text-xs text-(--fgColor-danger)">你已经有一个叫 {name.trim()} 的仓库了，换一个名字。</span> : null}
          {error ? (
            <span role="alert" className="w-full text-xs text-(--fgColor-danger)">
              {error}
            </span>
          ) : null}
        </div>
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Description</span>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="一两句话说明这个项目是做什么的（可选）"
            rows={2}
            className="rounded-md border border-(--borderColor-default) bg-(--bgColor-default) px-3 py-1.5 text-sm text-(--fgColor-default) outline-none placeholder:text-(--fgColor-muted) focus:border-(--fgColor-accent)"
          />
        </label>
        <fieldset className={cn('flex flex-col gap-3 p-4', gh.box)}>
          <legend className="px-1 text-sm font-semibold">Visibility</legend>
          {(
            [
              ['public', 'Public', '任何人都能看到这个仓库'],
              ['private', 'Private', '只有你和你邀请的协作者能看到'],
            ] as const
          ).map(([value, title, hint]) => (
            <label key={value} className="flex cursor-pointer items-start gap-2 text-sm">
              <input type="radio" name="visibility" className={radio} checked={visibility === value} onChange={() => setVisibility(value)} />
              <span>
                <span className="font-semibold">{title}</span>
                <span className={cn('block', gh.muted)}>{hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <label className="flex cursor-pointer items-start gap-2 text-sm">
          <input type="checkbox" className={radio} checked={readme} onChange={(e) => setReadme(e.target.checked)} />
          <span>
            <span className="font-semibold">Add a README file</span>
            <span className={cn('block', gh.muted)}>勾选后 GitHub 会替你提交一个 README。要把本地已有的仓库推上来时不要勾，否则两边各有对方没有的提交。</span>
          </span>
        </label>
        <div className="flex justify-end border-t border-(--borderColor-default) pt-4">
          <GhButton type="submit" variant="primary" disabled={!name.trim() || taken}>
            Create repository
          </GhButton>
        </div>
      </form>
      <p className={cn('mt-4 text-xs', gh.muted)}>创建之后会跳到仓库页，那里能复制这个仓库的地址。</p>
    </div>
  )
}

/** 绿色的 Code 按钮：点开是对话框式的浮层，里面是 clone 地址。 */
function CodeButton({ repo }: { repo: GhRepo }) {
  const [open, setOpen] = useState(false)
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger className={ghButtonClass('primary')}>
        <IconCode className="size-4" />
        Code
        <IconChevronDown className="size-3.5" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner sideOffset={6} className="z-30">
          <Popover.Popup className={cn('popup w-[340px] rounded-md border border-(--borderColor-default) bg-(--bgColor-default) p-4 shadow-(--shadow-floating-small)')}>
            <Popover.Title className="text-sm font-semibold">Clone with HTTPS</Popover.Title>
            <Popover.Description className={cn('mt-0.5 text-xs', gh.muted)}>
              用 HTTPS 地址克隆，或者把它加为远程仓库。
            </Popover.Description>
            <div className="mt-3">
              <CopyBox text={ghUrl(repo)} hint="在终端里 git clone 这个地址；或者 git remote add origin 后面跟上它" />
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

/** 分支切换菜单。 */
function BranchMenu({ repo, branches, current }: { repo: GhRepo; branches: string[]; current: string }) {
  const { nav } = useGh()
  return (
    <Menu.Root>
      <Menu.Trigger className={ghButtonClass('default')}>
        <IconGitBranch className="size-3.5" />
        <b>{current}</b>
        <IconChevronDown className="size-3.5" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner sideOffset={4} className="z-30">
          <Menu.Popup className={cn('popup max-h-80 w-56 overflow-y-auto p-1', gh.box)}>
            <Menu.RadioGroup value={current} onValueChange={(value) => nav({ branch: value as string })}>
              {branches.map((name) => (
                <Menu.RadioItem
                  key={name}
                  value={name}
                  closeOnClick
                  className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none data-[highlighted]:bg-(--control-bgColor-active)"
                >
                  <Menu.RadioItemIndicator className="w-4 text-(--fgColor-success)">
                    <IconCheck className="size-3.5" />
                  </Menu.RadioItemIndicator>
                  <span className="min-w-0 flex-1 truncate">{name}</span>
                  {name === repo.defaultBranch ? <span className={cn('text-xs', gh.muted)}>Default</span> : null}
                </Menu.RadioItem>
              ))}
            </Menu.RadioGroup>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}

/** 仓库页的头部：名字、可见性、Star，分支入口和页签。 */
export function RepoHeader({ repo }: { repo: GhRepo }) {
  const studio = useStudio()
  const { nav, now } = useGh()
  const view = studio.view
  const current = view.branch ?? repo.defaultBranch
  const branches = ghBranches(repo)
  const tags = Object.keys(repo.refs).filter((r) => r.startsWith(TAGS))
  const openIssues = repo.issues.filter((i) => i.state === 'open').length
  const openPulls = repo.pulls.filter((p) => p.state === 'open').length
  const commits = ghCommits(repo, current).length
  const stars = repo.stars.base + (repo.stars.me ? 1 : 0)
  const candidate = prCandidates(repo)[0]
  const toCode = (): void => nav({ page: 'repo', tab: 'code', pull: null })

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="flex min-w-0 items-center gap-1.5 text-xl font-semibold">
          <IconBook className="size-4 shrink-0 text-(--fgColor-muted)" />
          <GhLink onClick={toCode}>{repo.owner}</GhLink>
          <span className={gh.muted}>/</span>
          <GhLink className="font-semibold" onClick={toCode}>
            {repo.name}
          </GhLink>
        </h1>
        <span className={cn('rounded-full border border-(--borderColor-default) px-2 py-0.5 text-xs', gh.muted)}>{repo.isPrivate ? 'Private' : 'Public'}</span>
        <div className="ml-auto flex items-center gap-2">
          <GhButton onClick={() => studio.ghToggleStar()} aria-pressed={repo.stars.me} aria-label="给仓库点星">
            <IconStar className={cn('size-3.5', repo.stars.me && 'text-(--fgColor-attention)')} fill={repo.stars.me ? 'currentColor' : 'none'} />
            Star
            <Count>{stars}</Count>
          </GhButton>
          <GhButton disabled title="模拟器里没有 fork">
            <IconGitFork className="size-3.5" />
            Fork
            <Count>{repo.forks}</Count>
          </GhButton>
        </div>
      </div>
      {repo.description ? <p className={cn('mt-1 text-sm', gh.muted)}>{repo.description}</p> : null}

      {candidate ? (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-md border border-(--borderColor-attention-muted) bg-(--bgColor-attention-muted) px-4 py-3 text-sm">
          <IconGitPullRequest className="size-4 text-(--fgColor-attention)" />
          <span>
            <b>{candidate}</b> had recent pushes
          </span>
          <RelTime now={now} at={repo.pushedAt} />
          <GhButton small className="ml-auto" onClick={() => nav({ page: 'compare', base: repo.defaultBranch, compare: candidate })}>
            Compare &amp; pull request
          </GhButton>
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <CodeButton repo={repo} />
        <BranchMenu repo={repo} branches={branches} current={current} />
        <span className={cn('flex items-center gap-1 text-sm', gh.muted)}>
          <IconGitBranch className="size-3.5" />
          <b className="text-(--fgColor-default)">{branches.length}</b> branches
        </span>
        <span className={cn('flex items-center gap-1 text-sm', gh.muted)}>
          <IconTag className="size-3.5" />
          <b className="text-(--fgColor-default)">{tags.length}</b> tags
        </span>
      </div>

      <TabNav
        value={view.tab}
        onChange={(tab) => nav({ tab })}
        items={[
          { value: 'code', label: 'Code', icon: <IconCode className="size-3.5" /> },
          { value: 'commits', label: 'Commits', count: commits, icon: <IconHistory className="size-3.5" /> },
          { value: 'branches', label: 'Branches', count: branches.length, icon: <IconGitBranch className="size-3.5" /> },
          { value: 'tags', label: 'Tags', count: tags.length, icon: <IconTag className="size-3.5" /> },
          { value: 'issues', label: 'Issues', count: openIssues, icon: <IconCircleDot className="size-3.5" /> },
          { value: 'pulls', label: 'Pull requests', count: openPulls, icon: <IconGitPullRequest className="size-3.5" /> },
        ]}
      />
    </>
  )
}

/** 面包屑：仓库名加上各级目录，每一级都能点回去。 */
function Crumbs({ repo, path, onDir }: { repo: GhRepo; path: string; onDir: (dir: string) => void }) {
  const parts = path.split('/').filter(Boolean)
  let at = ''
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-0.5 font-mono text-sm">
      <GhLink className="font-semibold" onClick={() => onDir('')}>
        {repo.name}
      </GhLink>
      {parts.map((part) => {
        const current = at
        at = at ? `${at}/${part}` : part
        return (
          <span key={at} className="flex items-center gap-0.5">
            <IconChevronRight className="size-3 text-(--fgColor-muted)" />
            <GhLink onClick={() => onDir(current)}>{part}</GhLink>
          </span>
        )
      })}
    </span>
  )
}

function SetupBlock({ title, lines }: { title: string; lines: string[] }) {
  return (
    <div>
      <h3 className="text-sm font-semibold">{title}</h3>
      <div className="relative mt-2 rounded-md border border-(--borderColor-default) bg-(--bgColor-inset) p-3 pr-2">
        <pre className="overflow-x-auto pr-16 font-mono text-xs leading-5">{lines.join('\n')}</pre>
        <div className="absolute top-2 right-2">
          <CopyButton text={lines.join('\n')} />
        </div>
      </div>
    </div>
  )
}

/** 空仓库页：GitHub 的快速上手提示，地址和命令都可以一键复制。 */
function QuickSetup({ repo }: { repo: GhRepo }) {
  const url = ghUrl(repo)
  return (
    <section className={cn('mt-4 flex flex-col gap-4 p-5', gh.box)}>
      <div>
        <h2 className="text-base font-semibold">Quick setup</h2>
        <p className={cn('mt-1 text-sm', gh.muted)}>仓库建好了，里面还是空的。记下地址，回终端把本地的 origin 关联到它，再推送。</p>
      </div>
      <div className="max-w-[540px]">
        <CopyBox text={url} hint="这是 clone 地址，也是 git remote add origin 后面要填的地址" />
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <SetupBlock title="…or push an existing repository from the command line" lines={[`git remote add origin ${url}`, 'git branch -M main', 'git push -u origin main']} />
        <SetupBlock
          title="…or create a new repository on the command line"
          lines={[`echo "# ${repo.name}" >> README.md`, 'git init', 'git add README.md', 'git commit -m "first commit"', 'git branch -M main', `git remote add origin ${url}`, 'git push -u origin main']}
        />
      </div>
    </section>
  )
}

/** Code 页签：文件列表加 README；点文件夹进入目录，点文件看内容。 */
export function RepoCodeTab({ repo, branch }: { repo: GhRepo; branch: string }) {
  const studio = useStudio()
  const { nav, now } = useGh()
  const users = studio.sim.w.github.users
  const [dir, setDir] = useState('')
  const [blob, setBlob] = useState<string | null>(null)
  const tip = ghTip(repo, branch)
  if (!tip) return <QuickSetup repo={repo} />
  const commit = commitOf(repo, tip) as Commit
  const entries = entriesAt(repo, branch, dir)
  const last = lastCommits(repo, branch)
  const count = ghCommits(repo, branch).length
  const up = (): void => setDir(dir.split('/').filter(Boolean).slice(0, -1).join('/'))
  const readme = dir === '' ? entries.find((e) => !e.dir && /^readme\.md$/i.test(e.name)) : undefined

  if (blob !== null) {
    const info = last[blob]
    const lines = (blobAt(repo, branch, blob) ?? '').replace(/\n$/, '').split('\n')
    return (
      <div className={cn('mt-4 overflow-hidden rounded-md border border-(--borderColor-default) bg-(--bgColor-default)', gh.text)}>
        <div className="flex flex-wrap items-center gap-3 border-b border-(--borderColor-default) px-4 py-2.5">
          <span className="flex min-w-0 items-center gap-0.5 font-mono text-sm">
            <GhLink className="font-semibold" onClick={() => setBlob(null)}>
              {repo.name}
            </GhLink>
            <IconChevronRight className="size-3 text-(--fgColor-muted)" />
            <span className="truncate">{blob}</span>
          </span>
          <CopyButton className="ml-auto" text={blobAt(repo, branch, blob) ?? ''} label="复制文件内容" />
        </div>
        {info ? (
          <div className={cn('flex items-center gap-2 border-b border-(--borderColor-default) px-4 py-2 text-xs', gh.muted)}>
            <Avatar login={loginOf(users, studio.sim.w.github.me, commitOf(repo, info.oid) as Commit)} users={users} size={18} />
            <span className="truncate">{info.message}</span>
            <RelTime now={now} at={info.at} />
          </div>
        ) : null}
        <pre className="overflow-x-auto py-3 font-mono text-xs leading-5">
          {lines.map((line, i) => (
            <div key={i} className="flex hover:bg-(--bgColor-muted)">
              <span className={cn('w-12 shrink-0 pr-4 text-right select-none', gh.muted)}>{i + 1}</span>
              <span className="pr-6">{line}</span>
            </div>
          ))}
        </pre>
      </div>
    )
  }

  return (
    <div className="mt-4 flex flex-col gap-4">
      <div className={cn('overflow-hidden rounded-md border border-(--borderColor-default)', gh.text)}>
        <div className="flex flex-wrap items-center gap-3 border-b border-(--borderColor-default) px-4 py-2.5">
          <Crumbs repo={repo} path={dir} onDir={setDir} />
          <GhLink className="ml-auto" onClick={() => nav({ tab: 'commits' })}>
            <IconHistory className="size-3.5" />
            <b>{count}</b> commits
          </GhLink>
        </div>
        {entries.length ? (
          <table className="w-full border-collapse text-sm">
            <thead className="sr-only">
              <tr>
                <th>Name</th>
                <th>Last commit message</th>
                <th>Last commit date</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => {
                const info = last[entry.path] ?? (entry.dir ? { message: firstLine(commit.message), at: commit.committer.time } : undefined)
                return (
                  <tr key={entry.path} className="border-t border-(--borderColor-muted) transition-colors duration-150 first:border-t-0 hover:bg-(--bgColor-muted)">
                    <td className="w-[26%] min-w-0 px-4 py-2">
                      <GhLink className="font-semibold" onClick={() => (entry.dir ? setDir(entry.path) : setBlob(entry.path))}>
                        {entry.dir ? <IconFolder className="size-3.5 text-(--fgColor-muted)" /> : <IconFile className="size-3.5 text-(--fgColor-muted)" />}
                        {entry.name}
                      </GhLink>
                    </td>
                    <td className="w-full max-w-0 px-2 py-2 text-(--fgColor-muted)">
                      <span className="block truncate">{info?.message}</span>
                    </td>
                    <td className="px-4 py-2 text-right whitespace-nowrap text-(--fgColor-muted)">{info ? <RelTime now={now} at={info.at} /> : null}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        ) : (
          <p className={cn('px-4 py-8 text-center text-sm', gh.muted)}>
            这个目录里没有文件了。
            <GhLink className="ml-2" onClick={up}>
              返回上一级
            </GhLink>
          </p>
        )}
      </div>
      {readme ? (
        <section className={cn('overflow-hidden rounded-md border border-(--borderColor-default)', gh.text)}>
          <h2 className="border-b border-(--borderColor-default) px-4 py-2.5 text-sm font-semibold">README.md</h2>
          <div className="px-8 py-5">
            <GhMarkdown text={blobAt(repo, branch, readme.path) ?? ''} />
          </div>
        </section>
      ) : null}
    </div>
  )
}

/** 仓库里的提交列表：头像、说明、短 ID、相对时间。 */
export function CommitsTab({ repo, branch }: { repo: GhRepo; branch: string }) {
  const studio = useStudio()
  const { me, now } = useGh()
  const users = studio.sim.w.github.users
  const commits = ghCommits(repo, branch)
  return (
    <div className={cn('mt-4 overflow-hidden rounded-md border border-(--borderColor-default)', gh.text)}>
      <div className={cn('flex items-center gap-1.5 border-b border-(--borderColor-default) px-4 py-2.5 text-sm', gh.muted)}>
        <IconHistory className="size-3.5" />
        <b className="text-(--fgColor-default)">{commits.length}</b> commits on <b className="text-(--fgColor-default)">{branch}</b>
      </div>
      <ul>
        {commits.map((oid) => {
          const c = commitOf(repo, oid) as Commit
          const who = loginOf(users, me, c)
          return (
            <li key={oid} className="flex gap-3 border-b border-(--borderColor-default) px-4 py-3 last:border-b-0">
              <Avatar login={who} users={users} size={28} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold break-words">{firstLine(c.message)}</p>
                <p className={cn('mt-0.5 text-xs', gh.muted)}>
                  <span className="font-mono text-(--fgColor-accent)">{oid.slice(0, 7)}</span> {users[who]?.name ?? who} committed <RelTime now={now} at={c.committer.time} />
                </p>
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** 分支和标签列表共用的一行：名字可以点，下面是它指向的那个提交的摘要。 */
function RefRow({ icon, name, repo, oid, onOpen, children }: { icon: ReactNode; name: string; repo: GhRepo; oid: string; onOpen: () => void; children?: ReactNode }) {
  const studio = useStudio()
  const { now } = useGh()
  const users = studio.sim.w.github.users
  const c = commitOf(repo, oid)
  if (!c) return null
  return (
    <li className="flex flex-wrap items-center gap-3 border-b border-(--borderColor-default) px-4 py-3 last:border-b-0">
      <div className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-3">
          <GhLink className="font-semibold" onClick={onOpen}>
            {icon}
            {name}
          </GhLink>
          {children}
        </span>
        <p className={cn('mt-0.5 text-xs', gh.muted)}>
          {users[loginOf(users, studio.sim.w.github.me, c)]?.name ?? c.author.name} committed <span className="text-(--fgColor-default)">{firstLine(c.message)}</span>{' '}
          <span className="font-mono text-(--fgColor-accent)">{oid.slice(0, 7)}</span> <RelTime now={now} at={c.committer.time} />
        </p>
      </div>
    </li>
  )
}

const PANEL = 'mt-4 overflow-hidden rounded-md border border-(--borderColor-default)'

/** 分支列表。默认分支标出来且不能删；删除其它分支要先确认。 */
export function BranchesTab({ repo }: { repo: GhRepo }) {
  const studio = useStudio()
  const { nav } = useGh()
  const [doomed, setDoomed] = useState<string | null>(null)
  const branches = ghBranches(repo)
  const confirm = (): void => {
    if (doomed) studio.ghDeleteBranch(doomed)
    setDoomed(null)
  }
  return (
    <div className={cn(PANEL, gh.text)}>
      <div className={cn('flex items-center gap-1.5 border-b border-(--borderColor-default) px-4 py-2.5 text-sm', gh.muted)}>
        <IconGitBranch className="size-3.5" />
        <b className="text-(--fgColor-default)">{branches.length}</b> branches
      </div>
      <ul>
        {branches.map((name) => {
          const isDefault = name === repo.defaultBranch
          return (
            <RefRow key={name} icon={<IconGitBranch className="size-3.5" />} name={name} repo={repo} oid={ghTip(repo, name) ?? ''} onOpen={() => nav({ tab: 'commits', branch: name })}>
              {isDefault ? <span className={cn('rounded-full border border-(--borderColor-default) px-2 py-0.5 text-xs', gh.muted)}>Default</span> : null}
              {!isDefault ? (
                <GhButton
                  small
                  className="ml-auto"
                  aria-label={`删除分支 ${name}`}
                  onClick={() => setDoomed(name)}
                >
                  <IconTrash className="size-3.5" />
                  Delete
                </GhButton>
              ) : null}
            </RefRow>
          )
        })}
      </ul>
      <Modal
        danger
        open={doomed !== null}
        onOpenChange={(open) => !open && setDoomed(null)}
        title={`删除分支 ${doomed ?? ''}？`}
        description="分支会从 GitHub 上移除。上面还没合并的提交，合并之前就找不回来了。"
        footer={
          <>
            <Button onClick={() => setDoomed(null)}>取消</Button>
            <Button variant="primary" onClick={confirm}>
              删除
            </Button>
          </>
        }
      />
    </div>
  )
}

export function TagsTab({ repo }: { repo: GhRepo }) {
  const { nav } = useGh()
  const tags = Object.entries(repo.refs)
    .filter(([ref]) => ref.startsWith(TAGS))
    .sort(([a], [b]) => (a < b ? -1 : 1))
  return (
    <div className={cn(PANEL, gh.text)}>
      <div className={cn('flex items-center gap-1.5 border-b border-(--borderColor-default) px-4 py-2.5 text-sm', gh.muted)}>
        <IconTag className="size-3.5" />
        <b className="text-(--fgColor-default)">{tags.length}</b> tags
      </div>
      <ul>
        {tags.map(([ref, oid]) => (
          <RefRow key={ref} icon={<IconTag className="size-3.5" />} name={ref.slice(TAGS.length)} repo={repo} oid={oid} onOpen={() => nav({ tab: 'commits', branch: repo.defaultBranch })} />
        ))}
      </ul>
    </div>
  )
}
