import { Select, Tabs } from '@base-ui/react'
import { IconCheck, IconChevronDown, IconCircleCheck, IconCircleDot, IconCircleOff, IconCopy, IconGitMerge, IconGitPullRequest, IconSquare, IconSquareCheck } from '@tabler/icons-react'
import type { ReactNode } from 'react'
import { useState } from 'react'
import { cn } from '../lib/cn'
import { copyText } from '../lib/clipboard'
import { humanTime } from '../sim/github'
import type { GithubState } from '../sim/types'

/** Primer 深色主题的语义类名。变量来自 @primer/primitives，只在模拟 GitHub 的框架内生效。 */
export const gh = {
  text: 'text-(--fgColor-default)',
  muted: 'text-(--fgColor-muted)',
  accent: 'text-(--fgColor-accent)',
  border: 'border-(--borderColor-default)',
  box: 'rounded-md border border-(--borderColor-default) bg-(--bgColor-default)',
  /** 页签下面那块带边框的面板 */
  panel: 'mt-4 overflow-hidden rounded-md border border-(--borderColor-default) bg-(--bgColor-default)',
  panelHead: 'flex items-center gap-1.5 border-b border-(--borderColor-default) px-4 py-2.5 text-sm',
}

/** GitHub 的头像：圆形底色加姓氏，颜色和模拟器里的人物一致。 */
export function Avatar({ login, users, size = 20, className }: { login: string; users: GithubState['users']; size?: number; className?: string }) {
  const actor = users[login]
  return (
    <span
      aria-label={actor?.name ?? login}
      title={actor?.name ?? login}
      className={cn('inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-(--color-canvas) select-none', className)}
      style={{ width: size, height: size, background: actor?.color ?? 'var(--avatar-bgColor)', color: actor?.color ? '#0d1117' : undefined, fontSize: Math.max(11, size * 0.5) }}
    >
      {(actor?.name ?? login).slice(0, 1)}
    </span>
  )
}

type Variant = 'default' | 'primary' | 'danger' | 'invisible'

const BUTTON: Record<Variant, string> = {
  default: 'border border-(--borderColor-default) bg-(--bgColor-muted) text-(--fgColor-default) hover:bg-(--button-default-bgColor-hover)',
  primary: 'border border-(--button-primary-borderColor-rest) bg-(--button-primary-bgColor-rest) text-(--button-primary-fgColor-rest) font-medium hover:bg-(--button-primary-bgColor-hover) active:bg-(--button-primary-bgColor-active)',
  danger: 'border border-(--borderColor-danger-muted) bg-(--bgColor-default) text-(--fgColor-danger) hover:bg-(--bgColor-danger-muted)',
  invisible: 'border border-transparent bg-transparent text-(--fgColor-accent) hover:bg-(--control-transparent-bgColor-hover)',
}

/** 按钮的类名单独导出：Base UI 的菜单和浮层要用它们自己的触发器元素，外观要和普通按钮一致。 */
export function ghButtonClass(variant: Variant = 'default', small = false): string {
  return cn(
    'inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md font-medium whitespace-nowrap transition-colors duration-150 select-none',
    'focus-visible:outline-2 focus-visible:outline-(--focus-outlineColor) disabled:cursor-not-allowed disabled:opacity-50 active:scale-[0.98] disabled:active:scale-100',
    small ? 'h-6 px-2 text-xs' : 'h-8 px-3 text-sm',
    BUTTON[variant],
  )
}

/** GitHub 风格的按钮。 */
export function GhButton({ variant = 'default', small, className, type = 'button', ...props }: { variant?: Variant; small?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type={type} className={cn(ghButtonClass(variant, small), className)} {...props} />
}

/** 样式像链接的按钮：GitHub 里的仓库名、分支名都可以点。 */
export function GhLink({ className, type = 'button', ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex min-w-0 cursor-pointer items-center gap-1 rounded-sm text-(--fgColor-accent) hover:underline focus-visible:outline-2 focus-visible:outline-(--focus-outlineColor)',
        className,
      )}
      {...props}
    />
  )
}

export function StateLabel({ state }: { state: 'open' | 'merged' | 'closed' }) {
  const style =
    state === 'open'
      ? { background: 'var(--bgColor-open-muted)', border: 'var(--borderColor-open-muted)', color: 'var(--fgColor-open)' }
      : state === 'merged'
        ? { background: 'var(--bgColor-done-muted)', border: 'var(--borderColor-done-muted)', color: 'var(--fgColor-done)' }
        : { background: 'var(--bgColor-closed-muted)', border: 'var(--borderColor-closed-muted)', color: 'var(--fgColor-closed)' }
  const Icon = state === 'open' ? IconCircleDot : state === 'merged' ? IconGitMerge : IconCircleOff
  const label = state === 'open' ? 'Open' : state === 'merged' ? 'Merged' : 'Closed'
  return (
    <span className="inline-flex h-5 items-center gap-1 rounded-full border px-2 text-xs font-medium whitespace-nowrap" style={style}>
      <Icon className="size-3" stroke={2.25} />
      {label}
    </span>
  )
}

/** GitHub 式的相对时间，鼠标悬停能看到完整时间。 */
export function RelTime({ now, at, prefix }: { now: number; at: number; prefix?: string }) {
  const full = new Date(at * 1000).toLocaleString('zh-CN', { hour12: false })
  return (
    <span title={full} className="whitespace-nowrap">
      {prefix}
      {humanTime(now, at)}
    </span>
  )
}

/** 仓库页签后面的小圆角计数。 */
export function Count({ children }: { children: ReactNode }) {
  return <span className="ml-1 rounded-full bg-(--bgColor-neutral-muted) px-1.5 text-xs tabular-nums">{children}</span>
}

/** 下划线页签：键盘左右键可以切换，内容由调用方放在 children 里。 */
export function TabNav<T extends string>({ value, onChange, items, children }: { value: T; onChange: (value: T) => void; items: { value: T; label: string; count?: number; icon?: ReactNode }[]; children?: ReactNode }) {
  return (
    <Tabs.Root value={value} onValueChange={(next) => onChange(next as T)}>
      <Tabs.List className="flex gap-1 border-b border-(--borderColor-default)">
        {items.map((item) => (
          <Tabs.Tab
            key={item.value}
            value={item.value}
            className="-mb-px flex h-9 cursor-pointer items-center gap-1.5 border-b-2 border-transparent px-3 text-sm text-(--fgColor-muted) transition-colors duration-150 hover:text-(--fgColor-default) data-[active]:border-(--underlineNav-borderColor-active) data-[active]:font-semibold data-[active]:text-(--fgColor-default)"
          >
            {item.icon}
            {item.label}
            {item.count !== undefined ? <Count>{item.count}</Count> : null}
          </Tabs.Tab>
        ))}
      </Tabs.List>
      {children ? (
        <Tabs.Panel value={value} className="focus-visible:outline-none">
          {children}
        </Tabs.Panel>
      ) : null}
    </Tabs.Root>
  )
}

/** GitHub 里的下拉选择（分支、合并方式）。 */
export function GhSelect<T extends string>({ value, onChange, items, label, className }: { value: T; onChange: (value: T) => void; items: { value: T; label: string; hint?: string }[]; label: string; className?: string }) {
  return (
    <Select.Root value={value} onValueChange={(next) => onChange(next as T)}>
      <Select.Trigger
        aria-label={label}
        className={cn(
          ghButtonClass('default'),
          'data-[popup-open]:border-(--fgColor-accent)',
          className,
        )}
      >
        <Select.Value>{(current: T) => items.find((i) => i.value === current)?.label ?? current}</Select.Value>
        <Select.Icon className="text-(--fgColor-muted)">
          <IconChevronDown className="size-3.5" />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner sideOffset={4} className="z-30">
          <Select.Popup className={cn('popup max-h-72 min-w-(--anchor-width) overflow-y-auto p-1', gh.box)}>
            <Select.List>
              {items.map((item) => (
                <Select.Item
                  key={item.value}
                  value={item.value}
                  className="flex cursor-pointer items-start gap-2 rounded-sm px-2 py-1.5 text-sm text-(--fgColor-default) outline-none data-[highlighted]:bg-(--control-bgColor-active)"
                >
                  <Select.ItemIndicator className="mt-0.5 w-4 text-(--fgColor-success)">
                    <IconCheck className="size-3.5" />
                  </Select.ItemIndicator>
                  <Select.ItemText>
                    <span className="block">{item.label}</span>
                    {item.hint ? <span className="block text-xs text-(--fgColor-muted)">{item.hint}</span> : null}
                  </Select.ItemText>
                </Select.Item>
              ))}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  )
}

/** 表单里的一行：标签在上，输入框在下，错误信息紧挨着输入框。 */
export function GhField({ label, error, children, hint }: { label: string; error?: string | null; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      {children}
      {error ? (
        <span role="alert" className="text-xs text-(--fgColor-danger)">
          {error}
        </span>
      ) : hint ? (
        <span className="text-xs text-(--fgColor-muted)">{hint}</span>
      ) : null}
    </label>
  )
}

/** 复制按钮：点一下复制，原地变成「已复制」。 */
export function CopyButton({ text, label = '复制', className }: { text: string; label?: string; className?: string }) {
  const [state, setState] = useState<'idle' | 'ok' | 'fail'>('idle')
  const copy = async (): Promise<void> => {
    setState((await copyText(text)) ? 'ok' : 'fail')
    window.setTimeout(() => setState('idle'), 1800)
  }
  return (
    <button
      type="button"
      onClick={copy}
      aria-label={label}
      title={label}
      className={cn('inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-md border border-(--borderColor-default) px-2 text-xs text-(--fgColor-default) transition-colors duration-150 hover:bg-(--control-bgColor-active)', className)}
    >
      <IconCopy className="size-3.5" />
      {state === 'ok' ? '已复制' : state === 'fail' ? '复制失败' : label}
    </button>
  )
}

/** 单行地址的复制框：网址占满一行，右侧是复制按钮，下面一句提示说明粘贴到哪里。 */
export function CopyBox({ text, hint }: { text: string; hint?: string }) {
  return (
    <div>
      <div className="flex items-center gap-2 rounded-md border border-(--borderColor-default) bg-(--bgColor-muted) p-1.5 pl-3">
        <code className="min-w-0 flex-1 truncate font-mono text-xs text-(--fgColor-default)">{text}</code>
        <CopyButton text={text} />
      </div>
      {hint ? <p className="mt-1.5 text-xs text-(--fgColor-muted)">{hint}</p> : null}
    </div>
  )
}

/** 「这里还没有内容」的占位：一句话说明加一个明确的下一步。 */
export function Blankslate({ icon, title, hint, action }: { icon: ReactNode; title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-md border border-(--borderColor-default) px-6 py-10 text-center">
      <span className="text-(--fgColor-muted)">{icon}</span>
      <h3 className="text-base font-semibold text-(--fgColor-default)">{title}</h3>
      {hint ? <p className="max-w-md text-sm text-(--fgColor-muted)">{hint}</p> : null}
      {action}
    </div>
  )
}

type Block = { t: 'h'; level: number; text: string } | { t: 'p'; text: string } | { t: 'ul'; items: string[] } | { t: 'quote'; lines: string[] } | { t: 'code'; lines: string[] }

function parseMarkdown(text: string): Block[] {
  const out: Block[] = []
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  let i = 0
  const special = /^(#{1,6}\s|```|\s*[-*]\s|>)/
  while (i < lines.length) {
    const line = lines[i] as string
    if (!line.trim()) {
      i++
      continue
    }
    const h = line.match(/^(#{1,6})\s+(.*)$/)
    if (h) {
      out.push({ t: 'h', level: h[1]!.length, text: h[2]! })
      i++
      continue
    }
    if (line.startsWith('```')) {
      const buf: string[] = []
      i++
      while (i < lines.length && !(lines[i] as string).startsWith('```')) buf.push(lines[i++] as string)
      i++
      out.push({ t: 'code', lines: buf })
      continue
    }
    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i] as string)) items.push((lines[i++] as string).replace(/^\s*[-*]\s+/, ''))
      out.push({ t: 'ul', items })
      continue
    }
    if (/^>\s?/.test(line)) {
      const buf: string[] = []
      while (i < lines.length && /^>\s?/.test(lines[i] as string)) buf.push((lines[i++] as string).replace(/^>\s?/, ''))
      out.push({ t: 'quote', lines: buf })
      continue
    }
    const buf = [line]
    i++
    while (i < lines.length && (lines[i] as string).trim() && !special.test(lines[i] as string)) buf.push(lines[i++] as string)
    out.push({ t: 'p', text: buf.join(' ') })
  }
  return out
}

function inline(text: string): ReactNode[] {
  return text
    .split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
    .filter(Boolean)
    .map((part, i) =>
      part.startsWith('**') ? (
        <strong key={i}>{part.slice(2, -2)}</strong>
      ) : part.startsWith('`') ? (
        <code key={i} className="rounded-sm bg-(--bgColor-neutral-muted) px-1 py-0.5 font-mono text-[85%]">
          {part.slice(1, -1)}
        </code>
      ) : (
        <span key={i}>{part}</span>
      ),
    )
}

/** 够用的 Markdown：标题、段落、列表、引用、代码块、粗体和行内代码。README 的内容都由预设和学习者掌握，不需要完整的语法。 */
export function GhMarkdown({ text }: { text: string }) {
  return (
    <div className="text-sm leading-6 text-(--fgColor-default) [&_h1]:border-b [&_h1]:border-(--borderColor-default) [&_h1]:pb-2 [&_h1]:text-2xl [&_h1]:font-semibold [&_h1]:leading-tight [&_h2]:border-b [&_h2]:border-(--borderColor-default) [&_h2]:mt-6 [&_h2]:mb-2 [&_h2]:pb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:leading-tight [&_h3]:mt-5 [&_h3]:mb-2 [&_h3]:text-base [&_h3]:font-semibold [&_li]:my-1 [&_ol]:my-3 [&_ul]:my-3 [&_ul]:list-disc [&_ul]:pl-6 [&_p]:my-3">
      {parseMarkdown(text).map((block, i) => {
        switch (block.t) {
          case 'h':
            return block.level === 1 ? <h1 key={i}>{inline(block.text)}</h1> : block.level === 2 ? <h2 key={i}>{inline(block.text)}</h2> : <h3 key={i}>{inline(block.text)}</h3>
          case 'p':
            return <p key={i}>{inline(block.text)}</p>
          case 'ul':
            return (
              <ul key={i}>
                {block.items.map((item, j) => {
                  const task = item.match(/^\[([ xX])\]\s+(.*)$/)
                  return (
                    <li key={j} className={cn(task && 'list-none')}>
                      {task ? (
                        <>
                          {task[1] === ' ' ? <IconSquare className="mr-1 inline-block size-3.5 align-[-2px]" /> : <IconSquareCheck className="mr-1 inline-block size-3.5 align-[-2px] text-(--fgColor-success)" />}
                          {inline(task[2]!)}
                        </>
                      ) : (
                        inline(item)
                      )}
                    </li>
                  )
                })}
              </ul>
            )
          case 'quote':
            return (
              <blockquote key={i} className="my-3 border-l-4 border-(--borderColor-default) pl-4 text-(--fgColor-muted)">
                {block.lines.map((l, j) => (
                  <p key={j}>{inline(l)}</p>
                ))}
              </blockquote>
            )
          default:
            return (
              <pre key={i} className="my-3 overflow-x-auto rounded-md border border-(--borderColor-default) bg-(--bgColor-inset) p-3 font-mono text-xs leading-5">
                {block.lines.join('\n')}
              </pre>
            )
        }
      })}
    </div>
  )
}

/** 议题和 PR 列表共用的一行：状态图标、标题、编号和一行说明。 */
export function ItemRow({ state, kind, number, title, meta, onClick }: { state: 'open' | 'merged' | 'closed'; kind: 'issue' | 'pull'; number: number; title: string; meta: ReactNode; onClick: () => void }) {
  const Icon = state === 'open' ? (kind === 'issue' ? IconCircleDot : IconGitPullRequest) : state === 'merged' ? IconGitMerge : IconCircleCheck
  const color = state === 'open' ? 'var(--fgColor-open)' : state === 'merged' ? 'var(--fgColor-done)' : 'var(--fgColor-closed)'
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className="flex w-full cursor-pointer items-start gap-3 border-b border-(--borderColor-default) px-4 py-3 text-left transition-colors duration-150 last:border-b-0 hover:bg-(--bgColor-muted)"
      >
        <Icon className="mt-0.5 size-4 shrink-0" stroke={2.25} style={{ color }} />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-semibold break-words text-(--fgColor-accent)">{title}</span>
            <span className="font-mono text-xs text-(--fgColor-muted)">#{number}</span>
          </span>
          <span className="mt-0.5 block text-xs text-(--fgColor-muted)">#{number} {meta}</span>
        </span>
      </button>
    </li>
  )
}

/** 「谁在什么时候做了什么」，列表行里那一小段说明。 */
export function Byline({ now, verb, at, who }: { now: number; verb: string; at: number; who: string }) {
  return (
    <>
      {verb} <RelTime now={now} at={at} /> by <span className="font-semibold text-(--fgColor-default)">{who}</span>
    </>
  )
}
