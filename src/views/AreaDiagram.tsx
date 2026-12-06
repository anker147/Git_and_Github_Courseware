import { IconArrowLeft, IconArrowRight, IconFile } from '@tabler/icons-react'
import { AnimatePresence, LayoutGroup, motion } from 'motion/react'
import { Fragment, useEffect, useMemo, useState } from 'react'
import { cn } from '../lib/cn'
import { useStudio } from '../lib/studio-context'
import { AREAS, AREA_META, areaModel, type Area, type AreaModel, type FileSpot } from '../sim/areas'
import { short } from '../sim/refs'
import type { FlowAction } from '../sim/studio'
import type { Tone } from '../sim/types'

const FORWARD = ['git add', 'git commit', 'git push']
const BACKWARD = ['git restore', 'git reset', 'git pull']
const SHOWN_PER_AREA = 5

/** 每种操作点亮哪几条箭头：[第几条, 方向]。 */
const FLOW_OF: Record<FlowAction, Array<[number, 'fwd' | 'back']>> = {
  add: [[0, 'fwd']],
  rm: [[0, 'fwd']],
  commit: [[1, 'fwd']],
  push: [[2, 'fwd']],
  pull: [[2, 'back']],
  restore: [[0, 'back']],
  unstage: [[1, 'back']],
  reset: [[1, 'back']],
  'reset-hard': [
    [0, 'back'],
    [1, 'back'],
  ],
  switch: [],
  merge: [],
  rebase: [],
  stash: [],
  edit: [],
}

/** 卡片配色和 git status 一致：没暂存的描红边，已暂存的描绿边，已提交的用中性色，冲突标红。 */
const CHIP: Partial<Record<Tone, string>> = {
  del: 'border-deleted/60 bg-canvas text-ink',
  add: 'border-added/60 bg-added-wash text-ink',
  ok: 'border-line-strong bg-panel text-ink',
  err: 'border-deleted bg-deleted-wash text-deleted',
}

function stateLine(area: Area, m: AreaModel): string {
  switch (area) {
    case 'work':
      return m.counts.work ? `${m.counts.work} 个文件有改动` : '没有未保存的改动'
    case 'stage':
      return m.counts.stage ? `${m.counts.stage} 个文件等着提交` : '空的'
    case 'repo': {
      const name = m.unborn ? '还没有提交' : (m.branch ?? `分离头指针 ${short(m.detached)}`)
      if (m.merging) return `${name}，合并进行中`
      if (m.rebasing) return `${name}，变基进行中`
      if (!m.upstream) return m.unborn ? name : `${name}，还没关联远程分支`
      return m.ahead || m.behind ? `${name}，领先 ${m.ahead}，落后 ${m.behind}` : `${name}，已全部推送`
    }
    default:
      if (!m.upstream) return '还没有关联远程仓库'
      if (m.behind && !m.ahead) return `${m.upstream}，有 ${m.behind} 个新提交待拉取`
      return m.ahead ? `${m.upstream}，还有 ${m.ahead} 个提交没推送` : `${m.upstream}，已同步`
  }
}

function Chip({ spot, gen }: { spot: FileSpot; gen: number }) {
  return (
    <motion.span
      layoutId={`${gen}:file:${spot.path}`}
      initial={{ opacity: 0, scale: 0.85 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.85 }}
      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
      title={`${spot.path}：${spot.tag}${spot.trail.length ? `。旧版本还留在：${spot.trail.map((a) => AREA_META[a].name).join('、')}` : ''}`}
      className={cn('flex max-w-full items-center gap-1 rounded-full border py-0.5 pr-2 pl-1.5 text-xs leading-[18px] whitespace-nowrap', CHIP[spot.tone])}    >
      {spot.trail.length ? (
        <span className="flex shrink-0 gap-0.5" aria-hidden="true">
          {spot.trail.map((a) => (
            <span key={a} className="size-1 rounded-full bg-current opacity-50" />
          ))}
        </span>
      ) : null}
      <IconFile className="size-3 shrink-0 opacity-70" />
      <span className="truncate">{spot.path}</span>
      <span className="opacity-75">{spot.tag}</span>
    </motion.span>
  )
}

function Arrow({ label, dir, hot, pulse }: { label: string; dir: 'fwd' | 'back'; hot: boolean; pulse: number }) {
  const Icon = dir === 'fwd' ? IconArrowRight : IconArrowLeft
  return (
    <div className="flex w-full flex-col items-center gap-0.5">
      <span className={cn('font-mono text-xs leading-4 transition-colors duration-200', hot ? 'font-semibold text-accent' : 'text-faint')}>{label}</span>
      <motion.div
        key={pulse}
        animate={hot ? { scaleX: [0.6, 1.15, 1] } : { scaleX: 1 }}
        transition={{ duration: 0.5, ease: 'easeOut' }}
        className={cn('flex w-full items-center transition-colors duration-200', hot ? 'text-accent' : 'text-line-strong')}
      >
        {dir === 'back' ? <Icon className="size-3.5 shrink-0" stroke={2.5} /> : null}
        <span className="h-px flex-1 bg-current" />
        {dir === 'fwd' ? <Icon className="size-3.5 shrink-0" stroke={2.5} /> : null}
      </motion.div>
    </div>
  )
}

function AreaColumn({ area, model, hot, gen }: { area: Area; model: AreaModel; hot: boolean; gen: number }) {
  const spots = model.files.filter((f) => f.area === area)
  const shown = spots.slice(0, SHOWN_PER_AREA)
  const meta = AREA_META[area]
  return (
    <div className={cn('flex min-w-0 flex-col gap-1 rounded-lg border px-2.5 py-2 transition-colors duration-300', hot ? 'border-accent/80' : 'border-line')}>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="shrink-0 text-sm font-semibold text-ink">{meta.name}</h3>
        <span className="truncate text-xs text-faint">{meta.hint}</span>
      </div>
      <div className="flex min-h-[26px] flex-wrap content-start items-center gap-1.5">
        <AnimatePresence mode="popLayout">
          {shown.map((spot) => (
            <Chip key={`${gen}:${spot.path}`} spot={spot} gen={gen} />
          ))}
        </AnimatePresence>
        {spots.length > shown.length ? (
          <span className="rounded-full border border-line px-2 text-xs leading-[18px] text-muted tabular-nums">+{spots.length - shown.length}</span>
        ) : null}
      </div>
      <p className="truncate text-xs text-muted">{stateLine(area, model)}</p>
    </div>
  )
}

/** 四区域流向图：每个文件一张卡片，停在它最新版本所在的区域；执行命令时对应的箭头亮起。 */
export function AreaDiagram({ onCommand }: { onCommand: (command: string) => void }) {
  const studio = useStudio()
  const sim = studio.sim
  const model = useMemo(() => areaModel(sim.repo, sim.folder), [sim, sim.repo, sim.folder, studio.version])
  const [flash, setFlash] = useState<{ action: FlowAction; seq: number } | null>(null)

  useEffect(() => {
    if (!studio.lastAction) return
    setFlash({ action: studio.lastAction, seq: studio.seq })
    const timer = window.setTimeout(() => setFlash(null), 2200)
    return () => window.clearTimeout(timer)
  }, [studio.seq, studio.lastAction])

  if (!sim.repo) {
    const nested = Object.keys(sim.w.folders)
      .filter((p) => p.startsWith(`${sim.w.cwd}/`) && !p.slice(sim.w.cwd.length + 1).includes('/') && sim.w.folders[p]?.repo)
      .map((p) => p.slice(sim.w.cwd.length + 1))
    return (
      <section aria-label="文件的四个区域" className="shrink-0 border-b border-line px-3 py-2">
        <div className="flex items-center justify-between gap-4 rounded-lg border border-dashed border-line px-4 py-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink">当前目录 {sim.w.cwd} 还不是 Git 仓库</p>
            <p className="text-sm text-muted">
              {nested.length ? `仓库在子文件夹里：${nested.map((n) => `cd ${n}`).join(' 或 ')}。` : 'git init 会在这个目录里建一个 .git 文件夹，用来存放全部历史记录。'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onCommand('git init')}
            className="h-8 shrink-0 cursor-pointer rounded-md border border-accent bg-accent px-3 text-sm font-semibold text-canvas transition-colors duration-150 hover:bg-accent-hover active:scale-[0.98]"
          >
            填入 git init
          </button>
        </div>
      </section>
    )
  }

  const hot = flash ? FLOW_OF[flash.action] : []
  const isHot = (index: number, dir: 'fwd' | 'back'): boolean => hot.some(([i, d]) => i === index && d === dir)
  // 箭头两端的那两个区域一起亮起
  const areaHot = (index: number): boolean => hot.some(([i]) => i === index || i + 1 === index)

  return (
    <LayoutGroup id={`areas:${studio.generation}`}>
      <section aria-label="文件的四个区域" className="shrink-0 border-b border-line px-3 py-2">
        <div className="mx-auto grid max-w-[1560px] grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr] items-stretch gap-2">
          {AREAS.map((area, i) => (
            <Fragment key={area}>
              <AreaColumn area={area} model={model} hot={areaHot(i)} gen={studio.generation} />
              {i < AREAS.length - 1 ? (
                <div className="flex w-[4.75rem] shrink-0 flex-col items-center justify-center gap-1.5">
                  <Arrow label={FORWARD[i] as string} dir="fwd" hot={isHot(i, 'fwd')} pulse={flash?.seq ?? 0} />
                  <Arrow label={BACKWARD[i] as string} dir="back" hot={isHot(i, 'back')} pulse={flash?.seq ?? 0} />
                </div>
              ) : null}
            </Fragment>
          ))}
        </div>
      </section>
    </LayoutGroup>
  )
}
