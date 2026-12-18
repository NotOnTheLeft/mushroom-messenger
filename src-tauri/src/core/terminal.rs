use std::path::Path;
use serde_json::{json, Value};

pub fn setup(shell: &str, mode: &str, exe: &Path, profile: &Path) -> Result<String, String> {
    let (script, ext) = match shell {
        "powershell" => (include_str!("terminal.ps1"), "ps1"),
        "bash" => (include_str!("terminal.bash"), "bash"),
        "zsh" => (include_str!("terminal.zsh"), "zsh"),
        _ => return Err("不支持的终端".into()),
    };
    if !matches!(mode, "smart" | "all" | "ai") {return Err("无效的提醒范围".into());}
    let quote = |p: &Path| -> Result<String,String> {
        let raw=p.to_str().ok_or("无法表示终端路径")?;
        if raw.contains(['\r','\n']) {return Err("路径包含换行".into());}
        Ok(if shell=="powershell" {
            format!("'{}'", raw.replace(['\'','\u{2018}','\u{2019}','\u{201a}','\u{201b}'], "''"))
        } else {format!("'{}'",raw.replace('\'', "'\\''"))})
    };
    let file=profile.join(format!("terminal-{mode}.{ext}"));
    let mut data=script.replace("@COMMON@",include_str!("terminal.sh")).replace("\r\n","\n").replace("@MODE@",mode).replace("@CONNECTION@", &quote(&profile.join("connection.json"))?).replace("@EXE@", &quote(exe)?);
    if shell=="powershell" {data.insert(0,'\u{feff}');}
    std::fs::write(&file,data).map_err(|e|e.to_string())?;
    Ok(format!(". {}",quote(&file)?))
}

pub fn event(tool:&str, secs:u64, code:i32)->Value {
    let name=match tool {
        "opencode"=>"OpenCode","gemini"=>"Gemini CLI","aider"=>"Aider","qwen"=>"Qwen Code",
        "copilot"=>"GitHub Copilot","cursor-agent"=>"Cursor Agent","kiro-cli"=>"Kiro CLI",
        "goose"=>"Goose","kimi"=>"Kimi CLI","cline"=>"Cline","vibe"=>"Mistral Vibe",
        "crush"=>"Crush","amp"=>"Amp","pi"=>"Pi","curl"=>"curl", _=>"终端任务"
    };
    json!({"session_id":super::models::id(),"source":"terminal","tool_name":name,
        "hook_event_name":if code==0 {"Stop"} else {"StopFailure"},
        "message":if code<0 {format!("耗时 {secs} 秒 · 执行失败")} else {format!("耗时 {secs} 秒 · 退出码 {code}")}})
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::core::models::Postbox;
    #[test]
    fn terminal_setup() {
        let dir = std::env::temp_dir().join(format!("town ' 测试 {}",crate::core::models::id()));
        std::fs::create_dir(&dir).unwrap();
        for (shell,ext) in [("powershell","ps1"),("zsh","zsh"),("bash","bash")] {
            let cmd = setup(shell,"all",&dir.join("app"),&dir).unwrap();
            let script = std::fs::read_to_string(dir.join(format!("terminal-all.{ext}"))).unwrap();
            assert!(cmd.starts_with(". '") && script.contains("--source terminal"));
            assert!(!script.contains("@COMMON@") && !script.contains("@EXE@") && !script.contains("@MODE@"));
            assert!(script.contains("connection.json"));
        }
        assert!(setup("bash","../escape",&dir,&dir).is_err());
        std::fs::remove_dir_all(dir).unwrap();
    }
    #[test]
    fn terminal_mail() {
        let mut store=Postbox::new(None,100);
        let mut first=event("opencode",15,0);
        first["cwd"]=json!("/private");
        let a=store.receive(&first,101).unwrap().unwrap();
        assert_eq!(a["project"],"OpenCode");
        assert_eq!(a["source"],"terminal");
        assert_eq!(a["kind"],"done");
        assert_eq!(a["cwd"],"");
        let b=store.receive(&event("unknown-private",20,7),102).unwrap().unwrap();
        assert_eq!(b["kind"],"error");
        assert_eq!(b["project"],"终端任务");
        assert_ne!(a["sessionId"],b["sessionId"]);
        assert!(store.data["sessions"].as_object().unwrap().is_empty());
        assert!(!store.data.to_string().contains("unknown-private"));
    }
}
