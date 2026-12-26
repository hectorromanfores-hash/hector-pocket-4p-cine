// Brings the photos and videos of an iPhone on the cable: only reads it, never deletes there. Checks each one and goes on where it stopped.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';

export const SCRIPT = String.raw`
param([string]$To, [string]$Copy, [string]$Book, [int]$Parent, [int]$Firm = 0, [int]$Round = 0)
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
    public string Sum() { byte[] b = new byte[1 << 18]; IntPtr n = Marshal.AllocCoTaskMem(4); try { using (SHA256 h = SHA256.Create()) { while (true) { Marshal.WriteInt32(n, 0); s.Read(b, b.Length, n); int k = Marshal.ReadInt32(n); if (k <= 0) break; h.TransformBlock(b, 0, k, null, 0); } h.TransformFinalBlock(b, 0, 0); return Phone.Hex(h.Hash); } } finally { Marshal.FreeCoTaskMem(n); } }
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
$ledger = Join-Path $Book 'hecho.tsv'; $done = @{}; $gone = @{}; $full = @{}; $pend = New-Object Collections.ArrayList
$stuck = Join-Path $Book 'bloquean.txt'; $ready = Join-Path $Book 'hechas.txt'
if ([IO.File]::Exists($ledger)) { $i = 0; foreach ($l in [IO.File]::ReadAllLines($ledger)) { $i++; if ($Firm -gt 0 -and $i -gt $Firm) { break }; $p = $l.Split([char]9); if ($p.Length -ge 4) { $done[$p[0]] = $p } } }
if ($Firm -gt 0) { [IO.File]::Copy($ledger, $ledger + '.antes', $true); [IO.File]::WriteAllLines($ledger, [string[]]@($done.Values | ForEach-Object { $_ -join [string][char]9 })) }
if ([IO.File]::Exists($stuck)) { foreach ($l in [IO.File]::ReadAllLines($stuck)) { if ($l) { $gone[$l] = 1 } } }
if ([IO.File]::Exists($ready)) { foreach ($l in [IO.File]::ReadAllLines($ready)) { if ($l) { $full[$l] = 1 } } }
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
# Is what the phone gives what was asked for? A photo already kept is asked for again and compared, byte for byte.
$script:known = $null
function Beat($p) {
  if (-not $script:known) {
    $c = $done.Values | Where-Object { $_[4] -eq 'directo' -and [long]$_[1] -gt 20000 -and [long]$_[1] -lt 4000000 } | Group-Object { $_[0].Split('\')[0] } | Sort-Object Count | Select-Object -First 1
    if (-not $c) { return $true }
    $want = @{}; foreach ($x in $c.Group) { $want[$x[0]] = $x[2] }
    foreach ($d in @($p.GetFolder.Items())) { if ([string]$d.Name -eq $c.Name) { foreach ($it in @($d.GetFolder.Items())) { $k = $c.Name + '\' + (NameOf $it); if ($want[$k]) { $script:known = @($it, $want[$k]); break } }; break } }
    if (-not $script:known) { return $false }
  }
  $s = $null; try { $s = [Hrf.Phone]::Open($script:known[0], $script:known[0].Path); return ($s.Sum() -eq $script:known[1]) } catch { return $false } finally { if ($s) { $s.Close() } }
}
# What has come since the last check counts only when the check is right.
function Settle($p) {
  if (-not (Beat $p)) { Say @{ op = 'desfase'; lost = $pend.Count }; exit 5 }
  foreach ($r in $pend) { [IO.File]::AppendAllText($ledger, ($r -join [string][char]9) + [Environment]::NewLine) }
  if ($pend.Count) { Say @{ op = 'firme'; n = $pend.Count } }; $pend.Clear()
}
function Bring($it, [string]$rel, [string]$name) {
  $dir = Join-Path $To $rel; [void][IO.Directory]::CreateDirectory($dir); $out = Join-Path $dir $name; $part = Join-Path $dir ('.' + $name + '.part'); $want = [long]-1
  $z = Prop $it 'System.Size'; if ($z) { $want = [long]$z }
  $drive = New-Object IO.DriveInfo ([IO.Path]::GetPathRoot($To)); if ($drive.AvailableFreeSpace - [Math]::Max($want, 0) -lt 15000000000) { throw 'LLENO' }
  $sum = ''; $how = 'directo'; $s = $null; $why = ''
  try { $s = [Hrf.Phone]::Open($it, $it.Path); $w = $s.Size(); if ($w -gt 0) { $want = $w }; $sum = $s.Save($part, $tell); $n = (New-Object IO.FileInfo $part).Length; if ($n -eq 0 -or ($want -gt 0 -and $n -ne $want)) { throw ('llegan ' + $n + ' de ' + $want) } }
  catch { $why = $_.Exception.Message; $sum = '' } finally { if ($s) { $s.Close() } }
  if (-not $sum) { if ([IO.File]::Exists($part)) { [IO.File]::Delete($part) }; throw $why }
  if ([Hrf.Phone]::Hash($part) -ne $sum) { throw 'no coincide al releer' }
  if ([IO.File]::Exists($out)) { [IO.File]::Delete($out) }
  [IO.File]::Move($part, $out); $n = (New-Object IO.FileInfo $out).Length
  foreach ($k in @('System.DateCreated', 'System.DateModified')) { $d = Prop $it $k; if ($d -is [DateTime] -and $d.Year -gt 1990) { [IO.File]::SetLastWriteTimeUtc($out, $d); break } }
  $key = $rel + '\' + $name; $row = @($key, [string]$n, $sum, [string]$want, $how); [void]$pend.Add($row); $done[$key] = $row; $script:since += $n
  Say @{ op = 'hecho'; n = $n; how = $how; why = $why; want = $want; ext = [IO.Path]::GetExtension($name) }
}
$script:seen = 0; $script:new = 0; $script:since = 0
$most = @{}; $counts = Join-Path $Book 'cuentas.txt'; $doubt = @{}
if ([IO.File]::Exists($counts)) { foreach ($l in [IO.File]::ReadAllLines($counts)) { $p = $l.Split([char]9); if ($p.Length -eq 2 -and [int]$p[1] -gt [int]$most[$p[0]]) { $most[$p[0]] = [int]$p[1] } } }
# The phone may show a folder half empty: it is asked for again until it says the same twice, no less than it ever said.
function Listed($folder, [string]$rel) {
  $was = -1; $best = @(); $saw = @()
  for ($i = 0; $i -lt 6; $i++) {
    $l = @($folder.GetFolder.Items()); $ok = @($l | Where-Object { [string]$_.Name -or [long](Prop $_ 'System.Size') -gt 0 }); $blank = $l.Count - $ok.Count; $saw += [string]$l.Count + $(if ($blank) { '-' + $blank } else { '' })
    if ($ok.Count -gt $best.Count) { $best = $ok }
    if ($blank -eq 0 -and $l.Count -gt 0 -and $l.Count -eq $was -and $l.Count -ge [int]$most[$rel]) { $doubt.Remove($rel); break }
    $was = $l.Count; $doubt[$rel] = $saw -join ' '; Start-Sleep -Milliseconds $(if ($i) { 4000 } else { 300 })
  }
  if ($best.Count -gt [int]$most[$rel]) { $most[$rel] = $best.Count; [IO.File]::AppendAllText($counts, $rel + [char]9 + $best.Count + [Environment]::NewLine) }
  if ($doubt[$rel]) { Say @{ op = 'dudosa'; dir = $rel; saw = $doubt[$rel]; most = [int]$most[$rel] } }
  return $best
}
function Walk($folder, [string]$rel) {
  $files = 0; $here = @{}
  $list = @(Listed $folder $rel)
  if (-not $rel -and $gone.Count) { $hit = @{}; foreach ($k in $gone.Keys) { $hit[$k.Split('\')[0]]++ }; $list = @($list | Sort-Object { [int]$hit[[string]$_.Name] }) }
  foreach ($it in $list) {
    Alive
    if ($it.IsFolder) { $d = $(if ($rel) { $rel + '\' + (Clean $it.Name) } else { Clean $it.Name }); if (-not $whole -and $full[$d]) { continue }; Walk $it $d; continue }
    $files++; $script:seen++; $name = NameOf $it
    if (-not $name -and [long](Prop $it 'System.Size') -gt 0) { $name = 'sin nombre.bin' }
    if (-not $name) {
      $key = $rel + '\?' + ([string]$it.Path).Split('\')[-1]; if ($gone[$key]) { continue }
      Say @{ op = 'mal'; dir = $rel; why = 'sin nombre: ' + ((@([string]$it.Name, [string]$it.Type, [string]$it.Size) + @('System.Size', 'System.ItemType', 'System.FileName', 'System.ContentType', 'System.Kind', 'System.DateCreated' | ForEach-Object { [string](Prop $it $_) })) -join '|') }
      if (-not (Beat $root)) { exit 5 }; $gone[$key] = 1; [IO.File]::AppendAllText($stuck, $key + [Environment]::NewLine); continue
    }
    if ($here[$name]) { $here[$name]++; $name = [IO.Path]::GetFileNameWithoutExtension($name) + ' (' + $here[$name] + ')' + [IO.Path]::GetExtension($name) } else { $here[$name] = 1 }
    $key = $rel + '\' + $name; if ($gone[$key]) { continue }
    if ($done[$key]) { $o = New-Object IO.FileInfo (Join-Path $To $key); if ($o.Exists -and $o.Length -eq [long]$done[$key][1]) {
      if (-not $whole) { continue }; $there[$key] = 1; $z = [long](Prop $it 'System.Size'); if ($z -eq $o.Length) { $script:same++; continue }; if ($z -le 0) { $script:unsized++; continue }
      Say @{ op = 'mal'; dir = $rel; why = 'otro tamano: ' + $z + ' en el movil, ' + $o.Length + ' aqui; se copia otra vez' } } }
    try { Bring $it $rel $name; $script:new++; $there[$key] = 1 } catch {
      $m = $_.Exception.Message; if ($m -match 'LLENO') { Say @{ op = 'lleno' }; exit 3 }
      # This one could not come: it is set aside, and the line to the phone is opened anew, for after a failure it may answer out of step.
      [IO.File]::AppendAllText($stuck, $key + [Environment]::NewLine); Say @{ op = 'mal'; dir = $rel; ext = [IO.Path]::GetExtension($name); why = $m }
      Settle $root; exit 6
    }
    if ($pend.Count -ge 40 -or $script:since -gt 1500000000) { $script:since = 0; Settle $root }
  }
  if ($files) { Settle $root; if (-not $full[$rel] -and -not $doubt[$rel]) { $full[$rel] = 1; [IO.File]::AppendAllText($ready, $rel + [Environment]::NewLine) }; Say @{ op = 'carpeta'; dir = $rel; files = $files } }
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
[Hrf.Phone]::Awake(); $root = $null; try { $root = FindPhone } catch { }
if (-not $root) { Say @{ op = 'sin' }; exit 5 }
if (-not (Beat $root)) { Say @{ op = 'latido'; ok = $false }; exit 5 }
Say @{ op = 'latido'; ok = $true; done = $done.Count }
$fresh = $false; $there = @{}; $script:same = 0; $script:unsized = 0
foreach ($whole in $false, $true) {
  $script:seen = 0; $script:new = 0
  try { Walk $root '' } catch { Say @{ op = 'mal'; why = $_.Exception.Message + ' @' + $_.InvocationInfo.ScriptLineNumber }; exit 5 }
  if ($script:new) { $fresh = $true }
  Say @{ op = 'fin-vuelta'; entera = $whole; seen = $script:seen; new = $script:new; gone = $gone.Count; folders = $full.Count }
}
if ($doubt.Count) { Say @{ op = 'dudas'; dirs = $doubt; files = $done.Count }; if ($Round -eq 3 -or ($fresh -and $Round -gt 3)) { Second }; exit 7 }
$pics = @{}; $vids = @{}; $sha = @{}; $over = 0; $overBytes = 0; $only = 0
foreach ($k in $there.Keys) { $sha[$done[$k][2]] = 1; $b = [regex]::Replace([regex]::Replace($k, '\.[^.]+$', ''), 'IMG_E(\d+)$', 'IMG_$1'); if ($k -match '\.(jpe?g|heic|png|dng|webp|gif)$') { $pics[$b] = 1 } elseif ($k -match '\.(mov|mp4|m4v)$') { $vids[$b] = 1 } }
$film = @($vids.Keys | Where-Object { -not $pics[$_] }).Count
foreach ($k in $done.Keys) { if (-not $there[$k]) { $over++; $overBytes += [long]$done[$k][1]; if (-not $sha[$done[$k][2]]) { $only++ } } }
Say @{ op = 'cotejo'; enMovil = $there.Count; iguales = $script:same; sinTamano = $script:unsized; fotos = $pics.Count; videos = $film; sobran = $over; sobranBytes = $overBytes; sobranUnicos = $only }
[IO.File]::WriteAllLines((Join-Path $Book 'faltan.txt'), [string[]]@($gone.Keys)); $why = @{}; foreach ($k in $gone.Keys) { $why[$k.Split('\')[0]]++ }
$all = 0; foreach ($r in $done.Values) { $all += [long]$r[1] }
$kinds = @{}; $sums = @{}; $rep = 0; $repBytes = 0
foreach ($r in $done.Values) { $kinds[[IO.Path]::GetExtension($r[0]).ToLower()]++; if ($sums[$r[2]]) { $rep++; $repBytes += [long]$r[1] } else { $sums[$r[2]] = 1 } }
Say @{ op = 'primera'; files = $done.Count; bytes = $all; seen = $script:seen; kinds = $kinds; rep = $rep; repBytes = $repBytes; gone = $gone.Count; goneIn = $why; dudosas = $doubt }
Second
Say @{ op = 'listo' }
`;

const TABLE = Int32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
const crc = b => { if (zlib.crc32) return zlib.crc32(b) >>> 0; let c = -1; for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
/** The entries of a zip, read from its closing list. */
export function* entries(fd, size) {
  const read = (at, n) => { const b = Buffer.alloc(n); let k = 0; while (k < n) { const g = fs.readSync(fd, b, k, n - k, at + k); if (!g) throw new Error('zip cortado'); k += g; } return b; };
  const n = Math.min(size, 70000), tail = read(size - n, n), e = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6])); if (e < 0) throw new Error('no es un zip entero');
  let many = tail.readUInt16LE(e + 10), len = tail.readUInt32LE(e + 12), at = tail.readUInt32LE(e + 16);
  if (at === 0xffffffff || many === 0xffff) { const l = read(size - n + e - 20, 20), z = read(Number(l.readBigUInt64LE(8)), 56); many = Number(z.readBigUInt64LE(32)); len = Number(z.readBigUInt64LE(40)); at = Number(z.readBigUInt64LE(48)); }
  const d = read(at, len);
  for (let p = 0, i = 0; i < many; i++) {
    if (d.readUInt32LE(p) !== 0x02014b50) throw new Error('lista del zip rota');
    const how = d.readUInt16LE(p + 10), t = d.readUInt16LE(p + 12), day = d.readUInt16LE(p + 14), c = d.readUInt32LE(p + 16), nl = d.readUInt16LE(p + 28), xl = d.readUInt16LE(p + 30), cl = d.readUInt16LE(p + 32);
    let pack = d.readUInt32LE(p + 20), full = d.readUInt32LE(p + 24), off = d.readUInt32LE(p + 42); const name = d.toString('utf8', p + 46, p + 46 + nl);
    for (let x = p + 46 + nl, end = x + xl; x + 4 <= end;) { const id = d.readUInt16LE(x), l = d.readUInt16LE(x + 2); if (id === 1) { let q = x + 4; const big = () => { const v = Number(d.readBigUInt64LE(q)); q += 8; return v; }; if (full === 0xffffffff) full = big(); if (pack === 0xffffffff) pack = big(); if (off === 0xffffffff) off = big(); } x += 4 + l; }
    p += 46 + nl + xl + cl; if (name.endsWith('/')) continue;
    const when = new Date(1980 + (day >> 9), ((day >> 5) & 15) - 1, day & 31, t >> 11, (t >> 5) & 63, (t & 31) * 2);
    yield { name, full, when, data() { const h = read(off, 30), from = off + 30 + h.readUInt16LE(26) + h.readUInt16LE(28), raw = read(from, pack), out = how === 8 ? zlib.inflateRawSync(raw) : raw; if (out.length !== full || crc(out) !== c) throw new Error('llega dañado'); return out; } };
  }
}
/** What was brought down from iCloud in zips goes beside what came by the cable: once each, checked, and in the second copy too. */
export async function unpack({ zips, to, copy, book, say }) {
  const have = new Map(), pics = new Set(), vids = new Set(), r = { leidos: 0, nuevos: 0, yaEstaban: 0, repetidos: 0, bytes: 0, mal: [] }, dir = path.join(to, 'De iCloud');
  try { for (const l of fs.readFileSync(path.join(book, 'hecho.tsv'), 'utf8').split(/\r?\n/)) { const p = l.split('\t'); if (p[2]) have.set(p[2], 'cable'); } } catch { /* nothing came by the cable */ }
  fs.mkdirSync(dir, { recursive: true }); const used = new Map();
  for (const z of zips) {
    // Apple's names carry odd spaces.
    const flat = t => t.normalize('NFC').replace(/[\s\u200e\u200f\u202a-\u202e\u2060\ufeff]+/g, ' ').trim(); const real = fs.existsSync(z) ? z : path.join(path.dirname(z), fs.readdirSync(path.dirname(z)).find(f => flat(f) === flat(path.basename(z))) || path.basename(z));
    const fd = fs.openSync(real, 'r');
    try {
      for (const e of entries(fd, fs.fstatSync(fd).size)) {
        r.leidos++; let b, h; const name = path.basename(e.name.replaceAll('\\', '/')).replace(/[<>:"|?*\x00-\x1f]/g, '_');
        try { b = e.data(); h = sha(b); } catch (x) { r.mal.push(name + ': ' + x.message); continue; }
        if (have.get(h) === 'nube') { r.repetidos++; continue; }
        const ext = path.extname(name), stem = name.slice(0, name.length - ext.length); (/^\.(jpe?g|heic|png|dng|webp|gif)$/i.test(ext) ? pics : /^\.(mov|mp4|m4v)$/i.test(ext) ? vids : new Set()).add(h);
        if (have.has(h)) { have.set(h, 'nube'); r.yaEstaban++; continue; } have.set(h, 'nube');
        let n = (used.get(name.toLowerCase()) || 0) + 1; used.set(name.toLowerCase(), n); const out = n > 1 ? `${stem} (${n})${ext}` : name;
        for (const d of [dir, copy && path.join(copy, 'De iCloud')]) { if (!d) continue; fs.mkdirSync(d, { recursive: true }); const f = path.join(d, out), part = path.join(d, '.' + out + '.part'); fs.writeFileSync(part, b); if (sha(fs.readFileSync(part)) !== h) { r.mal.push(out + ': no coincide'); continue; } fs.renameSync(part, f); fs.utimesSync(f, e.when, e.when); }
        r.nuevos++; r.bytes += b.length; if (r.leidos % 25 === 0) { say(r); await new Promise(s => setTimeout(s, 5)); }
      }
    } finally { fs.closeSync(fd); }
  }
  return { ...r, fotos: pics.size, videos: vids.size };
}

/** Runs while iphone.json, beside the program, asks for it; how it goes is in iphone-estado.txt. */
export class Phone {
  constructor({ here, cache, say }) { Object.assign(this, { here, say, dir: path.join(cache, 'iphone'), on: false, s: {}, errs: [], proc: null, moved: 0, line: '' }); }
  start() { this.look(); setInterval(() => this.look(), 5000).unref?.(); process.on('exit', () => { try { this.proc?.kill(); } catch { /* gone */ } }); }
  look() {
    let j = null; try { j = JSON.parse(fs.readFileSync(path.join(this.here, 'iphone.json'), 'utf8').replace(/^\uFEFF/, '')); } catch { /* nothing asked */ }
    if (!j?.on || !j.to) { if (this.proc) this.proc.kill(); this.on = false; return; }
    const id = JSON.stringify(j); if (this.id !== id) { this.id = id; this.over = false; this.round = 0; this.wait = 0; this.s = {}; this.errs = []; this.fresh(j); if (this.proc) this.proc.kill(); }
    if (this.over) return;
    if (j.zips) { this.bring(j); return; }
    if (j.lista) { this.over = true; try { const o = path.join(this.here, 'iphone-lista.txt'); const l = fs.readFileSync(path.join(this.dir, 'hecho.tsv'), 'utf8').split(/\r?\n/).filter(Boolean).map(x => { const p = x.split('\t'); return p[0] + '\t' + p[1] + '\t' + p[2].slice(0, 12); }); const n = path.join(j.to, 'De iCloud'); for (const f of fs.existsSync(n) ? fs.readdirSync(n) : []) l.push('NUBE\\' + f + '\t' + fs.statSync(path.join(n, f)).size + '\t' + fs.statSync(path.join(n, f)).mtime.toISOString()); fs.writeFileSync(o, l.join('\n')); } catch (e) { this.errs.push('lista: ' + e.message); } this.tell(); return; }
    if (this.proc && Date.now() - this.moved > 600e3) { this.errs.push(new Date().toISOString() + ' parado 10 min, empieza otra vez'); this.proc.kill(); }
    if (!this.proc && Date.now() > (this.wait || 0)) this.run(j); this.tell();
  }
  async bring(j) {
    this.over = true; this.on = true; const put = x => { this.s.icloud = x; this.tell(); };
    try { put({ ...await unpack({ ...j, book: this.dir, say: x => put({ ...x }) }), listo: true }); this.say?.(`De iCloud se han guardado ${this.s.icloud.nuevos} archivos`); } catch (e) { this.errs.push('icloud: ' + e.message); this.tell(); }
    this.on = false;
  }
  run(j) {
    fs.mkdirSync(this.dir, { recursive: true }); const f = path.join(this.dir, 'iphone.ps1'); fs.writeFileSync(f, '\uFEFF' + SCRIPT); this.on = true; this.moved = Date.now(); this.s = { ...this.s, empieza: new Date().toISOString() };
    const p = this.proc = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-STA', '-File', f, '-To', j.to, '-Copy', j.copy || '', '-Book', this.dir, '-Parent', String(process.pid), ...this.firm(j), '-Round', String(this.round || 0)], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let rest = '', err = ''; p.stdout.setEncoding('utf8'); p.stderr.setEncoding('utf8'); p.stderr.on('data', d => { err = (err + d).slice(-1500); });
    p.stdout.on('data', d => { rest += d; const l = rest.split('\n'); rest = l.pop(); for (const x of l) { try { this.hear(JSON.parse(x)); } catch { this.errs.push('? ' + x.slice(0, 200)); } } });
    p.on('error', e => { this.errs.push('powershell ' + e.message); }); p.on('close', c => { if (this.proc === p) this.proc = null; if (c === 7) this.round = (this.round || 0) + 1; if (c !== 0) { this.fails = c === 6 ? 0 : (this.fails || 0) + 1; this.wait = Date.now() + (c === 7 ? (this.round > 3 ? 300e3 : 60e3) : c === 6 || this.good ? 8e3 : Math.min(600e3, 60e3 * this.fails)); this.good = false; this.s.salidas = { ...this.s.salidas, [c]: (this.s.salidas?.[c] || 0) + 1 }; } if (err) this.errs.push(`sale ${c}: ${err}`); if (this.s.lleno) this.over = true; if (this.over) this.on = false; this.tell(); });
  }
  /** Another round from the start: what is kept stays, but every folder is looked at again. */
  fresh(j) { const f = path.join(this.dir, 'ronda-' + j.ronda); if (!j.ronda || fs.existsSync(f)) return; fs.mkdirSync(this.dir, { recursive: true }); for (const x of j.sigue ? ['bloquean.txt'] : ['hechas.txt', 'bloquean.txt']) fs.rmSync(path.join(this.dir, x), { force: true }); fs.writeFileSync(path.join(this.dir, 'cuentas.txt'), Object.entries(j.cuentas || {}).map(([k, v]) => k + '\t' + v + '\r\n').join('')); fs.writeFileSync(f, ''); }
  /** Once: only the first lines of what was noted are to be believed. */
  firm(j) { const f = path.join(this.dir, 'firmes'); if (!j.firmes || fs.existsSync(f)) return []; fs.writeFileSync(f, String(j.firmes)); return ['-Firm', String(j.firmes)]; }
  hear(m) {
    this.moved = Date.now(); const s = this.s; if (m.op === 'latido' && m.ok) { this.good = true; this.fails = 0; }
    if (m.op === 'hecho') { s.files = (s.files || 0) + 1; s.bytes = (s.bytes || 0) + m.n; s[m.how] = (s[m.how] || 0) + 1; }
    else if (m.op === 'mal') this.errs.push(`${new Date().toISOString()} ${m.dir || ''} ${m.ext || ''} ${m.why}`);
    else if (m.op === 'dudosa') s.dudosas = { ...s.dudosas, [m.dir]: `${m.saw} / ${m.most}` };
    else if (m.op === 'lleno') s.lleno = true; else if (m.op === 'sin') s.sin = (s.sin || 0) + 1;
    else if (m.op === 'listo') { s.listo = new Date().toISOString(); this.over = true; this.say?.(`Del iPhone se han copiado ${s.primera?.files || 0} archivos${s.primera?.gone ? ` y ${s.primera.gone} no han podido pasar` : ''}`); }
    else if (m.op === 'carpeta') { s.carpetas = { ...s.carpetas, [m.dir]: m.files }; } else s[m.op] = { ...m, at: new Date().toISOString() };
    if (this.errs.length > 60) this.errs = this.errs.slice(-40);
  }
  tell() { try { fs.writeFileSync(path.join(this.here, 'iphone-estado.txt'), JSON.stringify({ ahora: new Date().toISOString(), vivo: !!this.proc, ultimo: this.moved && new Date(this.moved).toISOString(), ...this.s, errores: this.errs.slice(-25) }, null, 1)); } catch { /* read only */ } }
}
