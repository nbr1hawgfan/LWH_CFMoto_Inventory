#Requires -Version 5.1
# Sets up the signed BOL copy on APP02. Started by "Install (run on APP02).cmd". Safe to run again.
$ErrorActionPreference = 'Stop'
$Target = 'C:\LWHCompanion\SignedBols'; $Common = 'C:\LWHCompanion\Common\LWHCommon.ps1'
$Sub = 'billing\~~Warehouse Scan Folders\~~~ 8501 HWY45'; $TaskName = 'LWH - Signed BOL Copy'; $TaskPath = '\LWH\'
try {
    Write-Host "`nSigned BOL copy - setup on $env:COMPUTERNAME as $env:USERDOMAIN\$env:USERNAME`n"
    if ($env:COMPUTERNAME -ne 'APP02') { throw 'Run this on APP02, not on your PC.' }
    if (-not (Test-Path -LiteralPath $Common)) { throw "$Common was not found. The other LWH jobs use it, so it should be here." }
    . $Common; $null = Get-LWHSupabaseKey
    Write-Host 'Supabase key: OK'

    New-Item -ItemType Directory -Path $Target -Force | Out-Null
    $here = Split-Path -Parent $MyInvocation.MyCommand.Path
    if ($here.TrimEnd('\') -ine $Target) { Copy-Item -LiteralPath (Join-Path $here 'Sync-SignedBols.ps1') -Destination $Target -Force }

    # Scheduled jobs can't use drive letters, so find the real path behind S:
    $settings = Join-Path $Target 'settings.json'; $folder = $null
    if (Test-Path -LiteralPath $settings) { $folder = @((Get-Content -LiteralPath $settings -Raw | ConvertFrom-Json).scanFolders)[0] }
    if (-not $folder) {
        $share = (Get-ItemProperty -Path 'HKCU:\Network\S' -ErrorAction SilentlyContinue).RemotePath
        if ($share) { $folder = Join-Path $share $Sub }
    }
    while (-not $folder -or -not (Test-Path -LiteralPath $folder)) {
        if ($folder) { Write-Host "Can't open: $folder" -ForegroundColor Yellow }
        Write-Host "APP02 has no S: drive saved for you. On your PC, open File Explorer > This PC. The S: drive shows as  Scans (\\SERVER) (S:)"
        Write-Host "or run  net use S:  in a Command Prompt and copy the Remote name."
        $share = (Read-Host 'Type the network path behind S:  (example \\FS01\Scans)').Trim().Trim('"')
        if ($share -notmatch '^\\\\[^\\]+\\[^\\]+') { Write-Host 'It has to start with \\' -ForegroundColor Yellow; $folder = $null; continue }
        $folder = Join-Path $share $Sub
    }
    Write-Host "Scan folder: $folder"
    @{ supabaseUrl = 'https://tjivcqxnkftujceumdtx.supabase.co'; customer = 'CFMOTO'; common = $Common; days = 60; scanFolders = @($folder) } |
        ConvertTo-Json | Set-Content -LiteralPath $settings -Encoding UTF8

    Write-Host "`nChecking the folder (nothing is copied yet)..."
    $sync = Join-Path $Target 'Sync-SignedBols.ps1'
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $sync -Check
    if ($LASTEXITCODE -ne 0) { throw 'The check did not work. Send Claude a picture of this window.' }

    $me = "$env:USERDOMAIN\$env:USERNAME"
    $cred = Get-Credential -UserName $me -Message "Windows password for $me (so the job runs while you're signed out)"
    if (-not $cred) { throw 'No password was given, so the job was not scheduled.' }
    $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File `"$sync`""
    $trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).Date -RepetitionInterval (New-TimeSpan -Minutes 5) -RepetitionDuration (New-TimeSpan -Days 3650)
    $set = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 1)
    Register-ScheduledTask -TaskName $TaskName -TaskPath $TaskPath -Action $action -Trigger $trigger -Settings $set `
        -User $cred.UserName -Password $cred.GetNetworkCredential().Password -RunLevel Limited -Force -ErrorAction Stop | Out-Null
    $t = Get-ScheduledTask -TaskName $TaskName -TaskPath $TaskPath
    Write-Host "`nScheduled: every 5 minutes, signed in or not. State: $($t.State)" -ForegroundColor Green
    Start-ScheduledTask -TaskName $TaskName -TaskPath $TaskPath
    Write-Host "The first copy (all of December) is running now. It can take 10 to 20 minutes."
    Write-Host "Progress: $Target\signed_bols.log"
} catch { Write-Host "`nSTOPPED: $($_.Exception.Message)" -ForegroundColor Red }
