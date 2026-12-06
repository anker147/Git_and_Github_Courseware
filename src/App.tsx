import DeckApp from './deck/DeckApp'
import { ExportPage } from './deck/ExportPage'
import { useRoute } from './lib/router'
import { StudioProvider } from './lib/studio-context'
import { StudioApp } from './sim-ui/StudioApp'
import { useState } from 'react'

/**
 * 地址栏的 hash 决定打开哪一部分：
 * `#/12` 是讲义，`#/sim/conflict?from=12` 是带着场景打开模拟器，`#/export/<画面>` 是供截图的单个画面。
 */
export default function App() {
  const route = useRoute()
  // 进入讲义时从地址栏里的那一页开始。之后翻页只改地址栏，不改这里的起点
  const [firstSlide] = useState(() => (route.name === 'deck' ? route.slide : 1))

  if (route.name === 'sim') {
    return (
      <StudioProvider key={route.preset ?? 'saved'} preset={route.preset}>
        <StudioApp returnTo={route.from} />
      </StudioProvider>
    )
  }
  if (route.name === 'export') return <ExportPage name={route.target} w={route.w} h={route.h} />
  return <DeckApp start={firstSlide} />
}
