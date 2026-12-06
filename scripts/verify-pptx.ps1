# 用本机 PowerPoint 检查构建出来的 .pptx：能不能正常打开、每页的动画条数、平滑切换在重新保存后是否还在、导出每页的 PNG。
# 加上 -Play 会窗口化放映一遍并逐步抓帧，用来确认平滑切换和点击动画的真实表现
# （放映窗口开在当前屏幕的右上角，不抢焦点；默认的 print 方式直接向窗口要画面，被别的窗口挡住也没关系）。
#
# 用法：
#   powershell -File scripts/verify-pptx.ps1                        检查并导出 PNG
#   powershell -File scripts/verify-pptx.ps1 -Play                  再放映一遍并抓帧
#   powershell -File scripts/verify-pptx.ps1 -Play -Slides 7,10-12  只放映第 7 页和第 10 到 12 页
#   powershell -File scripts/verify-pptx.ps1 -Play -Probe           只试抓一次并报告，不存盘
#
# 规则：如果 PowerPoint 已经在运行，立即中止，绝不碰用户正在用的实例。
param(
  [string]$Deck = 'dist/Git与GitHub.pptx',
  [string]$Out = 'build/pptx/verify',
  [switch]$Play,
  [int]$Width = 960,
  [string]$Slides = '',
  [int]$Frames = 9,
  [int]$Interval = 85,
  [string]$Manifest = 'build/pptx/manifest.json',
  # 幻灯片的底色，抓帧前用它确认截到的是放映画面
  [string]$Bg = '0D1117',
  # 抓帧方式：print 直接向窗口要画面，窗口被别的窗口挡住也没关系；screen 从屏幕上截
  [ValidateSet('print', 'screen')][string]$Capture = 'print',
  # 放映窗口放在第几块显示器上（从 1 数）
  [int]$Monitor = 1,
  # 只试抓一次并报告结果，不存盘
  [switch]$Probe
)
$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch {}

$before = @(Get-Process POWERPNT -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
if ($before.Count -gt 0) { "ABORT: PowerPoint already running (pids: $($before -join ','))"; exit 2 }
if (-not (Test-Path $Deck)) { "ABORT:找不到文件 $Deck"; exit 2 }

# 抓帧用的一小段 Win32 和 GDI：找到放映窗口、量出画面区域、逐帧截图
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.IO.Compression.FileSystem
Add-Type -ReferencedAssemblies System.Drawing @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
public static class ShowCap {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr h, ref POINT p);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr hdc, uint flags);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder sb, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder sb, int n);
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT p);
  [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr h, uint flags);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  // 让本进程按主显示器的缩放比例工作。不能开成「每台显示器各自缩放」：那样 PowerPoint 导出 PNG 时会按错误的倍数画
  public static string Dpi() {
    return SetProcessDPIAware() ? "system" : "unaware";
  }
  // 这一版 PowerPoint 的 SlideShowWindow.HWND 取不到值，所以按窗口类名在自己的进程里找
  public static IntPtr FindShow(uint pid) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((h, l) => {
      uint p; GetWindowThreadProcessId(h, out p);
      if (p != pid) return true;
      var c = new StringBuilder(256); GetClassName(h, c, 256);
      if (c.ToString() == "PPTFrameClass") { found = h; return false; }
      return true;
    }, IntPtr.Zero);
    return found;
  }
  public static string Outer(IntPtr h) {
    RECT r; GetWindowRect(h, out r);
    return r.Left + "," + r.Top + "," + (r.Right - r.Left) + "," + (r.Bottom - r.Top);
  }
  // 画面区域（窗口的客户区）在屏幕上的位置
  public static string Client(IntPtr h) {
    RECT r; GetClientRect(h, out r); POINT o; o.X = 0; o.Y = 0; ClientToScreen(h, ref o);
    return o.X + "," + o.Y + "," + r.Right + "," + r.Bottom;
  }
  // 屏幕上某个点最上面是哪个窗口，用来判断放映窗口有没有被别的窗口挡住
  public static string AtPoint(int x, int y) {
    POINT p; p.X = x; p.Y = y;
    IntPtr h = GetAncestor(WindowFromPoint(p), 2);
    if (h == IntPtr.Zero) return "nothing";
    var c = new StringBuilder(256); GetClassName(h, c, 256);
    var t = new StringBuilder(256); GetWindowText(h, t, 256);
    return h.ToInt64() + " class=" + c + " title='" + t + "'";
  }
  static int[] ClientPx(IntPtr h) {
    string[] parts = Client(h).Split(',');
    return new int[] { int.Parse(parts[0]), int.Parse(parts[1]), int.Parse(parts[2]), int.Parse(parts[3]) };
  }
  // 抓一张画面（只有幻灯片部分）。fromScreen 为真时从屏幕上截；
  // 否则直接向窗口要画面，窗口被挡住时只有这种方式有效。PrintWindow 给的是连标题栏在内的整个窗口，所以要按客户区的位置裁出来
  static Bitmap Grab(IntPtr h, bool fromScreen) {
    int[] c = ClientPx(h);
    if (fromScreen) {
      var shot = new Bitmap(c[2], c[3], PixelFormat.Format24bppRgb);
      using (var g = Graphics.FromImage(shot)) g.CopyFromScreen(c[0], c[1], 0, 0, new Size(c[2], c[3]), CopyPixelOperation.SourceCopy);
      return shot;
    }
    RECT w; GetWindowRect(h, out w);
    using (var whole = new Bitmap(w.Right - w.Left, w.Bottom - w.Top, PixelFormat.Format24bppRgb)) {
      using (var g = Graphics.FromImage(whole)) { IntPtr hdc = g.GetHdc(); PrintWindow(h, hdc, 2); g.ReleaseHdc(hdc); }
      return whole.Clone(new Rectangle(c[0] - w.Left, c[1] - w.Top, c[2], c[3]), whole.PixelFormat);
    }
  }
  static bool Near(Color c, int r, int g, int b) { return Math.Abs(c.R - r) <= 6 && Math.Abs(c.G - g) <= 6 && Math.Abs(c.B - b) <= 6; }
  // 取靠上边一行里的三处（左、中、右）：幻灯片顶上的页边距里不会画东西
  static bool IsBg(Bitmap bmp, int r, int g, int b) {
    int w = bmp.Width, h = bmp.Height;
    if (w < 10 || h < 10) return false;
    return Near(bmp.GetPixel(6, 6), r, g, b) && Near(bmp.GetPixel(w / 2, 6), r, g, b) && Near(bmp.GetPixel(w - 7, 6), r, g, b);
  }
  // 试一种抓取方式能不能抓到放映画面：只在内存里判断，不存盘
  public static string Probe(IntPtr h, int r, int g, int b, bool fromScreen) {
    using (var bmp = Grab(h, fromScreen)) {
      Color a = bmp.GetPixel(6, 6), q = bmp.GetPixel(bmp.Width / 2, 6), z = bmp.GetPixel(bmp.Width - 7, 6);
      return bmp.Width + "x" + bmp.Height + " " + (IsBg(bmp, r, g, b) ? "是放映画面" : "不是放映画面") + "（上边一行 " + a.R + "," + a.G + "," + a.B + " / " + q.R + "," + q.G + "," + q.B + " / " + z.R + "," + z.G + "," + z.B + "）";
    }
  }
  // 连续抓 count 帧，间隔 interval 毫秒，按墙上的时钟排，不受存盘耗时影响。
  // 返回抓到的帧数，-1 表示窗口不在可以截的位置上
  public static int Burst(IntPtr hwnd, string dir, string name, int count, int interval, bool fromScreen, int r, int g, int b) {
    int[] c = ClientPx(hwnd);
    if (c[2] < 10 || c[3] < 10) return -1;
    Directory.CreateDirectory(dir);
    var log = new List<string>();
    var sw = Stopwatch.StartNew();
    for (int i = 0; i < count; i++) {
      int wait = i * interval - (int)sw.ElapsedMilliseconds;
      if (wait > 0) Thread.Sleep(wait);
      using (var bmp = Grab(hwnd, fromScreen)) {
        // 从屏幕上截的时候，每一帧都先确认顶上的页边距是幻灯片的底色，不是的话立刻停下，免得把别的东西截下来；
        // 直接向窗口要画面时内容只可能来自放映窗口，不用逐帧检查（动画经过页边距时也会挡住那几个点）
        if (fromScreen && !IsBg(bmp, r, g, b)) return -1;
        bmp.Save(Path.Combine(dir, name + "-" + i.ToString("D3") + ".png"), ImageFormat.Png);
      }
      log.Add(sw.ElapsedMilliseconds.ToString());
    }
    File.WriteAllLines(Path.Combine(dir, name + ".times"), log);
    return count;
  }
}
"@
$dpiMode = [ShowCap]::Dpi()

$MORPH = 3954
$full = (Resolve-Path $Deck).Path
New-Item -ItemType Directory -Force -Path $Out | Out-Null
$outDir = (Resolve-Path $Out).Path
$problems = New-Object System.Collections.Generic.List[string]

# 构建脚本留下的清单：每页应该有哪些对象、多少条动画、要点几次。没有清单就只报告不比对
$expected = $null
if ($Manifest -and (Test-Path $Manifest)) {
  try { $expected = Get-Content -Raw -Encoding UTF8 $Manifest | ConvertFrom-Json } catch { "清单读不出来，跳过比对：$($_.Exception.Message)" }
}

# 把 "7,10-12" 这样的写法展开成页码
$wanted = @()
if ($Slides) {
  foreach ($part in $Slides.Split(',')) {
    if ($part -match '^(\d+)-(\d+)$') { $wanted += [int]$Matches[1]..[int]$Matches[2] } elseif ($part) { $wanted += [int]$part }
  }
}

$ppt = $null; $pres = $null; $show = $null; $mine = @()
try {
  $ppt = New-Object -ComObject PowerPoint.Application
  $mine = @(Get-Process POWERPNT -ErrorAction SilentlyContinue | Where-Object { $before -notcontains $_.Id } | ForEach-Object { $_.Id })
  # 只读打开，不带文档窗口
  $pres = $ppt.Presentations.Open($full, -1, 0, 0)
  "PowerPoint $($ppt.Version)，$([IO.Path]::GetFileName($full))：$($pres.Slides.Count) 页，画面 $([Math]::Round($pres.PageSetup.SlideWidth)) x $([Math]::Round($pres.PageSetup.SlideHeight)) 磅"

  $clicksOf = @{}
  $index = 0
  foreach ($s in $pres.Slides) {
    $index++
    $seq = $s.TimeLine.MainSequence
    $clicks = 0
    foreach ($e in $seq) { if ([int]$e.Timing.TriggerType -eq 1) { $clicks++ } }
    $clicksOf[$index] = $clicks
    $effect = [int]$s.SlideShowTransition.EntryEffect
    $kind = if ($effect -eq $MORPH) { '平滑' } else { "切换 $effect" }
    $line = "  第 $index 页：$($s.Shapes.Count) 个对象，$($seq.Count) 条动画，$clicks 次点击，$kind"
    if ($expected -and $expected.slides.Count -ge $index) {
      $want = $expected.slides[$index - 1]
      if ($want.effects -ne $seq.Count) { $problems.Add("第 $index 页：动画应为 $($want.effects) 条，PowerPoint 读到 $($seq.Count) 条") }
      if ($want.clicks -ne $clicks) { $problems.Add("第 $index 页：点击应为 $($want.clicks) 次，PowerPoint 读到 $clicks 次") }
      if ($index -gt 1 -and $effect -ne $MORPH) { $problems.Add("第 $index 页：没有读到平滑切换") }
      $names = @($s.Shapes | ForEach-Object { $_.Name })
      $lost = @($want.objects | Where-Object { $names -notcontains $_ })
      if ($lost.Count) { $problems.Add("第 $index 页：少了对象 $($lost -join '、')") }
      $line += "（清单：$($want.effects) 条，$($want.clicks) 次）"
    }
    $line
  }

  # 每页导出一张 1600 x 900 的 PNG（编辑视图下的样子：所有对象都在）
  $exportDir = Join-Path $outDir 'export'
  New-Item -ItemType Directory -Force -Path $exportDir | Out-Null
  Get-ChildItem $exportDir -Filter '*.png' | Remove-Item
  $index = 0
  foreach ($s in $pres.Slides) { $index++; $s.Export((Join-Path $exportDir ('slide-{0:D2}.png' -f $index)), 'PNG', 1600, 900) }
  "导出 $($pres.Slides.Count) 张 PNG 到 $exportDir"

  # 另存一份，直接看文件里的 XML：确认 PowerPoint 重新保存之后平滑切换还在
  $resaved = Join-Path $outDir 'resaved.pptx'
  if (Test-Path $resaved) { Remove-Item $resaved -Force }
  $pres.SaveCopyAs($resaved, 24)
  $zip = [IO.Compression.ZipFile]::OpenRead($resaved)
  $kept = 0
  foreach ($entry in $zip.Entries) {
    if ($entry.FullName -notmatch '^ppt/slides/slide\d+\.xml$') { continue }
    $reader = New-Object IO.StreamReader($entry.Open())
    if ($reader.ReadToEnd().Contains('<p159:morph')) { $kept++ }
    $reader.Close()
  }
  $zip.Dispose()
  "重新保存后：$kept 页带平滑切换标记（共 $($pres.Slides.Count) 页，第一页不需要）"
  if ($expected) {
    $count = ($expected.slides | Where-Object { $_.morph } | Measure-Object).Count
    if ($kept -ne $count) { $problems.Add("重新保存后带平滑切换标记的应有 $count 页，实际 $kept 页") }
  }

  if ($Play) {
    $settings = $pres.SlideShowSettings
    $settings.ShowType = 2
    $settings.ShowPresenterView = 0
    $settings.ShowScrollbar = 0
    $settings.LoopUntilStopped = 0
    $settings.AdvanceMode = 1
    $settings.RangeType = 1
    $show = $settings.Run()
    $hwnd = [IntPtr]::Zero
    for ($i = 0; $i -lt 50 -and $hwnd -eq [IntPtr]::Zero; $i++) {
      foreach ($p in $mine) { $h = [ShowCap]::FindShow([uint32]$p); if ($h -ne [IntPtr]::Zero) { $hwnd = $h } }
      if ($hwnd -eq [IntPtr]::Zero) { Start-Sleep -Milliseconds 100 }
    }
    if ($hwnd -eq [IntPtr]::Zero) { throw '没有找到放映窗口' }

    # 放映窗口的大小和位置要用对象模型来设：直接用 SetWindowPos 改位置和大小会被 PowerPoint 改回去。
    # 对象模型里的单位是磅，也就是 96 dpi 下的逻辑像素
    $screens = [System.Windows.Forms.Screen]::AllScreens
    $screen = if ($Monitor -ge 2 -and $screens.Count -ge $Monitor) { $screens[$Monitor - 1] } else { $screens[0] }
    $area = $screen.WorkingArea
    $pt = 0.75
    $cw = [Math]::Min($Width, [Math]::Min($area.Width - 24, [int](($area.Height - 120) * 16 / 9)))
    $ch = [int]($cw * 9 / 16)
    # 第一步先把它挪到目标显示器的角落并缩小，免得它停在屏幕中间
    $show.Left = ($area.X + $area.Width - $cw - 12) * $pt
    $show.Top = ($area.Y + 12) * $pt
    $show.Width = $cw * $pt
    $show.Height = $ch * $pt + 24
    Start-Sleep -Milliseconds 300
    # 标题栏占掉的高度从客户区里扣：按量出来的差值再补一次
    $c = [ShowCap]::Client($hwnd).Split(',')
    $show.Width = $show.Width + ($cw - [int]$c[2]) * $pt
    $show.Height = $show.Height + ($ch - [int]$c[3]) * $pt
    Start-Sleep -Milliseconds 300
    $o = [ShowCap]::Outer($hwnd).Split(',')
    $show.Left = ($area.X + $area.Width - 12 - [int]$o[2]) * $pt
    $show.Top = ($area.Y + 12) * $pt
    Start-Sleep -Milliseconds 600
    $client = [ShowCap]::Client($hwnd)
    $fromScreen = $Capture -eq 'screen'
    $bg = $Bg.TrimStart('#')
    $r = [Convert]::ToInt32($bg.Substring(0, 2), 16)
    $g = [Convert]::ToInt32($bg.Substring(2, 2), 16)
    $b = [Convert]::ToInt32($bg.Substring(4, 2), 16)
    "放映：显示器 $($screen.DeviceName)，窗口外框 $([ShowCap]::Outer($hwnd))，画面 $client，缩放识别 $dpiMode"
    # 两种抓取方式各在内存里试一次，只报告，不存盘
    $cp = $client.Split(',')
    "  画面左上角最上面是：$([ShowCap]::AtPoint([int]$cp[0] + 8, [int]$cp[1] + 8))"
    foreach ($mode in 'print', 'screen') {
      $from = $mode -eq 'screen'
      "  试抓（$mode）：$([ShowCap]::Probe($hwnd, $r, $g, $b, $from))"
    }
    if ($Probe) {
      $show.View.Exit()
      $show = $null
    }
    else {
      if (-not [ShowCap]::Probe($hwnd, $r, $g, $b, $fromScreen).Contains('是放映画面')) {
        throw "用 $Capture 方式抓不到放映画面（画面顶上不是底色 #$Bg）：窗口可能被挡住了，换 -Capture print 或 -Monitor 2 试试"
      }
      $playDir = Join-Path $outDir 'play'
      New-Item -ItemType Directory -Force -Path $playDir | Out-Null
      Get-ChildItem $playDir | Remove-Item
      $view = $show.View

      # 一段连续的页码用 Next() 一路走过去，页与页之间的切换才会真的播放
      $runs = @()
      $list = if ($wanted.Count) { $wanted } else { 1..$pres.Slides.Count }
      foreach ($n in $list) {
        if ($runs.Count -and $runs[$runs.Count - 1][-1] -eq $n - 1) { $runs[$runs.Count - 1] += $n } else { $runs += , @($n) }
      }
      $saved = 0
      foreach ($run in $runs) {
        $view.GotoSlide($run[0])
        Start-Sleep -Milliseconds 1200
        $saved += [ShowCap]::Burst($hwnd, $playDir, ('s{0:D2}-k0' -f $run[0]), 1, 0, $fromScreen, $r, $g, $b)
        "  第 $($run[0]) 页"
        foreach ($n in $run) {
          $name = 's{0:D2}' -f $n
          foreach ($k in 1..$clicksOf[$n]) {
            $view.Next()
            $tag = "$name-k$k"
            $got = [ShowCap]::Burst($hwnd, $playDir, $tag, $Frames, $Interval, $fromScreen, $r, $g, $b)
            if ($got -lt 0) { throw "抓 $tag 时截到的不是放映画面（窗口被挡住了），停止抓帧" }
            $saved += $got
            Start-Sleep -Milliseconds 900
            $saved += [ShowCap]::Burst($hwnd, $playDir, "$tag-end", 1, 0, $fromScreen, $r, $g, $b)
          }
          # 这一页点完了，再按一次就是翻到下一页：抓的是切换过程
          if ($n -ne $run[-1]) {
            $view.Next()
            $tag = "$name-next"
            $got = [ShowCap]::Burst($hwnd, $playDir, $tag, $Frames, $Interval, $fromScreen, $r, $g, $b)
            if ($got -lt 0) { throw "抓 $tag 时截到的不是放映画面（窗口被挡住了），停止抓帧" }
            $saved += $got
            Start-Sleep -Milliseconds 900
          }
        }
      }
      $show.View.Exit()
      $show = $null
      "抓帧完成：$saved 张，在 $playDir"
    }
  }
}
catch {
  $problems.Add("$($_.Exception.Message)（第 $($_.InvocationInfo.ScriptLineNumber) 行）")
}
finally {
  if ($show) { try { $show.View.Exit() } catch {} }
  if ($pres) { try { $pres.Saved = -1; $pres.Close() } catch {}; try { [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($pres) } catch {} }
  if ($ppt) { try { $ppt.Quit() } catch {}; try { [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($ppt) } catch {} }
  $ppt = $null; $pres = $null; $show = $null
  [GC]::Collect(); [GC]::WaitForPendingFinalizers()
  # 脚本自己启动的那个 PowerPoint 进程：Quit 之后它要等本脚本结束才真正退出。
  # 只等一小会儿，绝不结束进程；它一定是本脚本启动的（开头确认过当时没有 PowerPoint 在运行）
  foreach ($p in $mine) {
    $proc = Get-Process -Id $p -ErrorAction SilentlyContinue
    if ($proc -and -not $proc.WaitForExit(5000)) { "提示：本脚本启动的 PowerPoint（pid $p）会在脚本结束后自行退出，不会去结束它" }
  }
}

if ($problems.Count) {
  "发现问题："
  $problems | ForEach-Object { "  - $_" }
  exit 1
}
"检查通过：没有发现问题。"
