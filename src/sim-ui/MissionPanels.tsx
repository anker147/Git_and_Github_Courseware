import { IconCheck, IconChevronRight, IconTerminal2, IconX } from '@tabler/icons-react'
import { cn } from '../lib/cn'
import { MISSIONS, type Mission, type MissionProgress } from '../sim/missions'
import { PRESETS } from '../sim/scenarios'

const MARK = 'mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border'
const ACTION = 'h-7 cursor-pointer rounded-md border border-line bg-panel px-2 text-xs text-muted transition-colors duration-150 hover:border-line-strong hover:bg-overlay hover:text-ink active:scale-[0.98]'

/** 没有进行中的关卡时列出全部六个。开始一个关卡会载入它的场景。 */
export function MissionList({ done, onPick }: { done: string[]; onPick: (mission: Mission) => void }) {
  return (
    <div className="flex flex-col gap-2 p-3">
      <p className="text-sm leading-5 text-muted">六个关卡，按提示在终端和 GitHub 页签里完成，每一步都会自动判定。</p>
      {MISSIONS.map((m) => {
        const finished = done.includes(m.id)
        return (
          <button
            key={m.id}
            type="button"
            onClick={() => onPick(m)}
            className="group flex cursor-pointer items-start gap-3 rounded-lg border border-line px-3 py-2.5 text-left transition-colors duration-150 hover:border-line-strong hover:bg-overlay active:scale-[0.99]"
          >
            <span className={cn('mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border', finished ? 'border-added bg-added text-canvas' : 'border-line-strong text-faint')}>
              {finished ? <IconCheck className="size-3.5" stroke={3} /> : <IconChevronRight className="size-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-ink">{m.title}</span>
              <span className="block text-xs leading-5 text-muted">{m.intro}</span>
              <span className="mt-1 block text-xs text-faint">场景：{PRESETS.find((p) => p.id === m.preset)?.title}</span>
            </span>
          </button>
        )
      })}
    </div>
  )
}

interface ActiveProps {
  mission: Mission
  progress: MissionProgress
  onCommand: (command: string) => void
  onGithub: () => void
  onQuit: () => void
  onRestart: () => void
}

/** 进行中的关卡：当前这一步有提示和快捷按钮，做完的步骤打勾。 */
export function MissionActive({ mission, progress, onCommand, onGithub, onQuit, onRestart }: ActiveProps) {
  const { steps } = mission
  const reached = Math.min(progress.step, steps.length)
  return (
    <div className="flex flex-col gap-3 p-3">
      <div className="flex items-center gap-2">
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">{mission.title}</h2>
        <span className="shrink-0 rounded-full border border-line px-2 text-xs text-muted tabular-nums">
          {reached} / {steps.length}
        </span>
        <button type="button" aria-label="退出关卡" title="退出关卡" onClick={onQuit} className="flex size-6 cursor-pointer items-center justify-center rounded-md text-muted hover:bg-overlay hover:text-ink">
          <IconX className="size-4" />
        </button>
      </div>
      <ol className="flex flex-col gap-2">
        {steps.map((step, i) => {
          const state = progress.done || i < progress.step ? 'done' : i === progress.step ? 'current' : 'todo'
          return (
            <li key={step.do} className={cn('rounded-lg border px-3 py-2', state === 'current' ? 'border-accent/70 bg-accent-wash' : 'border-line')}>
              <div className="flex items-start gap-2 text-sm">
                <span className={cn(MARK, state === 'done' && 'border-added bg-added text-canvas', state === 'current' && 'border-accent')}>
                  {state === 'done' ? <IconCheck className="size-3" stroke={3} /> : state === 'current' ? <span className="size-1.5 rounded-full bg-accent" /> : null}
                </span>
                <span className={cn('min-w-0 flex-1 text-left leading-5', state === 'todo' ? 'text-muted' : 'font-semibold text-ink')}>{step.do}</span>
              </div>
              {state === 'current' ? (
                <div className="mt-2 flex flex-col gap-2 pl-6">
                  <p className="text-xs leading-5 text-muted">{step.hint}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {step.cmd ? (
                      <button type="button" onClick={() => step.cmd && onCommand(step.cmd)} className={cn(ACTION, 'font-mono text-info')}>
                        <span className="inline-flex items-center gap-1">
                          <IconTerminal2 className="size-3.5" />
                          {step.cmd}
                        </span>
                      </button>
                    ) : null}
                    {/GitHub/.test(step.hint) ? (
                      <button type="button" onClick={onGithub} className={ACTION}>
                        打开 GitHub
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </li>
          )
        })}
      </ol>
      {progress.done ? (
        <div className="rounded-lg border border-added/60 bg-added-wash px-3 py-2.5">
          <p className="text-sm font-semibold text-added">关卡完成</p>
          <p className="mt-1 text-xs leading-5 text-muted">{mission.outro}</p>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={onRestart} className={ACTION}>
              再做一遍
            </button>
            <button type="button" onClick={onQuit} className={ACTION}>
              回到关卡列表
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
