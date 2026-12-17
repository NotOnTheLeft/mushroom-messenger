//! A cancelled interactive tool may omit completion hooks. Inspect only bounded,
//! matching transcript metadata; never infer completion from elapsed time.
use super::models::*;
use serde_json::Value;
use std::{
    fs,
    io::{Read, Seek, SeekFrom},
    path::Path,
};

pub fn question_finished(text: &str, tool_id: &str) -> bool {
    if tool_id.is_empty() {
        return false;
    }
    let mut resolved = false;
    let mut ended = false;
    for line in text.lines() {
        let Ok(row) = serde_json::from_str::<Value>(line) else {
            continue;
        };
        match s(&row, "type") {
            "user" | "assistant" => {
                ended = false;
                if let Some(content) = row["message"]["content"].as_array() {
                    for part in content {
                        if s(part, "type") == "tool_use" && s(part, "id") == tool_id {
                            resolved = false;
                        }
                        if s(part, "type") == "tool_result" && s(part, "tool_use_id") == tool_id {
                            resolved = true;
                        }
                    }
                }
            }
            "system" if s(&row, "subtype") == "turn_duration" && resolved => ended = true,
            _ => {}
        }
    }
    resolved && ended
}

pub fn resolved_question(config_root: &Path, session: &Value) -> bool {
    let sid = s(session, "nativeSessionId");
    let tool_id = s(&session["waitingTool"], "id");
    if s(session, "source") != "claude"
        || s(session, "status") != "waiting"
        || s(&session["waitingTool"], "name") != "AskUserQuestion"
        || tool_id.is_empty()
        || sid.is_empty()
        || sid.len() > 160
        || !sid
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"-_".contains(&c))
    {
        return false;
    }
    let root = config_root.join("projects");
    let Ok(canonical) = root.canonicalize() else {
        return false;
    };
    let Ok(dirs) = fs::read_dir(&root) else {
        return false;
    };
    for entry in dirs.take(256).flatten() {
        if !entry.file_type().map(|t| t.is_dir()).unwrap_or(false) {
            continue;
        }
        let file = entry.path().join(format!("{sid}.jsonl"));
        let Ok(path) = file.canonicalize() else {
            continue;
        };
        if !path.starts_with(&canonical) {
            continue;
        }
        let Ok(mut input) = fs::File::open(path) else {
            continue;
        };
        let Ok(meta) = input.metadata() else { continue };
        if !meta.is_file() {
            continue;
        }
        let start = meta.len().saturating_sub(262144);
        if input.seek(SeekFrom::Start(start)).is_err() {
            return false;
        }
        let mut bytes = Vec::new();
        if input.take(262144).read_to_end(&mut bytes).is_err() {
            return false;
        }
        let text = String::from_utf8_lossy(&bytes);
        let complete = if start > 0 {
            text.split_once('\n').map(|(_, tail)| tail).unwrap_or("")
        } else {
            &text
        };
        return question_finished(complete, tool_id);
    }
    false
}
