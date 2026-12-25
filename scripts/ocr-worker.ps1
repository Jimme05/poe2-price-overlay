$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Runtime.WindowsRuntime

Add-Type -ReferencedAssemblies System.Drawing, System.Core @"
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Text;

public static class FastOcrHelper {
  [DllImport("user32.dll")]
  public static extern bool SetProcessDPIAware();

  [DllImport("user32.dll")]
  public static extern IntPtr GetForegroundWindow();

  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  private static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);

  [DllImport("user32.dll")]
  private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

  private static IntPtr _lastHwnd = IntPtr.Zero;
  private static string _lastTitle = "";
  private static string _lastProc = "";

  private static Bitmap _srcBmp;
  private static Graphics _srcGfx;
  private static Bitmap _dstBmp;
  private static Graphics _dstGfx;
  private static byte[] _pixelBuf;
  private static byte[] _workBuf;
  private static int _curSrcW = 0;
  private static int _curSrcH = 0;
  private static int _curDstW = 0;
  private static int _curDstH = 0;

  public static void InitCapture(int srcW, int srcH, int dstW, int dstH) {
    if (_srcBmp != null && _curSrcW == srcW && _curSrcH == srcH && _curDstW == dstW && _curDstH == dstH) {
      return;
    }
    DisposeCapture();
    _curSrcW = srcW;
    _curSrcH = srcH;
    _curDstW = dstW;
    _curDstH = dstH;

    _srcBmp = new Bitmap(srcW, srcH, PixelFormat.Format32bppArgb);
    _srcGfx = Graphics.FromImage(_srcBmp);

    if (dstW != srcW || dstH != srcH) {
      _dstBmp = new Bitmap(dstW, dstH, PixelFormat.Format32bppArgb);
      _dstGfx = Graphics.FromImage(_dstBmp);
      _dstGfx.InterpolationMode = InterpolationMode.HighQualityBicubic;
      _dstGfx.CompositingMode = CompositingMode.SourceCopy;
      _dstGfx.CompositingQuality = CompositingQuality.HighQuality;
      _dstGfx.PixelOffsetMode = PixelOffsetMode.HighQuality;
    }

    _pixelBuf = new byte[dstW * dstH * 4];
    _workBuf = new byte[dstW * dstH * 4];
  }

  public static byte[] CaptureBgraBytes(int srcX, int srcY, int srcW, int srcH, int dstW, int dstH) {
    _srcGfx.CopyFromScreen(srcX, srcY, 0, 0, new Size(srcW, srcH), CopyPixelOperation.SourceCopy);

    Bitmap target = _srcBmp;
    if (_dstBmp != null) {
      _dstGfx.DrawImage(_srcBmp, 0, 0, dstW, dstH);
      target = _dstBmp;
    }

    var rect = new Rectangle(0, 0, dstW, dstH);
    var data = target.LockBits(rect, ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
    try {
      Marshal.Copy(data.Scan0, _pixelBuf, 0, _pixelBuf.Length);
    } finally {
      target.UnlockBits(data);
    }

    // Suppress thin (1-3px) bright horizontal borders around dark FilterBlade ground loot plates
    // so WinRT OCR does not drop text boxed inside bright rectangle borders, while preserving
    // solid white-background jackpot plates.
    Buffer.BlockCopy(_pixelBuf, 0, _workBuf, 0, _pixelBuf.Length);
    int stride = dstW * 4;
    for (int y = 3; y < dstH - 3; y++) {
      int rowOff = y * stride;
      int runStart = -1;
      int prevR = 0, prevG = 0, prevB = 0;

      for (int x = 0; x <= dstW; x++) {
        bool isBright = false;
        bool sameAsPrev = false;
        int r = 0, g = 0, b = 0;
        if (x < dstW) {
          int idx = rowOff + x * 4;
          b = _pixelBuf[idx]; g = _pixelBuf[idx + 1]; r = _pixelBuf[idx + 2];
          int luma = (r * 77 + g * 150 + b * 29) >> 8;
          isBright = luma > 95;
          sameAsPrev = runStart >= 0 && Math.Abs(r - prevR) < 18 && Math.Abs(g - prevG) < 18 && Math.Abs(b - prevB) < 18;
        }

        if (isBright && (runStart < 0 || sameAsPrev)) {
          if (runStart < 0) { runStart = x; prevR = r; prevG = g; prevB = b; }
        } else {
          int len = x - runStart;
          if (runStart >= 0 && len >= 42) {
            int aboveDark = 0, belowDark = 0, samples = 0;
            int step = Math.Max(4, len / 8);
            for (int k = runStart + 2; k < x - 2; k += step) {
              int ai = (y - 3) * stride + k * 4;
              int bi = (y + 3) * stride + k * 4;
              int aLuma = (_pixelBuf[ai + 2] * 77 + _pixelBuf[ai + 1] * 150 + _pixelBuf[ai] * 29) >> 8;
              int bLuma = (_pixelBuf[bi + 2] * 77 + _pixelBuf[bi + 1] * 150 + _pixelBuf[bi] * 29) >> 8;
              if (aLuma < 55) aboveDark++;
              if (bLuma < 55) belowDark++;
              samples++;
            }
            if (samples > 0 && aboveDark * 4 >= samples * 3 && belowDark * 4 >= samples * 3) {
              for (int k = runStart; k < x; k++) {
                int ki = rowOff + k * 4;
                _workBuf[ki] = 20; _workBuf[ki + 1] = 20; _workBuf[ki + 2] = 20;
              }
            }
          }
          runStart = isBright ? x : -1;
          prevR = r; prevG = g; prevB = b;
        }
      }
    }

    return _workBuf;
  }

  public static string CapturePngBase64(int srcX, int srcY, int srcW, int srcH, int dstW, int dstH) {
    _srcGfx.CopyFromScreen(srcX, srcY, 0, 0, new Size(srcW, srcH), CopyPixelOperation.SourceCopy);

    Bitmap target = _srcBmp;
    if (_dstBmp != null) {
      _dstGfx.DrawImage(_srcBmp, 0, 0, dstW, dstH);
      target = _dstBmp;
    }

    using (var ms = new System.IO.MemoryStream()) {
      target.Save(ms, ImageFormat.Png);
      return Convert.ToBase64String(ms.ToArray());
    }
  }

  public static string BuildPngJson(
    string title,
    string proc,
    long latencyMs,
    double scale,
    int offsetX,
    int offsetY,
    string pngBase64
  ) {
    var sb = new StringBuilder((pngBase64 != null ? pngBase64.Length : 0) + 256);
    sb.Append("{\"windowTitle\":\"");
    AppendEscaped(sb, title);
    sb.Append("\",\"processName\":\"");
    AppendEscaped(sb, proc);
    sb.Append("\",\"latencyMs\":");
    sb.Append(latencyMs);
    sb.Append(",\"scale\":");
    sb.Append(scale.ToString(System.Globalization.CultureInfo.InvariantCulture));
    sb.Append(",\"offsetX\":");
    sb.Append(offsetX);
    sb.Append(",\"offsetY\":");
    sb.Append(offsetY);
    sb.Append(",\"pngBase64\":\"");
    if (!string.IsNullOrEmpty(pngBase64)) sb.Append(pngBase64);
    sb.Append("\"}");
    return sb.ToString();
  }

  public static void DisposeCapture() {
    if (_dstGfx != null) { _dstGfx.Dispose(); _dstGfx = null; }
    if (_dstBmp != null) { _dstBmp.Dispose(); _dstBmp = null; }
    if (_srcGfx != null) { _srcGfx.Dispose(); _srcGfx = null; }
    if (_srcBmp != null) { _srcBmp.Dispose(); _srcBmp = null; }
    _curSrcW = 0; _curSrcH = 0; _curDstW = 0; _curDstH = 0;
  }

  public static IntPtr GetActiveHwnd() {
    return GetForegroundWindow();
  }

  public static string[] GetActiveWindowInfo() {
    IntPtr hwnd = GetForegroundWindow();
    if (hwnd == IntPtr.Zero) {
      _lastHwnd = IntPtr.Zero;
      _lastTitle = "";
      _lastProc = "";
      return new[] { "", "" };
    }

    var sb = new StringBuilder(256);
    GetWindowText(hwnd, sb, sb.Capacity);
    string title = sb.ToString();

    if (hwnd != _lastHwnd) {
      _lastHwnd = hwnd;
      _lastProc = "";
      uint pid = 0;
      GetWindowThreadProcessId(hwnd, out pid);
      if (pid > 0) {
        try {
          using (var p = Process.GetProcessById((int)pid)) {
            _lastProc = p.ProcessName;
          }
        } catch {}
      }
    }
    _lastTitle = title;
    return new[] { _lastTitle, _lastProc };
  }

  public static bool IsPoE2Window(string title, string proc) {
    return (title != null && title.IndexOf("Path of Exile", StringComparison.OrdinalIgnoreCase) >= 0)
        || (proc != null && proc.IndexOf("PathOfExile", StringComparison.OrdinalIgnoreCase) >= 0);
  }

  private struct WordBox {
    public string Text;
    public double X, Y, W, H;
    public int LineId;
  }

  public static string BuildFrameJson(
    string title,
    string proc,
    long latencyMs,
    double invScale,
    int offsetX,
    int offsetY,
    string[] texts,
    double[] xs,
    double[] ys,
    double[] ws,
    double[] hs,
    int[] lineIds
  ) {
    var sb = new StringBuilder(2048);
    sb.Append("{\"windowTitle\":\"");
    AppendEscaped(sb, title);
    sb.Append("\",\"processName\":\"");
    AppendEscaped(sb, proc);
    sb.Append("\",\"latencyMs\":");
    sb.Append(latencyMs);
    sb.Append(",\"boxes\":[");

    int count = texts != null ? texts.Length : 0;
    if (count > 0) {
      var byLine = new Dictionary<int, List<WordBox>>();
      for (int i = 0; i < count; i++) {
        int lid = lineIds[i];
        List<WordBox> list;
        if (!byLine.TryGetValue(lid, out list)) {
          list = new List<WordBox>(8);
          byLine[lid] = list;
        }
        list.Add(new WordBox { Text = texts[i], X = xs[i], Y = ys[i], W = ws[i], H = hs[i], LineId = lid });
      }

      bool firstBox = true;
      var seg = new List<WordBox>(8);
      foreach (var kv in byLine) {
        var words = kv.Value;
        words.Sort((a, b) => a.X.CompareTo(b.X));

        seg.Clear();
        double prevRight = -1;
        double prevH = 14.0;

        for (int i = 0; i < words.Count; i++) {
          var w = words[i];
          if (prevRight >= 0) {
            double gap = w.X - prevRight;
            double splitThreshold = Math.Max(14.0, prevH * 1.65);
            if (gap > splitThreshold && seg.Count > 0) {
              EmitSegment(sb, seg, invScale, offsetX, offsetY, ref firstBox);
              seg.Clear();
            }
          }
          seg.Add(w);
          prevRight = w.X + w.W;
          if (w.H > 0) prevH = w.H;
        }
        if (seg.Count > 0) {
          EmitSegment(sb, seg, invScale, offsetX, offsetY, ref firstBox);
        }
      }
    }

    sb.Append("]}");
    return sb.ToString();
  }

  private static void EmitSegment(
    StringBuilder sb,
    List<WordBox> seg,
    double invScale,
    int offsetX,
    int offsetY,
    ref bool firstBox
  ) {
    double minX = double.MaxValue, minY = double.MaxValue, maxR = 0, maxB = 0;
    var textSb = new StringBuilder(64);
    for (int i = 0; i < seg.Count; i++) {
      var w = seg[i];
      if (w.X < minX) minX = w.X;
      if (w.Y < minY) minY = w.Y;
      if (w.X + w.W > maxR) maxR = w.X + w.W;
      if (w.Y + w.H > maxB) maxB = w.Y + w.H;
      if (i > 0) textSb.Append(' ');
      textSb.Append(w.Text);
    }

    if (!firstBox) sb.Append(',');
    firstBox = false;

    int rx = (int)Math.Round(offsetX + minX * invScale);
    int ry = (int)Math.Round(offsetY + minY * invScale);
    int rw = (int)Math.Round((maxR - minX) * invScale);
    int rh = (int)Math.Round((maxB - minY) * invScale);

    sb.Append("{\"text\":\"");
    AppendEscaped(sb, textSb.ToString());
    sb.Append("\",\"x\":");
    sb.Append(rx);
    sb.Append(",\"y\":");
    sb.Append(ry);
    sb.Append(",\"width\":");
    sb.Append(rw);
    sb.Append(",\"height\":");
    sb.Append(rh);
    sb.Append('}');
  }

  private static void AppendEscaped(StringBuilder sb, string s) {
    if (string.IsNullOrEmpty(s)) return;
    for (int i = 0; i < s.Length; i++) {
      char c = s[i];
      if (c == '\\') sb.Append("\\\\");
      else if (c == '"') sb.Append("\\\"");
      else if (c == '\n') sb.Append("\\n");
      else if (c == '\r') sb.Append("\\r");
      else if (c == '\t') sb.Append("\\t");
      else if (c >= 32) sb.Append(c);
    }
  }
}
"@

$null = [Windows.Graphics.Imaging.SoftwareBitmap, Windows.Graphics.Imaging, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapPixelFormat, Windows.Graphics.Imaging, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapAlphaMode, Windows.Graphics.Imaging, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.IBuffer, Windows.Storage.Streams, ContentType = WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Media.Ocr.OcrResult, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Globalization.Language, Windows.Foundation, ContentType = WindowsRuntime]

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]

$ocrResultAsTask = $asTaskGeneric.MakeGenericMethod([Windows.Media.Ocr.OcrResult])

$lang = New-Object Windows.Globalization.Language('en-US')
$ocrEngine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($lang)
if ($null -eq $ocrEngine) {
  $ocrEngine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
}

[FastOcrHelper]::SetProcessDPIAware() | Out-Null

$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$srcX = $bounds.X
$srcY = $bounds.Y
$srcW = $bounds.Width
$srcH = $bounds.Height

# Use native 1.0x resolution so small PoE2 ground loot serif labels stay crisp for WinRT OCR
$scale = 1.0
$invScale = 1.0
$dstW = [Math]::Max(320, $srcW)
$dstH = [Math]::Max(200, $srcH)

[FastOcrHelper]::InitCapture($srcW, $srcH, $dstW, $dstH)
$bgraFormat = [Windows.Graphics.Imaging.BitmapPixelFormat]::Bgra8
$alphaIgnore = [Windows.Graphics.Imaging.BitmapAlphaMode]::Ignore

function Update-CaptureBoundsForActiveWindow {
  $hwnd = [FastOcrHelper]::GetActiveHwnd()
  if ($hwnd -ne [IntPtr]::Zero) {
    $scr = [System.Windows.Forms.Screen]::FromHandle($hwnd)
    if ($null -ne $scr) {
      $b = $scr.Bounds
      if ($b.Width -ge 320 -and $b.Height -ge 200) {
        $script:srcX = $b.X
        $script:srcY = $b.Y
        $script:srcW = $b.Width
        $script:srcH = $b.Height
        $script:dstW = $b.Width
        $script:dstH = $b.Height
        [FastOcrHelper]::InitCapture($script:srcX * 0 + $script:srcW, $script:srcH, $script:dstW, $script:dstH)
      }
    }
  }
}

[Console]::Out.WriteLine('{"ready":true}')
[Console]::Out.Flush()

try {
  while ($null -ne ($cmd = [Console]::In.ReadLine())) {
    $trimmed = $cmd.Trim()
    if ($trimmed -eq 'QUIT') { break }
    if ($trimmed -eq 'CAPTURE_PNG' -or $trimmed -eq 'CAPTURE_PNG_IF_GAME') {
      $sw = [System.Diagnostics.Stopwatch]::StartNew()
      $winInfo = [FastOcrHelper]::GetActiveWindowInfo()
      $title = $winInfo[0]
      $proc = $winInfo[1]

      if ($trimmed -eq 'CAPTURE_PNG_IF_GAME' -and -not [FastOcrHelper]::IsPoE2Window($title, $proc)) {
        $sw.Stop()
        $json = [FastOcrHelper]::BuildPngJson($title, $proc, $sw.ElapsedMilliseconds, $scale, $srcX, $srcY, "")
        [Console]::Out.WriteLine($json)
        [Console]::Out.Flush()
        continue
      }

      try {
        if ([FastOcrHelper]::IsPoE2Window($title, $proc)) {
          Update-CaptureBoundsForActiveWindow
        }
        $b64 = [FastOcrHelper]::CapturePngBase64($srcX, $srcY, $srcW, $srcH, $dstW, $dstH)
        $sw.Stop()
        $json = [FastOcrHelper]::BuildPngJson($title, $proc, $sw.ElapsedMilliseconds, $scale, $srcX, $srcY, $b64)
        [Console]::Out.WriteLine($json)
        [Console]::Out.Flush()
      } catch {
        $sw.Stop()
        $json = [FastOcrHelper]::BuildPngJson($title, $proc, $sw.ElapsedMilliseconds, $scale, $srcX, $srcY, "")
        [Console]::Out.WriteLine($json)
        [Console]::Out.Flush()
      }
      continue
    }

    if ($trimmed -ne 'SCAN' -and $trimmed -ne 'SCAN_IF_GAME') { continue }

    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    $winInfo = [FastOcrHelper]::GetActiveWindowInfo()
    $title = $winInfo[0]
    $proc = $winInfo[1]

    if ($trimmed -eq 'SCAN_IF_GAME' -and -not [FastOcrHelper]::IsPoE2Window($title, $proc)) {
      $sw.Stop()
      $json = [FastOcrHelper]::BuildFrameJson($title, $proc, $sw.ElapsedMilliseconds, $invScale, $srcX, $srcY, $null, $null, $null, $null, $null, $null)
      [Console]::Out.WriteLine($json)
      [Console]::Out.Flush()
      continue
    }

    try {
      if ([FastOcrHelper]::IsPoE2Window($title, $proc)) {
        Update-CaptureBoundsForActiveWindow
      }
      $bytes = [FastOcrHelper]::CaptureBgraBytes($srcX, $srcY, $srcW, $srcH, $dstW, $dstH)
      $ibuf = [System.Runtime.InteropServices.WindowsRuntime.WindowsRuntimeBufferExtensions]::AsBuffer($bytes)
      $sb = [Windows.Graphics.Imaging.SoftwareBitmap]::CreateCopyFromBuffer($ibuf, $bgraFormat, $dstW, $dstH, $alphaIgnore)

      try {
        $ocrTask = $ocrResultAsTask.Invoke($null, @($ocrEngine.RecognizeAsync($sb)))
        $ocrTask.Wait(-1) | Out-Null
        $ocrResult = $ocrTask.Result
      } finally {
        $sb.Dispose()
      }

      $tList = New-Object System.Collections.Generic.List[string]
      $xList = New-Object System.Collections.Generic.List[double]
      $yList = New-Object System.Collections.Generic.List[double]
      $wList = New-Object System.Collections.Generic.List[double]
      $hList = New-Object System.Collections.Generic.List[double]
      $lList = New-Object System.Collections.Generic.List[int]

      $lineIdx = 0
      foreach ($line in $ocrResult.Lines) {
        foreach ($word in $line.Words) {
          $r = $word.BoundingRect
          $tList.Add($word.Text)
          $xList.Add($r.X)
          $yList.Add($r.Y)
          $wList.Add($r.Width)
          $hList.Add($r.Height)
          $lList.Add($lineIdx)
        }
        $lineIdx++
      }

      $sw.Stop()
      $json = [FastOcrHelper]::BuildFrameJson(
        $title, $proc, $sw.ElapsedMilliseconds, $invScale, $srcX, $srcY,
        $tList.ToArray(), $xList.ToArray(), $yList.ToArray(), $wList.ToArray(), $hList.ToArray(), $lList.ToArray()
      )
      [Console]::Out.WriteLine($json)
      [Console]::Out.Flush()
    } catch {
      $sw.Stop()
      $json = [FastOcrHelper]::BuildFrameJson($title, $proc, $sw.ElapsedMilliseconds, $invScale, $srcX, $srcY, $null, $null, $null, $null, $null, $null)
      [Console]::Out.WriteLine($json)
      [Console]::Out.Flush()
    }
  }
} finally {
  [FastOcrHelper]::DisposeCapture()
}
