import { IconKeyboard, IconTerminal2, IconX } from '@tabler/icons-react'
import { motion } from 'motion/react'
import { useCallback, useEffect, useReducer, useRef, useState, type TouchEvent as ReactTouchEvent } from 'react'
import { cn } from '../lib/cn'
import { go } from '../lib/router'
import { DeckLayer } from './DeckLayer'
import { resolve } from './resolve'
import { EASE, StageProvider, StaticElem } from './DeckViews'
import { CANVAS, maxBuild, type Slide } from './model'
import { SLIDES } from './slides'

interface Pos {
  index: number
  step: number
}
type Panel = '' | 'overview' | 'notes' | 'help'

const LAST = SLIDES.length - 1
const at = (index: number, step: number): Pos => ({ index, step })

/** 走一步：往前是先把本页的分步走完再翻页；往回是先退分步，退完了再回到上一页的最后一步。 */
function walk(p: Pos, dir: 1 | -1): Pos {
  if (dir > 0) return p.step < maxBuild(SLIDES[p.index] as Slide) ? at(p.index, p.step + 1) : p.index < LAST ? at(p.index + 1, 0) : p
  return p.step > 0 ? at(p.index, p.step - 1) : p.index > 0 ? at(p.index - 1, maxBuild(SLIDES[p.index - 1] as Slide)) : p
}
const reducer = (p: Pos, a: Pos | { dir: 1 | -1 }): Pos => ('dir' in a ? walk(p, a.dir) : a)

const toggleFullscreen = (): void => {
  if (document.fullscreenElement) void document.exitFullscreen()
  else void document.documentElement.requestFullscreen().catch(() => undefined)
}

const typing = (e: globalThis.KeyboardEvent): boolean => {
  const target = e.target as HTMLElement | null
  return !!target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
}

const KEYS: [string, string][] = [
  ['→ 空格 PageDown', '下一步：先把本页的分步走完，再翻页'],
  ['← PageUp', '上一步'],
  ['Home / End', '第一页 / 最后一页'],
  ['Esc', '总览：一次看到全部页面，方向键选择，回车打开'],
  ['S', '讲者备注'],
  ['D', '在模拟器中打开这一页的场景'],
  ['F', '全屏'],
  ['B', '黑屏，按任意键恢复'],
  ['?', '这份按键说明'],
]

/** Web 幻灯片：舞台、翻页和分步、总览、讲者备注、黑屏。 */
export default function DeckApp({ start }: { start: number }) {
  const [pos, dispatch] = useReducer(reducer, at(Math.min(Math.max(start - 1, 0), LAST), 0))
  const [panel, setPanel] = useState<Panel>('')
  const [cursor, setCursor] = useState(pos.index)
  const [black, setBlack] = useState(false)
  const [idle, setIdle] = useState(false)
  const [stage, setStage] = useState<{ scale: number; w: number; h: number; live: boolean }>({ scale: 1, w: CANVAS.w, h: CANVAS.h, live: true })
  const touch = useRef<{ x: number; y: number } | null>(null)
  const swiped = useRef(false)
  const slide = SLIDES[pos.index] as Slide
  const builds = maxBuild(slide)

  // 把 1600×900 的画布等比缩放到窗口里。缩放后的头几帧不做动画，否则每次拖动窗口所有元素都会移动一遍
  useEffect(() => {
    let timer = 0
    const fit = (): void => {
      const w = window.innerWidth
      const h = window.innerHeight
      setStage({ scale: Math.min(w / CANVAS.w, h / CANVAS.h), w, h, live: false })
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setStage((s) => ({ ...s, live: true })), 200)
    }
    fit()
    window.addEventListener('resize', fit)
    return () => {
      window.removeEventListener('resize', fit)
      window.clearTimeout(timer)
    }
  }, [])

  // 地址栏跟着当前页走。用 replaceState 不产生历史记录，也不会触发路由重新渲染
  useEffect(() => {
    try {
      history.replaceState(null, '', `#/${pos.index + 1}`)
    } catch {
      // 个别环境不允许改地址栏，不影响放映
    }
  }, [pos.index])

  // 鼠标和键盘安静一会儿之后，底部的提示自动隐藏，画面留给内容
  useEffect(() => {
    let timer = 0
    const wake = (): void => {
      setIdle(false)
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setIdle(true), 2600)
    }
    wake()
    window.addEventListener('mousemove', wake)
    window.addEventListener('keydown', wake)
    return () => {
      window.removeEventListener('mousemove', wake)
      window.removeEventListener('keydown', wake)
      window.clearTimeout(timer)
    }
  }, [])

  const openDemo = useCallback((): void => {
    if (slide.demo) go(`/sim/${slide.demo}?from=${pos.index + 1}`)
  }, [slide, pos.index])

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent): void => {
      if (typing(e) || e.metaKey || e.ctrlKey || e.altKey) return
      // 焦点在按钮上时，回车和空格交给按钮自己处理
      if ((e.key === 'Enter' || e.key === ' ') && (e.target as HTMLElement | null)?.tagName === 'BUTTON') return
      const key = e.key
      if (black) {
        if (key === 'F12') return
        e.preventDefault()
        setBlack(false)
        return
      }
      if (key === 'Escape') {
        e.preventDefault()
        if (panel) setPanel('')
        else {
          setCursor(pos.index)
          setPanel('overview')
        }
        return
      }
      if (key === '?') return setPanel((p) => (p === 'help' ? '' : 'help'))
      if (key === 's' || key === 'S') return setPanel((p) => (p === 'notes' ? '' : 'notes'))
      if (key === 'o' || key === 'O') {
        setPanel((p) => (p === 'overview' ? '' : 'overview'))
        return
      }
      if (key === 'f' || key === 'F') return toggleFullscreen()
      if (key === 'b' || key === 'B' || key === '.') return setBlack(true)
      if (key === 'd' || key === 'D') return openDemo()

      if (panel === 'overview') {
        const next = key === 'ArrowRight' || key === 'ArrowDown' || key === 'Tab' ? 1 : key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 0
        if (next) {
          e.preventDefault()
          if (e.shiftKey && next === 1) setCursor((c) => Math.max(0, c - 1))
          else setCursor((c) => Math.min(LAST, Math.max(0, c + next)))
          return
        }
        if (key === 'Enter' || key === ' ') {
          e.preventDefault()
          dispatch(at(cursor, 0))
          setPanel('')
        }
        return
      }

      const forward = key === 'ArrowRight' || key === 'ArrowDown' || key === ' ' || key === 'PageDown' || key === 'Enter'
      const back = key === 'ArrowLeft' || key === 'ArrowUp' || key === 'PageUp' || key === 'Backspace'
      if (forward || back) {
        e.preventDefault()
        if (panel === 'help') setPanel('')
        dispatch({ dir: forward ? 1 : -1 })
        return
      }
      if (key === 'Home') dispatch(at(0, 0))
      if (key === 'End') dispatch(at(LAST, 0))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [black, panel, pos.index, cursor, openDemo])

  // 点画面任意位置前进；总览、备注、黑屏打开时不响应
  const onRootClick = (): void => {
    if (swiped.current) {
      swiped.current = false
      return
    }
    if (!panel && !black) dispatch({ dir: 1 })
  }
  const onTouchStart = (e: ReactTouchEvent): void => {
    const t = e.touches[0]
    touch.current = t ? { x: t.clientX, y: t.clientY } : null
  }
  const onTouchEnd = (e: ReactTouchEvent): void => {
    const from = touch.current
    touch.current = null
    const t = e.changedTouches[0]
    if (!from || !t || panel || black) return
    const dx = t.clientX - from.x
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(t.clientY - from.y)) return
    swiped.current = true
    dispatch({ dir: dx < 0 ? 1 : -1 })
  }

  const left = (stage.w - CANVAS.w * stage.scale) / 2
  const top = (stage.h - CANVAS.h * stage.scale) / 2
  const progress = (pos.index + pos.step / (builds + 1)) / SLIDES.length
  const stop = (e: { stopPropagation: () => void }): void => e.stopPropagation()

  return (
    <div className="fixed inset-0 select-none overflow-hidden bg-canvas text-ink" onClick={onRootClick} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      <StageProvider value={{ scale: stage.scale, live: stage.live }}>
        <div
          data-slide={pos.index + 1}
          data-step={pos.step}
          style={{ position: 'absolute', left, top, width: CANVAS.w * stage.scale, height: CANVAS.h * stage.scale, overflow: 'hidden' }}
        >
          <DeckLayer slide={slide} step={pos.step} onDemo={slide.demo ? openDemo : null} />
        </div>
      </StageProvider>

      <div
        className={cn(
          'absolute inset-x-0 bottom-0 z-30 flex items-end justify-between gap-4 px-4 pb-3 transition-opacity duration-300',
          idle && !panel && !black ? 'pointer-events-none opacity-0' : 'opacity-100',
        )}
      >
        <span className="text-xs text-muted">空格 下一步，Esc 总览，? 全部按键</span>
        <div className="flex items-center gap-2">
          {slide.demo ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                openDemo()
              }}
              className="pointer-events-auto flex h-8 cursor-pointer items-center gap-1.5 rounded-md bg-accent px-3 text-xs font-semibold text-white transition-colors duration-150 hover:bg-accent-hover active:scale-[0.98]"
            >
              <IconTerminal2 className="size-4" />
              在模拟器中打开
            </button>
          ) : null}
          <button
            type="button"
            aria-label="按键说明"
            title="按键说明"
            onClick={(e) => {
              e.stopPropagation()
              setPanel('help')
            }}
            className="pointer-events-auto flex size-8 cursor-pointer items-center justify-center rounded-md text-muted transition-colors duration-150 hover:bg-overlay hover:text-ink"
          >
            <IconKeyboard className="size-4" />
          </button>
          <span className="text-xs tabular-nums text-muted">
            {pos.index + 1} / {SLIDES.length}
            {builds > 0 ? `，分步 ${pos.step}/${builds}` : ''}
          </span>
        </div>
      </div>
      <div className="absolute inset-x-0 bottom-0 z-40 h-[3px] bg-line">
        <motion.div className="h-full bg-accent" style={{ originX: 0 }} initial={false} animate={{ scaleX: progress }} transition={{ duration: stage.live ? 0.4 : 0, ease: EASE }} />
      </div>

      {panel === 'overview' ? (
        <Overview current={pos.index} cursor={cursor} onCursor={setCursor} onPick={(i) => { dispatch(at(i, 0)); setPanel('') }} />
      ) : null}

      {panel === 'notes' ? (
        <aside className="absolute inset-x-0 bottom-0 z-40 border-t border-line bg-panel/95 px-5 py-4 backdrop-blur" onClick={stop}>
          <div className="mx-auto flex max-w-[1100px] items-start gap-4">
            <div className="min-w-0 flex-1">
              <p className="text-xs text-muted">
                第 {pos.index + 1} 页讲者备注：{slide.title}
              </p>
              <p className="mt-1.5 text-[15px] leading-7 text-ink">{slide.notes}</p>
            </div>
            <button type="button" aria-label="关闭备注" title="关闭备注（S）" onClick={() => setPanel('')} className="flex size-8 cursor-pointer items-center justify-center rounded-md text-muted hover:bg-overlay hover:text-ink">
              <IconX className="size-4" />
            </button>
          </div>
        </aside>
      ) : null}

      {panel === 'help' ? (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-canvas/80 backdrop-blur-sm" onClick={() => setPanel('')} role="dialog" aria-label="按键说明">
          <div className="w-[520px] rounded-xl border border-line bg-panel p-6 shadow-2xl">
            <h2 className="text-base font-semibold text-ink">放映按键</h2>
            <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-3">
              {KEYS.map(([k, what]) => (
                <div key={k} className="contents">
                  <dt className="text-sm text-info">{k}</dt>
                  <dd className="text-sm text-muted">{what}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-5 text-xs text-faint">点画面任意位置也可以前进。在模拟器里按 Esc 回到这一页。</p>
          </div>
        </div>
      ) : null}

      {black ? <div className="absolute inset-0 z-50 bg-black" /> : null}
    </div>
  )
}

/** 总览：每一页最后一步的样子排成网格。缩略图是静态渲染，不放进会动的网页画面。 */
function Overview({ current, cursor, onCursor, onPick }: { current: number; cursor: number; onCursor: (i: number) => void; onPick: (i: number) => void }) {
  const grid = useRef<HTMLDivElement>(null)
  const [unit, setUnit] = useState(256)
  const gap = 20

  useEffect(() => {
    const el = grid.current
    if (!el) return
    const measure = (): void => setUnit((el.clientWidth - gap * 4) / 5)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    document.getElementById(`thumb-${cursor}`)?.scrollIntoView({ block: 'nearest' })
  }, [cursor])

  return (
    <div className="absolute inset-0 z-40 overflow-y-auto bg-canvas/95 backdrop-blur-sm" onClick={stop}>
      <div ref={grid} className="grid grid-cols-5 p-8" style={{ gap }}>
        {SLIDES.map((s, i) => (
          <button
            key={i}
            type="button"
            id={`thumb-${i}`}
            onClick={(e) => {
              e.stopPropagation()
              onPick(i)
            }}
            onMouseEnter={() => onCursor(i)}
            className="group cursor-pointer text-left"
          >
            <span className="mb-1.5 block truncate text-xs text-muted">
              <span className="tabular-nums">{i + 1}</span> {s.title}
            </span>
            <span
              className={cn(
                'relative block aspect-video overflow-hidden rounded-lg border bg-canvas transition-colors duration-150',
                i === cursor ? 'border-accent' : 'border-line group-hover:border-line-strong',
              )}
            >
              <StageProvider value={{ scale: unit / CANVAS.w, live: true }}>
                {resolve(s, maxBuild(s)).map((e) => (
                  <StaticElem key={e.id} e={e} />
                ))}
              </StageProvider>
              {s.demo ? <span className="absolute right-1.5 top-1.5 rounded bg-accent px-1.5 py-0.5 text-[11px] font-semibold text-white">可操作</span> : null}
              {i === current ? <span className="absolute bottom-1.5 left-1.5 size-1.5 rounded-full bg-accent" /> : null}
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}
