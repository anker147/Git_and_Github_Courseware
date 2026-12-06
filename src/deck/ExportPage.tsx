import { GithubApp } from '../github/GithubApp'
import { StudioProvider } from '../lib/studio-context'
import { viewStudio } from './DeckViews'
import { VIEW_NAMES, type ViewName } from './model'

/** `#/export/<画面名>?w=宽&h=高`：只渲染一个 GitHub 画面，尺寸和它在讲义里的位置一样，供截图插入 .pptx。 */
export function ExportPage({ name, w, h }: { name: string; w: number | null; h: number | null }) {
  if (!(VIEW_NAMES as readonly string[]).includes(name)) {
    return <p className="p-6 text-sm text-muted">没有这个画面：{name}</p>
  }
  const view = name as ViewName
  return (
    <StudioProvider studio={viewStudio(view)}>
      <div className="overflow-hidden" style={{ width: w ?? 1200, height: h ?? 800 }}>
        <GithubApp />
      </div>
    </StudioProvider>
  )
}
