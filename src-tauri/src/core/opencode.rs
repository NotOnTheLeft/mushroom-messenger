use super::models::{home,write_bytes};
use serde_json::{json,Value};
use std::{fs,path::{Path,PathBuf}};

fn base() -> PathBuf {
    std::env::var_os("OPENCODE_CONFIG_DIR").map(PathBuf::from).filter(|p|p.is_absolute())
        .unwrap_or_else(||std::env::var_os("XDG_CONFIG_HOME").map(PathBuf::from)
            .filter(|p|p.is_absolute()).unwrap_or_else(||home().join(".config")).join("opencode"))
        .join("plugins")
}
fn paths(root:&Path)->[PathBuf;2] {
    [root.join("mushroom-town.js"),root.join("mushroom-town/index.ts")]
}
fn entry(v2:bool)->&'static str {
    if v2 {r#"{ id:"mushroom-town", setup }"#} else {"server"}
}
fn previous_plugin(text:&str, profile:&Path, v2:bool)->bool{
    let connection=json!(profile.join("connection.json")).to_string();
    let template=text.replacen(&connection,"__CONNECTION__",1)
        .replace(&format!("export default {};",entry(v2)),"export default __ENTRY__;");
    matches!(super::models::digest(&template).as_str(),
        "801dec794f40ba26fa524c1a4c711c74b72048bdc1b3b5c74484b5eae036160d" |
        "345acb2fa13b6fe8c2f3ce82c49c5b9f21f0bca0aa7e3c3573398bb7a9299be3")
}
fn content(profile:&Path, v2:bool)->String {
    include_str!("opencode.mjs").replace("__ENTRY__",entry(v2))
        .replace("__CONNECTION__",&json!(profile.join("connection.json")).to_string())
}
pub fn status(last:i64)->Value {
    let root=base();
    let files=paths(&root);
    let version=if files[0].is_file() {"v1"} else if files[1].is_file() {"v2"} else {""};
    let legacy=files.iter().any(|p|fs::read_to_string(p).is_ok_and(|t|matches!(t.lines().next(),Some("// Mushroom Town OpenCode integration v1" | "// Mushroom Town OpenCode integration v2"))));
    json!({"legacy":legacy,"installed":!version.is_empty(),"version":version,"directory":root,"last":last})
}
pub fn update(profile:&Path,version:&str)->Result<(),String>{
    update_at(&base(),profile,version)
}
fn update_at(root:&Path,profile:&Path,version:&str)->Result<(),String>{
    let files=paths(root);
    let target=match version {"v1"=>Some(0),"v2"=>Some(1),"off"=>None,_=>return Err("未知的 OpenCode 插件版本".into())};
    let mut upgrade=false;
    for (i,path) in files.iter().enumerate() {
        if path.try_exists().map_err(|e|e.to_string())? {
            let existing=fs::read_to_string(path).map_err(|e|e.to_string())?;
            let existing=existing.replace("\r\n","\n");
            let previous=previous_plugin(&existing,profile,i==1);
            if previous && Some(i)==target { upgrade=true; }
            if path.is_symlink() || (!previous && existing!=content(profile,i==1).replace("\r\n","\n")) {
                return Err(format!("同名插件已有其他内容，已保留原文件 {}",path.display()));
            }
        }
    }
    if let Some(i)=target {
        if upgrade || !files[i].is_file() {write_bytes(&files[i],content(profile,i==1).as_bytes())?;}
    }
    for (i,path) in files.iter().enumerate() {
        if Some(i)!=target && path.is_file() {
            fs::remove_file(path).map_err(|e|e.to_string())?;
            if i==1 {let _=fs::remove_dir(root.join("mushroom-town"));}
        }
    }
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    use crate::core::models::*;
    #[test]
    fn opencode_install(){
        let root=std::env::temp_dir().join(id());
        let [one,two]=paths(&root);
        update_at(&root,&root,"v1").unwrap();
        assert!(one.is_file());
        update_at(&root,&root,"v2").unwrap();
        assert!(two.is_file()&&!one.exists());
        update_at(&root,&root,"off").unwrap();
        assert!(!two.exists());
        fs::write(&one,"custom").unwrap();
        assert!(update_at(&root,&root,"v1").is_err());
        assert!(update_at(&root,&root,"off").is_err());
        assert_eq!(fs::read_to_string(&one).unwrap(),"custom");
        fs::remove_dir_all(root).unwrap();
    }
}
#[cfg(test)]
mod opencode_flow {
    use crate::core::models::*;
    use serde_json::json;

    #[test]
    fn opencode_rounds() {
        let mut post=Postbox::new(None,100);
        let mut event=json!({"source":"opencode","session_id":"ses_test","cwd":"/demo","hook_event_name":"UserPromptSubmit"});
        post.receive(&event,101).unwrap();
        assert_eq!(post.snapshot()["working"],1);
        event["hook_event_name"]=json!("Notification");
        event["notification_type"]=json!("agent_needs_input");
        event["message"]=json!("OpenCode 等待授权");
        assert_eq!(post.receive(&event,102).unwrap().unwrap()["kind"],"waiting");
        event["hook_event_name"]=json!("PreToolUse");
        post.receive(&event,103).unwrap();
        assert_eq!(post.snapshot()["unread"],0);
        event["hook_event_name"]=json!("Stop");
        event["last_assistant_message"]=json!("OK");
        event["usage"]=json!({"input":13,"output":5});
        let note=post.receive(&event,104).unwrap().unwrap();
        assert_eq!(note["sessionId"],"opencode:ses_test");
        assert_eq!(note["usage"]["input"],13);
        assert_eq!(note["body"],"OK");
        assert!(post.receive(&event,105).unwrap().is_none());
        event["hook_event_name"]=json!("UserPromptSubmit");
        post.receive(&event,106).unwrap();
        event["hook_event_name"]=json!("StopFailure");
        event["error"]=json!("OpenCode 失败");
        let error=post.receive(&event,107).unwrap().unwrap();
        assert_eq!(error["kind"],"error");
        assert_eq!(error["round"],2);
    }
}
