use super::models::*;
use base64::{engine::general_purpose::STANDARD, Engine};
use serde_json::{json, Value};
use std::{fs, path::Path};
pub const CLAUDE: &str = "mushroom-messenger-hook-v1";
pub const CODEX: &str = "mushroom-messenger-codex-v1";
pub const CLAUDE_EVENTS: [&str; 9] = [
    "SessionStart",
    "UserPromptSubmit",
    "PreToolUse",
    "PostToolUse",
    "PostToolUseFailure",
    "Notification",
    "Stop",
    "StopFailure",
    "SessionEnd",
];
pub const CODEX_EVENTS: [&str; 7] = [
    "SessionStart",
    "UserPromptSubmit",
    "PreToolUse",
    "PermissionRequest",
    "Stop",
    "Interrupt",
    "SessionEnd",
];
pub(super) fn config(path: &Path) -> Result<Value, String> {
    if !path.exists() {
        return Ok(json!({}));
    }
    read(path)
        .filter(Value::is_object)
        .ok_or_else(|| "配置不是有效 JSON，原文件已保留，请先修复配置。".into())
}
fn ours(hook: &Value, codex: bool) -> bool {
    s(hook, "command").contains(if codex { CODEX } else { CLAUDE })
        || (!codex
            && s(hook, "type") == "http"
            && s(&hook["headers"], "X-Mushroom-Messenger") == CLAUDE)
}
fn clean(mut data: Value, codex: bool) -> Value {
    if let Some(groups) = data["hooks"].as_object_mut() {
        groups.retain(|_, list| {
            if let Some(list) = list.as_array_mut() {
                list.retain_mut(|group| {
                    if let Some(hooks) = group["hooks"].as_array_mut() {
                        hooks.retain(|h| !ours(h, codex));
                        !hooks.is_empty()
                    } else {
                        true
                    }
                });
                !list.is_empty()
            } else {
                true
            }
        });
        if groups.is_empty() {
            data.as_object_mut().unwrap().remove("hooks");
        }
    }
    data
}
pub(super) fn save(path: &Path, data: &Value) -> Result<String, String> {
    let mut backup = String::new();
    if path.exists() {
        backup = format!("{}.mushroom-backup-{}", path.display(), now());
        fs::copy(path, &backup).map_err(|e| e.to_string())?;
        if let Ok(meta) = fs::metadata(path) {
            let _ = fs::set_permissions(&backup, meta.permissions());
        }
    }
    write(path, data)?;
    Ok(backup)
}
pub fn status(path: &Path, codex: bool) -> Value {
    match config(path) {
        Ok(data) => {
            let events: Vec<_> = data["hooks"]
                .as_object()
                .map(|o| {
                    o.iter()
                        .filter(|(_, list)| {
                            list.as_array()
                                .map(|groups| {
                                    groups.iter().any(|g| {
                                        g["hooks"]
                                            .as_array()
                                            .map(|a| a.iter().any(|h| ours(h, codex)))
                                            .unwrap_or(false)
                                    })
                                })
                                .unwrap_or(false)
                        })
                        .map(|(key, _)| key.clone())
                        .collect()
                })
                .unwrap_or_default();
            let installed = if codex {
                CODEX_EVENTS.as_slice()
            } else {
                CLAUDE_EVENTS.as_slice()
            }
            .iter()
            .all(|e| events.iter().any(|s| s == e));
            let direct = data["hooks"]
                .as_object()
                .map(|o| {
                    o.values().any(|list| {
                        list.as_array()
                            .map(|g| {
                                g.iter().any(|g| {
                                    g["hooks"]
                                        .as_array()
                                        .map(|h| {
                                            h.iter()
                                                .any(|h| ours(h, false) && s(h, "type") == "http")
                                        })
                                        .unwrap_or(false)
                                })
                            })
                            .unwrap_or(false)
                    })
                })
                .unwrap_or(false);
            if codex {
                json!({"file":path,"events":events,"installed":installed,"trustRequired":true})
            } else {
                json!({"file":path,"events":events,"installed":installed,"mode":if direct{"direct"}else{"bridge"}})
            }
        }
        Err(e) => json!({"file":path,"installed":false,"error":e}),
    }
}
pub fn command(exe: &Path, connection: &Path, codex: bool) -> String {
    let source = if codex { "codex" } else { "claude" };
    let marker = if codex { CODEX } else { CLAUDE };
    tool_command(exe,connection,source,marker,"")
}
pub(super) fn tool_command(exe:&Path,connection:&Path,source:&str,marker:&str,event:&str)->String {
    let flag=if event.is_empty(){String::new()}else{format!(" --event {event}")};
    if cfg!(windows) {
        let quote = |s: &str| {
            format!(
                "'{}'",
                s.chars()
                    .map(|c| {
                        if ['\'', '\u{2018}', '\u{2019}', '\u{201a}', '\u{201b}'].contains(&c) {
                            format!("{c}{c}")
                        } else {
                            c.to_string()
                        }
                    })
                    .collect::<String>()
            )
        };
        let script=format!("$ErrorActionPreference='SilentlyContinue';$ProgressPreference='SilentlyContinue';[Console]::InputEncoding=New-Object System.Text.UTF8Encoding;$OutputEncoding=New-Object System.Text.UTF8Encoding;$inputJson=[Console]::In.ReadToEnd();$inputJson | & {} --hook --source {source}{flag} --connection {}{};exit 0",quote(&exe.to_string_lossy()),quote(&connection.to_string_lossy()),if matches!(source,"codex"|"gemini"){" | Out-String -Stream"}else{""});
        let script=if event.is_empty(){script}else{format!("{script} # {marker}")};
        let bytes: Vec<_> = script.encode_utf16().flat_map(u16::to_le_bytes).collect();
        if !event.is_empty(){
            return format!("powershell.exe -NoProfile -NonInteractive -EncodedCommand {}", STANDARD.encode(bytes));
        }
        format!(
            "powershell.exe -NoProfile -NonInteractive -EncodedCommand {} # {marker}",
            STANDARD.encode(bytes)
        )
    } else {
        let quote = |s: &str| format!("'{}'", s.replace('\'', "'\\''"));
        format!(
            "{} --hook --source {source}{flag} --connection {} --marker {marker}",
            quote(&exe.to_string_lossy()),
            quote(&connection.to_string_lossy())
        )
    }
}
pub fn update(
    path: &Path,
    codex: bool,
    install: bool,
    exe: &Path,
    connection: &Value,
    connection_path: &Path,
) -> Result<Value, String> {
    let mut data = clean(config(path)?, codex);
    if install {
        if data
            .get("hooks")
            .map(|v| !v.is_null() && !v.is_object())
            .unwrap_or(false)
        {
            return Err("现有 Hooks 配置格式不受支持，原文件已保留。".into());
        }
        if !data["hooks"].is_object() {
            data["hooks"] = json!({});
        }
        for &event in if codex {
            CODEX_EVENTS.as_slice()
        } else {
            CLAUDE_EVENTS.as_slice()
        } {
            if data["hooks"].get(event).is_none() {
                data["hooks"][event] = json!([]);
            }
            let list = data["hooks"][event]
                .as_array_mut()
                .ok_or("现有 Hooks 配置格式不受支持，原文件已保留。")?;
            let group = if codex {
                json!({"hooks":[{"type":"command","command":command(exe,connection_path,true),"async":!["SessionEnd","Stop","PermissionRequest","UserPromptSubmit"].contains(&event),"timeout":3}]})
            } else {
                json!({"matcher":match event{"Notification"=>"permission_prompt|elicitation_dialog|elicitation_url_dialog|agent_needs_input|idle_prompt","PreToolUse"|"PostToolUse"|"PostToolUseFailure"=>".*",_=>""},"hooks":[{"type":"http","url":format!("http://127.0.0.1:{}/hook",n(connection,"port")),"headers":{"Authorization":format!("Bearer {}",s(connection,"token")),"X-Mushroom-Messenger":CLAUDE},"timeout":1}]})
            };
            list.push(group);
        }
    }
    let backup = save(path, &data)?;
    Ok(if install {
        json!({"file":path,"installed":true,"events":if codex{CODEX_EVENTS.as_slice()}else{CLAUDE_EVENTS.as_slice()},"backup":backup,"trustRequired":codex})
    } else {
        json!({"installed":false,"backup":backup})
    })
}
