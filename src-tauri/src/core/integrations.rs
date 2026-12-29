//! User-scoped, opt-in command hooks. Never accept a config path or command from the webview.
use super::{hooks,models::*};
use base64::{engine::general_purpose::STANDARD,Engine};
use serde_json::{json,Value};
use std::{fs,path::{Path,PathBuf}};

pub const TOOLS:[&str;5]=["gemini","qwen","copilot","cursor","kimi"];
pub fn label(tool:&str)->&'static str{
    match tool {
        "claude"=>"Claude Code","codex"=>"Codex","opencode"=>"OpenCode","gemini"=>"Gemini CLI",
        "qwen"=>"Qwen Code","copilot"=>"GitHub Copilot","cursor"=>"Cursor Agent","kimi"=>"Kimi CLI",
        "kiro"=>"Kiro CLI","cline"=>"Cline","aider"=>"Aider",_=>"终端"
    }
}
pub fn root(tool:&str)->PathBuf{
    let custom=match tool{
        "gemini"=>"GEMINI_CLI_HOME","copilot"=>"COPILOT_HOME","kimi"=>"KIMI_CODE_HOME",
        "qwen"=>"QWEN_RUNTIME_DIR",_=>""
    };
    if !custom.is_empty(){
        if let Some(dir)=std::env::var_os(custom).map(PathBuf::from).filter(|p|p.is_absolute()){
            return if tool=="gemini"{dir.join(".gemini")}else{dir};
        }
    }
    if tool=="kimi" && !home().join(".kimi-code/config.toml").exists() && home().join(".kimi/config.toml").exists(){
        return home().join(".kimi");
    }
    home().join(if tool=="kimi"{".kimi-code".into()}else{format!(".{tool}")})
}
fn file(tool:&str)->PathBuf{
    root(tool).join(match tool{
        "copilot"=>"hooks/mushroom-town.json","cursor"=>"hooks.json","kimi"=>"config.toml",_=>"settings.json",
    })
}
fn events(tool:&str)->&'static [&'static str]{
    match tool{
        "gemini"=>&["BeforeAgent","AfterAgent","Notification","SessionEnd"],
        "qwen"=>&["UserPromptSubmit","PermissionRequest","Stop","StopFailure","SessionEnd"],
        "copilot"=>&["userPromptSubmitted","agentStop","errorOccurred","sessionEnd"],
        "cursor"=>&["beforeSubmitPrompt","stop"],
        "kimi" if root(tool).ends_with(".kimi")=>&["UserPromptSubmit","Stop","StopFailure","SessionEnd"],
        "kimi"=>&["TurnStarted","Stop"],
        _=>&[]
    }
}
fn marker(tool:&str)->String{format!("mushroom-town-{tool}-v1")}
fn ours(cmd:&str,tool:&str)->bool{
    let tag=marker(tool);
    if let Some(bytes)=cmd.strip_prefix("powershell.exe -NoProfile -NonInteractive -EncodedCommand ")
        .and_then(|b|STANDARD.decode(b).ok()){
        return String::from_utf16_lossy(&bytes.chunks_exact(2).map(|c|u16::from_le_bytes([c[0],c[1]])).collect::<Vec<_>>())
            .ends_with(&format!(" # {tag}"));
    }
    cmd.ends_with(&format!(" --marker {tag}"))
}
fn owned(v:&Value,tool:&str)->bool{
    ["command","bash","powershell"].iter().any(|key|ours(s(v,key),tool))
}
fn is_installed(tool:&str,path:&Path)->bool{
    if tool=="kimi" {
        return fs::read_to_string(path).ok().is_some_and(|text| {
            text.contains(BEGIN) && text.contains(END) &&
            text.parse::<toml_edit::DocumentMut>().ok().is_some_and(|doc|{
                doc.get("hooks").and_then(|item|item.as_array_of_tables()).is_some_and(|rules|{
                    events(tool).iter().all(|event|rules.iter().any(|rule|{
                        rule.get("event").and_then(|v|v.as_str())==Some(*event) &&
                        rule.get("command").and_then(|v|v.as_str()).is_some_and(|cmd|ours(cmd,tool))
                    }))
                })
            })
        });
    }
    let Some(data)=read(path) else {return false};
    if data["hooksConfig"]["enabled"]==false||data["disableAllHooks"]==true{return false}
    events(tool).iter().all(|event|data["hooks"][*event].as_array().is_some_and(|groups|{
        groups.iter().any(|g|g["enabled"]!=false && (owned(g,tool) ||
            g["hooks"].as_array().is_some_and(|items|items.iter().any(|hook|hook["enabled"]!=false && owned(hook,tool)))))
    }))
}
pub fn cline_root()->PathBuf{
    let home=home();
    let mut paths=vec![home.join(".cline/data/tasks"),home.join(".cline/tasks")];
    let config=if cfg!(windows){std::env::var_os("APPDATA").map(PathBuf::from).unwrap_or_else(||home.join("AppData/Roaming"))}
       else if cfg!(target_os="macos"){home.join("Library/Application Support")}else{home.join(".config")};
    for editor in ["Code","Cursor","VSCodium"]{
        paths.push(config.join(editor).join("User/globalStorage/saoudrizwan.claude-dev/tasks"));
    }
    paths.into_iter().find(|p|p.is_dir()).unwrap_or_else(||home.join(".cline/data/tasks"))
}
// Only check executable names. Discovery never launches a CLI or enables a hook.
pub fn detected()->Value {
    let mut paths:Vec<_>=std::env::split_paths(&std::env::var_os("PATH").unwrap_or_default())
        .filter(|p|p.is_absolute()).collect();
    paths.push(home().join(".local/bin"));
    paths.push(home().join(".opencode/bin"));
    if cfg!(target_os="macos"){paths.extend([PathBuf::from("/opt/homebrew/bin"),PathBuf::from("/usr/local/bin")]);}
    if let Some(appdata)=std::env::var_os("APPDATA"){paths.push(PathBuf::from(appdata).join("npm"))}
    let mut found=json!({});
    for (id,commands) in [("claude","claude"),("codex","codex"),("opencode","opencode"),
        ("gemini","gemini"),("qwen","qwen qwen-code"),("copilot","copilot"),("cursor","cursor-agent"),
        ("kimi","kimi kimi-code"),("aider","aider"),("kiro","kiro kiro-cli"),("cline","cline")] {
        let suffixes:&[&str]=if cfg!(windows){&[".exe",".cmd",".bat",".ps1"]}else{&[""]};
        found[id]=json!(commands.split_whitespace().any(|cmd|
            paths.iter().any(|dir|suffixes.iter().any(|ext|dir.join(format!("{cmd}{ext}")).is_file()))));
    }
    found
}
pub fn statuses()->Value{
    let mut result=json!({});
    for tool in TOOLS{
        let path=file(tool);
        result[tool]=json!({"installed":is_installed(tool,&path),"file":path});
    }
    result
}
const BEGIN:&str="# >>> mushroom-town-kimi-v1";
const END:&str="# <<< mushroom-town-kimi-v1";
fn kimi(path:&Path,install:bool,exe:&Path,connection:&Path)->Result<(),String>{
    let original=if path.exists(){fs::read_to_string(path).map_err(|e|e.to_string())?}else{String::new()};
    let err="Kimi 配置格式不兼容或标记块有改动，原文件已保留。";
    let mut text=original.clone();
    if original.contains(BEGIN)||original.contains(END){
        let (before,rest)=original.split_once(BEGIN).ok_or(err)?;
        let (block,after)=rest.split_once(END).ok_or(err)?;
        if !before.ends_with('\n')||after.contains(BEGIN)||after.contains(END) ||
            block.lines().filter(|line|line.starts_with("command = ")).any(|line| {
                !serde_json::from_str::<String>(&line["command = ".len()..]).is_ok_and(|c|ours(&c,"kimi"))
            }) ||
            !block.lines().all(|line|line.is_empty()||line=="[[hooks]]"||
                line.starts_with("event = ")||line.starts_with("command = ")||line=="timeout = 3"){
            return Err(err.into())
        }
        text=format!("{}{}",before,after.strip_prefix('\n').unwrap_or(after));
    }
    if install {
        text.push_str(&format!("\n{BEGIN}\n"));
        for event in events("kimi"){
            let command=hooks::tool_command(exe,connection,"kimi",&marker("kimi"),event);
            text.push_str(&format!("[[hooks]]\nevent = \"{event}\"\ncommand = {}\ntimeout = 3\n",json!(command)));
        }
        text.push_str(&format!("{END}\n"));
    }
    text.parse::<toml_edit::DocumentMut>().map_err(|_|err)?;
    if text==original{return Ok(())}
    if path.exists(){fs::copy(path,path.with_extension(format!("toml.mushroom-backup-{}",now()))).map_err(|e|e.to_string())?;}
    write_bytes(path,text.as_bytes())
}
pub fn setup(tool:&str,install:bool,exe:&Path,connection:&Path)->Result<(),String>{
    if !TOOLS.contains(&tool){return Err("未知工具".into())}
    let path=file(tool);
    if path.is_symlink(){return Err("配置是符号链接，已保留原文件。".into())}
    if !install&&!path.exists(){return Ok(())}
    if tool=="kimi"{return kimi(&path,install,exe,connection)}
    let mut data=hooks::config(&path)?;
    let err="已有连接配置格式不兼容，已保留原文件。";
    if !data.is_object(){return Err(err.into())}
    if matches!(tool,"copilot"|"cursor"){
        if data.get("version").is_some_and(|v|v!=1){return Err(err.into())}
        data["version"]=json!(1);
    }
    if data.get("hooks").is_none(){data["hooks"]=json!({})}
    let map=data["hooks"].as_object_mut().ok_or(err)?;
    for &event in events(tool){
        let list=map.entry(event).or_insert(json!([])).as_array_mut().ok_or(err)?;
        list.retain_mut(|group|{
            if owned(group,tool){return false}
            if let Some(items)=group["hooks"].as_array_mut(){
                let old=items.len();
                items.retain(|item|!owned(item,tool));
                if old>0&&items.is_empty(){return false}
            }
            true
        });
        if install {
            let cmd=hooks::tool_command(exe,connection,tool,&marker(tool),event);
            list.push(match tool {
                "copilot" if cfg!(windows)=>json!({"type":"command","powershell":cmd,"timeoutSec":3}),
                "copilot"=>json!({"type":"command","bash":cmd,"timeoutSec":3}),
                "cursor"=>json!({"command":cmd}),
                _=>json!({"hooks":[{"type":"command","name":marker(tool),"command":cmd,"timeout":if tool=="gemini"{3000}else{3}}]})
            });
        }else if list.is_empty(){map.remove(event);}
    }
    hooks::save(&path,&data)?;
    Ok(())
}

// Normalize only completion metadata, never prompts, shell arguments or tool results.
pub fn normalize(tool:&str,event:&str,input:&Value)->Option<Value>{
    if !events(tool).contains(&event)||tool=="kimi"&&!matches!(s(input,"agent_id"),""|"main"){return None}
    let field=|keys:&[&str]|keys.iter().find_map(|k|input[*k].as_str().filter(|v|!v.is_empty())).unwrap_or("");
    let cwd=field(&["cwd","workingDirectory"]);
    let cwd=if cwd.is_empty(){input["workspace_roots"][0].as_str().unwrap_or("")}else{cwd};
    let sid=field(&["session_id","sessionId","conversation_id"]);
    if sid.is_empty()&&cwd.is_empty(){return None}
    let sid=if sid.is_empty(){digest(cwd)}else{sid.to_owned()};
    let kind=match event{
        "beforeSubmitPrompt"|"BeforeAgent"|"UserPromptSubmit"|"userPromptSubmitted"|"TurnStarted"=>"UserPromptSubmit",
        "sessionEnd"|"SessionEnd"=>"SessionEnd",
        "PermissionRequest"=>"PermissionRequest",
        "Notification" if matches!(field(&["notification_type","notificationType"]),"ToolPermission"|"tool_permission"|"permission_prompt")=>"PermissionRequest",
        "Notification"=>return None,
        "errorOccurred"|"StopFailure"=>"StopFailure",
        _=>match field(&["status","finish_reason"]){
            "error"|"failed"|"failure"=>"StopFailure","aborted"|"cancelled"|"interrupted"=>"Interrupt",_=>"Stop"
        }
    };
    let mut data=json!({"source":tool,"session_id":sid,"cwd":cwd,"hook_event_name":kind});
    if kind=="Stop"{
        data["last_assistant_message"]=json!(short(field(&["prompt_response","last_assistant_message","lastAssistantMessage"]),2500));
    }
    if kind=="StopFailure"{data["error"]=json!(format!("{} 本轮发生异常，请回到原会话查看。",label(tool)))}
    Some(data)
}

pub fn notify_command(tool:&str,exe:&Path,connection:&Path)->Result<String,String>{
    if exe.to_string_lossy().contains(['\r','\n']) || connection.to_string_lossy().contains(['\r','\n']){
        return Err("路径不支持换行".into());
    }
    let cmd=if cfg!(windows){
        let script=format!("& '{}' --hook --source {tool} --event completed --connection '{}'",
            exe.to_string_lossy().replace('\'',"''"),connection.to_string_lossy().replace('\'',"''"));
        let bytes:Vec<_>=script.encode_utf16().flat_map(u16::to_le_bytes).collect();
        format!("powershell.exe -NoProfile -NonInteractive -EncodedCommand {}",STANDARD.encode(bytes))
    }else{
        hooks::tool_command(exe,connection,tool,&marker(tool),"completed")
    };
    if tool!="aider"{return Ok(cmd)}
    let quoted=if cfg!(windows){format!("\"{cmd}\"")}else{format!("'{}'",cmd.replace('\'',"'\\''"))};
    Ok(format!("aider --notifications --notifications-command {quoted}"))
}
