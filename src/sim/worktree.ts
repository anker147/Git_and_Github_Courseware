import { blobData } from './objects'
import { isDirty } from './status'
import type { Folder, Oid, Repo } from './types'

export interface Blockers {
  modified: string[]
  untracked: string[]
}

/**
 * 让 index 和工作区与某棵 tree 完全一致（切换分支、hard reset、快进都用它）。
 * 有本地改动会被覆盖时返回被挡住的文件；force 为 true 时直接丢弃这些改动。
 */
export function checkoutTree(repo: Repo, folder: Folder, tree: Record<string, Oid>, force: boolean): Blockers | null {
  const blockers: Blockers = { modified: [], untracked: [] }
  if (!force) {
    for (const path of Object.keys(tree)) {
      if (repo.index[path] === tree[path]) continue
      if (repo.index[path] === undefined) {
        if (path in folder.files) blockers.untracked.push(path)
      } else if (isDirty(repo, folder, path)) blockers.modified.push(path)
    }
    for (const path of Object.keys(repo.index)) {
      if (!(path in tree) && isDirty(repo, folder, path)) blockers.modified.push(path)
    }
    if (blockers.modified.length || blockers.untracked.length) return blockers
  }
  const old = repo.index
  repo.index = { ...tree }
  repo.conflicts = {}
  for (const path of Object.keys(old)) if (!(path in tree)) delete folder.files[path]
  for (const [path, oid] of Object.entries(tree)) {
    const data = blobData(repo, oid)
    if (folder.files[path] !== data) folder.files[path] = data
  }
  return null
}

export function blockedMessage(action: 'checkout' | 'merge' | 'switch', blockers: Blockers): string[] {
  const verb = action === 'merge' ? 'merge' : 'switch branches'
  const lines: string[] = []
  if (blockers.modified.length) {
    lines.push(
      `error: Your local changes to the following files would be overwritten by ${action}:`,
      ...blockers.modified.map((p) => `\t${p}`),
      `Please commit your changes or stash them before you ${verb}.`,
      'Aborting',
    )
  }
  if (blockers.untracked.length) {
    lines.push(
      `error: The following untracked working tree files would be overwritten by ${action}:`,
      ...blockers.untracked.map((p) => `\t${p}`),
      'Please move or remove them before you ' + verb + '.',
      'Aborting',
    )
  }
  return lines
}
