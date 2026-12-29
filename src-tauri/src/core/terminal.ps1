if (!$global:MushroomOriginalPrompt) {
    $global:MushroomOriginalPrompt = $function:prompt
    $global:MushroomLastId = (Get-History -Count 1).Id
}
$global:MushroomMode = '@MODE@'
$env:MUSHROOM_TERMINAL_ID = [guid]::NewGuid().ToString('N')
function global:prompt {
    $success = $?
    $previousExit = $global:LASTEXITCODE
    $promptText = & $global:MushroomOriginalPrompt
    try {
        $item = Get-History -Count 1
        if (!$item -or $item.Id -eq $global:MushroomLastId) { return $promptText }
        $global:MushroomLastId = $item.Id
        $seconds = [math]::Max(0,[math]::Floor(($item.EndExecutionTime - $item.StartExecutionTime).TotalSeconds))
        $tool = 'other'
        if ($item.CommandLine -match '^\s*([a-zA-Z0-9_-]+)(?:\.(?:exe|cmd|ps1))?(?:\s|$)') {
            $name = $Matches[1].ToLowerInvariant()
            if ($name -eq 'gh' -and $item.CommandLine -match '^\s*gh(?:\.exe)?\s+copilot(?:\s|$)') { $name = 'copilot' }
            if ($name -eq 'kimi-code') { $name = 'kimi' }
            if ($name -eq 'qwen-code') { $name = 'qwen' }
            if ($name -eq 'kiro') { $name = 'kiro-cli' }
            if ($name -in 'claude','codex') { return $promptText }
            if ($name -in 'opencode','gemini','aider','qwen','copilot','cursor-agent','kiro-cli','goose','kimi','cline','vibe','crush','amp','pi','curl') { $tool = $name }
        }
        if ($item.CommandLine -match '^\s*\.\s+.*terminal-(smart|ai|all)\.ps1') { return $promptText }
        if ($tool -in 'other','curl') {
            if ($global:MushroomMode -eq 'ai' -or ($global:MushroomMode -eq 'smart' -and $seconds -lt 10)) { return $promptText }
        }
        $code = if ($success -and $item.ExecutionStatus -eq 'Completed') { 0 } else { 'failed' }
        & @EXE@ --hook --source terminal --connection @CONNECTION@ --tool $tool --seconds $seconds --result $code | Out-Null
    } catch {} finally { $env:MUSHROOM_TERMINAL_ID = [guid]::NewGuid().ToString('N'); $global:LASTEXITCODE = $previousExit }
    return $promptText
}
