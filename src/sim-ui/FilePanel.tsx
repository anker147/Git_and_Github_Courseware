import { IconFileText, IconPlus, IconTrash } from '@tabler/icons-react'
import { useState, type FormEvent } from 'react'
import { Button, Modal } from '../components/ui'
import { cn } from '../lib/cn'
import { useStudio } from '../lib/studio-context'
import { statusOf, type Status } from '../sim/status'

const NONE = { text: '', tone: '' }

/** 文件名左边那个短代码，含义和 git status -s 一致：左列是暂存区，右列是工作区。 */
function codeOf(st: Status | null, path: string): { text: string; tone: string } {
  if (!st) return NONE
  if (st.unmerged.some((e) => e.path === path)) return { text: 'UU', tone: 'text-deleted font-semibold' }
  const staged = st.staged.find((e) => e.path === path)
  const unstaged = st.unstaged.find((e) => e.path === path)
  if (!staged && !unstaged) {
    const untracked = st.untracked.some((p) => p === path || (p.endsWith('/') && path.startsWith(p)))
    return untracked ? { text: '??', tone: 'text-deleted' } : NONE
  }
  return { text: `${staged ? staged.code : ' '}${unstaged ? unstaged.code : ' '}`, tone: unstaged ? 'text-deleted' : 'text-added' }
}

/** 左侧的文件面板：新建、打开、删除。点开一个文件，中间的页签里出现编辑器。 */
export function FilePanel({ onOpen }: { onOpen: (path: string) => void }) {
  const studio = useStudio()
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [doomed, setDoomed] = useState<string | null>(null)
  const files = Object.keys(studio.sim.folder.files).sort()
  const repo = studio.sim.repo
  const st = repo ? statusOf(repo, studio.sim.folder) : null

  const create = (e: FormEvent): void => {
    e.preventDefault()
    const target = name.trim()
    if (!target) return
    if (target.startsWith('/') || target.endsWith('/') || target.includes('//')) {
      setError('文件名不能以斜杠开头或结尾')
      return
    }
    if (target in studio.sim.folder.files) {
      setError(`${target} 已经存在了`)
      return
    }
    studio.createFile(target)
    onOpen(target)
    setName('')
    setError(null)
    setCreating(false)
  }

  return (
    <section className="flex w-60 shrink-0 flex-col overflow-hidden rounded-xl border border-line bg-panel">
      <div className="flex shrink-0 items-center justify-between border-b border-line px-3 py-1.5">
        <h2 className="text-sm font-semibold text-ink">文件</h2>
        <Button small variant="ghost" onClick={() => setCreating(true)} aria-label="新建文件">
          <IconPlus className="size-3.5" />
          新建
        </Button>
      </div>
      <p className="shrink-0 truncate border-b border-line px-3 py-1.5 font-mono text-xs text-muted" title={studio.sim.w.cwd}>
        {studio.sim.w.cwd}
        {repo ? '' : '（不是 Git 仓库）'}
      </p>
      {creating ? (
        <form onSubmit={create} className="flex shrink-0 flex-col gap-1.5 border-b border-line p-2">
          <input
            autoFocus
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              setError(null)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setCreating(false)
                setName('')
              }
            }}
            placeholder="文件名，例如 notes.md"
            aria-label="新文件的名字"
            spellCheck={false}
            className="h-8 rounded-md border border-line bg-canvas px-2 font-mono text-xs text-ink outline-none placeholder:text-faint focus:border-accent"
          />
          {error ? (
            <p role="alert" className="text-xs text-deleted">
              {error}
            </p>
          ) : null}
          <div className="flex gap-1.5">
            <Button small variant="primary" type="submit" disabled={!name.trim()}>
              创建
            </Button>
            <Button
              small
              variant="ghost"
              onClick={() => {
                setCreating(false)
                setName('')
              }}
            >
              取消
            </Button>
          </div>
        </form>
      ) : null}
      <ul className="min-h-0 flex-1 overflow-y-auto p-1.5">
        {files.length ? (
          files.map((path) => {
            const code = codeOf(st, path)
            const active = studio.openFile === path
            return (
              <li key={path}>
                <div className={cn('group flex items-center gap-1 rounded-md pr-1 transition-colors duration-150', active ? 'bg-overlay' : 'hover:bg-overlay')}>
                  <button type="button" onClick={() => onOpen(path)} className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 px-2 py-1.5 text-left text-sm text-ink">
                    <span className={cn('w-5 shrink-0 text-center font-mono text-xs select-none', code.tone || 'text-faint')}>{code.text}</span>
                    <IconFileText className="size-3.5 shrink-0 text-muted" />
                    <span className="truncate">{path}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`删除 ${path}`}
                    title="删除"
                    onClick={() => setDoomed(path)}
                    className="flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-faint hover:bg-canvas hover:text-deleted"
                  >
                    <IconTrash className="size-3.5" />
                  </button>
                </div>
              </li>
            )
          })
        ) : (
          <li className="px-2 py-6 text-center text-sm leading-5 text-muted">
            这个目录是空的。
            <br />
            点「新建」创建一个文件。
          </li>
        )}
      </ul>
      <Modal
        danger
        open={doomed !== null}
        onOpenChange={(open) => !open && setDoomed(null)}
        title={`删除 ${doomed ?? ''}？`}
        description={doomed && repo?.index[doomed] !== undefined ? '这个文件已经提交过，删除之后可以用 git restore 找回来。' : '这个文件还没提交过，删除之后找不回来。'}
        footer={
          <>
            <Button onClick={() => setDoomed(null)}>取消</Button>
            <Button
              variant="primary"
              onClick={() => {
                if (doomed) studio.deleteFile(doomed)
                setDoomed(null)
              }}
            >
              删除
            </Button>
          </>
        }
      />
    </section>
  )
}
