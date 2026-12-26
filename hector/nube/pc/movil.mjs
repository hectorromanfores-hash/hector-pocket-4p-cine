// Brings the photos and videos of an iPhone on the cable: only reads it, never deletes there. Checks each one and goes on where it stopped.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

export const SCRIPT = String.raw`
param([string]$To, [string]$Copy, [string]$Book, [int]$Parent)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
function Say($o) { [Console]::Out.WriteLine((ConvertTo-Json -Compress -InputObject $o)); [Console]::Out.Flush() }
function Alive() { if ($Parent -gt 0 -and -not (Get-Process -Id $Parent -ErrorAction SilentlyContinue)) { exit 0 } }
Add-Type -TypeDefinition @'
using System; using System.IO; using System.Security.Cryptography; using System.Runtime.InteropServices; using System.Runtime.InteropServices.ComTypes;
namespace Hrf {
  [ComImport, Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  public interface IShellItem { void BindToHandler(IntPtr ctx, ref Guid what, ref Guid iid, [MarshalAs(UnmanagedType.Interface)] out object got); }
  public class Src {
    IStream s; public Src(IStream x) { s = x; }
    public string Name() { try { System.Runtime.InteropServices.ComTypes.STATSTG t; s.Stat(out t, 0); return t.pwcsName ?? ""; } catch (Exception) { return ""; } }
    public long Size() { try { System.Runtime.InteropServices.ComTypes.STATSTG t; s.Stat(out t, 1); return t.cbSize; } catch (Exception) { return -1; } }
    public int Peek() { byte[] b = new byte[65536]; IntPtr n = Marshal.AllocCoTaskMem(4); try { Marshal.WriteInt32(n, 0); s.Read(b, b.Length, n); return Marshal.ReadInt32(n); } finally { Marshal.FreeCoTaskMem(n); } }
    public void Close() { if (s != null) { Marshal.ReleaseComObject(s); s = null; } }
    public string Save(string file, Action<long> tell) {
      byte[] b = new byte[1 << 20]; IntPtr n = Marshal.AllocCoTaskMem(4); long all = 0, said = 0;
      try { using (SHA256 h = SHA256.Create()) { using (FileStream f = new FileStream(file, FileMode.Create, FileAccess.Write, FileShare.None, 1 << 20)) {
        while (true) { Marshal.WriteInt32(n, 0); s.Read(b, b.Length, n); int k = Marshal.ReadInt32(n); if (k <= 0) break; f.Write(b, 0, k); h.TransformBlock(b, 0, k, null, 0); all += k; if (all - said > 50000000) { said = all; tell(all); } }
        f.Flush(true); } h.TransformFinalBlock(b, 0, 0); return Phone.Hex(h.Hash); } } finally { Marshal.FreeCoTaskMem(n); }
    }
  }
  public static class Phone {
    [DllImport("shell32.dll", PreserveSig = false)] static extern void SHGetIDListFromObject([MarshalAs(UnmanagedType.IUnknown)] object o, out IntPtr pidl);
    [DllImport("shell32.dll", PreserveSig = false)] static extern void SHCreateItemFromIDList(IntPtr pidl, ref Guid iid, [MarshalAs(UnmanagedType.Interface)] out IShellItem item);
    [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)] static extern void SHCreateItemFromParsingName(string name, IntPtr ctx, ref Guid iid, [MarshalAs(UnmanagedType.Interface)] out IShellItem item);
    [DllImport("kernel32.dll")] static extern uint SetThreadExecutionState(uint f);
    public static void Awake() { SetThreadExecutionState(0x80000001); }
    public static Src Open(object it, string name) {
      Guid si = typeof(IShellItem).GUID, bh = new Guid("1CEBB3AB-7C10-499a-A417-92CA16C4CB83"), st = new Guid("0000000c-0000-0000-C000-000000000046"); IShellItem x = null;
      try { IntPtr p; SHGetIDListFromObject(it, out p); try { SHCreateItemFromIDList(p, ref si, out x); } finally { Marshal.FreeCoTaskMem(p); } } catch (Exception) { SHCreateItemFromParsingName(name, IntPtr.Zero, ref si, out x); }
      object o; x.BindToHandler(IntPtr.Zero, ref bh, ref st, out o); Marshal.ReleaseComObject(x); return new Src((IStream)o);
    }
    public static string Hex(byte[] b) { return BitConverter.ToString(b).Replace("-", "").ToLowerInvariant(); }
    public static string Hash(string file) { using (SHA256 h = SHA256.Create()) using (FileStream f = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.Read, 1 << 20)) return Hex(h.ComputeHash(f)); }
  }
}
'@
$sh = New-Object -ComObject Shell.Application
[IO.Directory]::CreateDirectory($To) | Out-Null
$ledger = Join-Path $Book 'hecho.tsv'; $done = @{}; $tries = @{}; $gone = @{}
if ([IO.File]::Exists($ledger)) { foreach ($l in [IO.File]::ReadAllLines($ledger)) { $p = $l.Split([char]9); if ($p.Length -ge 4) { $done[$p[0]] = $p } } }
$tell = [Action[long]] { param($n) Say @{ op = 'va'; n = $n } }
$good = '\.[A-Za-z0-9]{2,5}$'
function Prop($it, $n) { try { return $it.ExtendedProperty($n) } catch { return $null } }
function Clean([string]$n) { return [regex]::Replace([IO.Path]::GetFileName($n.Replace('/', '\')), '[<>:"|?*\x00-\x1f]', '_') }
function NameOf($it) {
  $c = @([string]$it.Name, [string](Prop $it 'System.FileName'), [string](Prop $it 'System.ItemName'), [string](Prop $it 'System.ItemNameDisplay'))
  foreach ($n in $c) { if ($n -match $good) { return (Clean $n) } }
  $e = [string](Prop $it 'System.FileExtension'); if (-not $e) { $e = [string](Prop $it 'System.ItemType') }
  if ($e -match '^\.[A-Za-z0-9]{2,5}$') { return (Clean ($it.Name + $e)) }
  $s = $null; try { $s = [Hrf.Phone]::Open($it, $it.Path); $n = $s.Name(); if ($n -match $good) { return (Clean $n) } } catch { } finally { if ($s) { $s.Close() } }
  return ''
}
function FindPhone() {
  foreach ($d in @($sh.NameSpace(17).Items())) { if ($d.Name -match 'iPhone|iPad' -or ($d.Path -match 'usb#vid_05ac')) { foreach ($s in @($d.GetFolder.Items())) { if ($s.IsFolder) { return $s } } } }
  return $null
}
function OldWay($it, [string]$dir) {
  $t = Join-Path $dir '.copia'; if ([IO.Directory]::Exists($t)) { [IO.Directory]::Delete($t, $true) }; [void][IO.Directory]::CreateDirectory($t)
  $sh.NameSpace($t).CopyHere($it, 1556); $last = -1; $same = 0; $idle = 0
  while ($true) {
    Start-Sleep -Milliseconds 700; $f = @([IO.Directory]::GetFiles($t)); $n = -1; if ($f.Length) { $n = (New-Object IO.FileInfo $f[0]).Length }
    if ($n -gt 0 -and $n -eq $last) { $same++ } else { $same = 0; if ($n -gt 0) { Say @{ op = 'va'; n = $n } } }
    if ($n -eq $last) { $idle++ } else { $idle = 0 }; $last = $n
    if ($same -ge 4) { try { $x = [IO.File]::Open($f[0], 'Open', 'Read', 'None'); $x.Close(); return $f[0] } catch { } }
    if ($idle -gt 45) { throw 'no llega nada' }
  }
}
$script:sure = $null
# Does the phone still give a photo that is known to be there?
function Awakes() { if (-not $script:sure) { return $true }; $s = $null; try { $s = [Hrf.Phone]::Open($script:sure, $script:sure.Path); return ($s.Peek() -gt 0) } catch { return $false } finally { if ($s) { $s.Close() } } }
function Bring($it, [string]$rel, [string]$name) {
  $dir = Join-Path $To $rel; [void][IO.Directory]::CreateDirectory($dir); $out = Join-Path $dir $name; $part = Join-Path $dir ('.' + $name + '.part'); $want = [long]-1
  $z = Prop $it 'System.Size'; if ($z) { $want = [long]$z }
  $drive = New-Object IO.DriveInfo ([IO.Path]::GetPathRoot($To)); if ($drive.AvailableFreeSpace - [Math]::Max($want, 0) -lt 15000000000) { throw 'LLENO' }
  $sum = ''; $how = 'directo'; $s = $null; $why = ''
  try { $s = [Hrf.Phone]::Open($it, $it.Path); $w = $s.Size(); if ($w -gt 0) { $want = $w }; $sum = $s.Save($part, $tell); $n = (New-Object IO.FileInfo $part).Length; if ($n -eq 0 -or ($want -gt 0 -and $n -ne $want)) { throw ('llegan ' + $n + ' de ' + $want) } }
  catch { $why = $_.Exception.Message; $sum = '' } finally { if ($s) { $s.Close() } }
  if (-not $sum -and ($why -match 'llegan 0 de' -or $why -match '8007001E|800700|80042' )) { if ([IO.File]::Exists($part)) { [IO.File]::Delete($part) }; if (Awakes) { throw 'VACIO' } else { throw 'PARADO' } }
  if (-not $sum) {
    if ([IO.File]::Exists($part)) { [IO.File]::Delete($part) }; $how = 'windows'
    try { $f = OldWay $it $dir } catch { throw ($why + ' / ' + $_.Exception.Message) }
    [IO.File]::Move($f, $part); $n = (New-Object IO.FileInfo $part).Length; if ($want -gt 0 -and $n -ne $want) { throw ('copia de windows: llegan ' + $n + ' de ' + $want) }; $sum = [Hrf.Phone]::Hash($part)
    [IO.Directory]::Delete((Join-Path $dir '.copia'), $true)
  } elseif ([Hrf.Phone]::Hash($part) -ne $sum) { throw 'no coincide al releer' }
  if ([IO.File]::Exists($out)) { [IO.File]::Delete($out) }
  [IO.File]::Move($part, $out); $n = (New-Object IO.FileInfo $out).Length
  foreach ($k in @('System.DateCreated', 'System.DateModified')) { $d = Prop $it $k; if ($d -is [DateTime] -and $d.Year -gt 1990) { [IO.File]::SetLastWriteTimeUtc($out, $d); break } }
  $script:sure = $it
  $key = $rel + '\' + $name; $row = @($key, [string]$n, $sum, [string]$want, $how); [IO.File]::AppendAllText($ledger, ($row -join [string][char]9) + [Environment]::NewLine); $done[$key] = $row
  Say @{ op = 'hecho'; n = $n; how = $how; why = $why; want = $want; ext = [IO.Path]::GetExtension($name) }
}
$script:seen = 0; $script:new = 0; $script:bad = 0; $script:folders = 0
function Walk($folder, [string]$rel) {
  $files = 0; $streak = 0; $here = @{}
  foreach ($it in @($folder.GetFolder.Items())) {
    Alive
    if ($it.IsFolder) { Walk $it $(if ($rel) { $rel + '\' + (Clean $it.Name) } else { Clean $it.Name }); continue }
    $files++; $script:seen++; $name = NameOf $it
    if (-not $name) { $script:bad++; $tries['?' + $rel + $files]++; if ($tries['?' + $rel + $files] -ge 3) { $gone['?' + $rel + $files] = 'sin nombre' }; Say @{ op = 'mal'; dir = $rel; why = 'sin nombre: ' + $it.Name }; continue }
    if ($here[$name]) { $here[$name]++; $name = [IO.Path]::GetFileNameWithoutExtension($name) + ' (' + $here[$name] + ')' + [IO.Path]::GetExtension($name) } else { $here[$name] = 1 }
    $key = $rel + '\' + $name; if ($gone[$key]) { continue }
    if ($done[$key]) { $o = New-Object IO.FileInfo (Join-Path $To $key); if ($o.Exists -and $o.Length -eq [long]$done[$key][1]) { if (-not $script:sure) { $script:sure = $it; $script:beat = Awakes; Say @{ op = 'latido'; ok = $script:beat; dir = $rel } }; continue } }
    try { Bring $it $rel $name; $script:new++; $streak = 0 } catch { $m = $_.Exception.Message; if ($m -match 'LLENO') { Say @{ op = 'lleno' }; exit 3 }; if ($m -match 'PARADO') {
      # It answered at the start of this round, so it is this one that blocks it: leave the folder for the next round.
      if (-not $script:beat) { throw 'el movil no responde' }
      $gone[$key] = 'bloquea'; $script:empty++; $back = $false; foreach ($w in 1, 2, 5, 10, 20, 40, 60) { Start-Sleep $w; if (Awakes) { $back = $true; break } }
      Say @{ op = 'bloquea'; dir = $rel; ext = [IO.Path]::GetExtension($name); back = $back; gone = $gone.Count }; if (-not $back) { throw 'el movil no responde tras un archivo' }
      # Several in a row: the other folders first, this one again in the next round.
      $streak++; if ($pass -eq 1 -and $streak -ge 6) { $script:late++; return }; continue
    }; $tries[$key]++; if ($m -match 'VACIO') { $script:empty++; Say @{ op = 'vacio'; dir = $rel; ext = [IO.Path]::GetExtension($name); tries = $tries[$key] }; if ($tries[$key] -ge 2) { $gone[$key] = 'vacio' }; continue }; $script:bad++; if ($tries[$key] -ge 4) { $gone[$key] = $m }; Say @{ op = 'mal'; dir = $rel; ext = [IO.Path]::GetExtension($name); why = $m }; if ($script:bad -ge 25 -and $script:new -eq 0) { throw 'demasiados fallos seguidos' } }
  }
  if ($files) { $script:folders++; Say @{ op = 'carpeta'; dir = $rel; files = $files } }
}
function Second() {
$all = 0; foreach ($r in $done.Values) { $all += [long]$r[1] }
if ($Copy) {
  $have = 0; foreach ($r in $done.Values) { $f = New-Object IO.FileInfo (Join-Path $Copy $r[0]); if ($f.Exists) { $have += $f.Length } }
  $drive = New-Object IO.DriveInfo ([IO.Path]::GetPathRoot($Copy))
  if ($drive.AvailableFreeSpace - ($all - $have) -lt 20000000000) { Say @{ op = 'sin-sitio'; free = $drive.AvailableFreeSpace } }
  else {
    $n = 0; $miss = 0
    foreach ($r in @($done.Values)) {
      Alive; $a = Join-Path $To $r[0]; $b = Join-Path $Copy $r[0]
      try { if (-not ([IO.File]::Exists($b) -and [Hrf.Phone]::Hash($b) -eq $r[2])) { [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($b)); [IO.File]::Copy($a, $b, $true); if ([Hrf.Phone]::Hash($b) -ne $r[2]) { throw 'no coincide' } }; $n++; if ($n % 20 -eq 0) { Say @{ op = 'copia'; n = $n }; [Hrf.Phone]::Awake() } } catch { $miss++; Say @{ op = 'mal'; why = 'segunda copia: ' + $_.Exception.Message } }
    }
    Say @{ op = 'segunda'; files = $n; miss = $miss }
  }
}
}
$before = -1; $pass = 0; $stall = 0
while ($true) {
  Alive; [Hrf.Phone]::Awake(); $script:seen = 0; $script:new = 0; $script:bad = 0; $script:folders = 0; $script:empty = 0; $script:sure = $null; $script:beat = $true; $p = $null
  try { $p = FindPhone } catch { Say @{ op = 'mal'; why = 'buscar: ' + $_.Exception.Message } }
  if (-not $p) { Say @{ op = 'sin' }; Start-Sleep 30; continue }
  $pass++; Say @{ op = 'vuelta'; n = $pass; done = $done.Count }
  $still = $false
  try { Walk $p '' } catch { $script:bad++; $still = $_.Exception.Message -match 'no responde'; Say @{ op = 'mal'; why = $_.Exception.Message + ' @' + $_.InvocationInfo.ScriptLineNumber } }
  Say @{ op = 'fin-vuelta'; seen = $script:seen; new = $script:new; bad = $script:bad; empty = $script:empty; folders = $script:folders; gone = $gone.Count }
  $open = $script:bad + $script:empty; if ($open -eq 0 -and $script:new -eq 0 -and $script:seen -gt 0 -and $script:seen -eq $before) { break }
  if ($still) { $stall++; if ($stall -eq 2 -or $stall % 40 -eq 0) { Second }; Start-Sleep 60 } else { $stall = 0 }
  $before = $script:seen; Start-Sleep 15
}
[IO.File]::WriteAllLines((Join-Path $Book 'faltan.txt'), [string[]]@($gone.Keys)); $why = @{}; foreach ($k in $gone.Keys) { $why[$k.Split('\')[0]]++ }
$all = 0; foreach ($r in $done.Values) { $all += [long]$r[1] }
$kinds = @{}; $sums = @{}; $rep = 0; $repBytes = 0
foreach ($r in $done.Values) { $kinds[[IO.Path]::GetExtension($r[0]).ToLower()]++; if ($sums[$r[2]]) { $rep++; $repBytes += [long]$r[1] } else { $sums[$r[2]] = 1 } }
Say @{ op = 'primera'; files = $done.Count; bytes = $all; seen = $script:seen; kinds = $kinds; rep = $rep; repBytes = $repBytes; gone = $gone.Count; goneIn = $why }
Second
Say @{ op = 'listo' }
`;

/** Runs while iphone.json, beside the program, asks for it; how it goes is in iphone-estado.txt. */
export class Phone {
  constructor({ here, cache, say }) { Object.assign(this, { here, say, dir: path.join(cache, 'iphone'), on: false, s: {}, errs: [], proc: null, moved: 0, line: '' }); }
  start() { this.look(); setInterval(() => this.look(), 15000).unref?.(); process.on('exit', () => { try { this.proc?.kill(); } catch { /* gone */ } }); }
  look() {
    let j = null; try { j = JSON.parse(fs.readFileSync(path.join(this.here, 'iphone.json'), 'utf8').replace(/^\uFEFF/, '')); } catch { /* nothing asked */ }
    if (!j?.on || !j.to) { if (this.proc) this.proc.kill(); this.on = false; return; }
    const id = JSON.stringify(j); if (this.id !== id) { this.id = id; this.over = false; if (this.proc) this.proc.kill(); }
    if (this.over) return;
    if (this.proc && Date.now() - this.moved > 600e3) { this.errs.push(new Date().toISOString() + ' parado 10 min, empieza otra vez'); this.proc.kill(); }
    if (!this.proc) this.run(j); this.tell();
  }
  run(j) {
    fs.mkdirSync(this.dir, { recursive: true }); const f = path.join(this.dir, 'iphone.ps1'); fs.writeFileSync(f, '\uFEFF' + SCRIPT); this.on = true; this.moved = Date.now(); this.s = { ...this.s, empieza: new Date().toISOString() };
    const p = this.proc = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-STA', '-File', f, '-To', j.to, '-Copy', j.copy || '', '-Book', this.dir, '-Parent', String(process.pid)], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let rest = '', err = ''; p.stdout.setEncoding('utf8'); p.stderr.setEncoding('utf8'); p.stderr.on('data', d => { err = (err + d).slice(-1500); });
    p.stdout.on('data', d => { rest += d; const l = rest.split('\n'); rest = l.pop(); for (const x of l) { try { this.hear(JSON.parse(x)); } catch { this.errs.push('? ' + x.slice(0, 200)); } } });
    p.on('error', e => { this.errs.push('powershell ' + e.message); }); p.on('close', c => { if (this.proc === p) this.proc = null; if (err) this.errs.push(`sale ${c}: ${err}`); if (this.s.lleno) this.over = true; if (this.over) this.on = false; this.tell(); });
  }
  hear(m) {
    this.moved = Date.now(); const s = this.s;
    if (m.op === 'hecho') { s.files = (s.files || 0) + 1; s.bytes = (s.bytes || 0) + m.n; s[m.how] = (s[m.how] || 0) + 1; if (m.why && (s.windows || 0) < 4) this.errs.push('directo no: ' + m.why); }
    else if (m.op === 'mal') this.errs.push(`${new Date().toISOString()} ${m.dir || ''} ${m.ext || ''} ${m.why}`);
    else if (m.op === 'vacio') { if (m.tries === 1) { s.vacios = { ...s.vacios, [m.dir]: (s.vacios?.[m.dir] || 0) + 1 }; } }
    else if (m.op === 'bloquea') { this.errs.push(`${new Date().toISOString()} bloquea ${m.dir} ${m.ext} vuelve ${m.back} van ${m.gone}`); }
    else if (m.op === 'lleno') s.lleno = true; else if (m.op === 'sin') s.sin = (s.sin || 0) + 1;
    else if (m.op === 'listo') { s.listo = new Date().toISOString(); this.over = true; this.say?.('Las fotos y vídeos del iPhone ya están copiados'); }
    else if (m.op === 'carpeta') { s.carpetas = { ...s.carpetas, [m.dir]: m.files }; } else s[m.op] = { ...m, at: new Date().toISOString() };
    if (this.errs.length > 60) this.errs = this.errs.slice(-40);
  }
  tell() { try { fs.writeFileSync(path.join(this.here, 'iphone-estado.txt'), JSON.stringify({ ahora: new Date().toISOString(), vivo: !!this.proc, ultimo: this.moved && new Date(this.moved).toISOString(), ...this.s, errores: this.errs.slice(-25) }, null, 1)); } catch { /* read only */ } }
}
