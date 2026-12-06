import { IconFileDiff } from '@tabler/icons-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { areaModel, type FileSpot } from '../sim/areas'
import { cn } from '../lib/cn'
import { useStudio } from '../lib/studio-context'

const OURS = 'bg-info/10'
const THEIRS = 'bg-accent/15'
const MARK_OURS = 'bg-info/10 font-semibold text-info'
const MARK_THEIRS = 'bg-accent/15 font-semibold text-accent-hover'

/** 把文件拆成一行行并标上高亮：<<<<<<< 到 ======= 是当前分支的写法，之后到 >>>>>>> 是对方的写法。 */
function highlight(text: string): { cls: string; text: string }[] {
  const out: { cls: string; text: string }[] = []
  let side: 'ours' | 'theirs' | null = null
  for (const line of text.split('\n')) {
    let cls = ''
    if (/^<{7}( |$)/.test(line)) {
      side = 'ours'
      cls = MARK_OURS
    } else if (side === 'ours' && /^={7}$/.test(line)) {
      side = 'theirs'
      cls = MARK_THEIRS
    } else if (side === 'theirs' && /^>{7}( |$)/.test(line)) {
      side = null
      cls = MARK_THEIRS
    } else if (side === 'ours') cls = OURS
    else if (side === 'theirs') cls = THEIRS
    out.push({ cls, text: line })
  }
  return out
}

const stripFinal = (s: string): string => (s.endsWith('\n') ? s.slice(0, -1) : s)

/** 文件编辑器：改动立刻写回工作区，冲突标记用两种底色标出来。 */
export function FileEditor({ path, onCommand }: { path: string; onCommand: (command: string) => void }) {
  const studio = useStudio()
  const sim = studio.sim
  const world = sim.folder.files[path] ?? ''
  const [raw, setRaw] = useState(() => stripFinal(world))
  const lastSaved = useRef(world)
  const pre = useRef<HTMLPreElement>(null)
  const area = useRef<HTMLTextAreaElement>(null)

  // 文件被别的命令改了（git restore、git checkout、合并）：丢掉没保存到世界的草稿，直接显示新内容
  if (world !== lastSaved.current) {
    lastSaved.current = world
    setRaw(stripFinal(world))
  }

  // 文本域要盖住整块内容，包括横向和纵向滚出去的部分，所以跟着 pre 的实际尺寸走
  useLayoutEffect(() => {
    const sync = (): void => {
      const p = pre.current
      const t = area.current
      if (!p || !t) return
      t.style.width = `${p.scrollWidth}px`
      t.style.height = `${p.scrollHeight}px`
    }
    sync()
    if (!pre.current) return
    const observer = new ResizeObserver(sync)
    observer.observe(pre.current)
    return () => observer.disconnect()
  }, [raw])

  const lines = highlight(raw)
  const spot: FileSpot | undefined = areaModel(sim.repo, sim.folder).files.find((f) => f.path === path)
  const conflict = lines.some((l) => l.cls === MARK_OURS || l.cls === MARK_THEIRS)
  const tracked = !!sim.repo && sim.repo.index[path] !== undefined
  const staged = spot?.area === 'stage'

  return (
    <div className="flex h-full min-h-0 flex-col bg-panel">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-1.5 text-sm">
        <span className="min-w-0 truncate font-mono text-xs text-muted">{path}</span>
        {spot ? <span className={cn('rounded-full px-2 text-xs leading-[18px]', spot.tone === 'add' && 'bg-added-wash text-added', spot.tone === 'del' && 'bg-deleted-wash text-deleted', spot.tone === 'err' && 'bg-deleted-wash font-semibold text-deleted', spot.tone === 'ok' && 'bg-overlay text-muted')}>{spot.tag}</span> : null}
        {sim.repo && tracked ? (
          <button
            type="button"
            onClick={() => onCommand(staged ? `git diff --staged -- ${path}` : `git diff -- ${path}`)}
            className="ml-auto inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-line px-2 text-xs text-muted transition-colors duration-150 hover:border-line-strong hover:bg-overlay hover:text-ink active:scale-[0.98]"
          >
            <IconFileDiff className="size-3.5" />
            查看改动
          </button>
        ) : null}
      </div>
      {conflict ? (
        <p className="shrink-0 border-b border-line bg-deleted-wash px-3 py-1.5 text-xs leading-5 text-ink">
          这个文件有冲突。<b className="text-info">蓝色</b>是当前分支的写法，<b className="text-accent-hover">橙色</b>是对方的写法。删掉不要的那一半和三行标记，只留下一份定稿。
        </p>
      ) : null}
      <div className="relative min-h-0 flex-1 overflow-auto">
        <pre ref={pre} aria-hidden="true" className="editor-layer m-0 block w-max min-w-full rounded-none border-0 bg-transparent text-ink">
          {lines.map((line, i) => (
            <div key={i} className={cn('min-h-[1.6em]', line.cls)}>
              {line.text === '' ? ' ' : line.text}
            </div>
          ))}
        </pre>
        <textarea
          ref={area}
          value={raw}
          onChange={(e) => {
            const next = e.target.value
            setRaw(next)
            // 和编辑器一样：有内容就以换行结尾，不然 git diff 会多出一句「文件末尾没有换行」
            const saved = next === '' || next.endsWith('\n') ? next : `${next}\n`
            lastSaved.current = saved
            studio.editFile(path, saved)
          }}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          aria-label={`编辑 ${path}`}
          className="editor-layer absolute top-0 left-0 h-auto w-auto resize-none overflow-hidden border-0 bg-transparent text-transparent caret-ink outline-none"
        />
      </div>
    </div>
  )
}
