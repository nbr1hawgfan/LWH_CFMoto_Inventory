#Requires -Version 5.1
<#
============================================================
 LWH - SIGNED BOL COPY (CFMoto inventory app)

 Reads the dock's scan folder and copies each signed BOL that
 matches a CFMoto load to private Supabase storage, so CFMoto
 can look it up in the inventory app.

 It only READS the scan folder. It never moves, renames,
 changes or deletes a file there.

 Files that match no load are not copied; the app lists them
 for LWH to review. A file name is copied once.
 Dock photos come first: Supabase says "paused" when total
 storage is near its limit, and this job then copies nothing.

   Sync-SignedBols.ps1            normal run (every 5 minutes)
   Sync-SignedBols.ps1 -Check     show what it would copy, copy nothing
============================================================
#>
param([switch]$Check)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$Root    = Split-Path -Parent $MyInvocation.MyCommand.Path
$LogFile = Join-Path $Root 'signed_bols.log'
# Supabase refuses secret keys from browser-like clients, so always send our own name
$UserAgent = 'LWHSignedBols/1.0'

function Write-Log([string]$Message) {
    $line = "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') | $Message"
    Write-Host $line
    try { Add-Content -LiteralPath $LogFile -Value $line -Encoding UTF8 } catch { }
}
function Get-ErrorText($e) {
    $t = $e.Exception.Message
    if ($e.ErrorDetails -and $e.ErrorDetails.Message) { $t += " " + $e.ErrorDetails.Message }
    return ($t -replace '\s+', ' ')
}
function Invoke-Rpc([string]$Name, $Body) {
    $bytes = [System.Text.Encoding]::UTF8.GetBytes((ConvertTo-Json -InputObject $Body -Depth 6 -Compress))
    return Invoke-RestMethod -Method Post -Uri "$script:Url/rest/v1/rpc/$Name" -Headers $script:Headers -UserAgent $UserAgent `
        -ContentType 'application/json; charset=utf-8' -Body $bytes -TimeoutSec 90
}
# Whole file, read without locking it. Returns $null while the scanner is still writing it.
function Read-Scan([string]$Path) {
    $fs = New-Object System.IO.FileStream($Path, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]'ReadWrite, Delete')
    try { $ms = New-Object System.IO.MemoryStream; $fs.CopyTo($ms); $b = $ms.ToArray() } finally { $fs.Dispose() }
    if ($b.Length -lt 100) { return $null }
    $a = [System.Text.Encoding]::ASCII
    if (-not $a.GetString($b, 0, 5).StartsWith('%PDF')) { return $null }
    $n = [Math]::Min(2048, $b.Length)
    if ($a.GetString($b, $b.Length - $n, $n).IndexOf('%%EOF') -lt 0) { return $null }
    return ,$b
}
function Send-Scan([string]$StoragePath, [byte[]]$Bytes) {
    $h = @{} + $script:Headers; $h['x-upsert'] = 'true'
    $null = Invoke-RestMethod -Method Post -Uri "$script:Url/storage/v1/object/cust-bols/$StoragePath" -Headers $h -UserAgent $UserAgent `
        -ContentType 'application/pdf' -Body $Bytes -TimeoutSec 180
}

$mutex = New-Object System.Threading.Mutex($false, 'Global\LWHSignedBols'); $haveLock = $false; $code = 0
try {
    try { $haveLock = $mutex.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $haveLock = $true }
    if (-not $haveLock) { Write-Log 'Previous run still going; skipped.'; exit 0 }
    if ((Test-Path -LiteralPath $LogFile) -and (Get-Item -LiteralPath $LogFile).Length -gt 5MB) { Move-Item -LiteralPath $LogFile -Destination "$LogFile.1" -Force }
    try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12 } catch { }

    $cfg = Get-Content -LiteralPath (Join-Path $Root 'settings.json') -Raw | ConvertFrom-Json
    $script:Url = ([string]$cfg.supabaseUrl).TrimEnd('/')
    . ([string]$cfg.common)
    $key = Get-LWHSupabaseKey
    $script:Headers = @{ apikey = $key }
    if ($key -like 'eyJ*') { $script:Headers['Authorization'] = "Bearer $key" }

    # every PDF from the last N days, in the daily and the month folders; skip anything touched in the last minute
    $since = (Get-Date).AddDays(-[int]$cfg.days); $until = (Get-Date).AddMinutes(-1)
    $files = @()
    foreach ($folder in @($cfg.scanFolders)) {
        if (-not (Test-Path -LiteralPath $folder)) { throw "Can't open the scan folder: $folder" }
        $base = (Get-Item -LiteralPath $folder).FullName.TrimEnd('\', '/')
        $files += @(Get-ChildItem -LiteralPath $folder -Recurse -File -ErrorAction Stop |
            Where-Object { $_.Extension -ieq '.pdf' -and $_.LastWriteTime -gt $since -and $_.LastWriteTime -lt $until } |
            ForEach-Object { [pscustomobject]@{ Full = $_.FullName; Name = $_.Name; Folder = $_.DirectoryName.Substring($base.Length).TrimStart('\', '/')
                                                Modified = $_.LastWriteTimeUtc.ToString('yyyy-MM-ddTHH:mm:ssZ') } })
    }
    $list = @($files | ForEach-Object { @{ name = $_.Name; folder = $_.Folder; modified = $_.Modified } })
    $plan = Invoke-Rpc 'cust_bol_plan' @{ p_customer = [string]$cfg.customer; p_files = $list }
    $want = @($plan.upload | Where-Object { $_ })

    if ($Check) {
        Write-Log "CHECK ONLY: $($files.Count) scans in the folder, $($want.Count) ready to copy, $($plan.unmatched) not matched to a load. Nothing was copied."
        exit 0
    }
    if ($plan.paused) { Write-Log "PAUSED: storage is at $($plan.storage_gb) GB. BOL copies stop so dock photos keep their room. $($plan.waiting) waiting."; exit 0 }

    $byKey = @{}; foreach ($f in $files) { $byKey["$($f.Folder)|$($f.Name)"] = $f }
    $ok = 0; $bad = 0; $later = 0
    foreach ($w in $want) {
        $f = $byKey["$($w.folder)|$($w.name)"]
        if (-not $f) { continue }
        try {
            $bytes = Read-Scan $f.Full
            if ($null -eq $bytes) { $later++; Write-Log "Not a finished PDF yet, will try again: $($w.name)"; continue }
            Send-Scan $w.path $bytes
            $null = Invoke-Rpc 'cust_bol_done' @{ p_customer = [string]$cfg.customer; p_ref = $w.ref; p_name = $w.name; p_path = $w.path; p_scanned = $f.Modified }
            $ok++
            if ($ok % 25 -eq 0) { Write-Log "Copied $ok of $($want.Count)" }
        } catch {
            # moved to the month folder between listing and reading: the next run finds it there
            if (-not (Test-Path -LiteralPath $f.Full)) { $later++; continue }
            $bad++; Write-Log "FAILED $($w.name): $(Get-ErrorText $_)"
            if ($bad -ge 5) { throw 'Stopped after 5 failed files. The next run tries again.' }
        }
    }
    if ($want.Count -or $bad) { Write-Log "Done: $ok copied, $bad failed, $later for the next run, $($plan.unmatched) not matched to a load. Storage $($plan.storage_gb) GB." }
    if ($bad) { $code = 1 }
}
catch { Write-Log "ERROR: $(Get-ErrorText $_)"; $code = 1 }
finally { if ($haveLock) { $mutex.ReleaseMutex() }; $mutex.Dispose() }
exit $code
