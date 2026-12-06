export type Oid = string

export interface Signature {
  name: string
  email: string
  time: number
  tz: string
}

export interface Blob {
  type: 'blob'
  data: string
}

export interface TreeEntry {
  mode: '100644' | '40000'
  name: string
  oid: Oid
}

export interface Tree {
  type: 'tree'
  entries: TreeEntry[]
}

export interface Commit {
  type: 'commit'
  tree: Oid
  parents: Oid[]
  author: Signature
  committer: Signature
  message: string
}

export type GitObject = Blob | Tree | Commit

export interface ObjectStore {
  objects: Record<Oid, GitObject>
}

export interface ConflictEntry {
  base: Oid | null
  ours: Oid | null
  theirs: Oid | null
}

export interface MergeState {
  head: Oid
  theirs: Oid
  label: string
  message: string
}

export interface RebaseState {
  branch: string
  origHead: Oid
  onto: Oid
  label: string
  todo: Oid[]
  stopped: Oid | null
}

export interface Repo extends ObjectStore {
  refs: Record<string, Oid>
  headRef: string | null
  headOid: Oid | null
  index: Record<string, Oid>
  conflicts: Record<string, ConflictEntry>
  merge: MergeState | null
  rebase: RebaseState | null
  stashes: Oid[]
  remotes: Record<string, { url: string }>
  upstreams: Record<string, { remote: string; branch: string }>
  config: Record<string, string>
}

export interface Folder {
  files: Record<string, string>
  repo: Repo | null
}

export type GhReviewState = 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENTED'

export interface GhComment {
  id: number
  author: string
  body: string
  at: number
}

export interface GhReview {
  id: number
  author: string
  state: GhReviewState
  body: string
  at: number
}

export interface GhIssue {
  number: number
  title: string
  body: string
  author: string
  state: 'open' | 'closed'
  at: number
  comments: GhComment[]
}

export interface GhPull {
  number: number
  title: string
  body: string
  author: string
  headRepo: string
  headRef: string
  baseRepo: string
  baseRef: string
  state: 'open' | 'closed' | 'merged'
  at: number
  comments: GhComment[]
  reviews: GhReview[]
  checks: 'pending' | 'pass' | 'fail'
  mergedAt?: number
  mergeStrategy?: string
}

export interface GhRepo extends ObjectStore {
  owner: string
  name: string
  description: string
  isPrivate: boolean
  at: number
  pushedAt: number
  refs: Record<string, Oid>
  defaultBranch: string
  stars: { base: number; me: boolean }
  forks: number
  issues: GhIssue[]
  pulls: GhPull[]
  nextNumber: number
  collaborators: string[]
  forkedFrom?: string
}

export interface GhActor {
  login: string
  name: string
  color: string
  bio: string
}

export interface GithubState {
  me: string
  users: Record<string, GhActor>
  repos: Record<string, GhRepo>
  nextComment: number
}

export interface World {
  cwd: string
  folders: Record<string, Folder>
  globalConfig: Record<string, string>
  github: GithubState
  flags: Record<string, number>
  preset: string
  banner: string[]
}

export type Tone = 'p' | 'add' | 'del' | 'chg' | 'ok' | 'err' | 'dim' | 'hi' | 'bold' | 'warn' | 'info'

export interface Seg {
  t: string
  c?: Tone
}

/// 终端里的一行：纯字符串、单个片段，或字符串与片段混排的数组
export type Line = string | Seg | (string | Seg)[]

export interface Outcome {
  clear?: boolean
  out: Line[]
  err?: boolean
  zh?: string
}
