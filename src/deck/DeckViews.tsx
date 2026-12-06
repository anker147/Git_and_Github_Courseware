import { motion, type Transition } from 'motion/react'
import { createContext, useContext, type CSSProperties, type MouseEvent as ReactMouseEvent } from 'react'
import { GithubApp } from '../github/GithubApp'
import { StudioProvider } from '../lib/studio-context'
import { Studio } from '../sim/studio'
import { parasOf } from './builders'
import { exportStudio } from './fixtures'
import { HEX, PT, type Align, type Elem, type LineElem, type Rich, type ShapeElem, type TextElem, type TextSpec, type Valign, type ViewElem, type ViewName } from './model'

/** 翻页和移动的时长与缓动 */
export const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1]
const MOVE: Transition = { duration: 0.6, ease: EASE }
const NOW: Transition = { duration: 0 }

/**
 * 画布是 1600×900，放映时整体缩放到窗口大小。
 * 缩放不用 CSS transform，而是把每个坐标和字号都乘以同一个系数：
 * 元素外面没有带 transform 的祖先，位置变化的动画才不会被算错。
 */
interface Stage {
  scale: number
  /** 窗口大小刚变过的那几帧不做动画：所有坐标都变了，让它们直接到位 */
  live: boolean
}
const StageCtx = createContext<Stage>({ scale: 1, live: true })
export const StageProvider = StageCtx.Provider
const useStage = (): Stage => useContext(StageCtx)
const useStageScale = (): number => useStage().scale

/** 这一次渲染里，一个元素是要入场、要离场，还是留在原地。 */
export interface Cue {
  enter: boolean
  leaving: boolean
  delay: number
}

const ALIGN: Record<Align, string> = { left: 'flex-start', center: 'center', right: 'flex-end' }
const JUSTIFY: Record<Valign, string> = { top: 'flex-start', middle: 'center', bottom: 'flex-end' }

/** 文字框里不随缩放和动画变化的样式。等宽文字不换行，构建时已经折好行；正文按正常规则换行。 */
function textLayout(spec: TextSpec): CSSProperties {
  return {
    display: 'flex',
    flexDirection: 'column',
    justifyContent: JUSTIFY[spec.valign ?? 'top'],
    alignItems: ALIGN[spec.align ?? 'left'],
    textAlign: spec.align ?? 'left',
    fontFamily: spec.mono ? 'var(--font-mono)' : 'var(--font-sans)',
    fontWeight: spec.bold ? 700 : 400,
    whiteSpace: spec.mono ? 'pre' : 'pre-wrap',
    overflowWrap: spec.mono ? 'normal' : 'break-word',
    overflow: spec.mono ? 'hidden' : 'visible',
  }
}

/** 字号、行高、颜色：动效版里由 Motion 插值，所以单独拿出来传。 */
function tweened(spec: TextSpec, s: number): Record<string, number | string> {
  return { fontSize: spec.size * PT * s, lineHeight: spec.leading ?? 1.3, color: HEX[spec.color] }
}

const textStyle = (spec: TextSpec, s: number): CSSProperties => ({ ...textLayout(spec), ...tweened(spec, s) })

function Runs({ text }: { text: TextSpec['text'] }) {
  return (
    <>
      {parasOf(text).map((runs: Rich[], i: number) => (
        <p key={i} style={{ margin: 0 }}>
          {runs.map((r: Rich, j: number) => (
            <span key={j} style={r.c || r.b ? { color: r.c ? HEX[r.c] : undefined, fontWeight: r.b ? 700 : undefined } : undefined}>
              {r.t || (runs.length === 1 ? '\u00a0' : '')}
            </span>
          ))}
        </p>
      ))}
    </>
  )
}

/** 形状的位置、边框、底色。圆角和描边都跟着缩放系数走。 */
function shapeBox(e: ShapeElem, s: number): CSSProperties & { borderWidth: number } {
  const radius = e.shape === 'circle' ? '50%' : e.shape === 'pill' ? `${(e.h * s) / 2}px` : `${(e.shape === 'round' ? (e.radius ?? 12) : 0) * s}px`
  const borderWidth = (e.stroke ? (e.strokeW ?? 1) : 0) * s
  return {
    position: 'absolute',
    left: e.x * s,
    top: e.y * s,
    width: e.w * s,
    height: e.h * s,
    boxSizing: 'border-box',
    borderRadius: radius,
    borderWidth,
    borderStyle: e.dash ? 'dashed' : 'solid',
    borderColor: e.stroke ? HEX[e.stroke] : 'transparent',
    background: e.fill ? HEX[e.fill] : 'transparent',
  }
}

const TIP = 16

/** 线是一根细长的小条：横着的缩放 X，竖着的缩放 Y，起点那一端固定不动。 */
function lineParts(e: LineElem, s: number) {
  const width = (e.width ?? 3) * s
  const horiz = Math.abs(e.x2 - e.x) >= Math.abs(e.y2 - e.y)
  const dir = (horiz ? e.x2 - e.x : e.y2 - e.y) < 0 ? -1 : 1
  const arrow = e.arrow === 'end' || e.arrow === 'both'
  // 箭头的尖端落在终点上，线身缩短一点，不从箭头里露出来
  const reach = arrow ? 10 * s : 0
  const x1 = e.x * s
  const y1 = e.y * s
  const x2 = e.x2 * s - (horiz ? reach * dir : 0)
  const y2 = e.y2 * s - (horiz ? 0 : reach * dir)
  return {
    horiz,
    dir,
    arrow,
    box: { left: horiz ? Math.min(x1, x2) : x1 - width / 2, top: horiz ? y1 - width / 2 : Math.min(y1, y2), width: horiz ? Math.abs(x2 - x1) : width, height: horiz ? width : Math.abs(y2 - y1) },
    tip: { left: e.x2 * s - (TIP * s) / 2, top: e.y2 * s - (TIP * s) / 2 },
    // 起点在右端或者下端时，小条从那一头长出来
    originX: horiz ? (dir < 0 ? 1 : 0) : 0.5,
    originY: horiz ? 0.5 : dir < 0 ? 1 : 0,
    paint: e.dash ? `repeating-linear-gradient(${horiz ? 90 : 0}deg, ${HEX[e.color]} 0 ${8 * s}px, transparent ${8 * s}px ${14 * s}px)` : HEX[e.color],
  }
}

const TIPS: Record<string, string> = {
  '1,0': `${TIP},${TIP / 2} 2,1 2,${TIP - 1}`,
  '-1,0': `0,${TIP / 2} ${TIP - 2},1 ${TIP - 2},${TIP - 1}`,
  '0,1': `${TIP / 2},${TIP} 1,2 ${TIP - 1},2`,
  '0,-1': `${TIP / 2},0 1,${TIP - 2} ${TIP - 1},${TIP - 2}`,
}

function ArrowHead({ e, s }: { e: LineElem; s: number }) {
  const p = lineParts(e, s)
  return (
    <div style={{ position: 'absolute', ...p.tip, width: TIP * s, height: TIP * s }}>
      <svg viewBox={`0 0 ${TIP} ${TIP}`} width={TIP * s} height={TIP * s} aria-hidden="true">
        <polygon points={TIPS[`${p.horiz ? p.dir : 0},${p.horiz ? 0 : p.dir}`]} fill={HEX[e.color]} />
      </svg>
    </div>
  )
}

/** 缩略图和总览用的静态渲染：同样的坐标，没有动效。 */
export function StaticElem({ e }: { e: Elem }) {
  const s = useStageScale()
  if (e.kind === 'text') {
    return (
      <div style={{ position: 'absolute', left: e.x * s, top: e.y * s, width: e.w * s, height: e.h * s, ...textStyle(e, s) }}>
        <Runs text={e.text} />
      </div>
    )
  }
  if (e.kind === 'shape') {
    return (
      <div style={shapeBox(e, s)}>
        {e.text ? (
          <div style={{ position: 'absolute', inset: 0, padding: `0 ${12 * s}px`, ...textStyle(e.text, s) }}>
            <Runs text={e.text.text} />
          </div>
        ) : null}
      </div>
    )
  }
  if (e.kind === 'line') {
    const p = lineParts(e, s)
    return (
      <>
        <div style={{ position: 'absolute', ...p.box, background: p.paint }} />
        {p.arrow ? <ArrowHead e={e} s={s} /> : null}
      </>
    )
  }
  return <div style={{ position: 'absolute', left: e.x * s, top: e.y * s, width: e.w * s, height: e.h * s, borderRadius: 12 * s, background: HEX.panel, border: `${s}px solid ${HEX.line}` }} />
}

/** 元素各种变化各自的时长 */
type Timing = {
  layout: Transition
  opacity: Transition
  y: Transition
  scale: Transition
  scaleX: Transition
  scaleY: Transition
  fontSize: Transition
  lineHeight: Transition
  backgroundColor: Transition
  borderColor: Transition
  /** 箭头 */
  tip: Transition
}

/** 位置移动 0.6 秒，入场按它排到的次序延迟，离场 0.2 秒。 */
function timing(c: Cue, live: boolean, grow = false): Timing {
  const wait = live ? c.delay : 0
  const fade: Transition = { duration: c.leaving ? 0.22 : 0.45, delay: c.leaving ? 0 : wait, ease: 'easeOut' }
  const glide: Transition = { duration: 0.6, delay: wait, ease: EASE }
  return {
    layout: live ? MOVE : NOW,
    opacity: live ? fade : NOW,
    y: live ? glide : NOW,
    scale: live ? { type: 'spring', stiffness: 420, damping: 26, delay: wait } : NOW,
    scaleX: live ? glide : NOW,
    scaleY: live ? glide : NOW,
    fontSize: live ? MOVE : NOW,
    lineHeight: live ? MOVE : NOW,
    backgroundColor: live ? MOVE : NOW,
    borderColor: live ? MOVE : NOW,
    // 线画完之后箭头才出现
    tip: live ? { duration: 0.2, delay: c.leaving ? 0 : wait + (grow ? 0.45 : 0) } : NOW,
  }
}

/**
 * 会移动的元素（move 组）画在其它元素上面。
 * 它在页面里的次序跟着组里第一个元素走，移动之后可能落到后面才画的区域面板底下，不抬起来就会被盖住。
 */
const moving = (e: Elem): CSSProperties => (e.move ? { zIndex: 3 } : {})

function AnimText({ e, c }: { e: TextElem; c: Cue }) {
  const s = useStageScale()
  const live = useStage().live
  return (
    <motion.div
      layout="position"
      initial={c.enter ? { opacity: 0, y: e.anim === 'rise' ? 16 : 0 } : false}
      animate={{ opacity: c.leaving ? 0 : 1, y: 0, ...tweened(e, s) }}
      data-eid={e.id}
      transition={timing(c, live)}
      style={{ position: 'absolute', left: e.x * s, top: e.y * s, width: e.w * s, height: e.h * s, ...textLayout(e), ...moving(e) }}
    >
      <Runs text={e.text} />
    </motion.div>
  )
}

function AnimShape({ e, c, onDemo }: { e: ShapeElem; c: Cue; onDemo: (() => void) | null }) {
  const s = useStageScale()
  const live = useStage().live
  const { background, borderColor, ...box } = shapeBox(e, s)
  const click = onDemo
    ? (ev: ReactMouseEvent): void => {
        ev.stopPropagation()
        onDemo()
      }
    : undefined
  return (
    <motion.div
      layout
      initial={c.enter ? { opacity: 0, y: e.anim === 'rise' ? 16 : 0, scale: e.anim === 'pop' ? 0.55 : 1 } : false}
      animate={{ opacity: c.leaving ? 0 : 1, y: 0, scale: 1, backgroundColor: background, borderColor }}
      data-eid={e.id}
      transition={timing(c, live)}
      // 传了 onDemo 的是第 24 页那个橙色的「在模拟器中打开」，在网页版里可以真的点
      className={onDemo ? 'cursor-pointer' : undefined}
      role={onDemo ? 'button' : undefined}
      tabIndex={onDemo ? 0 : undefined}
      aria-label={onDemo ? '在模拟器中打开' : undefined}
      onClick={click}
      style={{ ...box, ...moving(e), ...(onDemo ? { pointerEvents: 'auto' } : {}) }}
    >
      {e.text ? (
        <motion.div layout style={{ position: 'absolute', inset: 0, padding: `0 ${12 * s}px`, ...textStyle(e.text, s) }}>
          <Runs text={e.text.text} />
        </motion.div>
      ) : null}
    </motion.div>
  )
}

function AnimLine({ e, c }: { e: LineElem; c: Cue }) {
  const s = useStageScale()
  const live = useStage().live
  const p = lineParts(e, s)
  const grow = e.anim === 'draw' || e.anim === 'wipe'
  const t = timing(c, live, grow)
  const head = (
    <svg viewBox={`0 0 ${TIP} ${TIP}`} width={TIP * s} height={TIP * s} aria-hidden="true">
      <polygon points={TIPS[`${p.horiz ? p.dir : 0},${p.horiz ? 0 : p.dir}`]} fill={HEX[e.color]} />
    </svg>
  )
  return (
    <>
      <motion.div
        layout
        initial={c.enter ? { opacity: 0, scaleX: grow && p.horiz ? 0 : 1, scaleY: grow && !p.horiz ? 0 : 1 } : false}
        animate={{ opacity: c.leaving ? 0 : 1, scaleX: 1, scaleY: 1 }}
        data-eid={e.id}
        transition={{ layout: t.layout, opacity: t.opacity, scaleX: t.scaleX, scaleY: t.scaleY }}
        style={{ position: 'absolute', ...p.box, background: p.paint, originX: p.originX, originY: p.originY }}
      />
      {p.arrow ? (
        <motion.div layout="position" initial={c.enter ? { opacity: 0 } : false} animate={{ opacity: c.leaving ? 0 : 1 }} transition={{ layout: t.layout, opacity: t.tip }} style={{ position: 'absolute', ...p.tip, width: TIP * s, height: TIP * s }}>
          {head}
        </motion.div>
      ) : null}
    </>
  )
}

/** 每个画面一个定格的会话，整个放映过程里只创建一次。 */
const studios = new Map<ViewName, Studio>()
export function viewStudio(name: ViewName): Studio {
  let studio = studios.get(name)
  if (!studio) {
    studio = exportStudio(name)
    studios.set(name, studio)
  }
  return studio
}

/** GitHub 页面按画布上的原始尺寸排版；外层的盒子负责把它缩放到画面的大小。 */
export function ViewContent({ name }: { name: ViewName }) {
  return (
    <StudioProvider studio={viewStudio(name)}>
      <GithubApp />
    </StudioProvider>
  )
}

function AnimView({ e, c }: { e: ViewElem; c: Cue }) {
  const s = useStageScale()
  const live = useStage().live
  return (
    <motion.div
      layout
      initial={c.enter ? { opacity: 0, y: 16 } : false}
      animate={{ opacity: c.leaving ? 0 : 1, y: 0 }}
      data-eid={e.id}
      transition={{ layout: live ? MOVE : NOW, opacity: live ? { duration: 0.45, delay: c.leaving ? 0 : c.delay, ease: 'easeOut' } : NOW, y: live ? { duration: 0.6, delay: c.delay, ease: EASE } : NOW }}
      style={{ position: 'absolute', left: e.x * s, top: e.y * s, width: e.w * s, height: e.h * s, overflow: 'hidden', borderRadius: 12 * s, pointerEvents: 'none', ...moving(e) }}
    >
      <div className="origin-top-left" style={{ width: e.w, height: e.h, transform: `scale(${s})` }}>
        <ViewContent name={e.view} />
      </div>
    </motion.div>
  )
}

/** 放映时的一个元素。id 相同的元素跨页一直是同一个组件，所以位置的变化会变成一段移动。 */
export function StageElem({ e, c, onDemo }: { e: Elem; c: Cue; onDemo: (() => void) | null }) {
  if (e.kind === 'view') return <AnimView e={e} c={c} />
  if (e.kind === 'text') return <AnimText e={e} c={c} />
  if (e.kind === 'shape') return <AnimShape e={e} c={c} onDemo={onDemo && e.id === 'open-sim' ? onDemo : null} />
  return <AnimLine e={e} c={c} />
}
