import { describe, expect, it } from 'vitest'
import { plain } from '../src/sim/cmd'
import { execLine } from '../src/sim/exec'
import { asciiGraph, layoutGraph } from '../src/sim/graph'
import { ghCreatePull, ghCreateRepo, ghFinishChecks, ghMergePull, ghPrFiles, ghPrMergeable, ghWrite } from '../src/sim/github'
import { mergeText } from '../src/sim/merge'
import { hashBytes, putBlob, writeTree } from '../src/sim/objects'
import { utf8 } from '../src/sim/sha1'
import { GitSim, newWorld } from '../src/sim/sim'

function setup() {
  let t = 1_700_000_000
  const sim = new GitSim(newWorld(), () => t)
  sim.tz = '+0800'
  const run = (line: string) => {
    const r = execLine(sim, line)
    return { err: !!r.err, text: plain(r.out), zh: r.zh ?? '' }
  }
  const write = (path: string, data: string) => {
    sim.folder.files[path] = data
  }
  const tick = () => {
    t += 60
  }
  const commit = (message: string) => {
    tick()
    return run(`git commit -m "${message}"`)
  }
  const initRepo = () => {
    sim.w.globalConfig['user.name'] = 'Li Hua'
    sim.w.globalConfig['user.email'] = 'lihua@example.com'
    run('git init')
    write('notes.txt', '# 团队笔记\n1. 周一例会 10:00\n2. 代码评审 周三\n')
    run('git add .')
    commit('init: 第一版笔记')
  }
  const headParents = () => {
    const repo = sim.repo!
    const head = repo.objects[repo.refs['refs/heads/main']]
    return head && head.type === 'commit' ? head.parents : []
  }
  return { sim, run, write, tick, commit, initRepo, headParents }
}

describe('对象哈希与真实 Git 一致', () => {
  it('blob', () => {
    expect(hashBytes('blob', utf8(''))).toBe('e69de29bb2d1d6434b8b29ae775ad8c2e48c5391')
    expect(hashBytes('blob', utf8('hello world\n'))).toBe('3b18e512dba79e4c8300dd08aeb37f8e728b8dad')
  })
  it('空目录树', () => {
    const store = { objects: {} }
    expect(writeTree(store, {})).toBe('4b825dc642cb6eb9a060e54bf8d69288fbee4904')
  })
  it('嵌套目录会生成子树对象', () => {
    const store = { objects: {} }
    const blob = putBlob(store, 'hello world\n')
    const tree = writeTree(store, { 'src/a.txt': blob, 'README.md': blob })
    expect(tree).toHaveLength(40)
    expect(Object.keys(store.objects)).toHaveLength(3)
  })
})

describe('起步流程', () => {
  it('init → add → commit → status', () => {
    const { run, write, commit, initRepo } = setup()
    initRepo()
    expect(run('git log --oneline').text).toMatch(/^\w{7} \(HEAD -> main\) init: 第一版笔记$/)
    expect(run('git status').text).toBe(['On branch main', 'nothing to commit, working tree clean'].join('\n'))
    write('app.js', 'const a = 1\n')
    expect(run('git status').text.split('\n').at(-1)).toBe('nothing added to commit but untracked files present (use "git add" to track)')
    run('git add app.js')
    expect(commit('feat: app').text.split('\n')[1]).toBe(' 1 file changed, 1 insertion(+)')
    write('app.js', 'const a = 2\n')
    const st = run('git status').text
    expect(st).toContain('Changes not staged for commit:')
    expect(st).toContain('\tmodified:   app.js')
    expect(st).toContain('no changes added to commit (use "git add" and/or "git commit -a")')
  })

  it('刚 init 时的 status', () => {
    const { run, write } = setup()
    run('git init')
    expect(run('git status').text).toBe(['On branch main', '', 'No commits yet', '', 'nothing to commit (create/copy files and use "git add" to track)'].join('\n'))
    write('a.txt', 'a\n')
    run('git add a.txt')
    expect(run('git status').text.split('\n').slice(2)).toEqual(['No commits yet', '', 'Changes to be committed:', '  (use "git rm --cached <file>..." to unstage)', '\tnew file:   a.txt'])
  })

  it('未配置身份时提交失败，并给出真实 Git 的提示', () => {
    const { run, write } = setup()
    run('git init')
    write('a.txt', 'a\n')
    run('git add .')
    const r = run('git commit -m "x"')
    expect(r.err).toBe(true)
    expect(r.text).toContain('*** Please tell me who you are.')
    expect(r.text).toContain('git config --global user.email "you@example.com"')
  })

  it('init 的默认分支可以配置', () => {
    const { run, sim } = setup()
    sim.w.globalConfig['init.defaultbranch'] = 'master'
    expect(run('git init').text).toBe('Initialized empty Git repository in ~/project/.git/')
    expect(run('git status').text.split('\n')[0]).toBe('On branch master')
  })
})

describe('查看与差异', () => {
  it('diff 输出 unified 格式', () => {
    const { run, write, initRepo } = setup()
    initRepo()
    write('notes.txt', '# 团队笔记\n1. 周一例会 10:00\n2. 代码评审 周四\n3. 新增一条\n')
    expect(run('git diff').text.split('\n').slice(2)).toEqual([
      '--- a/notes.txt',
      '+++ b/notes.txt',
      '@@ -1,3 +1,4 @@',
      ' # 团队笔记',
      ' 1. 周一例会 10:00',
      '-2. 代码评审 周三',
      '+2. 代码评审 周四',
      '+3. 新增一条',
    ])
    run('git add .')
    expect(run('git diff --staged').text).toContain('@@ -1,3 +1,4 @@')
    expect(run('git diff').text).toBe('')
  })

  it('新文件的 diff', () => {
    const { run, write, initRepo } = setup()
    initRepo()
    write('new.js', 'a\nb\n')
    run('git add new.js')
    expect(run('git diff --staged').text.split('\n').slice(0, 6)).toEqual([
      'diff --git a/new.js b/new.js',
      'new file mode 100644',
      expect.stringMatching(/^index 0000000\.\.[0-9a-f]{7}$/),
      '--- /dev/null',
      '+++ b/new.js',
      '@@ -0,0 +1,2 @@',
    ])
  })

  it('stat 与提交摘要', () => {
    const { run, write, commit, initRepo } = setup()
    initRepo()
    write('a.js', '1\n2\n3\n')
    write('b.js', 'x\n')
    run('git add .')
    const c = commit('add two files')
    expect(c.text.split('\n').slice(1)).toEqual([' 2 files changed, 4 insertions(+)', ' create mode 100644 a.js', ' create mode 100644 b.js'])
    expect(run('git show --stat').text).toContain(' 2 files changed, 4 insertions(+)')
    expect(run('git show').text).toMatch(/^commit [0-9a-f]{40} \(HEAD -> main\)\nAuthor: Li Hua <lihua@example.com>\nDate: {3}\w{3} \w{3} +\d+ \d\d:\d\d:\d\d \d{4} \+0800\n\n    add two files\n\n/)
  })
})

describe('分支与合并', () => {
  it('快进合并', () => {
    const { run, write, commit, initRepo } = setup()
    initRepo()
    run('git switch -c feature')
    write('f.txt', 'feature\n')
    run('git add .')
    commit('feature work')
    run('git switch main')
    const m = run('git merge feature')
    expect(m.err).toBe(false)
    expect(m.text.split('\n')[1]).toBe('Fast-forward')
    expect(m.text).toContain(' 1 file changed, 1 insertion(+)')
    expect(run('git log --oneline').text.split('\n')).toHaveLength(2)
    expect(run('git merge feature').text).toBe('Already up to date.')
  })

  it('no-ff 合并产生合并提交', () => {
    const { run, write, commit, initRepo } = setup()
    initRepo()
    run('git switch -c feature')
    write('f.txt', 'feature\n')
    run('git add .')
    commit('feature work')
    run('git switch main')
    write('m.txt', 'main\n')
    run('git add .')
    commit('main work')
    const m = run('git merge feature')
    expect(m.err).toBe(false)
    expect(m.text).toContain("Merge made by the 'ort' strategy.")
    const shape = run('git log --oneline --graph').text
      .replace(/[0-9a-f]{7}/g, 'x')
      .split('\n')
      .map((l) => l.replace(/x.*$/, 'x'))
    // --graph 是拓扑排序：合并之后先沿第二条父分支走到底，所以 feature 的提交紧跟在合并提交后面
    // 连接行尾部补空格到「每列两个字符」的宽度，与真实 Git 逐字一致
    expect(shape).toEqual(['*   x', '|\\  ', '| * x', '* | x', '|/  ', '* x'])
  })

  it('冲突：标记、解决、合并提交', () => {
    const { run, write, commit, initRepo, sim, headParents } = setup()
    initRepo()
    run('git switch -c feature')
    write('notes.txt', '# 团队笔记\n1. 周一例会 10:00\n2. 代码评审 周四\n')
    run('git add .')
    commit('feature: 评审改到周四')
    run('git switch main')
    write('notes.txt', '# 团队笔记\n1. 周一例会 10:00\n2. 代码评审 周五\n')
    run('git add .')
    commit('main: 评审改到周五')
    const m = run('git merge feature')
    expect(m.err).toBe(true)
    expect(m.text).toBe(['Auto-merging notes.txt', 'CONFLICT (content): Merge conflict in notes.txt', 'Automatic merge failed; fix conflicts and then commit the result.'].join('\n'))
    expect(sim.folder.files['notes.txt']).toBe('# 团队笔记\n1. 周一例会 10:00\n<<<<<<< HEAD\n2. 代码评审 周五\n=======\n2. 代码评审 周四\n>>>>>>> feature\n')
    const st = run('git status').text
    expect(st).toContain('You have unmerged paths.')
    expect(st).toContain('\tboth modified:   notes.txt')
    expect(run('git commit -m "x"').text).toContain('error: Committing is not possible because you have unmerged files.')
    write('notes.txt', '# 团队笔记\n1. 周一例会 10:00\n2. 代码评审 周五下午\n')
    run('git add notes.txt')
    const c = commit('merge: 评审时间定稿')
    expect(c.err).toBe(false)
    expect(c.text).toMatch(/^\[main \w{7}\] merge: 评审时间定稿$/)
    expect(headParents()).toHaveLength(2)
    expect(sim.did('conflict') && sim.did('conflictResolved') && sim.did('mergeCommit')).toBe(true)
    expect(run('git status').text).toContain('nothing to commit, working tree clean')
  })

  it('合并会覆盖未提交的改动时拒绝', () => {
    const { run, write, commit, initRepo } = setup()
    initRepo()
    run('git switch -c feature')
    write('f.txt', 'feature\n')
    run('git add .')
    commit('feature work')
    run('git switch main')
    write('f.txt', '本地手改\n')
    const m = run('git merge feature')
    expect(m.err).toBe(true)
    expect(m.text).toContain('error: The following untracked working tree files would be overwritten by merge:')
    expect(m.text).toContain('\tf.txt')
  })

  it('分支命令：创建、列表、删除保护', () => {
    const { run, initRepo } = setup()
    initRepo()
    expect(run('git branch dev').text).toBe('')
    expect(run('git branch').text).toBe('  dev\n* main')
    expect(run('git branch dev').text).toBe("fatal: a branch named 'dev' already exists.")
    expect(run('git branch -d main').text).toBe("error: Cannot delete branch 'main' checked out at '~/project/.git'")
    expect(run('git branch -D dev').text).toMatch(/^Deleted branch dev \(was \w{7}\)\.$/)
    expect(run('git switch nope').text).toBe('fatal: invalid reference: nope')
    run('git tag v1.0')
    expect(run('git tag').text).toBe('v1.0')
    expect(run('git log --oneline').text).toMatch(/^\w{7} \(HEAD -> main, tag: v1.0\) init: 第一版笔记$/)
    expect(run('git tag -d v1.0').text).toMatch(/^Deleted tag 'v1.0' \(was \w{7}\)$/)
  })

  it('stash 收起改动，切换分支后再取回', () => {
    const { run, write, commit, initRepo } = setup()
    initRepo()
    run('git switch -c feature')
    write('notes.txt', '# 改过了\n')
    run('git add .')
    commit('feature rewrite')
    run('git switch main')
    write('notes.txt', '# 主线上的修改\n')
    // feature 改过 notes.txt，带着这个改动切过去会被覆盖，所以 Git 拒绝切换
    expect(run('git switch feature').text).toContain('error: Your local changes to the following files would be overwritten by checkout:')
    expect(run('git stash').text).toMatch(/^Saved working directory and index state WIP on main: \w{7} init: 第一版笔记$/)
    expect(run('git stash list').text).toMatch(/^stash@\{0\}: WIP on main: \w{7} init: 第一版笔记$/)
    expect(run('git switch feature').text).toBe("Switched to branch 'feature'")
    run('git switch main')
    const pop = run('git stash pop')
    expect(pop.text).toContain('Dropped refs/stash@{0}')
    expect(pop.text).toContain('\tmodified:   notes.txt')
    expect(run('git stash list').text).toBe('')
  })
})

describe('撤销与找回', () => {
  it('restore 两种用法', () => {
    const { run, write, initRepo } = setup()
    initRepo()
    write('notes.txt', 'changed\n')
    run('git add notes.txt')
    write('notes.txt', 'changed again\n')
    expect(run('git restore --staged notes.txt').err).toBe(false)
    expect(run('git status').text).toContain('\tmodified:   notes.txt')
    expect(run('git status').text).not.toContain('Changes to be committed:')
    expect(run('git restore notes.txt').err).toBe(false)
    expect(run('git status').text).toContain('nothing to commit, working tree clean')
  })

  it('reset 三种模式', () => {
    const { run, write, commit, initRepo, sim } = setup()
    initRepo()
    write('a.txt', 'a\n')
    run('git add .')
    commit('second')
    expect(run('git reset --soft HEAD~1').text).toBe('')
    expect(run('git status').text).toContain('Changes to be committed:')
    expect(run('git reset').text).toBe('Unstaged changes after reset:\n?\ta.txt')
    write('a.txt', 'b\n')
    expect(run('git reset --hard HEAD').text).toMatch(/^HEAD is now at \w{7} init: 第一版笔记$/)
    // 和真实 Git 一样：--hard 只还原被跟踪的文件，未跟踪的 a.txt 留在原地
    expect(run('git status -s').text).toBe('?? a.txt')
    expect(sim.folder.files['a.txt']).toBe('b\n')
  })

  it('checkout 到历史提交（分离头指针）再回来', () => {
    const { run, write, commit, initRepo } = setup()
    initRepo()
    write('b.txt', 'b\n')
    run('git add .')
    commit('second')
    const back = run('git checkout HEAD~1')
    expect(back.text).toContain("You are in 'detached HEAD' state")
    expect(back.text).toMatch(/HEAD is now at \w{7} init: 第一版笔记$/)
    expect(run('git status').text.split('\n')[0]).toMatch(/^HEAD detached at \w{7}$/)
    expect(run('git switch main').text).toBe("Switched to branch 'main'")
  })
})

describe('变基', () => {
  it('把分支提交挪到主干之后', () => {
    const { run, write, commit, initRepo, tick } = setup()
    initRepo()
    run('git switch -c feature')
    write('f.txt', 'feature\n')
    run('git add .')
    commit('feature work')
    run('git switch main')
    write('m.txt', 'main\n')
    run('git add .')
    commit('main work')
    run('git switch feature')
    tick()
    const r = run('git rebase main')
    expect(r.err).toBe(false)
    expect(r.text).toBe('Successfully rebased and updated refs/heads/feature.')
    const graph = run('git log --oneline --graph --all').text.replace(/[0-9a-f]{7}/g, 'x')
    expect(graph).toBe(['* x (HEAD -> feature) feature work', '* x (main) main work', '* x init: 第一版笔记'].join('\n'))
  })

  it('变基遇到冲突可以放弃', () => {
    const { run, write, commit, initRepo } = setup()
    initRepo()
    run('git switch -c feature')
    write('notes.txt', '# 团队笔记\n1. 周一例会 10:00\n2. 代码评审 周四\n')
    run('git add .')
    commit('feature: 评审改到周四')
    run('git switch main')
    write('notes.txt', '# 团队笔记\n1. 周一例会 10:00\n2. 代码评审 周五\n')
    run('git add .')
    commit('main: 评审改到周五')
    run('git switch feature')
    const r = run('git rebase main')
    expect(r.err).toBe(true)
    expect(r.text).toContain('error: could not apply')
    expect(run('git rebase --abort').err).toBe(false)
    expect(run('git log --oneline').text.split('\n')).toHaveLength(2)
    expect(run('git status').text).toContain('nothing to commit, working tree clean')
  })
})

describe('远程与 GitHub', () => {
  it('关联仓库、推送、建 PR、合并、拉取', () => {
    const { run, write, commit, initRepo, sim } = setup()
    initRepo()
    const t = sim.now()
    const repo = ghCreateRepo(sim.w, { name: 'demo', description: '课程项目', isPrivate: false, withReadme: false }, t, '+0800')
    run('git remote add origin https://github.com/lihua/demo.git')
    expect(run('git remote -v').text).toBe(['origin\thttps://github.com/lihua/demo.git (fetch)', 'origin\thttps://github.com/lihua/demo.git (push)'].join('\n'))
    const push = run('git push -u origin main')
    expect(push.err).toBe(false)
    expect(push.text).toContain("branch 'main' set up to track 'origin/main'.")
    expect(repo.refs['refs/heads/main']).toBe(sim.repo!.refs['refs/heads/main'])
    expect(run('git status').text.split('\n')[1]).toBe("Your branch is up to date with 'origin/main'.")

    run('git switch -c feature')
    write('login.js', '// login page\n')
    run('git add .')
    commit('feat: 登录页')
    const pf = run('git push -u origin feature')
    expect(pf.text).toContain("remote: Create a pull request for 'feature' on GitHub by visiting:")
    expect(pf.text).toContain('https://github.com/lihua/demo/pull/new/feature')
    const pull = ghCreatePull(sim.w, { title: '新增登录页', body: '请评审', author: 'lihua', headRepo: 'lihua/demo', headRef: 'feature', baseRepo: 'lihua/demo', baseRef: 'main' }, t)
    expect(pull.number).toBe(1)
    expect(ghPrFiles(sim.w, pull).map((f) => f.path)).toEqual(['login.js'])
    expect(ghPrMergeable(sim.w, pull)).toBe(true)
    ghFinishChecks(repo, pull.number)
    ghMergePull(sim.w, 'lihua/demo', pull.number, 'merge', t + 600, '+0800')
    expect(pull.state).toBe('merged')
    run('git switch main')
    // 合并发生在 GitHub 上：本地 fetch 之前还不知道远程有了新提交
    expect(run('git status').text.split('\n')[1]).toBe("Your branch is up to date with 'origin/main'.")
    const pulled = run('git pull')
    expect(pulled.err).toBe(false)
    expect(pulled.text).toContain('Fast-forward')
    expect(run('git log --oneline --graph').text.split('\n')[0]).toMatch(/^\* {3}\w{7} \(HEAD -> main, origin\/main\) Merge pull request #1 from lihua\/feature$/)
    expect(run('git push').text).toBe('Everything up-to-date')
  })

  it('远程有别人的提交时推送被拒，pull 之后再推', () => {
    const { run, write, commit, initRepo, sim } = setup()
    initRepo()
    const t = sim.now()
    const repo = ghCreateRepo(sim.w, { name: 'team', description: '', isPrivate: false, withReadme: false }, t, '+0800')
    run('git remote add origin https://github.com/lihua/team.git')
    run('git push -u origin main')
    ghWrite(sim.w, repo, 'main', 'docs: 陈宇补充说明', { 'README.md': '# team\n' }, 'chenyu', t + 300, '+0800')
    write('local.txt', 'local\n')
    run('git add .')
    commit('local work')
    const rejected = run('git push')
    expect(rejected.err).toBe(true)
    expect(rejected.text).toContain(' ! [rejected]        main -> main (fetch first)')
    expect(rejected.text).toContain("hint: 'git pull' before pushing again.")
    const pulled = run('git pull')
    expect(pulled.err).toBe(false)
    expect(pulled.text).toContain("Merge made by the 'ort' strategy.")
    expect(run('git push').err).toBe(false)
    expect(run('git status').text.split('\n')[1]).toBe("Your branch is up to date with 'origin/main'.")
    expect(repo.refs['refs/heads/main']).toBe(sim.repo!.refs['refs/heads/main'])
  })

  it('fetch 只更新跟踪分支，不改工作区', () => {
    const { run, initRepo, sim } = setup()
    initRepo()
    const t = sim.now()
    const repo = ghCreateRepo(sim.w, { name: 'team', description: '', isPrivate: false, withReadme: false }, t, '+0800')
    run('git remote add origin https://github.com/lihua/team.git')
    run('git push -u origin main')
    ghWrite(sim.w, repo, 'main', 'docs: 远程新提交', { 'README.md': '# remote\n' }, 'chenyu', t + 300, '+0800')
    const f = run('git fetch')
    expect(f.text.split('\n')[0]).toBe('From https://github.com/lihua/team.git')
    expect(f.text).toContain('main       -> origin/main')
    expect(sim.folder.files['README.md']).toBeUndefined()
    expect(run('git status').text.split('\n')[1]).toBe("Your branch is behind 'origin/main' by 1 commit, and can be fast-forwarded.")
    expect(run('git fetch').text).toBe('')
  })

  it('clone 得到完整历史并建立跟踪', () => {
    const { run, sim, initRepo } = setup()
    initRepo()
    const t = sim.now()
    ghCreateRepo(sim.w, { name: 'site', description: '', isPrivate: false, withReadme: false }, t, '+0800')
    run('git remote add origin https://github.com/lihua/site.git')
    run('git push -u origin main')
    const before = sim.repo!.refs['refs/heads/main']
    sim.w.cwd = '~'
    const c = run('git clone https://github.com/lihua/site.git')
    expect(c.err).toBe(false)
    expect(c.text.split('\n')[0]).toBe("Cloning into 'site'...")
    expect(c.text).toContain("Receiving objects: 100% (3/3)")
    run('cd site')
    expect(sim.repo!.refs['refs/heads/main']).toBe(before)
    expect(sim.folder.files['notes.txt']).toContain('周一例会')
    expect(run('git status').text.split('\n')[1]).toBe("Your branch is up to date with 'origin/main'.")
    expect(run('git push origin main').text).toBe('Everything up-to-date')
  })

  it('推送别人的仓库会被拒绝', () => {
    const { run, sim, initRepo } = setup()
    initRepo()
    const t = sim.now()
    const theirs = ghCreateRepo(sim.w, { name: 'flashcards', description: '', isPrivate: false, withReadme: false }, t, '+0800')
    delete sim.w.github.repos['lihua/flashcards']
    sim.w.github.repos['chenyu/flashcards'] = { ...theirs, owner: 'chenyu', collaborators: ['chenyu'] }
    run('git remote add upstream https://github.com/chenyu/flashcards.git')
    const r = run('git push upstream main')
    expect(r.err).toBe(true)
    expect(r.text).toContain('remote: Permission to chenyu/flashcards.git denied to lihua.')
    expect(r.text).toContain('The requested URL returned error: 403')
  })

  it('GitHub 上不存在的仓库给出 Repository not found', () => {
    const { run, initRepo } = setup()
    initRepo()
    run('git remote add origin https://github.com/lihua/nope.git')
    expect(run('git push -u origin main').text).toBe(["remote: Repository not found.", "fatal: Repository 'https://github.com/lihua/nope.git/' not found"].join('\n'))
  })

  it('没有上游时 pull 给出提示', () => {
    const { run, initRepo } = setup()
    initRepo()
    const r = run('git pull')
    expect(r.err).toBe(true)
    expect(r.text).toContain('There is no tracking information for the current branch.')
  })
})

describe('忽略规则与杂项', () => {
  it('.gitignore', () => {
    const { run, write, initRepo } = setup()
    initRepo()
    write('.gitignore', 'node_modules/\n*.log\n.env\n')
    write('node_modules/react.js', 'x\n')
    write('debug.log', 'x\n')
    write('.env', 'SECRET=1\n')
    write('app.js', 'ok\n')
    expect(run('git status -s').text.split('\n')).toEqual(['?? .gitignore', '?? app.js'])
    expect(run('git add debug.log').text).toContain('The following paths are ignored by one of your .gitignore files:')
    expect(run('git add .').err).toBe(false)
    expect(run('git status -s').text).toBe('A  .gitignore\nA  app.js')
  })

  it('拼错的命令给出建议', () => {
    const { run } = setup()
    const r = run('git statu')
    expect(r.text).toContain("git: 'statu' is not a git command. See 'git --help'.")
    expect(r.text).toContain('\tstatus')
  })

  it('Shell 命令', () => {
    const { run } = setup()
    expect(run('git status').text).toBe('fatal: not a git repository (or any of the parent directories): .git')
    expect(run('ls').text).toBe('')
    run('touch notes.txt')
    expect(run('ls').text).toBe('notes.txt')
    expect(run('cat notes.txt').text).toBe('')
    expect(run('pwd').text).toBe('~/project')
    expect(run('cd nope').text).toBe('bash: cd: nope: No such file or directory')
  })

  it('echo 重定向与追加', () => {
    const { run, initRepo } = setup()
    initRepo()
    run('echo "hello" > greeting.txt')
    expect(run('cat greeting.txt').text).toBe('hello')
    run('echo "world" >> greeting.txt')
    expect(run('cat greeting.txt').text).toBe('hello\nworld')
    expect(run('git status -s').text).toBe('?? greeting.txt')
  })
})

describe('三方合并与提交图', () => {
  it('两处不冲突的改动自动合并', () => {
    expect(mergeText('a\nb\nc\nd\ne\n', 'A\nb\nc\nd\ne\n', 'a\nb\nc\nD\ne\n', 'x')).toEqual({ text: 'A\nb\nc\nD\ne\n', conflict: false })
  })
  it('同一行不同的改法产生冲突标记', () => {
    const m = mergeText('a\nb\nc\n', 'a\nOURS\nc\n', 'a\nTHEIRS\nc\n', 'feature')
    expect(m.conflict).toBe(true)
    expect(m.text).toBe('a\n<<<<<<< HEAD\nOURS\n=======\nTHEIRS\n>>>>>>> feature\nc\n')
  })
  it('只有一方改动时取改动的一方', () => {
    expect(mergeText('a\nb\n', 'a\nb\n', 'a\nB\n', 'x').text).toBe('a\nB\n')
    expect(mergeText('a\nb\n', 'a\nB\n', 'a\nb\n', 'x').text).toBe('a\nB\n')
  })
  it('同一位置各插入一行会冲突', () => {
    expect(mergeText('a\nb\n', 'a\nX\nb\n', 'a\nY\nb\n', 'x').conflict).toBe(true)
  })
  it('layoutGraph 给每个提交分配车道', () => {
    const parents = (oid: string) => ({ m: ['b', 'a'], b: ['c'], a: ['c'], c: [] })[oid]!
    const g = layoutGraph(['m', 'b', 'a', 'c'], parents)
    expect(g.nodes.map((n) => [n.oid, n.col])).toEqual([
      ['m', 0],
      ['b', 0],
      ['a', 1],
      ['c', 0],
    ])
    expect(g.cols).toBe(2)
    expect(asciiGraph(['m', 'b', 'a', 'c'], parents).map((r) => r.text)).toEqual(['*   ', '|\\  ', '* | ', '| * ', '|/  ', '* '])
  })
  it('字符画：新提交入列前先收掉重复的车道', () => {
    // 三条分支都基于 init：topic 还不在任何车道里，init 同时占着两条车道，真实 Git 会先画一行 |/ 再把 topic 放进空出来的车道
    // （拓扑顺序沿第二个父提交先走，所以是 a 在 b 前面）
    const parents = (oid: string) => ({ m: ['b', 'a'], b: ['c'], a: ['c'], t2: ['t1'], t1: ['c'], c: [] })[oid]!
    const rows = asciiGraph(['m', 'a', 'b', 't2', 't1', 'c'], parents)
    expect(rows.map((r) => r.text)).toEqual(['*   ', '|\\  ', '| * ', '* | ', '|/  ', '| * ', '| * ', '|/  ', '* '])
    expect(rows.filter((r) => r.oid).map((r) => [r.oid, r.col])).toEqual([
      ['m', 0],
      ['a', 1],
      ['b', 0],
      ['t2', 1],
      ['t1', 1],
      ['c', 0],
    ])
    // 非单行模式下，提交信息的续行前缀取提交之后的车道；根提交之后没有车道，前缀是两个空格
    expect(rows[rows.length - 1]!.cont).toBe('  ')
    expect(rows[0]!.cont).toBe('| | ')
  })
})
