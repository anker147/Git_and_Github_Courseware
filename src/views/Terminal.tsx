import { IconCornerDownRight } from '@tabler/icons-react'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { cn } from '../lib/cn'
import { useStudio } from '../lib/studio-context'
import { applyComplete, complete } from '../sim/complete'
import { branchName } from '../sim/status'
import type { TermEntry } from '../sim/studio'
import type { Line, Tone } from '../sim/types'

const TONE: Record<Tone, string> = {
  p: 'tone-p',
  add: 'tone-add',
  del: 'tone-del',
  chg: 'tone-chg',
  ok: 'tone-ok',
  err: 'tone-err',
  dim: 'tone-dim',
  hi: 'tone-hi',
  bold: 'tone-bold',
  warn: 'tone-warn',
  info: 'tone-info',
}

const textOf = (s: string | { t: string }): string => (typeof s === 'string' ? s : s.t)

/** 一行输出：纯字符串、单个片段，或字符串与片段混排。 */
export function LineView({ line }: { line: Line }) {
  if (typeof line === 'string') return <span className="tone-p">{line}</span>
  if (Array.isArray(line)) {
    return (
      <span>
        {line.map((seg, i) => (
          <span key={i} className={typeof seg === 'string' ? 'tone-p' : TONE[seg.c ?? 'p']}>
            {textOf(seg)}
          </span>
        ))}
      </span>
    )
  }
  return <span className={TONE[line.c ?? 'p']}>{line.t}</span>
}

/** 把带颜色的输出还原成纯文本。 */
export const lineText = (line: Line): string =>
  typeof line === 'string' ? line : Array.isArray(line) ? line.map(textOf).join('') : line.t

/** Git Bash 风格的提示符：用户@主机 MINGW64 路径 (分支)。 */
export function Prompt({ at, me }: { at?: { cwd: string; branch: string | null }; me: string }) {
  return (
    <span className="mr-2 whitespace-nowrap">
      <span className="tone-ok">{me}@pc</span> <span className="tone-dim">MINGW64</span> <span className="tone-chg">{at?.cwd ?? '~'}</span>
      {at?.branch ? <span className="tone-info"> ({at.branch})</span> : null} <span className="tone-p">$</span>
    </span>
  )
}

/** 最多渲染最近这些条，再往前的输出收起，避免超长的 git log 拖慢界面。 */
const SHOWN = 500

function Entry({ entry, me, zh }: { entry: TermEntry; me: string; zh: boolean }) {
  if (entry.kind === 'cmd') {
    return (
      <div className="line-in">
        <Prompt at={entry.at} me={me} />
        <span className="tone-p">{entry.text}</span>
        {entry.intr ? <span className="tone-dim">^C</span> : null}
      </div>
    )
  }
  if (entry.kind === 'out') {
    return (
      <div className={cn('line-in', entry.err && 'tone-del')}>
        {(entry.lines ?? []).map((line, i) => (
          <div key={i} className="whitespace-pre-wrap break-words">
            <LineView line={line} />
          </div>
        ))}
      </div>
    )
  }
  if (!zh) return null
  return (
    <div className="line-in flex items-start gap-1.5">
      <IconCornerDownRight className="mt-[4px] size-3.5 shrink-0 text-faint" />
      <span className="tone-dim min-w-0">{entry.zh}</span>
    </div>
  )
}

export function TerminalLines({ entries, zh, me }: { entries: TermEntry[]; zh: boolean; me: string }) {
  const hidden = Math.max(0, entries.length - SHOWN)
  const shown = hidden ? entries.slice(-SHOWN) : entries
  return (
    <>
      {hidden ? <div className="tone-dim">（前面 {hidden} 条输出已收起，输入 clear 可以清屏）</div> : null}
      {shown.map((entry) => (
        <Entry key={entry.id} entry={entry} me={me} zh={zh} />
      ))}
    </>
  )
}

interface TerminalProps {
  /** 终端页签在前台时，直接敲键盘就能输入 */
  active: boolean
  /** 讲义演示模式下按 Esc 返回讲义 */
  onEscape?: () => void
  /** 讲义或关卡塞过来一条命令：填进输入框并聚焦 */
  draft?: { command: string; nonce: number } | null
}

/** 可操作的终端：回车执行、↑ ↓ 翻历史、Tab 补全、Ctrl+L 清屏、Ctrl+C 另起一行。 */
export function Terminal({ active, onEscape, draft }: TerminalProps) {
  const studio = useStudio()
  const me = studio.sim.w.github.me
  const [value, setValue] = useState('')
  const [options, setOptions] = useState<string[]>([])
  const input = useRef<HTMLInputElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  const histIndex = useRef(-1)
  const draftText = useRef('')
  const lastDraft = useRef(0)

  const fill = (command: string): void => {
    setValue(command)
    setOptions([])
    stick.current = true
    input.current?.focus()
    requestAnimationFrame(() => input.current?.setSelectionRange(command.length, command.length))
  }

  // 外部塞进来的命令（关卡里的命令按钮、讲义的演示）只填进输入框，由学习者自己回车
  useEffect(() => {
    if (draft && draft.nonce !== lastDraft.current) {
      lastDraft.current = draft.nonce
      fill(draft.command)
    }
  }, [draft])

  useEffect(() => {
    const el = scroller.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  }, [studio.entries.length, studio.version, options.length])

  useEffect(() => {
    if (!active) return
    const onKey = (e: globalThis.KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      if (typing || e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return
      input.current?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active])

  const submit = (): void => {
    const line = value
    histIndex.current = -1
    stick.current = true
    setValue('')
    setOptions([])
    studio.exec(line)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'Enter') {
      e.preventDefault()
      submit()
      return
    }
    if (e.key === 'Tab') {
      e.preventDefault()
      const found = complete(studio.sim, value, e.currentTarget.selectionStart ?? value.length)
      if (!found) return
      const next = applyComplete(value, found)
      setValue(next.input)
      setOptions(found.list.length > 1 ? found.list : [])
      requestAnimationFrame(() => e.currentTarget.setSelectionRange(next.cursor, next.cursor))
      return
    }
    if (e.key === 'Escape') {
      if (options.length) setOptions([])
      else onEscape?.()
      return
    }
    if (e.ctrlKey && e.key.toLowerCase() === 'l') {
      e.preventDefault()
      setValue('')
      setOptions([])
      studio.exec('clear')
      return
    }
    if (e.ctrlKey && e.key.toLowerCase() === 'c') {
      e.preventDefault()
      if (window.getSelection()?.toString()) return
      setValue('')
      setOptions([])
      studio.interrupt()
      return
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      if (options.length) return
      e.preventDefault()
      const h = studio.history
      if (e.key === 'ArrowUp') {
        if (histIndex.current === -1) {
          if (!h.length) return
          draftText.current = value
          histIndex.current = h.length - 1
        } else if (histIndex.current > 0) histIndex.current--
        setValue(h[histIndex.current] ?? '')
      } else {
        if (histIndex.current === -1) return
        histIndex.current++
        if (histIndex.current >= h.length) {
          histIndex.current = -1
          setValue(draftText.current)
        } else setValue(h[histIndex.current] ?? '')
      }
      return
    }
    setOptions([])
  }

  const at = { cwd: studio.sim.w.cwd, branch: studio.sim.repo ? branchName(studio.sim.repo) : null }

  return (
    <div
      ref={scroller}
      className="h-full overflow-y-auto"
      onScroll={(e) => {
        const el = e.currentTarget
        stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48
      }}
      onClick={() => {
        if (window.getSelection()?.isCollapsed) input.current?.focus()
      }}
    >
      <div className="flex min-h-full flex-col px-4 py-3 font-mono text-sm leading-[1.7]">
        <div className="mt-auto" />
        {studio.entries.length ? null : (
          <div className="tone-dim py-1">
            在这里输入 Git 命令，回车执行。按 Tab 补全，按 ↑ ↓ 翻看历史，或者
            <button type="button" onClick={() => fill('help')} className="cursor-pointer text-info underline-offset-2 hover:underline">
              输入 help 查看速查表
            </button>
            。
          </div>
        )}
        <TerminalLines entries={studio.entries} zh={studio.settings.zh} me={me} />
        <div className="flex items-baseline">
          <Prompt at={at} me={me} />
          <input
            ref={input}
            value={value}
            onChange={(e) => {
              setValue(e.target.value)
              if (options.length) setOptions([])
            }}
            onKeyDown={onKeyDown}
            className="min-w-0 flex-1 bg-transparent font-mono text-sm leading-[1.7] text-ink caret-ink outline-none"
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            aria-label="命令输入框"
          />
        </div>
        {options.length ? (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="tone-dim mr-1">Tab 补全：</span>
            {options.slice(0, 12).map((opt) => (
              <button
                key={opt}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  const found = complete(studio.sim, value)
                  if (found) fill(applyComplete(value, { ...found, list: [opt] }).input)
                }}
                className="cursor-pointer rounded-sm border border-line bg-panel px-1.5 font-mono text-xs text-info hover:border-line-strong"
              >
                {opt}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  )
}

/** 静态的一段终端内容，讲义里的「终端窗口」用它渲染。 */
export function TerminalStatic({ entries, me, zh }: { entries: TermEntry[]; me: string; zh?: boolean }) {
  return (
    <div className="font-mono text-sm leading-[1.7]">
      <TerminalLines entries={entries} zh={zh ?? true} me={me} />
    </div>
  )
}
