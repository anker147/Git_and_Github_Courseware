import { useMemo, useSyncExternalStore } from 'react'
import type { PresetId } from '../sim/scenarios'

export type Route =
  | { name: 'deck'; slide: number }
  | { name: 'sim'; preset: PresetId | null; from: number | null }
  | { name: 'export'; target: string; w: number | null; h: number | null }

const PRESET_IDS = new Set<PresetId>(['blank', 'repo', 'conflict', 'team', 'behind'])

/** 地址栏的 hash 就是我们全部的路由：`#/12` 是讲义第 12 页，`#/sim/conflict?from=7` 是带着场景打开模拟器。 */
export function parseHash(hash: string): Route {
  const raw = hash.replace(/^#\/?/, '')
  const [path, query = ''] = raw.split('?')
  const from = Number(new URLSearchParams(query).get('from'))
  if (path === 'sim') return { name: 'sim', preset: null, from: from > 0 ? from : null }
  if (path.startsWith('sim/')) {
    const preset = path.slice(4) as PresetId
    return { name: 'sim', preset: PRESET_IDS.has(preset) ? preset : null, from: from > 0 ? from : null }
  }
  if (path.startsWith('export/')) {
    const query2 = new URLSearchParams(query)
    const w = Number(query2.get('w'))
    const h = Number(query2.get('h'))
    return { name: 'export', target: path.slice(7), w: w > 0 ? w : null, h: h > 0 ? h : null }
  }
  const slide = Number(path)
  return { name: 'deck', slide: Number.isInteger(slide) && slide > 0 ? slide : 1 }
}

const subscribe = (fn: () => void): (() => void) => {
  window.addEventListener('hashchange', fn)
  return () => window.removeEventListener('hashchange', fn)
}

const getHash = (): string => window.location.hash

export const go = (hash: string): void => {
  window.location.hash = hash
}

/** 当前路由；hash 变化时组件重新渲染。 */
export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, getHash, () => '')
  return useMemo(() => parseHash(hash), [hash])
}
