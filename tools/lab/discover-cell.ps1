<#
.SYNOPSIS
  Read-only network discovery for the Yaskawa training cell (session I5).

.DESCRIPTION
  Safe, passive-ish reconnaissance of a device on the LAN you point it at. It does:
    - ICMP ping,
    - a TCP connect scan of a small, fixed port list (connect only; no payload),
    - if a Modbus TCP port is open and -ReadModbus is given, ONE read of a few holding
      registers (function 3) to confirm the map.
  It never writes to any device, never scans a whole subnet by default, and never
  enables a servo. You run it on the PC that sits on the cell LAN. The agent does not
  touch the network: paste the output back.

  Run with the servomotor DECOUPLED or the servo NOT enabled. The hardwired E-STOP on
  the panel is the authority. Stop if the drive shows an alarm.

.PARAMETER Target
  One IP address to probe (e.g. the MP2600iec controller or the Weintek HMI).

.PARAMETER Ports
  TCP ports to connect-scan. Default covers Modbus, EtherNet/IP, web, FTP, Telnet, HMI.

.PARAMETER ReadModbus
  If set and port 502 is open, read holding registers (read-only, function 3).

.PARAMETER ModbusStart
  First holding register to read (0-based). Default 0.

.PARAMETER ModbusCount
  Number of holding registers to read (1..32). Default 8.

.PARAMETER TimeoutMs
  Per-connection timeout. Default 800 ms.

.EXAMPLE
  pwsh -File tools/lab/discover-cell.ps1 -Target 192.168.1.1

.EXAMPLE
  pwsh -File tools/lab/discover-cell.ps1 -Target 192.168.1.1 -ReadModbus -ModbusStart 0 -ModbusCount 16
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$Target,
    [int[]]$Ports = @(21, 23, 80, 443, 502, 2222, 9600, 44818),
    [switch]$ReadModbus,
    [int]$ModbusStart = 0,
    [ValidateRange(1, 32)][int]$ModbusCount = 8,
    [int]$TimeoutMs = 800
)

$ErrorActionPreference = 'Stop'

function Write-Head($t) { Write-Host ""; Write-Host "== $t ==" -ForegroundColor Cyan }

$portNames = @{
    21 = 'FTP'; 23 = 'Telnet'; 80 = 'HTTP'; 443 = 'HTTPS'
    502 = 'Modbus/TCP'; 2222 = 'EtherNet/IP (impl)'; 9600 = 'OMRON FINS / misc'
    44818 = 'EtherNet/IP (explicit)'
}

Write-Head "Target"
Write-Host "Host    : $Target"
Write-Host "Time    : $(Get-Date -Format o)"
Write-Host "Mode    : read-only (connect scan$([string]::Empty + $(if ($ReadModbus) {' + Modbus read'} else {''})))"

Write-Head "ICMP ping"
try {
    $ping = Test-Connection -TargetName $Target -Count 2 -TimeoutSeconds 2 -ErrorAction Stop
    Write-Host "Reachable: yes"
    $ping | ForEach-Object { Write-Host ("  reply {0} ms" -f $_.Latency) }
}
catch {
    Write-Host "Reachable: no / blocked (ICMP may be filtered; port scan still runs)" -ForegroundColor Yellow
}

Write-Head "TCP connect scan"
$open = @()
foreach ($p in $Ports) {
    $client = [System.Net.Sockets.TcpClient]::new()
    $ok = $false
    try {
        $iar = $client.BeginConnect($Target, $p, $null, $null)
        $ok = $iar.AsyncWaitHandle.WaitOne($TimeoutMs)
        if ($ok -and $client.Connected) { $client.EndConnect($iar); $ok = $true } else { $ok = $false }
    }
    catch { $ok = $false }
    finally { $client.Close() }
    $label = $portNames[$p]
    if (-not $label) { $label = 'unknown' }
    if ($ok) {
        Write-Host ("  {0,5}  OPEN    {1}" -f $p, $label) -ForegroundColor Green
        $open += $p
    }
    else {
        Write-Host ("  {0,5}  closed  {1}" -f $p, $label) -ForegroundColor DarkGray
    }
}

if ($ReadModbus) {
    Write-Head "Modbus holding registers (read-only, function 3)"
    if ($open -notcontains 502) {
        Write-Host "Port 502 not open; skipping Modbus read." -ForegroundColor Yellow
    }
    else {
        try {
            $c = [System.Net.Sockets.TcpClient]::new()
            $iar = $c.BeginConnect($Target, 502, $null, $null)
            if (-not $iar.AsyncWaitHandle.WaitOne($TimeoutMs) -or -not $c.Connected) {
                throw "connect failed"
            }
            $c.EndConnect($iar)
            $s = $c.GetStream()
            $s.ReadTimeout = $TimeoutMs

            # MBAP header + PDU for Read Holding Registers (fn 3), unit id 1.
            $tid = 1
            $req = [byte[]]@(
                ($tid -shr 8) -band 0xFF, $tid -band 0xFF,   # transaction id
                0x00, 0x00,                                    # protocol id
                0x00, 0x06,                                    # length
                0x01,                                          # unit id
                0x03,                                          # function: read holding regs
                ($ModbusStart -shr 8) -band 0xFF, $ModbusStart -band 0xFF,
                ($ModbusCount -shr 8) -band 0xFF, $ModbusCount -band 0xFF
            )
            $s.Write($req, 0, $req.Length)

            $buf = New-Object byte[] 256
            $n = $s.Read($buf, 0, $buf.Length)
            if ($n -lt 9) { throw "short response ($n bytes)" }
            $fn = $buf[7]
            if ($fn -band 0x80) {
                Write-Host ("Modbus exception: function 0x{0:X2}, code {1}" -f $fn, $buf[8]) -ForegroundColor Yellow
            }
            else {
                $byteCount = $buf[8]
                Write-Host ("Read {0} registers from holding[{1}]:" -f $ModbusCount, $ModbusStart)
                for ($i = 0; $i -lt ($byteCount / 2); $i++) {
                    $hi = $buf[9 + $i * 2]; $lo = $buf[10 + $i * 2]
                    $val = ($hi -shl 8) -bor $lo
                    Write-Host ("  holding[{0,-5}] = {1,-6} (0x{2:X4})" -f ($ModbusStart + $i), $val, $val)
                }
            }
            $s.Close(); $c.Close()
        }
        catch {
            Write-Host "Modbus read failed: $($_.Exception.Message)" -ForegroundColor Yellow
        }
    }
}

Write-Head "Done"
Write-Host "Read-only. Nothing was written to any device. Paste this output back to Kiro."
