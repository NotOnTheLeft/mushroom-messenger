use super::models::*;
use chrono::{DateTime, TimeZone, Utc};
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};
use std::{
    collections::{BTreeMap, HashMap, HashSet},
    fs,
    io::{BufRead, BufReader, Read, Seek, SeekFrom},
    path::{Path, PathBuf},
    time::SystemTime,
};
pub const FIELDS: [&str; 6] = [
    "input_tokens",
    "cached_input_tokens",
    "cache_write_input_tokens",
    "output_tokens",
    "reasoning_output_tokens",
    "total_tokens",
];
const KEYS: [&str; 7] = [
    "input",
    "cached",
    "cacheWrite",
    "output",
    "reasoning",
    "total",
    "records",
];
fn safe(v: &Value) -> Option<u64> {
    let n = v.as_f64()?;
    if n.is_finite() && n >= 0. && n.fract() == 0. && n <= 9_007_199_254_740_991. {
        Some(n as u64)
    } else {
        None
    }
}
pub fn counters(raw: &Value) -> Option<Value> {
    if !raw.is_object() {
        return None;
    }
    let mut out = Map::new();
    for key in FIELDS {
        let value = if raw[key].is_null() {
            0
        } else {
            safe(&raw[key])?
        };
        if value > 9_007_199_254_740_991 {
            return None;
        }
        out.insert(key.into(), json!(value));
    }
    if raw["total_tokens"].is_null() {
        out.insert(
            "total_tokens".into(),
            json!(out["input_tokens"].as_u64()? + out["output_tokens"].as_u64()?),
        );
    }
    Some(Value::Object(out))
}
pub fn new_state(name: &str) -> Value {
    json!({"session":name,"turn":null,"model":"未知模型","previous":null,"records":[],"duplicates":0,"resets":0,"gaps":0,"partialBaseline":false,"invalid":0,"historyBase":false})
}
pub fn consume(state: &mut Value, event: &Value) {
    let p = &event["payload"];
    match s(event, "type") {
        "session_meta" => {
            state["session"] = ["session_id", "id"]
                .iter()
                .find_map(|k| p[*k].as_str().filter(|v| !v.is_empty()).map(|v| json!(v)))
                .unwrap_or_else(|| state["session"].clone());
            state["historyBase"] = json!(truthy(&p["history_base"]));
            return;
        }
        "turn_context" => {
            if !p["turn_id"].is_null() && !s(p, "turn_id").is_empty() {
                state["turn"] = p["turn_id"].clone();
            }
            if !s(p, "model").is_empty() {
                state["model"] = json!(short(s(p, "model"), 120));
            }
            return;
        }
        "event_msg" if s(p, "type") == "token_count" => {}
        _ => return,
    }
    let info = &p["info"];
    let (Some(usage), Some(total)) = (
        counters(&info["last_token_usage"]),
        counters(&info["total_token_usage"]),
    ) else {
        state["invalid"] = json!(n(state, "invalid") + 1);
        return;
    };
    let previous = state["previous"].clone();
    state["previous"] = total.clone();
    if !previous.is_null() && total["total_tokens"] == previous["total_tokens"] {
        state["duplicates"] = json!(n(state, "duplicates") + 1);
        return;
    }
    if previous.is_null() && n(&total, "total_tokens") > n(&usage, "total_tokens") {
        state["partialBaseline"] = json!(true);
    }
    if !previous.is_null() {
        if n(&total, "total_tokens") < n(&previous, "total_tokens") {
            state["resets"] = json!(n(state, "resets") + 1);
        }
        if n(&total, "total_tokens") > n(&previous, "total_tokens")
            && n(&total, "total_tokens") - n(&previous, "total_tokens") != n(&usage, "total_tokens")
        {
            state["gaps"] = json!(n(state, "gaps") + 1);
        }
    }
    let Some(at) = parse_time(s(event, "timestamp")) else {
        state["invalid"] = json!(n(state, "invalid") + 1);
        return;
    };
    let origin = if state["turn"].is_null() {
        state["session"].clone()
    } else {
        state["turn"].clone()
    };
    let key = digest(&json!([origin, at, total, usage]).to_string());
    let cache_known = !info["last_token_usage"]["cached_input_tokens"].is_null()
        && !info["last_token_usage"]["input_tokens"].is_null()
        && n(&usage, "cached_input_tokens") <= n(&usage, "input_tokens");
    let record = json!({
        "key":key,"at":at,"usage":usage,"model":state["model"],
        "session":state["session"],"cacheKnown":cache_known
    });
    state["records"].as_array_mut().unwrap().push(record);
}
pub fn parse_time(v: &str) -> Option<i64> {
    DateTime::parse_from_rfc3339(v)
        .ok()
        .map(|t| t.timestamp_millis())
        .or_else(|| {
            chrono::NaiveDate::parse_from_str(v, "%Y-%m-%d")
                .ok()
                .and_then(|d| d.and_hms_opt(0, 0, 0))
                .map(|d| d.and_utc().timestamp_millis())
        })
}
pub fn day(at: i64, tz: &str) -> Result<String, String> {
    let zone: chrono_tz::Tz = tz.parse().map_err(|_| "不支持的时区")?;
    let d = Utc.timestamp_millis_opt(at).single().ok_or("无效时间")?;
    Ok(d.with_timezone(&zone).format("%Y-%m-%d").to_string())
}
pub fn default_zone() -> String {
    iana_time_zone::get_timezone()
        .ok()
        .filter(|v| v.parse::<chrono_tz::Tz>().is_ok())
        .unwrap_or_else(|| "UTC".into())
}
fn zero() -> Value {
    json!({"input":0,"cached":0,"cacheWrite":0,"output":0,"reasoning":0,"total":0,"records":0})
}
fn add(v: &mut Value, record: &Value) {
    let raw = &record["usage"];
    for (out, inp) in KEYS.iter().zip(FIELDS.iter()) {
        v[*out] = json!(n(v, out) + n(raw, inp));
    }
    v["records"] = json!(n(v, "records") + 1);
    if !b(record, "cacheKnown") {
        v["cacheMissingRecords"] = json!(n(v, "cacheMissingRecords") + 1);
    }
}
pub fn aggregate(files: &[&Value], tz: &str, at: i64) -> Result<Value, String> {
    aggregate_new(files,tz,at,None)
}

// Extend a report only for provably append-only updates. Historical key checks
// protect against copies and moves between active and archived session folders.
fn aggregate_new(files:&[&Value], tz:&str, at:i64, baseline:Option<(Value,&[usize])>) -> Result<Value,String> {
    let today_date = day(at, tz)?;
    let mut days: BTreeMap<String, Value> = BTreeMap::new();
    let mut sessions: HashMap<String, Map<String, Value>> = HashMap::new();
    let mut models: HashMap<String, serde_json::Map<String, Value>> = HashMap::new();
    let mut seen = HashSet::new();
    let mut coverage = json!({"files":files.len(),"duplicates":0,"partialFiles":0,"historyBaseFiles":0,"resets":0,"gaps":0,"invalid":0});
    let mut starts=&[][..];
    if let Some((mut prior,offsets))=baseline {
        starts=offsets;
        for mut row in prior["days"].as_array_mut().unwrap().drain(..) {
            let date=text(&row["date"]);
            for item in row["sessions"].as_array_mut().unwrap().drain(..) {
                sessions.entry(date.clone()).or_default().insert(text(&item["id"]),item);
            }
            for item in row["models"].as_array_mut().unwrap().drain(..) {
                models.entry(date.clone()).or_default().insert(text(&item["name"]),item);
            }
            days.insert(date,row);
        }
        for (file,start) in files.iter().zip(starts) {
            for record in file["records"].as_array().into_iter().flatten().take(*start) {
                if !seen.insert(s(record,"key")) {
                    coverage["duplicates"]=json!(n(&coverage,"duplicates")+1);
                }
            }
        }
    }
    for (index,file) in files.iter().enumerate() {
        for (to, from) in [
            ("duplicates", "duplicates"),
            ("resets", "resets"),
            ("gaps", "gaps"),
            ("invalid", "invalid"),
        ] {
            coverage[to] = json!(n(&coverage, to) + n(file, from));
        }
        for (to, from) in [
            ("partialFiles", "partialBaseline"),
            ("historyBaseFiles", "historyBase"),
        ] {
            coverage[to] = json!(n(&coverage, to) + if b(file, from) { 1 } else { 0 });
        }
        let start=starts.get(index).copied().unwrap_or(0);
        for record in file["records"].as_array().into_iter().flatten().skip(start) {
            if !seen.insert(s(record, "key")) {
                if !starts.is_empty() {return aggregate(files,tz,at)}
                coverage["duplicates"] = json!(n(&coverage, "duplicates") + 1);
                continue;
            }
            let date = day(n(record, "at"), tz)?;
            let entry = days
                .entry(date.clone())
                .or_insert_with(|| merge(zero(), &json!({"date":date})));
            add(entry, record);
            let session = sessions
                .entry(date.clone())
                .or_default()
                .entry(text(&record["session"]))
                .or_insert_with(|| merge(zero(), &json!({"id":record["session"]})));
            add(session, record);
            let model = models
                .entry(date)
                .or_default()
                .entry(s(record, "model").to_string())
                .or_insert_with(|| merge(zero(), &json!({"name":record["model"]})));
            add(model, record);
        }
    }
    let mut result = Vec::new();
    for (date, mut value) in days.into_iter().rev() {
        let mut session_list: Vec<_> = sessions
            .remove(&date)
            .unwrap_or_default()
            .into_iter()
            .map(|(_, session)| session)
            .collect();
        session_list.sort_by(|a, b| n(b, "total").cmp(&n(a, "total")).then_with(|| s(a, "id").cmp(s(b, "id"))));
        value["sessionCount"] = json!(session_list.len());
        value["sessions"] = json!(session_list);
        let mut list: Vec<_> = models
            .remove(&date)
            .unwrap_or_default()
            .into_iter()
            .map(|(_, value)| value)
            .collect();
        list.sort_by_key(|v| std::cmp::Reverse(n(v, "total")));
        value["models"] = json!(list);
        result.push(value);
    }
    let today = result
        .iter()
        .find(|v| s(v, "date") == today_date)
        .cloned()
        .unwrap_or_else(|| {
            merge(
                zero(),
                &json!({"date":today_date,"sessionCount":0,"models":[]}),
            )
        });
    let mut all = zero();
    for d in &result {
        for k in KEYS {
            all[k] = json!(n(&all, k) + n(d, k));
        }
    }
    Ok(
        json!({"today":today,"todayDate":today_date,"days":result,"all":all,"timeZone":tz,"coverage":coverage,"method":"last_token_usage_after_cumulative_dedup"}),
    )
}
pub(super) fn files_under(root: &Path) -> Result<Vec<PathBuf>, String> {
    fn walk(path: &Path, out: &mut Vec<PathBuf>) -> Result<(), String> {
        let list = match fs::read_dir(path) {
            Ok(v) => v,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(()),
            Err(e) => return Err(e.to_string()),
        };
        for entry in list {
            let entry = entry.map_err(|e| e.to_string())?;
            let kind = entry.file_type().map_err(|e| e.to_string())?;
            if kind.is_dir() {
                walk(&entry.path(), out)?;
            } else if kind.is_file()
                && entry
                    .path()
                    .extension()
                    .map(|v| v == "jsonl")
                    .unwrap_or(false)
            {
                out.push(entry.path());
            }
        }
        Ok(())
    }
    let mut result = Vec::new();
    for part in ["sessions", "archived_sessions"] {
        let mut files = Vec::new();
        walk(&root.join(part), &mut files)?;
        files.sort();
        result.extend(files);
    }
    Ok(result)
}
pub fn scan(
    root: &Path,
    tz: &str,
    cache_file: &Path,
    force: bool,
    at: i64,
    memory: &mut Option<Value>,
    progress: impl FnMut(usize, usize, usize),
) -> Result<Value, String> {
    scan_source("codex", root, tz, cache_file, force, at, memory, progress)
}
pub(super) fn scan_source(
    tool: &str, root: &Path, tz: &str, cache_file: &Path, force: bool, at: i64,
    memory: &mut Option<Value>, mut progress: impl FnMut(usize, usize, usize),
) -> Result<Value, String> {
    let started = std::time::Instant::now();
    let root = std::path::absolute(root).map_err(|e| e.to_string())?;
    let root_string = root.to_string_lossy().to_string();
    let warm=memory.is_some();
    let mut cache = memory
        .take()
        .or_else(|| read(cache_file))
        .filter(|v| {
            n(v, "version") == 2 && s(v, "root") == root_string && v["files"].is_object() && !force
        })
        .unwrap_or_else(|| json!({"version":2,"root":root_string,"files":{}}));
    let names = if tool == "codex" { files_under(&root)? } else { super::tool_usage::files(tool,&root)? };
    let present: HashSet<_> = names
        .iter()
        .map(|v| v.to_string_lossy().to_string())
        .collect();
    let mut changed = 0;
    // Ignore any derived data supplied by an on-disk cache.
    let mut previous=cache.as_object_mut().unwrap().remove("summary")
        .filter(|v| warm && !force && v["timeZone"]==tz && v["todayDate"]==day(at,tz).unwrap_or_default());
    let mut offsets=HashMap::new();
    let mut errors = Vec::new();
    let mut last_progress = std::time::Instant::now();
    progress(0, names.len(), 0);
    for (index, file) in names.iter().enumerate() {
        let name = file.to_string_lossy().to_string();
        let result = (|| -> Result<(), String> {
            let stat = fs::metadata(file).map_err(|e| e.to_string())?;
            let size = stat.len();
            let modified = stat
                .modified()
                .ok()
                .and_then(|t| t.duration_since(SystemTime::UNIX_EPOCH).ok());
            let mtime = modified.map(|d| d.as_secs_f64() * 1000.).unwrap_or(0.);
            // Millisecond floating-point timestamps can shift one ULP during a
            // JSON round trip on Windows. Preserve exact ticks for new caches;
            // existing Node caches still use their original mtime field.
            let mtime_ns = modified
                .map(|d| d.as_nanos().to_string())
                .unwrap_or_default();
            let old = cache["files"].get(&name);
            if old
                .as_ref()
                .map(|v| {
                    v["size"].as_u64() == Some(size)
                        && if let Some(ticks) = v["mtimeNs"].as_str() {
                            ticks == mtime_ns
                        } else {
                            v["mtime"].as_f64() == Some(mtime)
                        }
                })
                .unwrap_or(false)
            {
                return Ok(());
            }
            let mut input = fs::File::open(file).map_err(|e| e.to_string())?;
            let mut header = vec![0u8; size.min(1024) as usize];
            input.read_exact(&mut header).map_err(|e| e.to_string())?;
            let hash = format!("{:x}", Sha256::digest(&header));
            let ino = format!(
                "rust:{}",
                stat.created()
                    .ok()
                    .and_then(|v| v.duration_since(SystemTime::UNIX_EPOCH).ok())
                    .map(|v| v.as_nanos())
                    .unwrap_or(0)
            );
            let whole = file.extension().is_some_and(|ext|ext=="json");
            let reset = whole || old
                .as_ref()
                .map(|e| {
                    !e["state"]["records"].is_array()
                        || size < e["size"].as_u64().unwrap_or(0)
                        || s(e, "ino") != ino
                        || s(e, "header") != hash
                        || e["size"].as_u64() == Some(size)
                })
                .unwrap_or(true);
            if previous.is_some() && reset && old.is_some(){previous=None}
            let mut entry = if reset {
                {
                    let session=if tool=="codex"{file.file_name().unwrap_or_default().to_string_lossy().into_owned()}
                        else{digest(&name)[..16].to_owned()};
                    json!({"offset":0,"state":new_state(&session),"header":hash})
                }
            } else {
                old.cloned().unwrap()
            };
            let mut offset = entry["offset"].as_u64().unwrap_or(0);
            input
                .seek(SeekFrom::Start(offset))
                .map_err(|e| e.to_string())?;
            let mut reader = BufReader::new(input.take(size.saturating_sub(offset)));
            let mut bytes = Vec::new();
            if whole {
                if size > 64 * 1024 * 1024 { return Err("单份记录过大".into()); }
                let row:Value=serde_json::from_reader(reader).map_err(|e|e.to_string())?;
                super::tool_usage::consume(tool,&mut entry["state"],&row,0);
                offset=size;
            } else { loop {
                bytes.clear();
                let got = reader
                    .read_until(b'\n', &mut bytes)
                    .map_err(|e| e.to_string())?;
                if got == 0 || bytes.last() != Some(&b'\n') {
                    break;
                }
                offset += got as u64;
                if tool != "codex" || bytes.windows(11).any(|w| w == b"token_count")
                    || bytes
                        .windows(12)
                        .any(|w| w == b"session_meta" || w == b"turn_context")
                {
                    match serde_json::from_slice::<Value>(&bytes) {
                        Ok(event) if tool!="codex" => super::tool_usage::consume(tool,&mut entry["state"],&event,offset),
                        Ok(event) => consume(&mut entry["state"], &event),
                        Err(_) => {
                            entry["state"]["invalid"] = json!(n(&entry["state"], "invalid") + 1)
                        }
                    }
                }
            }
            }
            if previous.is_some(){
                let start=old.and_then(|v|v["state"]["records"].as_array()).map_or(0,Vec::len);
                // A stream may replace its last row, and Copilot may switch
                // from a cumulative row to individual request events.
                if start>0 && (old.unwrap()["state"]["records"][start-1]!=entry["state"]["records"][start-1]
                    || old.unwrap()["state"]["hasRequestEvents"]!=entry["state"]["hasRequestEvents"]) {
                    previous=None;
                }else{offsets.insert(name.clone(),start);}
            }
            entry["offset"] = json!(offset);
            entry["size"] = json!(size);
            entry["mtime"] = json!(mtime);
            entry["mtimeNs"] = json!(mtime_ns);
            entry["ino"] = json!(ino);
            cache["files"][&name] = entry;
            changed += 1;
            Ok(())
        })();
        if let Err(e) = result {
            errors.push(
                json!({"file":file.file_name().unwrap_or_default().to_string_lossy(),"message":e}),
            );
        }
        let checked = index + 1;
        if checked == names.len() || last_progress.elapsed().as_millis() >= 250 {
            progress(checked, names.len(), changed);
            last_progress = std::time::Instant::now();
        }
    }
    let before = cache["files"].as_object().unwrap().len();
    cache["files"]
        .as_object_mut()
        .unwrap()
        .retain(|k, _| present.contains(k));
    changed += before - cache["files"].as_object().unwrap().len();
    if before!=cache["files"].as_object().unwrap().len() || !errors.is_empty(){previous=None}
    let data = if changed==0 && previous.is_some() {
        previous.unwrap()
    }else{
        let mut states=Vec::new();
        let mut starts=Vec::new();
        for (path,v) in cache["files"].as_object().unwrap() {
            let state=&v["state"];
            states.push(state);
            if previous.is_some() {
                starts.push(offsets.get(path).copied().unwrap_or_else(||state["records"].as_array().map_or(0,Vec::len)));
            }
        }
        aggregate_new(&states,tz,at,previous.map(|v|(v,starts.as_slice())))?
    };
    if changed > 0 || force {
        write(cache_file, &cache)?;
    }
    if errors.is_empty() { cache["summary"] = data.clone(); }
    *memory = Some(cache);
    Ok(merge(
        data,
        &json!({"root":root_string,"scannedAt":now(),"scanMs":started.elapsed().as_millis(),"changedFiles":changed,"errors":errors,"status":if names.is_empty(){"empty"}else{"ready"}}),
    ))
}
pub fn normalize_account(raw: &Value, account: &Value, at: i64, tz: &str) -> Result<Value, String> {
    if !raw.is_object() || !raw["summary"].is_object() {
        return Err("账号接口返回的数据格式不受支持，请更新 Codex 后重试。".into());
    }
    let metric = |v: &Value| safe(v).map(|n| json!(n)).unwrap_or(Value::Null);
    let mut rows: BTreeMap<String, Value> = BTreeMap::new();
    let mut invalid = 0;
    for row in raw["dailyUsageBuckets"].as_array().unwrap_or(&vec![]) {
        let date = s(row, "startDate");
        let valid = chrono::NaiveDate::parse_from_str(date, "%Y-%m-%d")
            .ok()
            .map(|v| v.format("%Y-%m-%d").to_string() == date)
            .unwrap_or(false)
            && date.len() == 10;
        let total = metric(&row["tokens"]);
        if !valid || total.is_null() {
            invalid += 1;
            continue;
        }
        if let Some(old) = rows.get(date) {
            if old["total"] != total {
                rows.remove(date);
                invalid += 1;
            }
            continue;
        }
        rows.insert(date.into(), json!({"date":date,"total":total,"models":[]}));
    }
    let today_date = day(at, tz)?;
    let today = rows
        .get(&today_date)
        .cloned()
        .unwrap_or_else(|| json!({"date":today_date,"total":null,"models":[]}));
    let days: Vec<_> = rows.into_iter().rev().map(|(_, v)| v).collect();
    let mut summary = json!({});
    for k in [
        "lifetimeTokens",
        "peakDailyTokens",
        "longestRunningTurnSec",
        "currentStreakDays",
        "longestStreakDays",
    ] {
        summary[k] = metric(&raw["summary"][k]);
    }
    let email = s(account, "email");
    let label = if let Some(at) = email.rfind('@').filter(|i| *i > 0) {
        format!(
            "{}***{}",
            String::from_utf16_lossy(&email[..at].encode_utf16().take(2).collect::<Vec<_>>()),
            &email[at..]
        )
    } else {
        "当前 Codex 账号".into()
    };
    Ok(
        json!({"mode":"account","status":"ready","busy":false,"scannedAt":at,"todayDate":today_date,"today":today,"days":days,"summary":summary,"dailyAvailable":raw["dailyUsageBuckets"].is_array(),"invalid":invalid,"timeZone":"服务端日期","matchTimeZone":tz,"account":{"label":label,"plan":s(account,"planType"),"workspace":s(account,"workspaceName")}}),
    )
}
