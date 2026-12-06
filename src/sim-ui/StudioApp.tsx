import { Tabs } from '@base-ui/react'
import { IconArrowLeft, IconBook, IconFileText, IconMinus, IconPlus, IconRefresh, IconTerminal2, IconX } from '@tabler/icons-react'
import { siGit, siGithub } from 'simple-icons'
import { useEffect, useState } from 'react'
import { Button, Modal, SelectField, Toggle } from '../components/ui'
import { GithubApp } from '../github/GithubApp'
import { cn } from '../lib/cn'
import { go } from '../lib/router'
import { useStudio } from '../lib/studio-context'
import { PRESETS, type PresetId } from '../sim/scenarios'
import { AreaDiagram } from '../views/AreaDiagram'
import { CommitGraph } from '../views/CommitGraph'
import { Terminal } from '../views/Terminal'
import { FileEditor } from './FileEditor'
import { FilePanel } from './FilePanel'
import { HelpModal } from './HelpModal'
import { SidePanels } from './SidePanels'

type Center = 'terminal' | 'github' | 'file'

const TAB = 'flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-3 text-sm text-muted transition-colors duration-150 hover:bg-overlay hover:text-ink data-[active]:bg-canvas data-[active]:font-semibold data-[active]:text-ink'
const LOGO = 'inline-flex size-8 shrink-0 items-center justify-center rounded-md bg-panel'
const FONT_MIN = 14
const FONT_MAX = 20

/** 虚拟操作台：顶栏、四区域图、文件面板、终端与 GitHub、提交图谱、关卡和队友。 */
export function StudioApp({ returnTo }: { returnTo: number | null }) {
  const studio = useStudio()
  const [center, setCenter] = useState<Center>('terminal')
  const [draft, setDraft] = useState<{ command: string; nonce: number } | null>(null)
  const [help, setHelp] = useState(false)
  const [scene, setScene] = useState<PresetId | null>(null)
  const [resetting, setResetting] = useState(false)
  const path = studio.openFile
  const font = studio.settings.font

  // 字号调节：改根元素的字号，所有按 rem 排的间距和文字一起缩放
  useEffect(() => {
    document.documentElement.style.fontSize = `${font}px`
    return () => {
      document.documentElement.style.fontSize = ''
    }
  }, [font])

  useEffect(() => {
    if (!path && center === 'file') setCenter('terminal')
  }, [path, center])

  const leave = (): void => go(returnTo ? `/${returnTo}` : '/')

  // 从讲义跳进来时，按 Esc 回到那一页
  useEffect(() => {
    if (returnTo === null) return
    const onKey = (e: globalThis.KeyboardEvent): void => {
      const target = e.target as HTMLElement | null
      const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      if (e.key === 'Escape' && !typing) leave()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [returnTo])

  const fill = (command: string): void => {
    setCenter('terminal')
    setDraft({ command, nonce: Date.now() })
  }
  const openGithub = (): void => setCenter('github')
  const openFile = (target: string): void => {
    studio.open(target)
    setCenter('file')
  }
  const preset: PresetId = (PRESETS.some((p) => p.id === studio.sim.w.preset) ? studio.sim.w.preset : 'repo') as PresetId
  const sceneTitle = (id: PresetId): string => PRESETS.find((p) => p.id === id)?.title ?? id

  return (
    <div className="flex h-dvh min-w-[1120px] flex-col bg-canvas text-ink">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-line px-3">
        <div className="flex items-center gap-2">
          <span className={LOGO} aria-hidden="true">
            <svg viewBox="0 0 24 24" className="size-5" fill="var(--color-accent)">
              <path d={siGit.path} />
            </svg>
          </span>
          <h1 className="text-base font-semibold whitespace-nowrap">Git 虚拟操作台</h1>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-sm whitespace-nowrap text-muted">场景</span>
          <SelectField label="场景" value={preset} onChange={setScene} items={PRESETS.map((p) => ({ value: p.id, label: p.title, hint: p.blurb }))} className="w-36" />
        </div>
        {returnTo !== null ? <span className="rounded-full border border-line px-2.5 py-0.5 text-xs text-muted">演示模式，按 Esc 返回讲义</span> : null}
        <div className="ml-auto flex items-center gap-2">
          <label className="flex cursor-pointer items-center gap-2 text-sm whitespace-nowrap text-muted">
            中文解读
            <Toggle checked={studio.settings.zh} onChange={(zh) => studio.patchSettings({ zh })} label="显示中文解读" />
          </label>
          <div className="flex items-center gap-0.5" role="group" aria-label="界面字号">
            <Button small variant="ghost" aria-label="减小字号" disabled={font <= FONT_MIN} onClick={() => studio.patchSettings({ font: font - 1 })}>
              <IconMinus className="size-4" />
            </Button>
            <span className="w-6 text-center text-sm text-muted tabular-nums" title="界面字号（像素）">
              {font}
            </span>
            <Button small variant="ghost" aria-label="增大字号" disabled={font >= FONT_MAX} onClick={() => studio.patchSettings({ font: font + 1 })}>
              <IconPlus className="size-4" />
            </Button>
          </div>
          <Button onClick={() => setHelp(true)}>
            <IconBook className="size-4" />
            速查表
          </Button>
          <Button onClick={() => setResetting(true)}>
            <IconRefresh className="size-4" />
            重置
          </Button>
          <Button onClick={leave}>
            <IconArrowLeft className="size-4" />
            返回讲义
          </Button>
        </div>
      </header>

      <AreaDiagram onCommand={fill} />

      <main className="flex min-h-0 flex-1 gap-3 px-3 pb-3">
        <FilePanel onOpen={openFile} />

        <section className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-line bg-panel">
          <Tabs.Root value={center} onValueChange={(value) => setCenter(value as Center)}>
            <Tabs.List className="flex shrink-0 items-center gap-1 border-b border-line px-2 py-1">
              <Tabs.Tab value="terminal" className={TAB}>
                <IconTerminal2 className="size-4" />
                终端
              </Tabs.Tab>
              <Tabs.Tab value="github" className={TAB}>
                <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden="true">
                  <path d={siGithub.path} />
                </svg>
                GitHub
              </Tabs.Tab>
              {path ? (
                <span className="flex items-center">
                  <Tabs.Tab value="file" className={cn(TAB, 'pr-1.5')}>
                    <IconFileText className="size-4" />
                    <span className="max-w-48 truncate font-mono text-xs">{path}</span>
                  </Tabs.Tab>
                  <button type="button" aria-label={`关闭 ${path}`} title="关闭" onClick={() => studio.open(null)} className="-ml-1.5 flex size-6 cursor-pointer items-center justify-center rounded-md text-muted hover:bg-overlay hover:text-ink">
                    <IconX className="size-3.5" />
                  </button>
                </span>
              ) : null}
            </Tabs.List>
            <div className="min-h-0 flex-1">
              <Tabs.Panel value="terminal" keepMounted className="h-full focus-visible:outline-none">
                <Terminal active={center === 'terminal'} onEscape={returnTo !== null ? leave : undefined} draft={draft} />
              </Tabs.Panel>
              <Tabs.Panel value="github" keepMounted className="h-full bg-canvas p-2 focus-visible:outline-none">
                <GithubApp />
              </Tabs.Panel>
              <Tabs.Panel value="file" keepMounted className="h-full focus-visible:outline-none">
                {path ? <FileEditor key={path} path={path} onCommand={fill} /> : null}
              </Tabs.Panel>
            </div>
          </Tabs.Root>
        </section>

        <aside className="flex w-[21.5rem] shrink-0 flex-col gap-3">
          <section className="flex h-[17.75rem] shrink-0 flex-col overflow-hidden rounded-xl border border-line bg-panel" aria-label="提交图谱">
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-3 py-1.5">
              <h2 className="text-sm font-semibold">提交图谱</h2>
              <span className="truncate text-xs text-faint">与 git log --graph 一致</span>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto py-1">
              <CommitGraph
                repo={studio.sim.repo}
                myName={studio.sim.w.github.users[studio.sim.w.github.me]?.name ?? ''}
                generation={studio.generation}
                version={studio.version}
                now={studio.sim.now()}
              />
            </div>
          </section>
          <SidePanels onCommand={fill} onGithub={openGithub} />
        </aside>
      </main>

      <HelpModal open={help} onOpenChange={setHelp} onCommand={fill} />
      <Modal
        danger
        open={scene !== null}
        onOpenChange={(open) => !open && setScene(null)}
        title={`切换到场景「${scene ? sceneTitle(scene) : ''}」？`}
        description="当前的文件、提交、GitHub 状态和终端记录都会被替换。"
        footer={
          <>
            <Button onClick={() => setScene(null)}>取消</Button>
            <Button
              variant="primary"
              onClick={() => {
                if (scene) studio.load(scene)
                setScene(null)
              }}
            >
              切换
            </Button>
          </>
        }
      />
      <Modal
        danger
        open={resetting}
        onOpenChange={setResetting}
        title={`重置场景「${sceneTitle(preset)}」？`}
        description="回到这个场景刚打开时的样子：你做的提交、推送和关卡进度都会清空。"
        footer={
          <>
            <Button onClick={() => setResetting(false)}>取消</Button>
            <Button
              variant="primary"
              onClick={() => {
                studio.reset()
                setResetting(false)
              }}
            >
              重置
            </Button>
          </>
        }
      />
    </div>
  )
}
