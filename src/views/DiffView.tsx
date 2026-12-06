import type { FileDiff, LineOp } from '../sim/diff'

const MAX_LINES = 400

function Op({ op }: { op: LineOp }) {
  const sign = op.type === '+' ? '+' : op.type === '-' ? '-' : ' '
  return (
    <div
      className={
        op.type === '+' ? 'bg-added-wash text-added' : op.type === '-' ? 'bg-deleted-wash text-deleted' : 'text-muted'
      }
    >
      <span className="inline-block w-9 shrink-0 pr-2 text-right opacity-50 tabular-nums select-none">{op.type === '+' ? '' : op.a + 1}</span>
      <span className="inline-block w-9 shrink-0 pr-2 text-right opacity-50 tabular-nums select-none">{op.type === '-' ? '' : op.b + 1}</span>
      <span className="inline-block w-5 shrink-0 text-center select-none">{sign}</span>
      <span className="whitespace-pre">{op.text}</span>
    </div>
  )
}

/** 一个文件的逐行差异：左侧是新旧行号，绿色是新增，红色是删除。 */
export function DiffView({ fd }: { fd: FileDiff }) {
  const state = fd.a === undefined ? '新增' : fd.b === undefined ? '删除' : fd.from ? `由 ${fd.from} 改名` : '修改'
  return (
    <div className="overflow-hidden rounded-md border border-line">
      <div className="flex items-center gap-3 border-b border-line bg-panel px-3 py-1.5 font-mono text-xs">
        <span className="min-w-0 truncate text-ink">{fd.path}</span>
        <span className="shrink-0 text-muted">{state}</span>
        <span className="ml-auto shrink-0 text-added tabular-nums">+{fd.add}</span>
        <span className="shrink-0 text-deleted tabular-nums">-{fd.del}</span>
      </div>
      <div className="overflow-x-auto bg-inset py-1 font-mono text-xs leading-5">
        {fd.ops.length ? (
          fd.ops.slice(0, MAX_LINES).map((op, i) => <Op key={i} op={op} />)
        ) : (
          <div className="px-3 text-muted">只改了文件名，内容没有变。</div>
        )}
        {fd.ops.length > MAX_LINES ? <div className="px-3 text-faint">（后面的 {fd.ops.length - MAX_LINES} 行已省略）</div> : null}
      </div>
    </div>
  )
}

export function DiffList({ fds }: { fds: FileDiff[] }) {
  return (
    <div className="flex flex-col gap-3">
      {fds.map((fd) => (
        <DiffView key={fd.path} fd={fd} />
      ))}
    </div>
  )
}
