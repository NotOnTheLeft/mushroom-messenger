use chrono::{Local, TimeZone, Timelike};
use regex::Regex;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    collections::{HashMap, HashSet},
    fs,
    path::{Path, PathBuf},
};
pub fn now() -> i64 {
    chrono::Utc::now().timestamp_millis()
}
pub fn text(v: &Value) -> String {
    match v {
        Value::String(s) => s.clone(),
        Value::Null => String::new(),
        Value::Object(_) => "[object Object]".into(),
        _ => v.to_string(),
    }
}
pub fn s<'a>(v: &'a Value, k: &str) -> &'a str {
    v[k].as_str().unwrap_or("")
}
pub fn n(v: &Value, k: &str) -> i64 {
    v[k].as_i64().unwrap_or(0)
}
pub fn b(v: &Value, k: &str) -> bool {
    v[k].as_bool().unwrap_or(false)
}
pub fn truthy(v: &Value) -> bool {
    match v {
        Value::Null => false,
        Value::Bool(v) => *v,
        Value::String(v) => !v.is_empty(),
        Value::Number(v) => v.as_f64().unwrap_or(0.) != 0.,
        _ => true,
    }
}
pub fn short(v: &str, len: usize) -> String {
    v.chars().take(len).collect()
}
pub fn digest(v: &str) -> String {
    format!("{:x}", Sha256::digest(v.as_bytes()))
}
pub fn id() -> String {
    uuid::Uuid::new_v4().to_string()
}
pub fn home() -> PathBuf {
    std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" })
        .map(PathBuf::from)
        .unwrap_or_default()
}
pub fn read(path: &Path) -> Option<Value> {
    serde_json::from_str(
        fs::read_to_string(path)
            .ok()?
            .trim_start_matches('\u{feff}'),
    )
    .ok()
}
pub fn write(path: &Path, data: &Value) -> Result<(), String> {
    write_bytes(path, &serde_json::to_vec(data).map_err(|e| e.to_string())?)
}
pub fn write_bytes(path: &Path, bytes: &[u8]) -> Result<(), String> {
    use std::io::Write;
    if let Some(parent) = path.parent() {
        #[cfg(unix)]
        let created = !parent.exists();
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        #[cfg(unix)]
        if created {
            use std::os::unix::fs::PermissionsExt;
            let _ = fs::set_permissions(parent, fs::Permissions::from_mode(0o700));
        }
    }
    let temp = path.with_file_name(format!(
        "{}.tmp",
        path.file_name().unwrap_or_default().to_string_lossy()
    ));
    let mut options = fs::OpenOptions::new();
    options.write(true).create(true).truncate(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut file = options.open(&temp).map_err(|e| e.to_string())?;
    file.write_all(bytes)
        .and_then(|_| file.sync_all())
        .map_err(|e| e.to_string())?;
    drop(file);
    fs::rename(&temp, path).map_err(|e| e.to_string())
}
pub fn merge(mut base: Value, saved: &Value) -> Value {
    if let (Some(a), Some(c)) = (base.as_object_mut(), saved.as_object()) {
        for (k, v) in c {
            a.insert(k.clone(), v.clone());
        }
    }
    base
}
pub fn date(ms: i64) -> String {
    Local
        .timestamp_millis_opt(ms)
        .single()
        .unwrap_or_else(Local::now)
        .format("%Y-%m-%d")
        .to_string()
}
pub fn redact(input: &str) -> String {
    static PAT: std::sync::OnceLock<[Regex; 3]> = std::sync::OnceLock::new();
    let re=PAT.get_or_init(||[Regex::new(r"(?-u:\b)(?:sk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{16,}|glpat-[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9_]{16,})(?-u:\b)").unwrap(),Regex::new(r"(?i)(Bearer\s+)[A-Za-z0-9._~+/\-]{12,}").unwrap(),Regex::new(r#"(?i)((?:api[_-]?key|auth[_-]?token|password|secret)\s*["']?\s*[:=]\s*)["']?[^\s,"'<>]{6,}["']?"#).unwrap()]);
    let a = re[0].replace_all(input, "[密钥已隐藏]");
    let a = re[1].replace_all(&a, "${1}[已隐藏]");
    re[2].replace_all(&a, "${1}[已隐藏]").into_owned()
}
pub fn public_record(value: &Value, prefs: &Value) -> Value {
    let mut out = value.clone();
    if b(prefs, "hideProjects") {
        let key = if !s(value, "cwd").is_empty() {
            s(value, "cwd")
        } else if !s(value, "sessionId").is_empty() {
            s(value, "sessionId")
        } else if !s(value, "id").is_empty() {
            s(value, "id")
        } else {
            "unknown"
        };
        out["project"] = json!(format!("项目-{}", &digest(key)[..5]));
        out["cwd"] = json!("");
        if !s(&out, "body").is_empty() {
            static PATHS: std::sync::OnceLock<Regex> = std::sync::OnceLock::new();
            let re = PATHS.get_or_init(||Regex::new(
                r#"[A-Za-z]:[\\/][^\r\n<>"']+|/(?:Users|home|workspace|projects)/[^\r\n<>"']+"#,
            )
            .unwrap());
            out["body"] = json!(re.replace_all(s(&out, "body"), "[路径已隐藏]").to_string());
        }
    }
    if b(prefs, "redactSecrets") && !s(&out, "body").is_empty() {
        out["body"] = json!(redact(s(&out, "body")));
    }
    out
}
pub fn preferences() -> Value {
    json!({"sound":true,"voice":false,"notifications":true,"autoRead":true,"idleMotion":true,"desktopTokens":true,"clineUsage":false,"autoDockWork":true,"autoDockCompanion":false,"autoDockTown":false,"scale":1,"saveSummaries":true,"redactSecrets":true,"hideProjects":false,"retentionDays":0,"groupLetters":false,"waitingPriority":true,"quietEnabled":false,"quietStart":"23:00","quietEnd":"08:00","urgentBypass":false})
}
pub struct Postbox {
    pub data: Value,
    pub file: Option<PathBuf>,
    pub version: u64,
}
impl Postbox {
    pub fn new(file: Option<PathBuf>, at: i64) -> Self {
        let mut data = json!({"sessions":{},"letters":[],"preferences":preferences()});
        if let Some(saved) = file.as_deref().and_then(read) {
            if saved["sessions"].is_object() && saved["letters"].is_array() {
                data = merge(data, &saved);
                data["preferences"] = merge(preferences(), &saved["preferences"]);
            }
        }
        data["sessions"]
            .as_object_mut()
            .unwrap()
            .retain(|_, v| v.is_object());
        data["letters"]
            .as_array_mut()
            .unwrap()
            .retain(Value::is_object);
        let mut out = Self {
            data,
            file,
            version: 0,
        };
        let trimmed=out.trim_sessions();
        if out.prune(at) || trimmed {
            let _ = out.save();
        }
        out
    }
    pub fn save(&self) -> Result<(), String> {
        if let Some(file) = &self.file {
            write(file, &self.data)
        } else {
            Ok(())
        }
    }
    pub(super) fn trim_sessions(&mut self) -> bool {
        // The limit applies only to recent inactive sessions, never to live work or mail.
        let sessions = self.data["sessions"].as_object_mut().unwrap();
        let before=sessions.len();
        if before > 32 {
            let mut recent: Vec<_> = sessions.iter()
                .filter(|(_, v)| !matches!(s(v,"status"),"working"|"waiting"))
                .map(|(id,v)| (id.clone(),n(v,"lastSeen"))).collect();
            recent.sort_by_key(|(_,at)|std::cmp::Reverse(*at));
            for (id,_) in recent.into_iter().skip(32) { sessions.remove(&id); }
        }
        sessions.len()!=before
    }
    pub fn prune(&mut self, at: i64) -> bool {
        let days = n(&self.data["preferences"], "retentionDays");
        if days == 0 {
            return false;
        }
        let cutoff = at - days * 86400000;
        let before = self.data["letters"].as_array().unwrap().len()
            + self.data["sessions"].as_object().unwrap().len();
        self.data["letters"]
            .as_array_mut()
            .unwrap()
            .retain(|v| n(v, "createdAt") >= cutoff);
        self.data["sessions"]
            .as_object_mut()
            .unwrap()
            .retain(|_, v| {
                n(v, "lastSeen") >= cutoff || ["working", "waiting"].contains(&s(v, "status"))
            });
        before
            != self.data["letters"].as_array().unwrap().len()
                + self.data["sessions"].as_object().unwrap().len()
    }
    pub fn mark(&mut self, which: Option<&str>, visible: Option<&[Value]>) -> usize {
        if visible.is_some() && !b(&self.data["preferences"], "autoRead") {
            return 0;
        }
        self.mark_selected(which,visible)
    }
    // A deliberate click must also work when automatic reading is off.
    pub fn mark_selected(&mut self,which:Option<&str>,visible:Option<&[Value]>)->usize{
        let mut count = 0;
        let mut matched = false;
        for v in self.data["letters"].as_array_mut().unwrap() {
            if which.map(|id| s(v, "id") == id).unwrap_or(true)
                && visible
                    .map(|ids| ids.iter().any(|id| id == &v["id"]))
                    .unwrap_or(true)
            {
                matched = true;
                if !b(v, "read") {
                    count += 1;
                }
                v["read"] = json!(true);
            }
        }
        if if visible.is_some() {
            count > 0
        } else {
            which.is_none() || matched
        } {
            self.version += 1;
            let _ = self.save();
        }
        count
    }
    pub fn prefs(&mut self, p: &Value, at: i64) -> Result<(), String> {
        for key in [
            "sound",
            "voice",
            "notifications",
            "autoRead",
            "idleMotion",
            "desktopTokens",
            "clineUsage",
            "autoDockWork",
            "autoDockCompanion",
            "autoDockTown",
            "saveSummaries",
            "redactSecrets",
            "hideProjects",
            "groupLetters",
            "waitingPriority",
            "quietEnabled",
            "urgentBypass",
        ] {
            if p[key].is_boolean() {
                self.data["preferences"][key] = p[key].clone();
            }
        }
        if p["scale"]
            .as_f64()
            .map(|v| [0.8, 1., 1.2, 1.4].contains(&v))
            .unwrap_or(false)
        {
            self.data["preferences"]["scale"] = p["scale"].clone();
        }
        if p["retentionDays"]
            .as_i64()
            .map(|v| [0, 7, 30, 90].contains(&v))
            .unwrap_or(false)
        {
            self.data["preferences"]["retentionDays"] = p["retentionDays"].clone();
        }
        let re = Regex::new(r"^([01]\d|2[0-3]):[0-5]\d$").unwrap();
        for k in ["quietStart", "quietEnd"] {
            if re.is_match(s(p, k)) {
                self.data["preferences"][k] = p[k].clone();
            }
        }
        self.prune(at);
        self.version += 1;
        self.save()
    }
    pub fn receive(&mut self, input: &Value, at: i64) -> Result<Option<Value>, String> {
        if !input.is_object() {
            return Err("Invalid event".into());
        }
        let native = short(&text(&input["session_id"]), 160);
        if native.is_empty() {
            return Err("Missing session".into());
        }
        let source = match s(input, "source") {
            "opencode" => "opencode",
            tool @ ("gemini"|"cursor"|"qwen"|"copilot"|"kimi"|"kiro"|"cline"|"aider") => tool,
            "terminal" => "terminal",
            "codex" => "codex",
            _ => "claude",
        };
        let sid = if source == "claude" { native.clone() } else { format!("{source}:{native}") };
        let cwd = if source == "terminal" { String::new() } else { short(&text(&input["cwd"]), 4096) };
        let project = |cwd: &str| {
            cwd.replace('\\', "/")
                .rsplit('/')
                .find(|s| !s.is_empty())
                .unwrap_or("未命名项目")
                .to_string()
        };
        let mut session=self.data["sessions"].get(&sid).cloned().unwrap_or_else(||{
            // A long-idle session may have left the recent list. Avoid reusing old round IDs.
            let round=self.data["letters"].as_array().unwrap().iter()
                .find(|v|s(v,"sessionId")==sid).map_or(0,|v|n(v,"round"));
            json!({"id":sid,"project":project(&cwd),"cwd":cwd,"round":round,"status":"idle","lastSeen":at,"demo":b(input,"demo"),"source":source,"nativeSessionId":native})});
        session["source"] = json!(source);
        session["nativeSessionId"] = json!(native);
        session["lastSeen"] = json!(at);
        if !cwd.is_empty() {
            session["cwd"] = json!(cwd);
            session["project"] = json!(project(&cwd));
        }
        if !matches!(source,"terminal"|"kiro"|"cline"|"aider") { self.data["sessions"][&sid] = session.clone(); }
        let mut kind = "";
        let mut body = String::new();
        let event = s(input, "hook_event_name");
        let round = n(&session, "round");
        let prefs = self.data["preferences"].clone();
        if (source=="opencode" || super::integrations::TOOLS.contains(&source)) && matches!(event,"Stop"|"StopFailure"|"SessionEnd"|"Interrupt"|"PreToolUse") {
            for v in self.data["letters"].as_array_mut().unwrap() {
                if s(v,"sessionId")==sid && n(v,"round")==round && s(v,"kind")=="waiting" {
                    v["read"]=json!(true);
                }
            }
        }
        match event {
            "Stop" | "StopFailure" if source == "terminal" => {
                session["project"] = json!(short(s(input, "tool_name"), 32));
                body = short(s(input, "message"), 90);
                kind = if event == "Stop" { "done" } else { "error" };
                session["status"] = json!("ended");
                session["roundEnded"] = json!(true);
            }
            _ if source == "terminal" => return Ok(None),
            "SessionStart" => {
                if round == 0 {
                    session["status"] = json!("idle");
                }
            }
            "UserPromptSubmit" => {
                session.as_object_mut().unwrap().remove("waitingTool");
                if b(&prefs, "autoRead") {
                    for v in self.data["letters"].as_array_mut().unwrap() {
                        if s(v, "sessionId") == sid {
                            v["read"] = json!(true);
                        }
                    }
                }
                session["round"] = json!(round + 1);
                session["roundStartedAt"] = json!(at);
                session["roundEnded"] = json!(false);
                session["status"] = json!("working");
            }
            "PreToolUse" => {
                if b(&session, "roundEnded") {
                    return Ok(None);
                }
                if s(input, "tool_name") == "AskUserQuestion" {
                    session["waitingTool"] =
                        json!({"name":"AskUserQuestion","id":short(s(input,"tool_use_id"),160)});
                    session["status"] = json!("waiting");
                    kind = "waiting";
                    body = format!(
                        "{} 有一个问题，需要你回到终端回答。",
                        if source == "codex" { "Codex" } else { "Claude" }
                    );
                } else {
                    session.as_object_mut().unwrap().remove("waitingTool");
                    if b(&prefs, "autoRead") {
                        for v in self.data["letters"].as_array_mut().unwrap() {
                            if s(v, "sessionId") == sid
                                && n(v, "round") == round
                                && s(v, "kind") == "waiting"
                            {
                                v["read"] = json!(true);
                            }
                        }
                    }
                    session["status"] = json!("working");
                }
            }
            "PostToolUse" | "PostToolUseFailure" => {
                if b(&session, "roundEnded") {
                    return Ok(None);
                }
                let interrupted = event == "PostToolUseFailure" && b(input, "is_interrupt");
                let wait = &session["waitingTool"];
                if !interrupted
                    && s(&session, "status") == "waiting"
                    && ((!s(wait, "id").is_empty()
                        && !s(input, "tool_use_id").is_empty()
                        && s(wait, "id") != s(input, "tool_use_id"))
                        || (!s(wait, "name").is_empty()
                            && !s(input, "tool_name").is_empty()
                            && s(wait, "name") != s(input, "tool_name")))
                {
                    return Ok(None);
                }
                session.as_object_mut().unwrap().remove("waitingTool");
                if b(&prefs, "autoRead") {
                    for v in self.data["letters"].as_array_mut().unwrap() {
                        if s(v, "sessionId") == sid
                            && n(v, "round") == round
                            && s(v, "kind") == "waiting"
                        {
                            v["read"] = json!(true);
                        }
                    }
                }
                session["status"] = json!(if interrupted { "idle" } else { "working" });
                if interrupted {
                    session["roundEnded"] = json!(true);
                }
            }
            "PermissionRequest" => {
                if b(&session, "roundEnded") {
                    return Ok(None);
                }
                session["status"] = json!("waiting");
                kind = "waiting";
                body = format!("{} 正在等待授权，请回到原会话审核。",super::integrations::label(source));
            }
            "Interrupt" => {
                session["roundEnded"] = json!(true);
                session["status"] = json!("idle");
                kind = "interrupted";
                body = format!("{} 本轮已被中断，请回到会话查看。", super::integrations::label(source));
            }
            "Notification" => {
                let ty = s(input, "notification_type");
                if !b(&session, "roundEnded")
                    && [
                        "permission_prompt",
                        "elicitation_dialog",
                        "elicitation_url_dialog",
                        "agent_needs_input",
                    ]
                    .contains(&ty)
                {
                    session["status"] = json!("waiting");
                    kind = "waiting";
                    body = if text(&input["message"]).is_empty() {
                        "Claude 正在等待你的确认。".into()
                    } else {
                        text(&input["message"])
                    };
                } else if ty == "idle_prompt"
                    && !self.data["letters"].as_array().unwrap().iter().any(|v| {
                        s(v, "sessionId") == sid
                            && n(v, "round") == round
                            && ["done", "background"].contains(&s(v, "kind"))
                    })
                {
                    kind = "done";
                    session["status"] = json!("idle");
                    body = "Claude 正在等待下一条消息。".into();
                }
            }
            "Stop" => {
                let background = input["background_tasks"]
                    .as_array()
                    .map(|a| {
                        a.iter().any(|v| {
                            !["completed", "cancelled", "failed", "done"].contains(&s(v, "status"))
                        })
                    })
                    .unwrap_or(false);
                kind = if background { "background" } else { "done" };
                session["roundEnded"] = json!(!background);
                session["status"] = json!(if background { "working" } else { "idle" });
                body = if text(&input["last_assistant_message"]).is_empty() {
                    "本轮回复已经结束，可以回终端查看结果。".into()
                } else {
                    text(&input["last_assistant_message"])
                };
            }
            "StopFailure" => {
                kind = "error";
                session["roundEnded"] = json!(true);
                session["status"] = json!("error");
                body = ["error", "message", "last_assistant_message"]
                    .iter()
                    .map(|k| text(&input[*k]))
                    .find(|v| !v.is_empty())
                    .unwrap_or_else(|| "Claude 本轮因异常停止，请回终端查看详情。".into());
            }
            "SessionEnd" => {
                session["status"] = json!("ended");
                session["roundEnded"] = json!(true);
            }
            _ => return Ok(None),
        }
        if !matches!(source,"terminal"|"kiro"|"cline"|"aider") { self.data["sessions"][&sid] = session.clone(); }
        let mut notification = None;
        if !kind.is_empty() {
            let title = match kind {
                "done" if source=="terminal" => "终端任务已结束",
                "error" if source=="terminal" => "终端任务异常退出",
                "done" => "本轮回复结束",
                "waiting" => "需要你确认",
                "error" => "本轮发生异常",
                "background" => "已回复，后台仍在工作",
                _ => "本轮已中断",
            };
            let mut signature = format!("{sid}:{}:{kind}", n(&session, "round"));
            if source=="opencode" && kind=="waiting" {
                signature.push_str(&short(s(input,"tool_use_id"),100));
            }
            static ANSI: std::sync::OnceLock<Regex> = std::sync::OnceLock::new();
            let ansi = ANSI.get_or_init(||Regex::new("\u{1b}\\[[0-9;]*[A-Za-z]").unwrap());
            let mut normalized = short(&ansi.replace_all(&body, ""), 2500);
            if !b(&prefs, "saveSummaries") {
                normalized.clear();
            } else if b(&prefs, "redactSecrets") {
                normalized = redact(&normalized);
            }
            let letters = self.data["letters"].as_array_mut().unwrap();
            if kind=="done" {
                let background=format!("{sid}:{}:background",n(&session,"round"));
                if let Some(progress)=letters.iter_mut().find(|v|s(v,"signature")==background){
                    // Preserve the progress message in history. Only the final result
                    // should still require attention for this round.
                    progress["read"]=json!(true);
                }
            }
            if let Some(old) = letters.iter_mut().find(|v| s(v, "signature") == signature) {
                let changed = s(old, "body") != normalized;
                old["body"] = json!(normalized);
                old["updatedAt"] = json!(at);
                if changed && at - n(old, "createdAt") > 3000 {
                    old["read"] = json!(false);
                    notification = Some(old.clone());
                }
            } else {
                let note = json!({"id":id(),"signature":signature,"sessionId":sid,"nativeSessionId":native,"source":source,"round":session["round"],"kind":kind,"title":title,"body":normalized,"cwd":session["cwd"],"project":session["project"],"createdAt":at,"updatedAt":at,"read":false,"demo":session["demo"]});
                let mut note=note;
                if source=="opencode" && kind=="done" {
                    let u=&input["usage"];
                    if n(u,"input")>0 || n(u,"output")>0 {
                        note["usage"]=json!({"input":n(u,"input"),"output":n(u,"output"),"session":s(u,"scope")=="session"});
                    }
                }
                letters.insert(0, note.clone());
                notification = Some(note);
            }
        }
        self.trim_sessions();
        self.prune(at);
        self.version += 1;
        self.save()?;
        Ok(notification)
    }
    fn pending(&self,note:&Value)->bool {
        if s(note,"kind")!="waiting"{return false}
        let task=&self.data["sessions"][s(note,"sessionId")];
        s(task,"status")=="waiting" && (note["round"].is_null() || note["round"]==task["round"])
    }
    fn display_note(&self,note:&Value)->Value {
        let mut safe=public_record(note,&self.data["preferences"]);
        // An unread request from an ended round is history, not a live approval.
        if s(note,"kind")=="waiting" && !self.pending(note) {
            safe["kind"]=json!("resolved");
            safe["title"]=json!("确认请求已结束");
        }
        safe
    }
    pub fn mail_page(&self, query:&Value) -> Value {
        const PAGE: usize = 40;
        let prefs=&self.data["preferences"];
        let term=short(s(query,"term").trim(),100).to_lowercase();
        let mut rows:Vec<_>=self.data["letters"].as_array().unwrap().iter()
            .filter(|v|!b(query,"unread") || !b(v,"read"))
            .filter(|v|{
                if term.is_empty(){return true}
                let safe=self.display_note(v);
                ["project","title","body","source"].iter().any(|k|s(&safe,k).to_lowercase().contains(&term))
                    || super::integrations::label(s(v,"source")).to_lowercase().contains(&term)
            }).collect();
        if b(prefs,"waitingPriority") {
            rows.sort_by_key(|v|b(v,"read") || !(self.pending(v)||s(v,"kind")=="error"));
        }
        let total=rows.len();
        let index=(n(query,"page").max(0) as usize).min(total.saturating_sub(1)/PAGE);
        let letters:Vec<_>=rows.into_iter().skip(index*PAGE).take(PAGE).map(|v|self.display_note(v)).collect();
        json!({"letters":letters,"page":index,"size":PAGE,"total":total,"revision":self.version})
    }
    pub fn snapshot(&self) -> Value {
        let prefs = &self.data["preferences"];
        let sessions: Vec<Value> = self.data["sessions"]
            .as_object()
            .unwrap()
            .values()
            .map(|v| public_record(v, prefs))
            .collect();
        let unread: Vec<_> = self.data["letters"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|v| !b(v, "read"))
            .collect();
        let working = sessions
            .iter()
            .filter(|v| s(v, "status") == "working")
            .count();
        let waiting = sessions
            .iter()
            .filter(|v| s(v, "status") == "waiting")
            .count();
        let pose = if waiting > 0 {
            "waiting"
        } else if unread.iter().any(|v| s(v, "kind") == "error") {
            "error"
        } else if working > 0 {
            "working"
        } else if !unread.is_empty() {
            "holding"
        } else {
            "idle"
        };
        // Broadcast only a bounded preview. The inbox requests history separately.
        let all=self.data["letters"].as_array().unwrap();
        let important=|v:&Value| b(prefs,"waitingPriority") && (self.pending(v)||s(v,"kind")=="error");
        let letters:Vec<_>=unread.iter().copied().filter(|v|important(v))
            .chain(unread.iter().copied().filter(|v|!important(v)))
            .chain(all.iter().filter(|v|b(v,"read"))).take(40)
            .map(|v|self.display_note(v)).collect();
        json!({"letters":letters,"letterCount":all.len(),"sessions":sessions,"preferences":prefs,
            "unread":unread.len(),"working":working,"waiting":waiting,"pose":pose,"version":self.version,
            "mailRevision":self.version})
    }
}
pub fn plants() -> Value {
    json!([{"id":"daisy","name":"小雏菊","cost":0},{"id":"tulip","name":"郁金香","cost":12},{"id":"mushroom","name":"蘑菇盆栽","cost":25}])
}
pub struct Companion {
    pub data: Value,
    pub file: Option<PathBuf>,
}
impl Companion {
    pub fn new(file: Option<PathBuf>, at: i64) -> Self {
        let defaults = json!({"leaves":0,"earned":0,"owned":["classic"],"equipped":"classic","plants":["daisy"],"plant":"daisy","water":0,"lastWatered":0,"waterings":0,"rewardKeys":[],"daily":{"date":"","mail":0,"water":0,"touch":0},"focus":{"phase":"idle","minutes":25,"breakMinutes":5,"endAt":null,"remaining":0,"id":null},"history":[],"preferences":{"persistentGarden":true,"actionFrequency":"normal"}});
        let saved = file.as_deref().and_then(read).unwrap_or(Value::Null);
        let mut data = merge(defaults.clone(), &saved);
        for key in ["preferences", "focus"] {
            data[key] = merge(defaults[key].clone(), &saved[key]);
        }
        for key in ["owned", "plants", "rewardKeys", "history"] {
            if !data[key].is_array() {
                data[key] = defaults[key].clone();
            }
        }
        if !b(&data, "cosmeticsRetired") {
            let owned: HashSet<_> = data["owned"]
                .as_array()
                .unwrap_or(&vec![])
                .iter()
                .filter_map(Value::as_str)
                .map(str::to_string)
                .collect();
            let refund: i64 = owned
                .iter()
                .map(|v| match v.as_str() {
                    "clover" => 8,
                    "scarf" => 20,
                    "satchel" => 35,
                    _ => 0,
                })
                .sum();
            data["leaves"] = json!(n(&data, "leaves") + refund);
            data["cosmeticsRetired"] = json!(true);
            data["equipped"] = json!("classic");
        }
        let mut out = Self { data, file };
        let _ = out.tick(at);
        if !saved.is_null() {
            let _ = out.save();
        }
        out
    }
    pub fn save(&self) -> Result<(), String> {
        self.file
            .as_ref()
            .map(|p| write(p, &self.data))
            .unwrap_or(Ok(()))
    }
    fn award(&mut self, key: &str, count: i64, bucket: &str, cap: i64, at: i64) -> bool {
        if s(&self.data["daily"], "date") != date(at) {
            self.data["daily"] = json!({"date":date(at),"mail":0,"water":0,"touch":0});
        }
        let hash = digest(key);
        if self.data["rewardKeys"]
            .as_array()
            .unwrap()
            .iter()
            .any(|v| v == &json!(hash))
            || (!bucket.is_empty() && n(&self.data["daily"], bucket) >= cap)
        {
            return false;
        }
        let keys = self.data["rewardKeys"].as_array_mut().unwrap();
        keys.push(json!(hash));
        if keys.len() > 600 {
            let excess = keys.len() - 600;
            keys.drain(..excess);
        }
        if !bucket.is_empty() {
            self.data["daily"][bucket] = json!(n(&self.data["daily"], bucket) + 1);
        }
        self.data["leaves"] = json!(n(&self.data, "leaves") + count);
        self.data["earned"] = json!(n(&self.data, "earned") + count);
        let _ = self.save();
        true
    }
    pub fn mail(&mut self, note: &Value, at: i64) {
        if !b(note, "demo") {
            super::journal::letter(&mut self.data,at,s(note,"kind"));
            if !self.award(&format!("mail:{}", s(note, "id")), 1, "mail", 20, at) {
                let _=self.save();
            }
        }
    }
    pub fn water(&mut self, at: i64) -> bool {
        if at - n(&self.data, "lastWatered") < 60000 {
            return false;
        }
        self.data["lastWatered"] = json!(at);
        self.data["water"] = json!((n(&self.data, "water") + 1).min(30));
        self.data["waterings"] = json!(n(&self.data, "waterings") + 1);
        self.award(&format!("water:{}", at / 60000), 2, "water", 5, at);
        let _ = self.save();
        true
    }
    pub fn touch(&mut self, kind: &str, at: i64) {
        if ["pat", "bag", "cookie"].contains(&kind) {
            self.award(&format!("touch:{}", date(at)), 1, "touch", 1, at);
        }
    }
    pub fn prefs(&mut self, p: &Value) -> Result<(), String> {
        if p["persistentGarden"].is_boolean() {
            self.data["preferences"]["persistentGarden"] = p["persistentGarden"].clone();
        }
        if ["quiet", "normal", "lively"].contains(&s(p, "actionFrequency")) {
            self.data["preferences"]["actionFrequency"] = p["actionFrequency"].clone();
        }
        self.save()
    }
    pub fn buy(&mut self, which: &str, at: i64) -> Result<Value, String> {
        let all = plants();
        let item = all
            .as_array()
            .unwrap()
            .iter()
            .find(|v| s(v, "id") == which)
            .ok_or("请选择现有盆栽，装扮功能已移除。")?;
        if !self.data["plants"]
            .as_array()
            .unwrap()
            .iter()
            .any(|v| v == &json!(which))
        {
            if n(&self.data, "leaves") < n(item, "cost") {
                return Err("孢子还不够，收信、专注或洒水都可以积累。".into());
            }
            self.data["leaves"] = json!(n(&self.data, "leaves") - n(item, "cost"));
            self.data["plants"]
                .as_array_mut()
                .unwrap()
                .push(json!(which));
        }
        self.data["plant"] = json!(which);
        self.save()?;
        Ok(self.snapshot(at))
    }
    pub fn focus(&mut self, action: &str, p: &Value, at: i64) -> Result<Value, String> {
        let f = &mut self.data["focus"];
        match action {
            "start" => {
                if ["running", "paused", "break"].contains(&s(f, "phase")) {
                    return Err("请先结束当前专注或休息。".into());
                }
                let minutes = n(p, "minutes");
                let rest = n(p, "breakMinutes");
                if !(1..=120).contains(&minutes)
                    || !(1..=30).contains(&rest)
                    || p["minutes"].as_i64().is_none()
                    || p["breakMinutes"].as_i64().is_none()
                {
                    return Err("专注为 1–120 分钟，休息为 1–30 分钟。".into());
                }
                *f = merge(
                    f.clone(),
                    &json!({"phase":"running","minutes":minutes,"breakMinutes":rest,"endAt":at+minutes*60000,"remaining":0,"id":id()}),
                );
            }
            "pause" if s(f, "phase") == "running" => {
                f["remaining"] = json!((n(f, "endAt") - at).max(0));
                f["endAt"] = Value::Null;
                f["phase"] = json!("paused");
            }
            "resume" if s(f, "phase") == "paused" => {
                f["endAt"] = json!(at + n(f, "remaining"));
                f["phase"] = json!("running");
            }
            "break" if s(f, "phase") == "complete" => {
                f["phase"] = json!("break");
                f["endAt"] = json!(at + n(f, "breakMinutes") * 60000);
            }
            "stop" => {
                f["phase"] = json!("idle");
                f["endAt"] = Value::Null;
                f["remaining"] = json!(0);
            }
            _ => {}
        }
        self.save()?;
        Ok(self.snapshot(at))
    }
    pub fn tick(&mut self, at: i64) -> Option<&'static str> {
        let f = self.data["focus"].clone();
        if n(&f, "endAt") == 0 || at < n(&f, "endAt") {
            return None;
        }
        if s(&f, "phase") == "running" {
            if !self.data["history"]
                .as_array()
                .unwrap()
                .iter()
                .any(|h| h["id"] == f["id"])
            {
                let h = self.data["history"].as_array_mut().unwrap();
                h.insert(
                    0,
                    json!({"date":date(at),"minutes":f["minutes"],"id":f["id"]}),
                );
                h.truncate(100);
                self.award(&format!("focus:{}", s(&f, "id")), 3, "", 0, at);
            }
            self.data["focus"]["phase"] = json!("complete");
            self.data["focus"]["endAt"] = Value::Null;
            let _ = self.save();
            Some("complete")
        } else if s(&f, "phase") == "break" {
            self.data["focus"]["phase"] = json!("idle");
            self.data["focus"]["endAt"] = Value::Null;
            let _ = self.save();
            Some("breakEnd")
        } else {
            None
        }
    }
    pub fn snapshot(&self, at: i64) -> Value {
        let mut out = self.data.clone();
        out.as_object_mut().unwrap().remove("owned");
        out.as_object_mut().unwrap().remove("equipped");
        let f = &self.data["focus"];
        out["focus"]["remaining"] = json!(if s(f, "phase") == "paused" {
            n(f, "remaining")
        } else if !f["endAt"].is_null() {
            (n(f, "endAt") - at).max(0)
        } else {
            0
        });
        out["growth"] = json!(((n(&self.data, "water") as f64).sqrt().floor() as i64).min(4));
        out["plantItems"] = plants();
        out["todayMinutes"] = json!(self.data["history"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|v| s(v, "date") == date(at))
            .map(|v| n(v, "minutes"))
            .sum::<i64>());
        out
    }
}
#[derive(Default)]
pub struct Policy {
    recent: HashMap<String, i64>,
}
impl Policy {
    pub fn decide(&mut self, note: &Value, p: &Value, at: i64) -> Value {
        let key = format!(
            "{}:{}",
            if s(note, "source").is_empty() {
                "claude"
            } else {
                s(note, "source")
            },
            ["cwd", "project", "sessionId"]
                .iter()
                .map(|k| s(note, k))
                .find(|v| !v.is_empty())
                .unwrap_or("")
        );
        let last = self.recent.insert(key.clone(), at);
        let minute = |v: &str| {
            let p: Vec<_> = v.split(':').collect();
            if p.len() != 2 {
                return None;
            }
            let a = p[0].parse::<u32>().ok()?;
            let b = p[1].parse::<u32>().ok()?;
            if a >= 24 || b >= 60 {
                return None;
            }
            Some(a * 60 + b)
        };
        let local = Local
            .timestamp_millis_opt(at)
            .single()
            .unwrap_or_else(Local::now);
        let current = local.hour() * 60 + local.minute();
        let quiet = b(p, "quietEnabled")
            && match (minute(s(p, "quietStart")), minute(s(p, "quietEnd"))) {
                (Some(a), Some(z)) => {
                    if a == z {
                        true
                    } else if a < z {
                        current >= a && current < z
                    } else {
                        current >= a || current < z
                    }
                }
                _ => false,
            }
            && !(["waiting", "error"].contains(&s(note, "kind")) && b(p, "urgentBypass"));
        let merged = b(p, "groupLetters")
            && last.map(|l| at - l < 4000).unwrap_or(false)
            && !["waiting", "error"].contains(&s(note, "kind"));
        if self.recent.len() > 100 {
            if let Some(k) = self
                .recent
                .iter()
                .min_by_key(|(_, v)| *v)
                .map(|(k, _)| k.clone())
            {
                self.recent.remove(&k);
            }
        }
        json!({"key":key,"quiet":quiet,"merged":merged,"silent":quiet||merged,"system":!quiet,"replace":b(p,"groupLetters")&&last.is_some()})
    }
}
