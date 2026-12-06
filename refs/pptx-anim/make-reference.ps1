# 生成参考文件：让本机 PowerPoint 自己写出一个带平滑切换和多种动画的 .pptx，
# 之后的构建脚本以它写出的 XML 为模板，避免手写格式出错。
#
# 规则：如果 PowerPoint 已经在运行，立即中止，绝不碰用户正在用的实例。
$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch {}

$before = @(Get-Process POWERPNT -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
if ($before.Count -gt 0) { "ABORT: PowerPoint already running (pids: $($before -join ','))"; exit 2 }

$ppt = $null; $pres = $null; $mine = @()
try {
    $ppt = New-Object -ComObject PowerPoint.Application
    $pres = $ppt.Presentations.Add(0)
    $mine = @(Get-Process POWERPNT -ErrorAction SilentlyContinue | Where-Object { $before -notcontains $_.Id } | ForEach-Object { $_.Id })
    $pres.PageSetup.SlideWidth = 960
    $pres.PageSetup.SlideHeight = 540

    # msoAnimTriggerOnPageClick = 1, WithPrevious = 2, AfterPrevious = 3
    # msoAnimEffectAppear = 1, FlyIn = 2, Fade = 10, Wipe = 22, Zoom = 23
    $s1 = $pres.Slides.Add(1, 12)
    $a = $s1.Shapes.AddShape(1, 60, 60, 240, 140);  $a.Name = 'REF-A'
    $b = $s1.Shapes.AddShape(9, 360, 60, 140, 140);  $b.Name = 'REF-B'
    $c = $s1.Shapes.AddTextbox(1, 60, 260, 500, 90); $c.Name = 'REF-C'; $c.TextFrame.TextRange.Text = 'reference'
    $d = $s1.Shapes.AddLine(60, 400, 420, 400);      $d.Name = 'REF-D'
    $seq = $s1.TimeLine.MainSequence

    $e1 = $seq.AddEffect($a, 10, 0, 3);  $e1.Timing.Duration = 0.6                 # fade, after previous
    $e2 = $seq.AddEffect($b, 2, 0, 1);   $e2.Timing.Duration = 0.6                 # fly in, on click
    try { $e2.EffectParameters.Direction = 1 } catch {}                             # from bottom
    $e3 = $seq.AddEffect($c, 22, 0, 2);  $e3.Timing.Duration = 0.6; $e3.Timing.TriggerDelayTime = 0.3   # wipe, with previous
    try { $e3.EffectParameters.Direction = 4 } catch {}                             # from left
    $e4 = $seq.AddEffect($d, 22, 0, 3);  $e4.Timing.Duration = 0.6                 # wipe a line, after previous
    $e5 = $seq.AddEffect($d, 22, 0, 3);  $e5.Exit = -1; $e5.Timing.Duration = 0.3   # line wipes out
    $e6 = $seq.AddEffect($b, 10, 0, 2);  $e6.Exit = -1; $e6.Timing.Duration = 0.25  # fade out, with previous
    $e7 = $seq.AddEffect($a, 23, 0, 2);  $e7.Timing.Duration = 0.5                 # zoom (pop)
    $e8 = $seq.AddEffect($c, 1, 0, 2)                                               # appear

    "slide 1 effects: $($seq.Count)"
    foreach ($e in $seq) {
        "  {0} exit={1} trigger={2} duration={3} delay={4} dir={5}" -f $e.Shape.Name, $e.Exit, [int]$e.Timing.TriggerType, $e.Timing.Duration, $e.Timing.TriggerDelayTime, $(try { [int]$e.EffectParameters.Direction } catch { 'n/a' })
    }

    # 第二页：同样的对象名、不同的位置，用来观察平滑切换的 XML
    $s2 = $pres.Slides.Add(2, 12)
    $a2 = $s2.Shapes.AddShape(1, 200, 200, 360, 200); $a2.Name = 'REF-A'
    $b2 = $s2.Shapes.AddShape(9, 640, 300, 200, 200); $b2.Name = 'REF-B'
    $c2 = $s2.Shapes.AddTextbox(1, 200, 440, 600, 90); $c2.Name = 'REF-C'; $c2.TextFrame.TextRange.Text = 'moved'
    $d2 = $s2.Shapes.AddLine(200, 60, 700, 60);       $d2.Name = 'REF-D'
    $pic = $s2.Shapes.AddShape(1, 700, 80, 200, 120); $pic.Name = 'REF-ONLY-2'

    $morphSet = $false
    foreach ($candidate in @(3954, 3955, 3956)) {
        try {
            $s2.SlideShowTransition.EntryEffect = $candidate
            $morphSet = $true
            "morph entry effect accepted: $candidate (read back $($s2.SlideShowTransition.EntryEffect))"
            break
        } catch { "entry effect $candidate rejected: $($_.Exception.Message)" }
    }
    $s2.SlideShowTransition.AdvanceOnClick = -1
    $s2.SlideShowTransition.Duration = 0.7
    $s1.SlideShowTransition.AdvanceOnClick = -1

    "PowerPoint version: $($ppt.Version) build $($ppt.Build)"

    # 第三页：上浮入场、图片、擦除的四个方向，各用独立的一次点击触发，方便逐个对照
    $s3 = $pres.Slides.Add(3, 12)
    $q1 = $s3.Shapes.AddShape(1, 60, 60, 200, 120);  $q1.Name = 'REF-FLOAT'
    $q2 = $s3.Shapes.AddShape(1, 320, 60, 200, 120); $q2.Name = 'REF-FLY'
    $q3 = $s3.Shapes.AddShape(1, 60, 240, 200, 120); $q3.Name = 'REF-ZOOM'
    $q4 = $s3.Shapes.AddShape(1, 320, 240, 200, 120); $q4.Name = 'REF-PIC'
    foreach ($v in @(42, 43, 44, 45, 54, 55)) {
        try { $x = $s3.TimeLine.MainSequence.AddEffect($q1, $v, 0, 1); "effect $v -> '$($x.EffectName)'"; $x.Delete() } catch { "effect $v rejected" }
    }
    $seq3 = $s3.TimeLine.MainSequence
    $f1 = $seq3.AddEffect($q1, 42, 0, 1);  $f1.Timing.Duration = 0.6
    try { $f1.EffectParameters.Direction = 1 } catch {}
    $f2 = $seq3.AddEffect($q2, 2, 0, 1);   $f2.Timing.Duration = 0.6; try { $f2.EffectParameters.Direction = 3 } catch {}
    $f3 = $seq3.AddEffect($q3, 23, 0, 1);  $f3.Timing.Duration = 0.5
    # 真正的图片：看它动画时在 bldLst 里怎么登记
    $pic = $s3.Shapes.AddPicture((Join-Path $PSScriptRoot 'pic.png'), 0, -1, 600, 60, 200, 200)
    $pic.Name = 'REF-PIC'
    $f4 = $seq3.AddEffect($pic, 10, 0, 1); $f4.Timing.Duration = 0.5
    $f5 = $seq3.AddEffect($pic, 10, 0, 2); $f5.Exit = -1; $f5.Timing.Duration = 0.3

    foreach ($e in $seq3) { "  {0} name='{1}' exit={2} trigger={3} dur={4} dir={5}" -f $e.Shape.Name, $e.EffectName, $e.Exit, [int]$e.Timing.TriggerType, $e.Timing.Duration, $(try { [int]$e.EffectParameters.Direction } catch { 'n/a' }) }

    # 第四页：自定义动作路径。同一个形状先走一段，走完再走第二段，用来确认第二段的坐标从哪里起算
    $s4 = $pres.Slides.Add(4, 12)
    $m1 = $s4.Shapes.AddShape(1, 60, 300, 120, 60); $m1.Name = 'REF-MOVE'
    $m2 = $s4.Shapes.AddShape(1, 60, 420, 120, 60); $m2.Name = 'REF-MOVE-2'
    $seq4 = $s4.TimeLine.MainSequence
    $p1 = $seq4.AddEffect($m1, 0, 0, 1); $p1.Timing.Duration = 0.6; $p1.Timing.SmoothEnd = -1
    $b1 = $p1.Behaviors.Add(1); $b1.MotionEffect.Path = 'M 0 0 L 0.2 0.1 E'
    $p2 = $seq4.AddEffect($m1, 0, 0, 3); $p2.Timing.Duration = 0.6
    $b2 = $p2.Behaviors.Add(1); $b2.MotionEffect.Path = 'M 0.2 0.1 L 0.35 0.2 E'
    # 先淡入、再移动：移动效果排在第二个效果的位置上，看 grpId 怎么编号
    $q1 = $seq4.AddEffect($m2, 10, 0, 1); $q1.Timing.Duration = 0.5
    $p3 = $seq4.AddEffect($m2, 0, 0, 3); $p3.Timing.Duration = 0.6; $p3.Timing.SmoothEnd = -1
    $b3 = $p3.Behaviors.Add(1); $b3.MotionEffect.Path = 'M 0 0 L 0.4 0.2 E'
    foreach ($e in $seq4) { "  slide4 {0} name='{1}' trigger={2} dur={3}" -f $e.Shape.Name, $e.EffectName, [int]$e.Timing.TriggerType, $e.Timing.Duration }

    # 第五页：先加一个预设的动作路径，再把路径换成自定义的。预设路径加在已经看得见的形状上，
    # 要确认这种情况下的 XML 里没有「先隐藏」的设置
    $s5 = $pres.Slides.Add(5, 12)
    $n1 = $s5.Shapes.AddShape(1, 60, 120, 120, 60); $n1.Name = 'REF-PATH'
    $seq5 = $s5.TimeLine.MainSequence
    $k1 = $seq5.AddEffect($n1, 149, 0, 1); $k1.Timing.Duration = 0.6; $k1.Timing.SmoothEnd = -1
    "preset path effect name '$($k1.EffectName)', behaviors $($k1.Behaviors().Count), path before: $($k1.Behaviors(1).MotionEffect.Path)"
    $k1.Behaviors(1).MotionEffect.Path = 'M 0 0 L -0.1 0.2 E'
    "path after: $($k1.Behaviors(1).MotionEffect.Path)"
    $k2 = $seq5.AddEffect($n1, 149, 0, 1); $k2.Timing.Duration = 0.6
    $k2.Behaviors(1).MotionEffect.Path = 'M -0.1 0.2 L 0.2 0.3 E'

    # Slide 6: the four wipe directions (Direction 1..4), and a line-color change that runs
    # together with a motion path (as when a file chip moves into another area and its outline color changes)
    $s6 = $pres.Slides.Add(6, 12)
    $seq6 = $s6.TimeLine.MainSequence
    $k = 0
    foreach ($dir in 1, 2, 3, 4) {
        $k++
        $w = $s6.Shapes.AddShape(1, 60 + ($k - 1) * 230, 60, 200, 120); $w.Name = "REF-WIPE-$dir"
        $we = $seq6.AddEffect($w, 22, 0, 1); $we.EffectParameters.Direction = $dir; $we.Timing.Duration = 0.6
    }
    # The color-change emphasis has no Color parameter in the object model, so try the ways that could define the target color
    $c1 = $s6.Shapes.AddShape(9, 60, 260, 160, 60); $c1.Name = 'REF-CHIP-A'; $c1.Line.ForeColor.RGB = 0x50B93F
    $cp = $seq6.AddEffect($c1, 149, 0, 1); $cp.Timing.Duration = 0.6; $cp.Behaviors(1).MotionEffect.Path = 'M 0 0 L 0.3 0.2 E'
    $cc = $seq6.AddEffect($c1, 60, 0, 2); $cc.Timing.Duration = 0.6
    "  A (line color set before AddEffect): shape line now 0x{0:X6}" -f $c1.Line.ForeColor.RGB
    $c2 = $s6.Shapes.AddShape(9, 60, 340, 160, 60); $c2.Name = 'REF-CHIP-B'
    $cp2 = $seq6.AddEffect($c2, 149, 0, 3); $cp2.Timing.Duration = 0.6; $cp2.Behaviors(1).MotionEffect.Path = 'M 0 0 L 0.3 0.2 E'
    $cc2 = $seq6.AddEffect($c2, 60, 0, 3); $cc2.Timing.Duration = 0.6
    $c2.Line.ForeColor.RGB = 0x50B93F
    "  B (line color set after AddEffect): shape line now 0x{0:X6}" -f $c2.Line.ForeColor.RGB
    $c3 = $s6.Shapes.AddShape(9, 60, 420, 160, 60); $c3.Name = 'REF-CHIP-C'
    $cp3 = $seq6.AddEffect($c3, 149, 0, 1); $cp3.Timing.Duration = 0.6; $cp3.Behaviors(1).MotionEffect.Path = 'M 0 0 L 0.3 0.2 E'
    $cc3 = $seq6.AddEffect($c3, 60, 0, 2); $cc3.Timing.Duration = 0.6
    try { $cc3.EffectParameters.Color2.RGB = 0x50B93F; "  C (Color2): accepted, shape line 0x{0:X6}" -f $c3.Line.ForeColor.RGB } catch { "  C (Color2) failed: $($_.Exception.Message)" }
    $c4 = $s6.Shapes.AddShape(9, 60, 500, 160, 60); $c4.Name = 'REF-CHIPF'
    $fp = $seq6.AddEffect($c4, 149, 0, 3); $fp.Timing.Duration = 0.6; $fp.Behaviors(1).MotionEffect.Path = 'M 0 0 L 0.3 0.2 E'
    $fc = $seq6.AddEffect($c4, 54, 0, 3); $fc.Timing.Duration = 0.6
    $c4.Fill.ForeColor.RGB = 0x50B93F
    "  F (fill color set after AddEffect): shape fill now 0x{0:X6}" -f $c4.Fill.ForeColor.RGB
    foreach ($e in $seq6) { "  slide6 {0} trigger={2} dur={3}" -f $e.Shape.Name, $e.EffectName, [int]$e.Timing.TriggerType, $e.Timing.Duration }

    # Slide 7: hyperlinks to a file next to the deck (the simulator launcher page): one on the text, one on the whole shape
    $s7 = $pres.Slides.Add(7, 12)
    $h1 = $s7.Shapes.AddShape(5, 60, 60, 240, 50); $h1.Name = 'REF-LINK-TEXT'; $h1.TextFrame.TextRange.Text = 'open simulator'
    $h1.TextFrame.TextRange.ActionSettings(1).Hyperlink.Address = 'demo-blank.html'
    $h2 = $s7.Shapes.AddShape(5, 60, 140, 240, 50); $h2.Name = 'REF-LINK-SHAPE'
    $h2.ActionSettings(1).Hyperlink.Address = 'demo-repo.html'
    "slide 7 hyperlinks set: text='$($h1.TextFrame.TextRange.ActionSettings(1).Hyperlink.Address)' shape='$($h2.ActionSettings(1).Hyperlink.Address)'"

    $out = Join-Path $PSScriptRoot 'reference.pptx'
    if (Test-Path $out) { Remove-Item $out -Force }
    $pres.SaveAs($out, 24)
    "saved: $out (morph set: $morphSet)"
}
catch {
    # 出错时把位置打出来。没有这一段，错误会被 finally 里的 exit 吞掉
    "ERROR: $($_.Exception.GetType().Name): $($_.Exception.Message)"
    "at line $($_.InvocationInfo.ScriptLineNumber): $($_.InvocationInfo.Line.Trim())"
    throw
}
finally {
    if ($pres) { try { $pres.Saved = -1; $pres.Close() } catch {}; try { [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($pres) } catch {} }
    if ($ppt) { try { $ppt.Quit() } catch {}; try { [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($ppt) } catch {} }
    $ppt = $null; $pres = $null
    [GC]::Collect(); [GC]::WaitForPendingFinalizers()
    # 脚本自己启动的那个 PowerPoint 进程：Quit 之后它要等本脚本结束才真正退出。
    # 只等一小会儿，绝不结束进程；它一定是本脚本启动的（开头确认过当时没有 PowerPoint 在运行）
    foreach ($p in $mine) {
        $proc = Get-Process -Id $p -ErrorAction SilentlyContinue
        if ($proc -and -not $proc.WaitForExit(5000)) { "note: PowerPoint (pid $p, started by this script) exits by itself after this script ends; it is not killed" }
    }
}
"POWERPNT processes still running: $(@(Get-Process POWERPNT -ErrorAction SilentlyContinue).Count)"
