use super::models::{date,now,s,write};
use serde_json::{json,Value};
use std::path::{Path,PathBuf};

const ITEMS: &[&str]=&["leaves","earned","water","lastWatered","waterings","plants","plant","town"];
const TOWN: &[&str]=&["beds","level","seen","growth","bloom","mode","paused","stats","trip","mail","love","fishBook","weather","skin","hat","visitors"];

fn number(v:&Value,lo:i64,hi:i64)->bool{
    v.as_i64().is_some_and(|n|(lo..=hi).contains(&n))
}
pub fn pack(data:&Value)->Result<Value,String>{
    let t=&data["town"];
    let valid_plant=|v:&Value|matches!(v.as_str(),Some("daisy"|"tulip"|"mushroom"));
    let list=|key:&str,len,low,high|t[key].as_array().is_some_and(|a|a.len()==len&&a.iter().all(|v|number(v,low,high)));
    if !list("beds",5,-1,19)||!list("trip",11,-1,99999999999)||!list("stats",6,-1,9007199254740991)
        ||!number(&t["trip"][0],-1,4)||!number(&t["trip"][5],0,3)||!number(&t["trip"][10],-1,19)
        ||!number(&t["stats"][5],-1,4)||!number(&t["trip"][2],0,31)||!number(&t["trip"][3],0,1048575)
        ||!number(&t["trip"][6],0,1)||!number(&t["trip"][7],0,63)
        ||(t["trip"][0].as_u64().is_some_and(|i|t["beds"][i as usize]==-1))
        ||!number(&t["mode"],0,2)||!number(&t["weather"],0,3)||!number(&t["level"],2,11)
        ||!number(&t["seen"],0,1048575)||!number(&t["growth"],0,23)||!number(&t["bloom"],0,95)
        ||!number(&t["skin"],-1,19)||!number(&t["hat"],-3,19)||!number(&t["love"],0,9007199254740991)
        ||!number(&t["fishBook"],0,7)||!t["paused"].is_boolean()||!t["visitors"].is_boolean()
        ||!t["mail"].as_str().is_some_and(|m|m.len()<4096)
        ||!["leaves","earned","waterings","lastWatered"].iter().all(|k|number(&data[*k],0,9007199254740991))
        ||!number(&data["water"],0,30)||!valid_plant(&data["plant"])
        ||!data["plants"].as_array().is_some_and(|a|a.len()<=3&&a.contains(&data["plant"])&&a.iter().all(valid_plant)){
        return Err("小镇进度不完整或数值异常，未更改存档。".into())
    }
    let mut out=json!({"format":"mushroom-town/1","savedAt":now(),"town":{}});
    for key in ITEMS.iter().filter(|k|**k!="town"){out[*key]=data[*key].clone()}
    for key in TOWN{out["town"][*key]=t[*key].clone()}
    Ok(out)
}
pub fn read_portable(path:&Path)->Result<Value,String>{
    use std::io::Read;
    let mut bytes=Vec::new();
    let bad="请选择蘑菇小镇导出的 JSON 存档。";
    std::fs::File::open(path).map_err(|_|bad)?.take(65537).read_to_end(&mut bytes).map_err(|_|bad)?;
    if bytes.len()>65536{return Err(bad.into())}
    let data:Value=serde_json::from_slice(&bytes).map_err(|_|bad)?;
    if s(&data,"format")!="mushroom-town/1"{return Err(bad.into())}
    pack(&data)
}
pub fn apply(data:&mut Value,validated:&Value){
    for key in ITEMS{data[*key]=validated[*key].clone()}
}
pub fn export(dir:&Path,data:&Value)->Result<PathBuf,String>{
    let path=dir.join(format!("Mushroom-Town-{}-{}.json",date(now()),uuid::Uuid::new_v4()));
    write(&path,&pack(data)?)?;
    Ok(path)
}
pub fn daily(profile:&Path,data:&Value)->Result<(),String>{
    let dir=profile.join("town-backups");
    let file=dir.join(format!("daily-{}.json",date(now())));
    if file.exists(){return Ok(())}
    write(&file,&pack(data)?)?;
    let mut files:Vec<_>=std::fs::read_dir(&dir).map_err(|e|e.to_string())?.flatten()
        .filter(|e|e.file_type().is_ok_and(|t|t.is_file()))
        .filter(|e|{let name=e.file_name();let n=name.to_string_lossy();
            n.strip_prefix("daily-").and_then(|v|v.strip_suffix(".json"))
            .is_some_and(|d|d.len()==10&&chrono::NaiveDate::parse_from_str(d,"%Y-%m-%d").is_ok())})
        .map(|e|e.path()).collect();
    files.sort();
    for old in files.iter().rev().skip(7){let _=std::fs::remove_file(old);}
    Ok(())
}
