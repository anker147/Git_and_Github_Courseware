import { Tabs } from '@base-ui/react'
import { IconFlag } from '@tabler/icons-react'
import { useEffect, useRef, useState } from 'react'
import { Button, Modal } from '../components/ui'
import { cn } from '../lib/cn'
import { useStudio } from '../lib/studio-context'
import { missionById, type Mission } from '../sim/missions'
import { PRESETS } from '../sim/scenarios'
import { TEAMMATE, teammateOptions } from '../sim/teammate'
import { MissionActive, MissionList } from './MissionPanels'

const TAB = 'flex h-8 cursor-pointer items-center rounded-md px-3 text-sm text-muted transition-colors duration-150 hover:bg-overlay hover:text-ink data-[active]:bg-canvas data-[active]:font-semibold data-[active]:text-ink'

/** 队友面板：上面是他能做的几个动作，下面是关卡进度和他的留言。 */
function FeedPanel() {
  const studio = useStudio()
  const options = teammateOptions(studio.sim)
  const end = useRef<HTMLLIElement>(null)
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' })
  }, [studio.feed.length])
  const locked = options.every((o) => o.disabled)
  return (
    <div className="flex h-full flex-col">
      <div className="grid shrink-0 grid-cols-2 gap-1.5 border-b border-line p-3">
        {options.map((option, i) => (
          <button
            key={option.id}
            type="button"
            disabled={option.disabled}
            title={option.disabled ? '先关联 GitHub 仓库；评审相关的操作还要有一个打开的 PR' : option.detail}
            onClick={() => studio.teammate(option.id)}
            className={cn(
              'flex flex-col items-start rounded-lg border border-line px-2.5 py-1.5 text-left transition-colors duration-150',
              i === 0 && 'col-span-2',
              option.disabled ? 'cursor-not-allowed opacity-45' : 'cursor-pointer hover:border-line-strong hover:bg-overlay active:scale-[0.98]',
            )}
          >
            <span className="text-xs font-semibold text-ink">{option.label}</span>
            <span className="text-xs leading-4 text-muted">{option.detail}</span>
          </button>
        ))}
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto p-3" aria-label="队友留言和关卡进度">
        {studio.feed.length ? (
          studio.feed.map((line) => (
            <li key={line.id} className="line-in mb-3 flex gap-2.5">
              {line.from === 'teammate' ? (
                <span
                  aria-label="陈宇"
                  title="陈宇"
                  className="flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-canvas"
                  style={{ background: studio.sim.w.github.users[TEAMMATE]?.color ?? 'var(--color-teammate)' }}
                >
                  陈
                </span>
              ) : (
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-wash text-accent">
                  <IconFlag className="size-3.5" />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-xs text-faint">{line.from === 'teammate' ? '陈宇' : '关卡进度'}</p>
                <p className="text-sm leading-5 break-words text-ink">{line.text}</p>
              </div>
            </li>
          ))
        ) : (
          <li className="rounded-lg border border-dashed border-line px-3 py-4 text-sm leading-5 text-muted">
            {locked ? '当前仓库还没有关联 GitHub。执行 git remote add origin 加上仓库地址之后，陈宇才能和你协作。' : '点上面的按钮，让陈宇往 main 推一个提交，或者改你正在改的文件，看看 git status 和提交图谱怎么变。'}
          </li>
        )}
        <li ref={end} aria-hidden="true" />
      </ul>
    </div>
  )
}

/** 右下角：关卡和队友两个页签。 */
export function SidePanels({ onCommand, onGithub }: { onCommand: (command: string) => void; onGithub: () => void }) {
  const studio = useStudio()
  const progress = studio.mission
  const mission = progress ? missionById(progress.id) : undefined
  const [pending, setPending] = useState<Mission | null>(null)

  return (
    <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-line bg-panel">
      <Tabs.Root defaultValue="mission">
        <Tabs.List className="flex shrink-0 gap-1 border-b border-line px-2 py-1">
          <Tabs.Tab value="mission" className={TAB}>
            关卡
          </Tabs.Tab>
          <Tabs.Tab value="feed" className={TAB}>
            队友与动态
          </Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="mission" className="min-h-0 flex-1 overflow-y-auto focus-visible:outline-none">
          {progress && mission ? (
            <MissionActive
              mission={mission}
              progress={progress}
              onCommand={onCommand}
              onGithub={onGithub}
              onQuit={() => studio.quitMission()}
              onRestart={() => studio.startMission(mission.id)}
            />
          ) : (
            <MissionList done={studio.done} onPick={setPending} />
          )}
        </Tabs.Panel>
        <Tabs.Panel value="feed" className="min-h-0 flex-1 overflow-y-auto focus-visible:outline-none">
          <FeedPanel />
        </Tabs.Panel>
      </Tabs.Root>

      <Modal
        danger
        open={pending !== null}
        onOpenChange={(open) => !open && setPending(null)}
        title={`开始关卡「${pending?.title ?? ''}」？`}
        description={`会载入场景「${pending ? (PRESETS.find((p) => p.id === pending.preset)?.title ?? '') : ''}」，当前的文件、提交和终端记录都会被替换。`}
        footer={
          <>
            <Button onClick={() => setPending(null)}>取消</Button>
            <Button
              variant="primary"
              onClick={() => {
                if (pending) studio.startMission(pending.id)
                setPending(null)
              }}
            >
              开始
            </Button>
          </>
        }
      />
    </section>
  )
}
