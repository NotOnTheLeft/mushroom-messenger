//! Map documented local counters to the same daily aggregation as Codex.
//! Cache only identifiers, dates, model names and counters, never message bodies.
use super::{models::*,usage};
use serde_json::{json,Value};
use std::{fs,path::{Path,PathBuf}};

pub type Sources = Vec<(String,PathBuf)>;

pub fn files(tool:&str,root:&Path)->Result<Vec<PathBuf>,String>{
    fn walk(tool:&str,dir:&Path,out:&mut Vec<PathBuf>,depth:usize)->Result<(),String>{
        if depth>12{return Ok(())}
        let entries=match fs::read_dir(dir){
            Err(e) if e.kind()==std::io::ErrorKind::NotFound=>return Ok(()),
            Err(e)=>return Err(e.to_string()),Ok(list)=>list
        };
        for item in entries {
            let item=item.map_err(|e|e.to_string())?;
            let kind=item.file_type().map_err(|e|e.to_string())?;
            let path=item.path();
            let name=item.file_name();
            let name=name.to_string_lossy();
            if kind.is_dir(){
                if !matches!(name.as_ref(),"node_modules"|".git"|"tool-results"|"shell-snapshots"|"checkpoints"){
                    walk(tool,&path,out,depth+1)?;
                }
            }else if kind.is_file() && match tool{
                "claude"=>name.ends_with(".jsonl"),
                "gemini"=>dir.ends_with("chats")&&name.starts_with("session-")&&(name.ends_with(".jsonl")||name.ends_with(".json")),
                "qwen"=>dir.ends_with("chats")&&name.ends_with(".jsonl"),
                "copilot"=>name=="events.jsonl",
                "kimi"=>name=="wire.jsonl",
                "cline"=>name=="ui_messages.json",
                _=>false
            }{out.push(path)}
        }
        Ok(())
    }
    let mut out=Vec::new();
    walk(tool,root,&mut out,0)?;
    out.sort();
    Ok(out)
}

fn count(value:&Value)->Option<i64>{
    value.as_i64().filter(|n|(0..=9_007_199_254_740_991).contains(n))
}
fn time(value:&Value)->Option<i64>{
    value.as_str().and_then(usage::parse_time).or_else(||value.as_f64().map(|n|if n<1e11{(n*1000.) as i64}else{n as i64}))
        .filter(|t|*t>0 && *t<253402300800000)
}
struct Tokens{
    input:i64,cached:Option<i64>,write:i64,output:i64,reasoning:i64,total:Option<i64>
}
impl Tokens{
    fn new(input:i64,output:i64,cached:Option<i64>)->Self{
        Self{input,cached,write:0,output,reasoning:0,total:None}
    }
    fn record(&self,at:i64,session:&str,model:&str,key:&str)->Value{
        let cached=self.cached.unwrap_or_default();
        let total=self.total.unwrap_or(self.input+self.output);
        json!({"key":digest(key),"at":at,"session":session,"model":short(model,120),
            "cacheKnown":self.cached.is_some() && cached<=self.input,"usage":{
                "input_tokens":self.input,"cached_input_tokens":cached,"cache_write_input_tokens":self.write,
                "output_tokens":self.output,"reasoning_output_tokens":self.reasoning,"total_tokens":total}})
    }
}
fn parse(tool:&str,v:&Value)->Option<Tokens>{
    match tool{
        "claude" if v["type"]=="assistant"=>{
            let u=&v["message"]["usage"];
            let cache=count(&u["cache_read_input_tokens"]);
            let write=count(&u["cache_creation_input_tokens"]).unwrap_or(0);
            let mut t=Tokens::new(count(&u["input_tokens"])?+cache.unwrap_or(0)+write,count(&u["output_tokens"])?,cache);
            t.write=write;Some(t)
        }
        "gemini" if v["type"]=="gemini"=>{
            let u=&v["tokens"];
            let thoughts=count(&u["thoughts"]).unwrap_or(0);
            let mut t=Tokens::new(count(&u["input"])?+count(&u["tool"]).unwrap_or(0),count(&u["output"])?+thoughts,count(&u["cached"]));
            t.reasoning=thoughts;t.total=count(&u["total"]).filter(|n|*n>0);Some(t)
        }
        "qwen" if v["type"]=="assistant"=>{
            let u=&v["usageMetadata"];
            let thoughts=count(&u["thoughtsTokenCount"]).unwrap_or(0);
            let mut t=Tokens::new(count(&u["promptTokenCount"])?,count(&u["candidatesTokenCount"])?+thoughts,count(&u["cachedContentTokenCount"]));
            t.total=count(&u["totalTokenCount"]).filter(|n|*n>0);t.reasoning=thoughts;Some(t)
        }
        "kimi"=>{
            let msg=v.get("message").unwrap_or(v);
            if msg["type"]!="StatusUpdate"{return None}
            let u=&msg["payload"]["token_usage"];
            let cached=count(&u["input_cache_read"]);
            let write=count(&u["input_cache_creation"]).unwrap_or(0);
            let mut t=Tokens::new(count(&u["input_other"])?+cached.unwrap_or(0)+write,count(&u["output"])?,cached);
            t.write=write;Some(t)
        }
        "copilot" if v["type"]=="assistant.usage" || v["type"]=="session.usage_record"=>{
            let data=&v["data"];
            let u=data.get("usage").unwrap_or(data);
            // No second copy from the cumulative session.shutdown event.
            Some(Tokens::new(count(&u["inputTokens"])?,count(&u["outputTokens"])?,count(&u["cacheReadTokens"])))
        }
        "cline" if v["say"]=="api_req_started"=>{
            let u:Value=serde_json::from_str(s(v,"text")).ok()?;
            let cached=count(&u["cacheReads"]);
            let write=count(&u["cacheWrites"]).unwrap_or(0);
            let mut t=Tokens::new(count(&u["tokensIn"])?+cached.unwrap_or(0)+write,count(&u["tokensOut"])?,cached);
            t.write=write;Some(t)
        }
        _=>None
    }
}
pub fn consume(tool:&str,state:&mut Value,v:&Value,offset:u64){
    let sid=["sessionId","session_id"].iter().map(|k|s(v,k)).find(|v|!v.is_empty());
    if let Some(id)=sid{state["session"]=json!(short(id,160))}
    if let Some(rows)=v.get("messages").or_else(||v.pointer("/$set/messages")).and_then(Value::as_array)
        .or_else(||if tool=="cline"{v.as_array()}else{None}) {
        for (idx,row) in rows.iter().enumerate(){consume(tool,state,row,idx as u64)}
        return;
    }
    let Some(t)=parse(tool,v) else{return};
    if tool=="copilot"{
        if v["type"]=="session.usage_record" && state["hasRequestEvents"]==true{return}
        if v["type"]=="assistant.usage" && state["hasRequestEvents"]!=true{
            state["hasRequestEvents"]=json!(true);
            state["records"]=json!([]);
        }
    }
    let Some(at)=time(&v["timestamp"]).or_else(||time(&v["ts"])) else{return};
    let total=t.total.unwrap_or(t.input+t.output);
    if !(1..=9_007_199_254_740_991).contains(&total){return}
    let session=s(state,"session");
    let model=[s(&v["message"],"model"),s(v,"model"),s(&v["data"],"model")].into_iter()
        .find(|name|!name.is_empty()).unwrap_or("未知模型");
    let id=[s(&v["message"],"id"),s(v,"id"),s(v,"uuid")].into_iter().find(|id|!id.is_empty());
    let key=match id{
        Some(id) if tool=="claude"=>format!("{tool}/{id}/{}",s(v,"requestId")),
        Some(id)=>format!("{tool}/{session}/{id}"),
        None=>format!("{tool}/{session}/{at}/{offset}/{total}")
    };
    let record=t.record(at,session,model,&key);
    // A streamed assistant message can be rewritten with the final output count.
    let Some(rows)=state["records"].as_array_mut() else{return};
    if let Some(old)=rows.last_mut().filter(|r|r["key"]==record["key"]){
        *old=record;
        state["duplicates"]=json!(n(state,"duplicates")+1);
    }else{rows.push(record)}
}

// A v2 plugin may report either per-message counts or an entire session.
// Persist a high-water mark separately from mail so opening/clearing mail cannot double count.
pub fn opencode_event(profile:&Path,note:&Value,input:&Value,zone:&str)->Result<(),String>{
    if input["usageVersion"]!=2 || note["kind"]!="done" || b(note,"demo"){return Ok(())}
    let u=&input["usage"];
    let (Some(i),Some(o))=(count(&u["input"]),count(&u["output"]))else{return Ok(())};
    let path=profile.join("opencode-counters.json");
    let mut ledger=if path.exists(){read(&path).ok_or("用量文件无法读取")?}
        else{json!({"sessions":{},"records":[]})};
    if !ledger["sessions"].is_object() || !ledger["records"].is_array(){return Err("用量文件无法读取".into())}
    let sid=digest(s(note,"sessionId"));
    let at=n(note,"createdAt");
    let day=usage::day(at,zone)?;
    let key=digest(s(note,"id"));
    let previous=&ledger["sessions"][&sid];
    if previous["key"]==key{return Ok(())}
    let session=s(u,"scope")=="session";
    // A late cumulative event must never lower the baseline for the next event.
    if session && previous["day"]==day && previous["zone"]==zone && previous["valid"]==true &&
        (i<n(previous,"input") || o<n(previous,"output")) { return Ok(()) }
    let delta=if !session{Some((i,o))}
        else if previous["day"]==day && previous["zone"]==zone &&
            previous["valid"]==true && i>=n(previous,"input")&&o>=n(previous,"output"){
            Some((i-n(previous,"input"),o-n(previous,"output")))
        }else{None};
    let base=if session{u}else{&input["cumulative"]};
    let current_base=previous["day"]==day && previous["zone"]==zone && previous["valid"]==true;
    // A per-message report is authoritative for that turn. A stale or absent
    // cumulative counter alongside it cannot be reused as the next baseline.
    let baseline_ok=!current_base || session ||
        (n(base,"input")>=n(previous,"input")+i && n(base,"output")>=n(previous,"output")+o);
    ledger["sessions"][&sid]=json!({"day":day,"zone":zone,"key":key,
        "valid":baseline_ok&&count(&base["input"]).is_some()&&count(&base["output"]).is_some(),
        "input":count(&base["input"]),"output":count(&base["output"])});
    if let Some((di,do_))=delta.filter(|(a,b)|a+b>0){
        ledger["records"].as_array_mut().unwrap().push(
            Tokens::new(di,do_,None).record(at,&sid[..16],"OpenCode",&key));
    }
    write(&path,&ledger)
}
pub const CACHE_TOOLS:[&str;7]=["codex","claude","gemini","qwen","copilot","kimi","cline"];
#[derive(Default)]
pub struct ScanCache {
    pub files: std::collections::HashMap<String,Option<Value>>,
    pub reports: std::collections::HashMap<String,Value>,
    stamps: std::collections::HashMap<String,FileStamps>,
}
type FileStamps=std::collections::HashMap<PathBuf,(u64,String)>;
fn stamps(tool:&str,root:&Path)->Option<FileStamps>{
    let paths=match tool {
        "codex"=>usage::files_under(root).ok()?,
        "opencode"=>vec![root.join("opencode-counters.json")],
        _=>files(tool,root).ok()?,
    };
    paths.into_iter().map(|path|{
        let meta=fs::metadata(&path).ok()?;
        let ticks=meta.modified().ok()?.duration_since(std::time::UNIX_EPOCH).ok()?.as_nanos();
        Some((path,(meta.len(),ticks.to_string())))
    }).collect()
}
impl ScanCache {
    // When the panel closes, release all raw events. Keep just the report and
    // file sizes/timestamps so an idle meter never reloads the entire history.
    pub fn compact(&mut self){
        for (id,slot) in self.files.drain(){
            if id=="opencode" || !self.reports.contains_key(&id){continue}
            let Some(cache)=slot else{continue};
            if let Some(files)=cache["files"].as_object(){
                let snapshot=files.iter().map(|(name,entry)|
                    (PathBuf::from(name),(entry["size"].as_u64().unwrap_or(0),text(&entry["mtimeNs"])))).collect();
                self.stamps.insert(id,snapshot);
            }
        }
    }
    pub fn clear(&mut self,id:&str){
        self.files.remove(id);
        self.stamps.remove(id);
        self.reports.remove(id);
    }
}
pub fn scan(
    sources:&Sources,profile:&Path,zone:&str,force:bool,at:i64,
    memory:&mut ScanCache,dirty:&std::collections::HashSet<String>,mut progress:impl FnMut(usize,usize,usize),
)->Result<Value,String>{
    let mut results=Vec::new();
    let day=usage::day(at,zone)?;
    memory.stamps.retain(|tool,_|sources.iter().any(|(id,_)|id==tool));
    memory.files.retain(|tool,_|sources.iter().any(|(id,_)|id==tool));
    memory.reports.retain(|tool,_|sources.iter().any(|(id,_)|id==tool));
    for (tool,root) in sources {
        // Explicit refresh and periodic catch-up still check every source.
        let skip=!dirty.is_empty() && !dirty.contains(tool);
        let sampled=if !force && !skip && memory.stamps.contains_key(tool) {
            stamps(tool,root)
        }else{None};
        if !force && (skip || sampled.as_ref().is_some_and(|v|Some(v)==memory.stamps.get(tool))) {
            if let Some(report)=memory.reports.get(tool).filter(|v|
                v["root"]==json!(root) && v["timeZone"]==zone && v["todayDate"]==day) {
                let mut cached=report.clone();
                cached["changedFiles"]=json!(0);
                cached["scanMs"]=json!(0);
                if !skip{cached["scannedAt"]=json!(at)}
                results.push(cached);
                continue
            }
        }
        memory.reports.remove(tool);
        memory.stamps.remove(tool);
        if tool=="opencode" {
            if let Some(snapshot)=sampled.or_else(||stamps(tool,root)){memory.stamps.insert(tool.clone(),snapshot);}
        }
        let slot=memory.files.entry(tool.clone()).or_default();
        let data=match tool.as_str(){
            "opencode"=>{
                let ledger=read(&root.join("opencode-counters.json")).unwrap_or_else(||json!({"records":[]}));
                usage::aggregate(&[&ledger],zone,at).map(|mut report|{
                    report["root"]=json!(root);
                    report["scannedAt"]=json!(at);
                    report["status"]=json!(if report["days"].as_array().is_some_and(Vec::is_empty){"empty"}else{"ready"});
                    report
                })
            },
            "codex"=>usage::scan(root,zone,&profile.join("codex-usage-cache.json"),force,at,slot,&mut progress),
            _=>usage::scan_source(tool,root,zone,&profile.join(format!("{tool}-usage-cache.json")),force,at,slot,|_,_,_|{})
        };
        let mut report=match data{
            Ok(data)=>data,
            Err(err) if sources.len()==1=>return Err(err),
            Err(err)=>json!({"status":"error","error":err,"errors":[err],"days":[],"timeZone":zone,
                "todayDate":usage::day(at,zone)?,"today":{},"root":root,"scannedAt":at}),
        };
        report["tool"]=json!(tool);
        if report["status"]!="error" && !report["errors"].as_array().is_some_and(|v|!v.is_empty()) {
            memory.reports.insert(tool.clone(),report.clone());
        }
        results.push(report);
    }
    let mut result=if results.is_empty(){return Err("没有已连接的用量来源".into())}else{results.remove(0)};
    result["otherTools"]=Value::Array(results);
    Ok(result)
}
pub fn meter(result:&Value)->Value{
    let mut tools=Vec::new();
    for report in std::iter::once(result).chain(result["otherTools"].as_array().into_iter().flatten()){
        let day=&report["today"];
        if n(day,"total")<=0 || day["date"]!=result["todayDate"]{continue}
        tools.push(json!({"id":report["tool"],"total":day["total"],"input":day["input"],"cached":day["cached"],
            "cacheMissingRecords":day["cacheMissingRecords"],"models":day["models"]}));
    }
    if tools.is_empty(){return Value::Null}
    let sum=|field:&str|tools.iter().map(|v|n(v,field)).sum::<i64>();
    json!({"date":result["todayDate"],"total":sum("total"),"input":sum("input"),"cached":sum("cached"),
        "cacheMissingRecords":sum("cacheMissingRecords"),"models":tools.iter().flat_map(|v|v["models"].as_array().into_iter().flatten()).collect::<Vec<_>>(),"tools":tools})
}
