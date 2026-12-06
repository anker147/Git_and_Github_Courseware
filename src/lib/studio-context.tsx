import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { PresetId } from '../sim/scenarios'
import { Studio } from '../sim/studio'
import { loadSession, saveSession } from './storage'

const StudioCtx = createContext<Studio | null>(null)

/**
 * 整个虚拟操作台共用一个 Studio。
 * 指定场景时打开一个全新的世界；否则恢复上次自动保存的进度。
 * 也可以从外面传进来一个现成的会话（讲义里嵌入的画面）：它是定格的，不自动保存，时钟也不走。
 */
export function StudioProvider({ preset, studio, children }: { preset?: PresetId | null; studio?: Studio; children: ReactNode }) {
  const [live] = useState<Studio>(() => studio ?? (preset ? new Studio(preset) : (Studio.fromSaved(loadSession()) ?? new Studio('repo'))))
  const frozen = studio !== undefined
  const version = useSyncExternalStore(live.subscribe, live.getVersion, live.getVersion)

  // 每次变化后半秒写一次 localStorage
  useEffect(() => {
    if (frozen) return
    const timer = window.setTimeout(() => saveSession(JSON.stringify(live.toSaved())), 500)
    return () => window.clearTimeout(timer)
  }, [live, version, frozen])

  // 模拟持续集成：PR 的自动检查过几秒变绿
  useEffect(() => {
    if (frozen) return
    const id = window.setInterval(() => live.tick(), 1000)
    return () => window.clearInterval(id)
  }, [live, frozen])

  return <StudioCtx.Provider value={live}>{children}</StudioCtx.Provider>
}

/**
 * 取出共用的 Studio，并且在它每次变化时让调用它的组件重新渲染。
 * Studio 始终是同一个对象（仓库是原地修改的），所以每个用到它的组件都要自己订阅，不能指望上层把新的值传下来。
 */
export function useStudio(): Studio {
  const studio = useContext(StudioCtx)
  if (!studio) throw new Error('useStudio 只能在 StudioProvider 里使用')
  useSyncExternalStore(studio.subscribe, studio.getVersion, studio.getVersion)
  return studio
}
