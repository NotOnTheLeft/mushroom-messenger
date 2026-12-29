param(
    [switch]$UseExistingBuild
)

$ErrorActionPreference = 'Stop'
if ([Environment]::OSVersion.Platform -ne [PlatformID]::Win32NT -or
    [Runtime.InteropServices.RuntimeInformation]::ProcessArchitecture -ne 'X64') {
    throw 'Run this command from an x64 Windows shell.'
}

$project = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
function Update-WindowsPortable {
    if (-not $UseExistingBuild) {
        $localToolchain = Join-Path $project '.toolchain/build-env.ps1'
        if (Test-Path -LiteralPath $localToolchain) {
            . $localToolchain
        }
        $tauri = Join-Path $project 'node_modules/.bin/tauri.cmd'
        & $tauri build --no-bundle
        if ($LASTEXITCODE -ne 0) {
            throw "Windows build failed with exit code $LASTEXITCODE."
        }
    }

    $buildOutput = Join-Path $project 'src-tauri/target/release'
    $builtExe = Join-Path $buildOutput 'mushroom-messenger.exe'
    $builtManifest = Join-Path $project 'src-tauri/resources/runtime-manifest.json'
    $builtHash = (Get-FileHash -LiteralPath $builtExe).Hash
    $manifest = Get-Content -LiteralPath $builtManifest -Raw | ConvertFrom-Json
    if ($manifest.target -ne 'x86_64-pc-windows-msvc' -or $manifest.backend -ne 'rust') {
        throw 'The generated runtime manifest is not for Windows x64.'
    }

    $portable = Join-Path $project 'release/Windows-x64'
    $runtime = Join-Path $portable 'runtime'
    $backup = Join-Path $PSScriptRoot 'windows-local-backup'
    New-Item -ItemType Directory -Path $portable, $runtime, $backup -Force | Out-Null
    $installedExe = Join-Path $portable 'mushroom-messenger.exe'
    $installedManifest = Join-Path $runtime 'runtime-manifest.json'
    $backupExe = Join-Path $backup 'mushroom-messenger.exe'
    $backupManifest = Join-Path $backup 'runtime-manifest.json'

    if ((Test-Path -LiteralPath $installedExe) -and (Get-FileHash -LiteralPath $installedExe).Hash -eq $builtHash) {
        Copy-Item -LiteralPath $builtManifest -Destination $installedManifest -Force
        Write-Output "Already current: $installedExe"
        return
    }

    $suffix = [guid]::NewGuid().ToString('N')
    $stagedExe = "$installedExe.$suffix.tmp"
    $stagedManifest = "$installedManifest.$suffix.tmp"
    $restart = $false
    $manifestUpdated = $false
    $hadManifest = Test-Path -LiteralPath $installedManifest
    try {
        Copy-Item -LiteralPath $builtExe -Destination $stagedExe
        Copy-Item -LiteralPath $builtManifest -Destination $stagedManifest
        if ((Get-FileHash -LiteralPath $stagedExe).Hash -ne $builtHash) {
            throw 'The staged executable does not match the build.'
        }

        $running = @(Get-Process -Name 'mushroom-messenger' -ErrorAction SilentlyContinue |
            Where-Object { $_.Path -eq $installedExe })
        if ($running.Count -gt 0) {
            $restart = $true
            Stop-Process -InputObject $running -ErrorAction SilentlyContinue
            $running | Wait-Process -Timeout 15 -ErrorAction SilentlyContinue
        }

        if ($hadManifest) {
            [IO.File]::Replace($stagedManifest, $installedManifest, $backupManifest)
        } else {
            Move-Item -LiteralPath $stagedManifest -Destination $installedManifest
        }
        $manifestUpdated = $true
        if (Test-Path -LiteralPath $installedExe) {
            [IO.File]::Replace($stagedExe, $installedExe, $backupExe)
        } else {
            Move-Item -LiteralPath $stagedExe -Destination $installedExe
        }
    } catch {
        if ($manifestUpdated) {
            if ($hadManifest) {
                Copy-Item -LiteralPath $backupManifest -Destination $installedManifest -Force
            } else {
                Remove-Item -LiteralPath $installedManifest
            }
        }
        throw
    } finally {
        foreach ($file in @($stagedExe, $stagedManifest)) {
            if (Test-Path -LiteralPath $file) {
                Remove-Item -LiteralPath $file
            }
        }
        if ($restart) {
            Start-Process -FilePath $installedExe -WorkingDirectory $portable
        }
    }
    Write-Output "Updated: $installedExe"
    Write-Output "SHA256: $builtHash"
}

Push-Location -LiteralPath $project
try {
    Update-WindowsPortable
    if (-not $UseExistingBuild) {
        & python build/gitlab_sync.py
        if ($LASTEXITCODE -ne 0) {
            throw 'Windows build succeeded but GitLab sync failed. See the message above.'
        }
    }
} finally {
    Pop-Location
}
