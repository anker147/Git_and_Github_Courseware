# Git 与 GitHub 课堂讲义 + 虚拟操作台

给同学讲 Git 与 GitHub 用的一套材料：一份 25 页的讲义，同时有网页版和 PowerPoint 版；外加一个在浏览器里操作的 Git / GitHub 模拟器，课堂电脑不用装 Git。

**一份内容，两个渲染器。** 25 页只写一次（`src/deck/slides/`），网页版和 .pptx 各自渲染，所以两边的文案、版式、出现顺序完全一致。讲义里出现的终端输出和提交图谱都由模拟器同一个迷你 Git 引擎算出来，提交 ID 和真实 Git 一致。

## 拿到手怎么用

把 `dist/` 整个文件夹拷到课堂电脑，断网也能用：

| 文件 | 用途 |
|---|---|
| `index.html` | 网页版幻灯片 + 虚拟操作台，双击即开，单文件 |
| `Git与GitHub.pptx` | PowerPoint 版，带逐元素动画和平滑切换，可以继续编辑 |
| `demo-*.html` | 5 个很小的启动页，.pptx 里的「在模拟器中打开」按钮用它跳到对应场景 |
| `使用说明.txt` | 课堂上快速上手的三行说明 |

### 网页版（推荐用来放映）

双击 `index.html`。建议按 `F` 全屏。

| 按键 | 作用 |
|---|---|
| `→` `空格` `PageDown` `回车` | 下一步（先走完本页的分步，再翻页） |
| `←` `PageUp` `退格` | 上一步 |
| `Home` / `End` | 第一页 / 最后一页 |
| `Esc` | 页面总览（方向键选，回车打开）；再按一次关闭 |
| `S` | 讲者备注 |
| `D` | 在模拟器里打开这一页的场景 |
| `F` | 全屏 |
| `B` 或 `.` | 黑屏，按任意键恢复 |
| `?` | 全部按键 |

点画面任意位置也能前进；触屏可以左右滑动。带场景的页面右下角有「在模拟器中打开」，进去之后按 `Esc` 回到原来那一页。

### PowerPoint 版

打开 `dist/Git与GitHub.pptx`。

- 平滑切换需要 PowerPoint 2019 或 Microsoft 365。更老的版本和 WPS 会自动退化成淡入淡出，点击动画不受影响。
- 每一页点一下走一步，和网页版的分步一致；讲者备注写在备注栏里。
- 右下角的「在模拟器中打开」是超链接，点了会打开同文件夹里的 `demo-*.html`，再跳到 `index.html` 的对应场景。如果 PowerPoint 弹出安全提示，选允许打开。
- 想在 PowerPoint 里改内容可以直接改，是原生文本框、形状和连接线，不是图片。**注意**：平滑切换按「对象名」配对（选择窗格里以 `!!` 开头的名字），改名会让那一页的平滑切换失效。

### 课堂电脑上要注意

- 两个版本都完全离线，不访问网络。
- 模拟器会把练习进度存在浏览器本地，换一台电脑或清除浏览器数据会从空白开始。
- 网页版和 PowerPoint 版不必同时用，选一个放映即可。

## 虚拟操作台

`index.html` 地址栏带 `#/sim` 打开，或从讲义里点进去。

- **迷你 Git 引擎**：对象格式和真实 Git 一样（blob / tree / commit 按「类型 长度\0内容」取 SHA-1），同样的内容得到同样的提交 ID。支持暂存区、目录、冲突标记、合并中状态、stash。
- **命令**：`init` `config` `status` `add` `commit`（`-m` `-a` `--amend`）`rm` `mv` `log` `diff` `show` `restore` `reset` `stash` `branch` `switch` `checkout` `merge` `rebase` `tag` `remote` `fetch` `pull` `push` `clone`，外加 `ls` `cat` `echo >` `touch` `clear` `help`。终端支持历史记录、Tab 补全，命令输出带可开关的中文解读。
- **模拟 GitHub**：首页、新建仓库、仓库页（Code / Commits / Branches / Tags / Issues / Pull requests）、完整 PR 流程（创建、Commits、Files changed、评论、Review、合并、关闭）。
- **可视化**：四个区域（工作区、暂存区、本地仓库、远程）的流向图、提交图谱、文件 diff。
- **教学辅助**：6 个关卡按引擎状态自动判定，5 个场景预设（空白开始、已有仓库、冲突现场、团队协作、落后于远程），队友机器人，自动保存，命令速查表。

## 改内容和重新构建

需要 Node.js 20 以上。

```bash
npm install
npm run build     # 类型检查 + 打包出 dist/index.html
npm run pptx      # 截 GitHub 页面 → 生成 dist/Git与GitHub.pptx、5 个启动页和 使用说明.txt
```

改主讲人姓名：`src/config.ts` 里的 `SPEAKER`，改完重新跑上面两条命令，封面和 README 都会跟着变。

改讲义内容：`src/deck/slides/part1.ts` 到 `part4.ts`，一页一个对象，顺序就是放映顺序。页与页之间靠元素 `id` 建立连续性：同样的 id 在下一页会从原位置平滑移过去；`build` 是第几次点击出现，`until` 是第几步之后消失；`move` 把几个先后出现的元素合成一个会移动的对象。`tests/deck.test.ts` 会检查 id 重复、超出画布、步骤前后颠倒、破折号字符等问题。

只看网页版效果：`npm run dev`，浏览器打开终端里给出的地址。地址栏的 `#/7` 直接跳到第 7 页，`#/sim/conflict` 直接进入冲突场景。

## 验证脚本

```powershell
# 用本机 PowerPoint 打开 .pptx：不触发修复、每页动画条数、重新保存后平滑切换仍在、导出每页 PNG
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/verify-pptx.ps1

# 再窗口化放映一遍并逐步抓帧（放映窗口开在屏幕角落，不抢焦点，可以用别的窗口挡住它）
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/verify-pptx.ps1 -Play -Slides "6-7,11-12,19" -Width 1600
```

两个脚本都有一条硬规则：**如果 PowerPoint 已经在运行就立即中止**，绝不碰你正在用的实例；脚本结束时只等自己启动的那个进程，从不结束它。

还有两个开发用的对比工具：

```bash
npx tsx scripts/compare-pptx.ts   # 网页版和 PowerPoint 版逐页上下拼接对比（需要先跑 verify 导出）
npm run test                      # 引擎、讲义、.pptx 的单元测试（103 个）
```

## 目录

```
src/
  sim/            迷你 Git 引擎：对象、引用、合并、命令、事件、场景、关卡、队友
  views/          终端、提交图谱、四区域图、diff 等共用可视化
  github/         模拟 GitHub 的页面与状态
  sim-ui/         虚拟操作台界面
  deck/           讲义：模型、编排、25 页内容、网页版渲染器与放映控制
  pptx/           .pptx 渲染器：换算、形状 XML、对象规划、动画时间线、平滑切换、组装
scripts/          构建 .pptx、导出画面、PowerPoint 验证与抓帧、对比、冒烟测试
tests/            单元测试与差分测试
refs/pptx-anim/   一份参考 .pptx 和生成它的脚本：动画与平滑切换的 XML 模板都取自这里
```

## 已知边界

- 模拟器是教学模型：不读写真实 `.git` 目录，不走网络协议；冷门参数会给出友好提示而不是报错。
- 平滑切换是 PowerPoint 2019 之后才有的功能；更老的版本和 WPS 会退化成淡入淡出。
- .pptx 里的 GitHub 页面是截图（`src/pptx/build.ts` 构建时从网页版截出来），页面上的文字不能在 PowerPoint 里直接改。
